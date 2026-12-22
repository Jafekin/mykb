const { chromium, expect } = require("@playwright/test");
const fs = require("fs");
const url = process.env.SITE_URL;
(async () => {
  const browser = await chromium.launch({
    ...(process.env.CHROMIUM_PATH
      ? { executablePath: process.env.CHROMIUM_PATH }
      : {}),
    args: ["--no-sandbox"],
  });
  try {
    const context = await browser.newContext();
    const password = fs
      .readFileSync("private/admin-initial-password.txt", "utf8")
      .split("初始密码：")[1]
      .split("\n")[0];
    const loginRes = await context.request.post(url + "/api/auth/login", {
      data: { username: "admin", password },
    });
    expect(loginRes.status()).toBe(200);

    // 1. Default homepage (/) renders immediately from SSR + Zero-RTT bootstrap
    //    with zero /api/config, /api/auth/me, /api/state round trips, while
    //    warming up the summary index in the background.
    const homePage = await context.newPage();
    const startupApiCalls = [];
    const summaryFetches = [];
    homePage.on("request", (request) => {
      const address = new URL(request.url());
      if (
        ["/api/config", "/api/auth/me", "/api/state"].includes(address.pathname)
      )
        startupApiCalls.push(address.pathname);
      if (address.pathname === "/data/index.json")
        summaryFetches.push(address.search);
    });
    const rawHomeHtml = await (await context.request.get(url + "/")).text();
    expect(rawHomeHtml).toMatch(/class="home-page(?:\s|")/);
    expect(rawHomeHtml).not.toContain("正在载入学习库…");
    await homePage.goto(url + "/");
    await expect(homePage.locator(".home-page")).toBeVisible();
    await expect(homePage.locator("#nav a")).toHaveCount(7);
    await expect(homePage.locator(".brand-home")).toHaveAttribute("href", "/");
    expect(startupApiCalls).toEqual([]);
    // Wait for background cold-start summary warmup to finish and write IndexedDB cache.
    await expect
      .poll(() => summaryFetches.includes("?view=summary"))
      .toBe(true);
    await homePage.waitForTimeout(150);

    // 2. Repeat navigation after warmup should reuse IndexedDB cache with 0 index fetches.
    const repeatRequests = [];
    homePage.on("request", (request) => {
      const address = new URL(request.url());
      if (
        address.pathname === "/data/index.json" ||
        ["/api/config", "/api/auth/me", "/api/state"].includes(address.pathname)
      )
        repeatRequests.push(address.pathname + address.search);
    });
    await homePage.goto(url + "/notes");
    await expect(homePage.locator("#results .card")).toHaveCount(1);
    expect(repeatRequests).toEqual([]);
    await homePage.close();

    // 3. Fresh cold context on /notes: compact summary, lazy full-text search,
    //    query cache reuse and search URL reload.
    const coldContext = await browser.newContext({
      storageState: await context.storageState(),
    });
    const page = await coldContext.newPage();
    const fullRequests = [];
    page.on("request", (request) => {
      const address = new URL(request.url());
      if (address.pathname === "/data/index.json" && !address.search)
        fullRequests.push(request.url());
    });
    await page.goto(url + "/notes");
    await expect(page.locator("#results .card")).toHaveCount(1);
    await expect(page.locator(".results-head")).toHaveCount(0);
    await expect(page.locator("#result-count")).toHaveCount(0);
    await expect(page.locator("#search-form #done")).toBeVisible();
    expect(fullRequests).toHaveLength(0);
    const summary = await (
      await coldContext.request.get(url + "/data/index.json?view=summary")
    ).json();
    expect(summary.items.every((item) => !Object.hasOwn(item, "search"))).toBe(
      true,
    );
    expect(
      summary.items.find((item) => item.section === "notes").excerpt,
    ).not.toContain("仅正文搜索标记XYZ");
    await page.locator("#search").fill("仅正文搜索标记XYZ");
    await expect(page.locator("#masthead-num")).toHaveText("01");
    await expect.poll(() => fullRequests.length).toBe(1);
    await expect(page.locator("#results .card")).toHaveCount(1);
    await page.locator("#search").fill("不存在的关键词ABC");
    await expect(page.locator("#results .card")).toHaveCount(0);
    await expect(page.locator("#masthead-num")).toHaveText("00");
    expect(fullRequests).toHaveLength(1);
    await page.goto(
      url + "/notes?q=" + encodeURIComponent("仅正文搜索标记XYZ"),
    );
    await expect(page.locator("#results .card")).toHaveCount(1);
    await coldContext.close();

    // 4. Learning path page: zero-RTT bootstrap, in-place sidebar switching
    //    without loading flash, bundle caching, and instant section revisit.
    const createdSecond = await context.request.post(url + "/api/articles", {
      data: {
        section: "learning",
        title: "第二条学习路线",
        category: "",
        body: "用于验证学习路径无闪烁切换与缓存。",
      },
    });
    expect(createdSecond.status()).toBe(201);
    const storageState = await context.storageState();
    const learningContext = await browser.newContext({ storageState });
    const rawLearningHtml = await (
      await learningContext.request.get(url + "/learning")
    ).text();
    expect(rawLearningHtml).toContain("markdown-renderer-");
    expect(rawLearningHtml).toContain('"learningItems"');
    expect(rawLearningHtml).toContain('"learningArticles"');

    const learningPage = await learningContext.newPage();
    const learningArticleFetches = [];
    const learningBundleFetches = [];
    learningPage.on("request", (request) => {
      const address = new URL(request.url());
      if (address.pathname.startsWith("/data/articles/"))
        learningArticleFetches.push(address.pathname);
      if (address.pathname === "/data/articles-bundle")
        learningBundleFetches.push(address.search);
    });
    await learningPage.goto(url + "/learning");
    await expect(learningPage.locator(".learning-files a")).toHaveCount(2);
    await expect(learningPage.locator("#article-body")).toBeVisible();
    // Learning articles came from SSR bootstrap -> 0 per-article or bundle fetches.
    expect(learningArticleFetches).toEqual([]);
    expect(learningBundleFetches).toEqual([]);

    // Track whether the sidebar DOM node is preserved and loading text never appears.
    await learningPage.evaluate(() => {
      window.__sidebarBefore = document.querySelector(".learning-sidebar");
      window.__sawLoadingFlash = false;
      const app = document.querySelector("#app");
      window.__loadingObserver = new MutationObserver(() => {
        if (app.textContent.includes("正在打开内容")) {
          window.__sawLoadingFlash = true;
        }
      });
      window.__loadingObserver.observe(app, {
        childList: true,
        subtree: true,
        characterData: true,
      });
    });

    const firstTitle = await learningPage
      .locator(".article-title")
      .textContent();
    await learningPage.locator(".learning-files a").nth(1).click();
    await expect(learningPage.locator(".article-title")).not.toHaveText(
      firstTitle,
    );
    await learningPage.locator(".learning-files a").nth(0).click();
    await expect(learningPage.locator(".article-title")).toHaveText(firstTitle);

    const switchStats = await learningPage.evaluate(() => {
      const sameSidebar =
        window.__sidebarBefore === document.querySelector(".learning-sidebar");
      window.__loadingObserver?.disconnect();
      return { sameSidebar, sawLoadingFlash: window.__sawLoadingFlash };
    });
    expect(switchStats.sameSidebar).toBe(true);
    expect(switchStats.sawLoadingFlash).toBe(false);
    expect(learningArticleFetches).toEqual([]);

    // Switching away to /notes and back to /learning should also be instant with 0 fetches.
    await learningPage.locator('#nav a[href="/notes"]').click();
    await expect(learningPage.locator("#results .card")).toHaveCount(1);
    await learningPage.evaluate(() => {
      window.__sawRevisitFlash = false;
      const app = document.querySelector("#app");
      window.__revisitObserver = new MutationObserver(() => {
        if (app.textContent.includes("正在打开内容")) {
          window.__sawRevisitFlash = true;
        }
      });
      window.__revisitObserver.observe(app, {
        childList: true,
        subtree: true,
        characterData: true,
      });
    });
    await learningPage.locator('#nav a[href="/learning"]').click();
    await expect(learningPage.locator(".learning-files a")).toHaveCount(2);
    await expect(learningPage.locator(".article-title")).toHaveText(firstTitle);
    const sawRevisitFlash = await learningPage.evaluate(() => {
      window.__revisitObserver?.disconnect();
      return window.__sawRevisitFlash;
    });
    expect(sawRevisitFlash).toBe(false);
    expect(learningArticleFetches).toEqual([]);
    await learningContext.close();

    console.log(
      "PASS: zero-RTT SSR homepage, learning zero-RTT & in-place switch, background cold-start & IndexedDB cache reuse, compact initial index, lazy full-text search, query cache reuse and search URL reload",
    );
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
