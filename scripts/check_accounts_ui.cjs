const { chromium, expect } = require("@playwright/test");
const fs = require("fs");
const url = process.env.SITE_URL || "http://127.0.0.1:4173";
(async () => {
  const browser = await chromium.launch({
    ...(process.env.CHROMIUM_PATH
      ? { executablePath: process.env.CHROMIUM_PATH }
      : {}),
    headless: true,
    args: ["--no-sandbox"],
  });
  const adminContext = await browser.newContext(),
    page = await adminContext.newPage(),
    errors = [];
  page.on("pageerror", (error) => errors.push(error.stack || error.message));
  const password = fs
    .readFileSync("private/admin-initial-password.txt", "utf8")
    .split("初始密码：")[1]
    .split("\n")[0];
  async function login(page, name, password) {
    await page.goto(url + "/saved");
    await page.locator("[name=username]").fill(name);
    await page.locator("[name=password]").fill(password);
    await page.locator(".login-card button").click();
    await expect(page.locator("#account-button")).toBeVisible();
  }
  await page.goto(url + "/notes");
  await expect(page.locator(".login-card")).toBeVisible();
  await expect(page.locator("#nav a")).toHaveCount(0);
  await login(page, "admin", password);
  const editableIndex = await (
    await adminContext.request.get(url + "/data/index.json")
  ).json();
  const editable = editableIndex.items.find(
    (item) => item.section === "notes" && !item.isIndex,
  );
  const paperFixture = editableIndex.items.find(
    (item) => item.section === "papers" && item.title === "图表示例",
  );
  expect(paperFixture).toBeTruthy();
  const failedAssets = [];
  const onAssetResponse = (response) => {
    const pathname = new URL(response.url()).pathname;
    if (pathname.startsWith("/assets/") && response.status() >= 400)
      failedAssets.push(`${response.status()} ${pathname}`);
  };
  page.on("response", onAssetResponse);
  await page.goto(url + "/papers?id=" + paperFixture.id);
  const paperImage = page.locator("#article-body img");
  await expect(paperImage).toBeVisible();
  expect(await paperImage.getAttribute("src")).toMatch(
    /\/content-files\/04-%E8%AE%BA%E6%96%87\/%E6%99%BA%E8%83%BD%E4%BD%93%20Agent\/assets\/test-fig1\.png$/,
  );
  await expect
    .poll(() =>
      paperImage.evaluate((img) => img.complete && img.naturalWidth > 0),
    )
    .toBe(true);
  await expect(page.locator("#article-body .footer-note")).toHaveCount(0);
  expect(failedAssets).toEqual([]);
  page.off("response", onAssetResponse);
  await expect(page.locator("#nav a")).toHaveText([
    "笔记",
    "最新论文",
    "新闻",
    "学习路径",
    "面试题",
    "手撕题",
    "我的收藏",
  ]);
  for (const section of [
    "notes",
    "papers",
    "news",
    "learning",
    "interview",
    "problems",
    "saved",
  ]) {
    await page.goto(url + "/" + section);
    if (section === "learning") {
      await expect(page.locator(".learning-files a")).toHaveCount(1);
      await expect(page.locator("#article-body")).toBeVisible();
      await expect(page.locator("#sort")).toHaveCount(0);
      continue;
    }
    await expect(page.locator("#sort")).toHaveAttribute(
      "aria-label",
      "排列顺序",
    );
    await expect(page.locator("#scope")).toHaveCount(0);
    await page.locator("#sort").selectOption("created-asc");
    await expect(page).toHaveURL(/sort=created-asc/);
    await page.reload();
    await expect(page.locator("#sort")).toHaveValue("created-asc");
  }
  await page.goto(url + "/news");
  await expect(page.locator(".news-tree")).toBeVisible();
  await expect(page.locator(".news-tree-month")).toHaveCount(1);
  await expect(page.locator(".news-tree-day")).toHaveCount(2);
  await expect(page.locator(".news-node h2")).toHaveText([
    "新闻时间树整理规范示例",
    "开源评测工具链更新示例",
  ]);
  await expect(page.locator("#news-order")).toContainText("最新在前");
  await page.locator("#news-order").click();
  await expect(page).toHaveURL(/sort=created-asc/);
  await expect(page.locator("#news-order")).toContainText("最早在前");
  await expect(page.locator(".news-node h2")).toHaveText([
    "开源评测工具链更新示例",
    "新闻时间树整理规范示例",
  ]);
  await page.locator('.sidebar [data-news-company="Anthropic"]').click();
  await expect(page).toHaveURL(/company=Anthropic/);
  await expect(page.locator(".news-node")).toHaveCount(1);
  await expect(page.locator(".news-node h2")).toHaveText([
    "开源评测工具链更新示例",
  ]);
  await page.locator('.sidebar [data-news-tag="Agent"]').click();
  await expect(page).toHaveURL(/tag=Agent/);
  await expect(page.locator(".news-node")).toHaveCount(1);
  await expect(page.locator(".news-node h2")).toHaveText([
    "新闻时间树整理规范示例",
  ]);
  await page.locator(".news-node-link").first().click();
  await expect(page.locator(".news-heading")).toBeVisible();
  await expect(page.locator(".news-source-link")).toHaveAttribute(
    "href",
    "https://example.com/news-guide",
  );
  await expect(page.locator("#article-body")).not.toContainText("发布时间：");
  await page.setViewportSize({ width: 390, height: 844 });
  for (const newsUrl of ["/news", "/news?sort=title-asc"]) {
    await page.goto(url + newsUrl);
    await expect(page.locator(".news-node").first()).toBeVisible();
    const layoutCheck = await page.evaluate(() => {
      const firstSource = document.querySelector(".news-node-source");
      if (firstSource) {
        firstSource.textContent =
          "来源 · 每日 AI 新闻汇总（2026-12-18 08:00–2026-12-19 08:00（北京时间））";
      }
      const vw = window.innerWidth;
      const scrollWidth = document.documentElement.scrollWidth;
      const overlaps = (a, b) =>
        a.left < b.right &&
        a.right > b.left &&
        a.top < b.bottom &&
        a.bottom > b.top;
      const nodeOverflow = [];
      const footerOverflow = [];
      const saveOverlap = [];
      for (const node of document.querySelectorAll(".news-node")) {
        const nodeRect = node.getBoundingClientRect();
        if (nodeRect.right > vw + 1) nodeOverflow.push(nodeRect.right);
        const footer = node.querySelector(".news-node-footer");
        const read = node.querySelector(".news-node-footer .read");
        if (footer && read) {
          const footerRect = footer.getBoundingClientRect();
          const readRect = read.getBoundingClientRect();
          if (readRect.right > footerRect.right + 1) {
            footerOverflow.push([readRect.right, footerRect.right]);
          }
        }
        const save = node.querySelector(".card-save");
        if (save) {
          const saveRect = save.getBoundingClientRect();
          const heading = node.querySelector(".news-node-link h2");
          if (heading && overlaps(saveRect, heading.getBoundingClientRect())) {
            saveOverlap.push("h2");
          }
          for (const child of node.querySelectorAll(".news-node-meta > *")) {
            if (overlaps(saveRect, child.getBoundingClientRect())) {
              saveOverlap.push(child.className || child.tagName);
            }
          }
        }
      }
      return { vw, scrollWidth, nodeOverflow, footerOverflow, saveOverlap };
    });
    expect(layoutCheck.scrollWidth).toBeLessThanOrEqual(layoutCheck.vw);
    expect(layoutCheck.nodeOverflow).toEqual([]);
    expect(layoutCheck.footerOverflow).toEqual([]);
    expect(layoutCheck.saveOverlap).toEqual([]);
  }
  await page.goto(url + "/news");
  await expect(page.locator(".news-facet-panel:visible")).toHaveCount(0);
  const companyToggle = page.locator('[data-news-facet-toggle="company"]');
  const tagToggle = page.locator('[data-news-facet-toggle="tag"]');
  await expect(companyToggle).toBeVisible();
  await expect(tagToggle).toBeVisible();
  await expect(companyToggle).toHaveAttribute("aria-expanded", "false");
  await expect(tagToggle).toHaveAttribute("aria-expanded", "false");
  const collapsedSidebarHeight = await page
    .locator(".sidebar")
    .evaluate((el) => el.getBoundingClientRect().height);
  expect(collapsedSidebarHeight).toBeLessThan(100);
  await companyToggle.click();
  await expect(companyToggle).toHaveAttribute("aria-expanded", "true");
  await expect(
    page.locator('.sidebar [data-news-company="Anthropic"]'),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await tagToggle.click();
  await expect(companyToggle).toHaveAttribute("aria-expanded", "false");
  await expect(tagToggle).toHaveAttribute("aria-expanded", "true");
  await page.locator('.sidebar [data-news-tag="Agent"]').click();
  await expect(page).toHaveURL(/tag=Agent/);
  await expect(tagToggle).toHaveAttribute("aria-expanded", "false");
  await expect(tagToggle).toHaveClass(/has-active/);
  await expect(tagToggle).toContainText("标签：Agent");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.locator("#all-news").click();
  await expect(page).toHaveURL(/\/news$/);
  await page.goto(url + "/notes");
  await expect(page.locator("#search-form #done")).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto(url + "/notes?sort=title-asc");
  const expectedTitles = editableIndex.items
    .filter((item) => item.section === "notes" && !item.isIndex)
    .sort((a, b) => a.title.localeCompare(b.title, "zh-CN", { numeric: true }))
    .slice(0, 18)
    .map((item) => item.title);
  await expect(page.locator(".card h2")).toHaveText(expectedTitles);
  await page.goto(url + "/notes?id=" + editable.id);
  expect(
    await page.evaluate(() =>
      performance
        .getEntriesByType("resource")
        .some(
          (entry) =>
            entry.name.includes("editor-runtime-") ||
            /\/assets\/editor-[A-Za-z0-9]+\.css/.test(entry.name),
        ),
    ),
  ).toBe(false);
  const compressedIndex = await adminContext.request.get(
    url + "/data/index.json",
    { headers: { "Accept-Encoding": "gzip" } },
  );
  expect(compressedIndex.headers()["content-encoding"]).toBe("gzip");
  const entryScriptPath = await page
    .locator('script[type="module"][src^="/assets/app-"]')
    .getAttribute("src");
  expect(entryScriptPath).toMatch(/^\/assets\/app-[A-Za-z0-9]{8}\.js$/);
  const asset = await adminContext.request.get(url + entryScriptPath, {
    headers: { "Accept-Encoding": "gzip" },
  });
  expect(asset.headers()["content-encoding"]).toBe("gzip");
  expect(asset.headers()["cache-control"]).toContain("immutable");
  const cachedAsset = await adminContext.request.get(url + entryScriptPath, {
    headers: {
      "Accept-Encoding": "gzip",
      "If-None-Match": asset.headers().etag,
    },
  });
  expect(cachedAsset.status()).toBe(304);
  await page.locator(".brand-home").click();
  await expect(page).toHaveURL(url + "/");
  await expect(page.locator(".home-page")).toBeVisible();
  await expect(page.locator(".home-band--ink")).toHaveCount(0);
  await expect(page.locator(".home-band--paper")).toBeVisible();
  await expect(page.locator(".home-band-copy")).toBeVisible();
  await expect(page.locator(".home-band-entries")).toBeVisible();
  await expect(page.locator(".home-clock")).toBeVisible();
  const homeFooterFitsFullWidth = await page
    .locator(".home-band--paper")
    .evaluate((el) => {
      const rect = el.getBoundingClientRect();
      return (
        Math.abs(rect.left) <= 1 &&
        Math.abs(rect.width - window.innerWidth) <= 1
      );
    });
  expect(homeFooterFitsFullWidth).toBe(true);
  await expect(page.locator("#nav a.active")).toHaveCount(0);
  await expect(page.locator(".brand-home")).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(page.locator("#edit-home-profile")).toBeVisible();
  await page.locator("#edit-home-profile").click();
  await page
    .locator('.profile-dialog [name="tagline"]')
    .fill("个人简介回归标语");
  await page.locator('.profile-dialog [type="submit"]').click();
  await expect(page.locator(".home-tagline")).toHaveText("个人简介回归标语");
  await page.goto(url + "/notes?id=" + editable.id);
  await page.locator("#edit-markdown").click();
  await expect(
    page.locator('.toastui-editor-md-container [contenteditable="true"]'),
  ).toBeVisible();
  await expect(page.locator("#editor-mode")).toHaveText("所见即所得");
  await page.locator("#editor-mode").click();
  const richText = page.locator(
    '.toastui-editor-ww-container [contenteditable="true"]',
  );
  await expect(richText).toBeVisible();
  await richText.click();
  await page.keyboard.press("Control+End");
  await page.keyboard.press("Enter");
  await page.keyboard.insertText("编辑保存回归验证");
  await page.route("**/api/articles/" + editable.id, async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    await route.fulfill({
      status: 500,
      json: { message: "知识库磁盘只读" },
    });
  });
  await page.locator("#save-markdown").click();
  await expect(page.locator("#markdown-status")).toHaveText(
    "保存失败：知识库磁盘只读",
  );
  await expect(page.locator("#toast")).toHaveText("保存失败：知识库磁盘只读");
  await expect(richText).toContainText("编辑保存回归验证");
  await expect(page.locator("#save-markdown")).toBeEnabled();
  await page.unroute("**/api/articles/" + editable.id);
  const saveResponse = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/articles/" + editable.id) &&
      response.request().method() === "POST",
  );
  await page.locator("#save-markdown").click();
  expect((await saveResponse).status()).toBe(200);
  await expect(page.locator("#article-body")).toContainText("编辑保存回归验证");
  const source = await (
    await adminContext.request.get(url + "/api/articles/" + editable.id)
  ).json();
  expect(source.body).toContain("编辑保存回归验证");
  await page.locator("#account-button").click();
  await page.locator("#manage-users").click();
  await expect(page.locator(".users-dialog")).toBeVisible();
  const name = "ui_" + Date.now().toString(36),
    pw = "TemporaryPassword-" + Date.now();
  let id;
  try {
    await page.locator("#add-user").click();
    const form = page.locator("#user-settings form");
    await form.locator("[name=username]").fill(name);
    await form.locator("[name=password]").fill(pw);
    await expect(form.locator('[data-visible-section="news"]')).toHaveCount(0);
    await expect(
      form.locator('[name="visible"][value="news::*"]'),
    ).toBeChecked();
    await expect(form.locator('[name="visible"][value^="news::"]')).toHaveCount(
      1,
    );
    const notesGroup = form.locator('[data-visible-section="notes"]');
    await expect(notesGroup).toBeChecked();
    await notesGroup.uncheck();
    await expect(form.locator('[name="allVisible"]')).not.toBeChecked();
    expect(
      await form.locator('[name="visible"][value^="notes::"]:checked').count(),
    ).toBe(0);
    await expect(
      form.locator('[name="visible"][value^="interview::"]').first(),
    ).toBeChecked();
    await notesGroup.check();
    await expect(
      form.locator('[name="visible"][value^="notes::"]').first(),
    ).toBeChecked();
    await form
      .locator('[name="visible"][value^="problems::"]')
      .first()
      .uncheck();
    expect(
      await form
        .locator('[data-visible-section="problems"]')
        .evaluate((input) => input.indeterminate),
    ).toBe(true);
    await form.locator('[name="allVisible"]').check();
    await expect(
      form.locator('[data-visible-section="problems"]'),
    ).toBeChecked();
    await form.locator("[name=allVisible]").uncheck();
    await form
      .locator("[name=visible]")
      .evaluateAll((inputs) =>
        inputs.forEach((input) => (input.checked = false)),
      );
    const category = form.locator('[name=visible][value^="notes::"]').first();
    await category.check();
    const key = await category.getAttribute("value");
    await form.locator("[type=submit]").click();
    await expect(page.locator(".user-list")).toContainText(name);
    const info = await (
      await adminContext.request.get(url + "/api/admin/users")
    ).json();
    id = info.users.find((user) => user.username === name).id;
    await page.locator("[data-close]").click();
    const userContext = await browser.newContext(),
      userPage = await userContext.newPage();
    userPage.on("pageerror", (error) =>
      errors.push(error.stack || error.message),
    );
    await login(userPage, name, pw);
    await expect(userPage.locator("#nav a")).toHaveText(["笔记", "我的收藏"]);
    await expect(userPage.locator("#rebuild-index")).toBeHidden();
    await userPage.locator("#account-button").click();
    await expect(userPage.locator("#manage-users")).toHaveCount(0);
    await userPage.locator("#account-button").click();
    const index = await (
      await userContext.request.get(url + "/data/index.json")
    ).json();
    const item = index.items.find((item) => !item.isIndex);
    await userPage.goto(url + "/notes?id=" + item.id);
    await expect(userPage.locator(".article-title")).toBeVisible();
    await expect(userPage.locator("#edit-markdown")).toHaveCount(0);
    await expect(userPage.locator("#delete-document")).toHaveCount(0);
    await userPage.locator("[data-save]").click();
    await expect(userPage.locator("[data-save]")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await userPage.goto(url + "/saved");
    await userPage.route("**/api/links/preview", (route) =>
      route.fulfill({
        json: {
          title: "测试外链",
          description: "私有收藏测试",
          image: "",
          favicon: "",
        },
      }),
    );
    await userPage.locator("#add-external-bookmark").click();
    await userPage
      .locator("[name=url]")
      .fill("https://example.com/private-bookmark");
    await userPage.locator('[name="tags"]').fill("初始标签、初始标签");
    await userPage.locator("[type=submit]").click();
    await expect(userPage.getByText("测试外链", { exact: true })).toBeVisible();
    const tagToggle = userPage.getByRole("button", { name: /^标签分类/ });
    const initialTag = userPage.locator('.sidebar [data-saved-tag="初始标签"]');
    await expect(tagToggle).toHaveAttribute("aria-expanded", "false");
    await expect(initialTag).toBeHidden();
    await tagToggle.click();
    await expect(tagToggle).toHaveAttribute("aria-expanded", "true");
    await expect(initialTag).toBeVisible();
    await tagToggle.click();
    await expect(tagToggle).toHaveAttribute("aria-expanded", "false");
    await expect(initialTag).toBeHidden();
    await userPage.reload();
    await tagToggle.click();
    await userPage.locator('.sidebar [data-saved-tag="初始标签"]').click();
    await expect(userPage.getByText("测试外链", { exact: true })).toBeVisible();
    await expect(userPage.getByText(item.title, { exact: true })).toHaveCount(
      0,
    );
    await userPage.locator("[data-edit-tags]").click();
    await userPage.locator('[name="tags"]').fill("");
    await userPage.getByRole("button", { name: "保存标签" }).click();
    await expect(userPage.locator("dialog")).toHaveCount(0);
    await userPage.locator("#all-bookmarks").click();
    await expect(userPage.locator(".sidebar button.active")).toHaveCount(1);
    await expect(
      userPage.locator(".sidebar .problem-subcategories"),
    ).toHaveCount(2);
    await userPage
      .locator(".saved-entry")
      .filter({ has: userPage.getByText(item.title, { exact: true }) })
      .locator("[data-edit-tags]")
      .click();
    await userPage.locator('[name="tags"]').fill("待读、技术、待读");
    await userPage.getByRole("button", { name: "保存标签" }).click();
    await expect(userPage.locator("dialog")).toHaveCount(0);
    await expect(tagToggle).toHaveAttribute("aria-expanded", "false");
    await tagToggle.click();
    await userPage.locator('.sidebar [data-saved-tag="待读"]').click();
    await expect(userPage.getByText(item.title, { exact: true })).toBeVisible();
    await expect(userPage.getByText("测试外链", { exact: true })).toHaveCount(
      0,
    );
    await userPage.locator("#untagged-bookmarks").click();
    await expect(userPage.getByText("测试外链", { exact: true })).toBeVisible();
    await expect(userPage.getByText(item.title, { exact: true })).toHaveCount(
      0,
    );
    await userPage.locator("[data-edit-tags]").click();
    await userPage.locator('[name="tags"]').fill("待读");
    await userPage.getByRole("button", { name: "保存标签" }).click();
    await expect(userPage.locator("dialog")).toHaveCount(0);
    await userPage.locator('.sidebar [data-saved-tag="待读"]').click();
    const second = await browser.newContext(),
      secondPage = await second.newPage();
    await login(secondPage, name, pw);
    await expect(
      secondPage.getByText("测试外链", { exact: true }),
    ).toBeVisible();
    await expect(
      secondPage.getByText(item.title, { exact: true }),
    ).toBeVisible();
    await secondPage.getByRole("button", { name: /^标签分类/ }).click();
    await expect(
      secondPage.locator('.sidebar [data-saved-tag="待读"]'),
    ).toBeVisible();
    await secondPage.locator('.sidebar [data-saved-tag="待读"]').click();
    await expect(
      secondPage.getByText("测试外链", { exact: true }),
    ).toBeVisible();
    await expect(
      secondPage.getByText(item.title, { exact: true }),
    ).toBeVisible();
    await secondPage
      .locator(".saved-entry")
      .filter({ has: secondPage.getByText(item.title, { exact: true }) })
      .locator("[data-edit-tags]")
      .click();
    await secondPage.locator('[name="tags"]').fill("");
    await secondPage.getByRole("button", { name: "保存标签" }).click();
    await expect(secondPage.locator("dialog")).toHaveCount(0);
    await expect(secondPage.getByText(item.title, { exact: true })).toHaveCount(
      0,
    );
    await page.reload();
    await expect(page.getByText("测试外链", { exact: true })).toHaveCount(0);
    await userPage.goto(url + "/saved");
    await expect(userPage.locator("#add-external-bookmark")).toBeVisible();
    await userPage.locator("#new-document").click();
    await userPage.locator("#document-title").fill("普通用户私有文档");
    await expect(userPage.locator("#document-section")).toBeDisabled();
    await expect(
      userPage.locator(
        '.new-document-dialog .toastui-editor-md-container [contenteditable="true"]',
      ),
    ).toBeVisible();
    await expect(userPage.locator("#document-mode")).toHaveText("所见即所得");
    await userPage.locator("#document-mode").click();
    await userPage
      .locator(
        '.new-document-dialog .toastui-editor-ww-container [contenteditable="true"]',
      )
      .fill("独立存储的个人正文");
    await userPage.locator("#create-document").click();
    await expect(userPage.locator(".article-title")).toHaveText(
      "普通用户私有文档",
    );
    await expect(userPage.locator("#article-body")).toContainText(
      "独立存储的个人正文",
    );
    const privateId = new URL(userPage.url()).searchParams.get("id");
    expect(
      (
        await adminContext.request.get(
          url + "/data/articles/" + privateId + ".json",
        )
      ).status(),
    ).toBe(404);
    await secondPage.goto(url + "/saved?id=" + privateId);
    await expect(secondPage.locator("#article-body")).toContainText(
      "独立存储的个人正文",
    );
    await userPage.locator("#edit-markdown").click();
    await expect(
      userPage.locator('.toastui-editor-md-container [contenteditable="true"]'),
    ).toBeVisible();
    await userPage.locator("#editor-mode").click();
    const privateEditor = userPage.locator(
      '.toastui-editor-ww-container [contenteditable="true"]',
    );
    await expect(privateEditor).toBeVisible();
    await privateEditor.click();
    await userPage.keyboard.press("Control+End");
    await userPage.keyboard.press("Enter");
    await userPage.keyboard.insertText("私有文档修改成功");
    await userPage.locator("#save-markdown").click();
    await expect(userPage.locator("#article-body")).toContainText(
      "私有文档修改成功",
    );
    await userPage.goto(url + "/saved");
    await expect(
      userPage.getByText("普通用户私有文档", { exact: true }),
    ).toBeVisible();
    await userPage.getByText("普通用户私有文档", { exact: true }).click();
    userPage.once("dialog", (dialog) => dialog.accept());
    await userPage.locator("#delete-document").click();
    await expect(userPage).toHaveURL(url + "/saved");
    await expect(
      userPage.getByText("普通用户私有文档", { exact: true }),
    ).toHaveCount(0);
    await userPage.locator("#account-button").click();
    await userPage.locator("#logout").click();
    await expect(userPage.locator(".login-card")).toBeVisible();
    await page.locator("#account-button").click();
    await page.locator("#manage-users").click();
    await page.locator(`[data-user="${id}"]`).click();
    page.once("dialog", (dialog) => dialog.accept());
    await page.locator("#remove-user").click();
    await expect(page.locator(".user-list")).not.toContainText(name);
    id = null;
    const waitForFeaturedWrite = (targetPage) =>
      targetPage.waitForResponse(
        (response) =>
          new URL(response.url()).pathname === "/api/state" &&
          response.request().method() === "POST" &&
          response.request().postDataJSON()?.key === "papersFeatured",
      );
    const paperName = "papers_" + Date.now().toString(36),
      paperPw = "TemporaryPaperPassword-" + Date.now();
    let paperUserId, adminSecondContext, paperUserContext;
    try {
      await page.goto(url + "/papers");
      const adminFeatured = page.locator("#today-papers");
      await expect(adminFeatured).toHaveAttribute("aria-pressed", "true");
      await expect(
        page.locator(".card h2", { hasText: "图表示例" }),
      ).toHaveCount(0);
      const adminOffWrite = waitForFeaturedWrite(page);
      await adminFeatured.click();
      expect((await adminOffWrite).status()).toBe(200);
      await expect(adminFeatured).toHaveAttribute("aria-pressed", "false");
      await expect(
        page.locator(".card h2", { hasText: "图表示例" }),
      ).toHaveCount(1);
      await page.goto(url + "/notes");
      await page.locator("#nav a", { hasText: "最新论文" }).click();
      await expect(adminFeatured).toHaveAttribute("aria-pressed", "false");
      await expect(
        page.locator(".card h2", { hasText: "图表示例" }),
      ).toHaveCount(1);
      await page.reload();
      await expect(adminFeatured).toHaveAttribute("aria-pressed", "false");
      await expect(
        page.locator(".card h2", { hasText: "图表示例" }),
      ).toHaveCount(1);
      await page.goto(url + "/papers?featured=1");
      await expect(adminFeatured).toHaveAttribute("aria-pressed", "true");
      await expect(
        page.locator(".card h2", { hasText: "图表示例" }),
      ).toHaveCount(0);
      await page.goto(url + "/papers");
      await expect(adminFeatured).toHaveAttribute("aria-pressed", "false");
      await expect(
        page.locator(".card h2", { hasText: "图表示例" }),
      ).toHaveCount(1);
      adminSecondContext = await browser.newContext();
      const adminSecondPage = await adminSecondContext.newPage();
      adminSecondPage.on("pageerror", (error) =>
        errors.push(error.stack || error.message),
      );
      await login(adminSecondPage, "admin", password);
      await adminSecondPage.goto(url + "/papers");
      await expect(adminSecondPage.locator("#today-papers")).toHaveAttribute(
        "aria-pressed",
        "false",
      );
      await expect(
        adminSecondPage.locator(".card h2", { hasText: "图表示例" }),
      ).toHaveCount(1);
      const createPaperUser = await adminContext.request.post(
        url + "/api/admin/users",
        {
          data: {
            action: "create",
            username: paperName,
            password: paperPw,
            permissions: { visible: ["papers::智能体 Agent"] },
          },
        },
      );
      expect(createPaperUser.status()).toBe(200);
      const paperUsers = await (
        await adminContext.request.get(url + "/api/admin/users")
      ).json();
      paperUserId = paperUsers.users.find(
        (user) => user.username === paperName,
      ).id;
      paperUserContext = await browser.newContext();
      const paperUserPage = await paperUserContext.newPage();
      paperUserPage.on("pageerror", (error) =>
        errors.push(error.stack || error.message),
      );
      await login(paperUserPage, paperName, paperPw);
      await paperUserPage.goto(url + "/");
      await expect(paperUserPage).toHaveURL(url + "/");
      await expect(paperUserPage.locator(".home-page")).toBeVisible();
      await expect(paperUserPage.locator(".home-tagline")).toHaveText(
        "个人简介回归标语",
      );
      await expect(paperUserPage.locator("#edit-home-profile")).toHaveCount(0);
      await expect(paperUserPage.locator("#nav a")).toHaveText([
        "最新论文",
        "我的收藏",
      ]);
      await paperUserPage.goto(url + "/interview");
      await expect(paperUserPage).toHaveURL(new RegExp("/papers$"));
      await paperUserPage.locator(".brand-home").click();
      await expect(paperUserPage).toHaveURL(url + "/");
      await expect(paperUserPage.locator(".home-page")).toBeVisible();
      await paperUserPage.locator("#nav a", { hasText: "最新论文" }).click();
      await expect(paperUserPage).toHaveURL(new RegExp("/papers$"));
      const paperFeatured = paperUserPage.locator("#today-papers");
      await expect(paperFeatured).toHaveAttribute("aria-pressed", "true");
      await expect(
        paperUserPage.locator(".card h2", { hasText: "图表示例" }),
      ).toHaveCount(0);
      const userOffWrite = waitForFeaturedWrite(paperUserPage);
      await paperFeatured.click();
      expect((await userOffWrite).status()).toBe(200);
      await expect(paperFeatured).toHaveAttribute("aria-pressed", "false");
      await paperUserPage.reload();
      await expect(paperFeatured).toHaveAttribute("aria-pressed", "false");
      const userOnWrite = waitForFeaturedWrite(paperUserPage);
      await paperFeatured.click();
      expect((await userOnWrite).status()).toBe(200);
      await expect(paperFeatured).toHaveAttribute("aria-pressed", "true");
      await paperUserPage.reload();
      await expect(paperFeatured).toHaveAttribute("aria-pressed", "true");
      await page.reload();
      await expect(adminFeatured).toHaveAttribute("aria-pressed", "false");
    } finally {
      if (paperUserContext) await paperUserContext.close();
      if (adminSecondContext) await adminSecondContext.close();
      if (paperUserId)
        await adminContext.request.post(url + "/api/admin/users", {
          data: { action: "delete", id: paperUserId },
        });
    }
    if (errors.length) throw Error(errors.join("\n"));
    let touristId = null;
    let guestContext = null;
    try {
      const noteItem = editableIndex.items.find(
        (item) => item.section === "notes" && !item.isIndex,
      );
      const noteCategoryKey = `${noteItem.section}::${noteItem.category}`;
      const createTourist = await adminContext.request.post(
        url + "/api/admin/users",
        {
          data: {
            action: "create",
            username: "Tourist",
            password: "TemporaryTouristPassword-" + Date.now(),
            permissions: {
              visible: [noteCategoryKey, "papers::智能体 Agent"],
              edit: false,
              create: false,
              delete: false,
            },
          },
        },
      );
      expect(createTourist.status()).toBe(200);
      const usersPayload = await (
        await adminContext.request.get(url + "/api/admin/users")
      ).json();
      touristId = usersPayload.users.find(
        (user) => user.username === "Tourist",
      ).id;

      guestContext = await browser.newContext();
      const guestPage = await guestContext.newPage();
      const guestErrors = [];
      const guestStartupApis = [];
      guestPage.on("pageerror", (error) =>
        guestErrors.push(error.stack || error.message),
      );
      guestPage.on("request", (request) => {
        const pathname = new URL(request.url()).pathname;
        if (["/api/config", "/api/auth/me", "/api/state"].includes(pathname)) {
          guestStartupApis.push(pathname);
        }
      });

      await guestPage.goto(url + "/");
      await expect(guestPage.locator(".home-page")).toBeVisible();
      await expect(guestPage.locator(".login-card")).toHaveCount(0);
      expect(guestStartupApis).toEqual([]);
      await expect(guestPage.locator("#login-button")).toBeVisible();
      await expect(guestPage.locator("#login-button")).toContainText("登录");
      await expect(guestPage.locator("#account-button")).toHaveCount(0);
      await expect(guestPage.locator("#edit-home-profile")).toHaveCount(0);
      await expect(guestPage.locator("#nav a")).toHaveText([
        "笔记",
        "最新论文",
      ]);

      await guestPage.setViewportSize({ width: 390, height: 844 });
      await expect(guestPage.locator("#login-button")).toBeVisible();
      expect(
        await guestPage.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
      ).toBe(true);
      await guestPage.setViewportSize({ width: 1280, height: 800 });

      await guestPage.goto(url + "/notes");
      await expect(guestPage.locator("[data-save]")).toHaveCount(0);

      await guestPage.goto(url + "/notes?id=" + noteItem.id);
      await expect(guestPage.locator(".article-title")).toBeVisible();
      await expect(guestPage.locator("[data-save]")).toHaveCount(0);
      await expect(guestPage.locator("#edit-markdown")).toHaveCount(0);
      await expect(guestPage.locator("#delete-document")).toHaveCount(0);

      await guestPage.goto(url + "/saved");
      await expect(guestPage.locator(".login-card")).toBeVisible();
      await expect(guestPage.locator(".login-guest-back")).toBeVisible();
      await guestPage.locator(".login-guest-back").click();
      await expect(guestPage).toHaveURL(url + "/");
      await expect(guestPage.locator(".home-page")).toBeVisible();
      await expect(guestPage.locator("#login-button")).toBeVisible();

      await guestPage.goto(url + "/interview");
      await expect(guestPage).toHaveURL(new RegExp("/notes$"));

      await guestPage.goto(url + "/papers");
      await guestPage.locator("#today-papers").click();
      await expect(
        guestPage.locator(".card h2", { hasText: "图表示例" }),
      ).toHaveCount(1);
      await expect(
        guestPage.locator(".card h2", { hasText: "视觉示例" }),
      ).toHaveCount(0);
      await guestPage.locator(".card h2", { hasText: "图表示例" }).click();
      const guestPaperImg = guestPage.locator("#article-body img");
      await expect(guestPaperImg).toBeVisible();
      await expect
        .poll(() =>
          guestPaperImg.evaluate((img) => img.complete && img.naturalWidth > 0),
        )
        .toBe(true);

      await guestPage.locator("#login-button").click();
      await expect(guestPage).toHaveURL(new RegExp("/login$"));
      await expect(guestPage.locator(".login-card")).toBeVisible();
      await expect(guestPage.locator(".login-guest-back")).toBeVisible();
      await guestPage.locator(".login-guest-back").click();
      await expect(guestPage).toHaveURL(url + "/");
      await expect(guestPage.locator(".home-page")).toBeVisible();
      await expect(guestPage.locator("#login-button")).toBeVisible();

      await guestPage.locator("#login-button").click();
      await expect(guestPage.locator(".login-card")).toBeVisible();
      await guestPage.locator("[name=username]").fill("admin");
      await guestPage.locator("[name=password]").fill(password);
      await guestPage.locator(".login-card button").click();
      await expect(guestPage).toHaveURL(url + "/");
      await expect(guestPage.locator("#account-button")).toBeVisible();
      await expect(guestPage.locator("#edit-home-profile")).toBeVisible();
      await expect(guestPage.locator("#login-button")).toHaveCount(0);

      await guestPage.locator("#account-button").click();
      await guestPage.locator("#logout").click();
      await expect(guestPage).toHaveURL(url + "/");
      await expect(guestPage.locator(".home-page")).toBeVisible();
      await expect(guestPage.locator("#login-button")).toBeVisible();
      await expect(guestPage.locator("#account-button")).toHaveCount(0);

      expect(guestErrors).toEqual([]);
    } finally {
      if (guestContext) await guestContext.close();
      if (touristId)
        await adminContext.request.post(url + "/api/admin/users", {
          data: { action: "delete", id: touristId },
        });
    }
    console.log(
      "PASS: login UI, gear submenu, add/delete users, restricted navigation/actions, local and external bookmarks across browsers, private favorites, logout, and Tourist guest browsing/login flow",
    );
  } finally {
    if (id)
      await adminContext.request.post(url + "/api/admin/users", {
        data: { action: "delete", id },
      });
    await browser.close();
  }
})();
