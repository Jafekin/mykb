import "./style.css";
import "./home.css";
import { actionIcon, articleAction } from "./article-action.js";
import {
  categoryTag,
  categoryDot,
  tagClass,
  registerTagColors,
} from "./category-tag.js";
import { paperHeader } from "./paper-header.js";
import { paperCategoryDot, paperCategoryBadge } from "./paper-category.js";
import { isRecentPaper } from "./paper-selection.js";
import {
  collectNewsFacets,
  newsHeader,
  newsSidebarFacetButton,
  renderNewsFacetGroup,
  renderNewsTree,
} from "./news-tree.js";
import { sortBookmarks } from "./bookmark-order.js";
import { sortEntries, sortOptions } from "./list-order.js";
import {
  documentCategory,
  problemCollections,
  problemGroup,
  problemSubcategory,
} from "./problem-categories.js";
import "./code-highlight.css";
import "./draft-highlight.css";
import {
  getLoadedMarkdownRenderer,
  loadMarkdownRenderer,
} from "./markdown-loader.js";
import {
  mountRichEditor,
  destroyRichEditor,
  hasUnsavedRichChanges,
} from "./rich-editor.js";
import { openNewDocument } from "./new-document.js";
import {
  openExternalBookmarkForm,
  safeLink,
  safeImage,
} from "./external-bookmarks.js";
import "./saved-links.css";
import {
  requireSession,
  mountAccountMenu,
  mountLoginButton,
  api,
} from "./account-ui.js";
import { mountPageScroll } from "./page-scroll.js";
import { mountHome } from "./home.js";
import {
  readCachedSummary,
  writeCachedSummary,
  readCachedLearningBundle,
  writeCachedLearningBundle,
} from "./index-cache.js";
const syncScrollIndicators = mountPageScroll();
let cleanupTocSpy = null;
let cleanupHome = null;
document.querySelector("#back-to-top").addEventListener("click", () => {
  const behavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ? "instant"
    : "smooth";
  window.scrollTo({ top: 0, behavior });
  for (const pane of document.querySelectorAll(
    ".layout > main, .layout > .sidebar",
  ))
    pane.scrollTo({ top: 0, behavior });
});
let bootstrap = null;
const bootstrapNode = document.querySelector("#mykb-bootstrap");
if (bootstrapNode) {
  try {
    bootstrap = JSON.parse(bootstrapNode.textContent);
  } catch {}
  bootstrapNode.remove();
}
const brandThemeButton = document.querySelector("#brand-theme");
let configuredLogo = "/logo.svg?v=hand-4";
function applyAccentTheme(theme) {
  const yellow = theme === "yellow";
  document.body.classList.toggle("yellow-theme", yellow);
  const label = yellow ? "切换到纯粹黑白主题" : "切换到朱印暖纸主题";
  brandThemeButton.setAttribute("aria-label", label);
  brandThemeButton.title = label;
  const logo = yellow ? "/assets/logo-warm.svg?v=hand-4" : configuredLogo;
  brandThemeButton.querySelector("img").src = logo;
  const svgIcon = document.querySelector(
    'link[rel="icon"][type="image/svg+xml"]',
  );
  if (svgIcon) svgIcon.href = yellow ? logo : "/favicon.svg?v=hand-4";
}
const { siteName, siteLogo } = bootstrap?.siteName
  ? bootstrap
  : await api("/api/config");
const brand = document.querySelector(".brand");
brand.querySelector(".brand-home").textContent = siteName.replace(
  /(\w)[‘'](\w)/g,
  "$1’$2",
);
brand.querySelector("img").alt = siteName;
// Migrate the previous local logo while a running server still has old config.
configuredLogo =
  siteLogo === "/jkb-logo-v2.png" || siteLogo.startsWith("/logo.svg")
    ? "/logo.svg?v=hand-4"
    : siteLogo;
applyAccentTheme(
  document.body.classList.contains("yellow-theme") ? "yellow" : "blue",
);
document.title = siteName;
const $ = (s, p = document) => p.querySelector(s);
function updateThemeButton() {
  const dark = document.body.classList.contains("dark");
  const button = $("#theme");
  button.innerHTML = dark
    ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z"/></svg>'
    : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41m11.32-11.32 1.41-1.41"/></svg>';
  const label = dark ? "切换到浅色模式" : "切换到深色模式";
  button.setAttribute("aria-label", label);
  button.title = label;
}
try {
  if (JSON.parse(localStorage.getItem("llmforge.local.dark")))
    document.body.classList.add("dark");
} catch {}
updateThemeButton();
$("#theme").onclick = (event) => {
  const flip = () => {
    document.body.classList.toggle("dark");
    try {
      localStorage.setItem(
        "llmforge.local.dark",
        JSON.stringify(document.body.classList.contains("dark")),
      );
    } catch {}
    updateThemeButton();
  };
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!document.startViewTransition || reduced) {
    flip();
    return;
  }
  const rect = $("#theme").getBoundingClientRect();
  const x = event.clientX || rect.left + rect.width / 2;
  const y = event.clientY || rect.top + rect.height / 2;
  const endRadius = Math.hypot(
    Math.max(x, window.innerWidth - x),
    Math.max(y, window.innerHeight - y),
  );
  const transition = document.startViewTransition(flip);
  transition.ready
    .then(() => {
      document.documentElement.animate(
        {
          clipPath: [
            `circle(0px at ${x}px ${y}px)`,
            `circle(${endRadius}px at ${x}px ${y}px)`,
          ],
        },
        {
          duration: 360,
          easing: "cubic-bezier(0.2, 0.7, 0.2, 1)",
          pseudoElement: "::view-transition-new(root)",
        },
      );
    })
    .catch(() => {});
};
const session = await requireSession(siteName, bootstrap);
const { user: currentUser, state: accountState } = session;
const isGuest = Boolean(currentUser.guest);
const cacheUserId = isGuest ? "guest" : currentUser.id;
const GUEST_STATE_PREFIX = "mykb.guest.";
if (isGuest) {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const storageKey = localStorage.key(i);
      if (!storageKey || !storageKey.startsWith(GUEST_STATE_PREFIX)) continue;
      const stateKey = storageKey.slice(GUEST_STATE_PREFIX.length);
      if (["saved", "savedTags", "externalBookmarks"].includes(stateKey))
        continue;
      accountState[stateKey] = JSON.parse(localStorage.getItem(storageKey));
    }
  } catch {}
}
let pendingLoginTransition = Boolean(session.justLoggedIn);
let homeProfile = session.profile || null;
let bootstrapVisibleSections = Array.isArray(session.visibleSections)
  ? session.visibleSections
  : null;
let sectionCounts = session.sectionCounts || null;
let indexVersion = session.indexVersion || null;
const can = (action) =>
  !isGuest && (currentUser.admin || currentUser.permissions[action] === true);
const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
function modifiedTime(item) {
  const date = new Date(item.modifiedAt);
  if (Number.isNaN(date.getTime())) return "";
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("zh-CN", {
      timeZone: "Asia/Shanghai",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(date)
      .map((x) => [x.type, x.value]),
  );
  return `<time class="modified-time" datetime="${esc(item.modifiedAt)}" title="北京时间">修改于 ${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}</time>`;
}
const labels = {
  notes: "笔记",
  papers: "最新论文",
  news: "新闻",
  learning: "学习路径",
  interview: "面试题",
  problems: "手撕题",
  saved: "我的收藏",
};
const english = {
  notes: "Personal Notes",
  papers: "Research Library",
  news: "News Timeline",
  learning: "Learning Paths",
  interview: "Interview Collection",
  problems: "Learn by Coding",
  saved: "Your Collection",
};
let pendingWrites = Promise.resolve(),
  writeFailure = null;
applyAccentTheme(accountState.accentTheme);
brandThemeButton.onclick = () => {
  const theme = document.body.classList.contains("yellow-theme")
    ? "blue"
    : "yellow";
  applyAccentTheme(theme);
  brandThemeButton.classList.remove("seal-press");
  void brandThemeButton.offsetWidth;
  brandThemeButton.classList.add("seal-press");
  queueWrite("accentTheme", theme).catch(() => {});
};
const draftTimers = new Map();
function getStore(key, fallback) {
  if (key !== "dark") return accountState[key] ?? fallback;
  try {
    return (
      JSON.parse(localStorage.getItem("llmforge.local." + key)) ?? fallback
    );
  } catch {
    return fallback;
  }
}
function queueWrite(key, value) {
  const snapshot = JSON.parse(JSON.stringify(value));
  accountState[key] = snapshot;
  if (isGuest) {
    try {
      localStorage.setItem(GUEST_STATE_PREFIX + key, JSON.stringify(snapshot));
    } catch {}
    writeFailure = null;
    return Promise.resolve({ ok: true });
  }
  const request = pendingWrites
    .catch(() => {})
    .then(() => api("/api/state", { key, value: snapshot }));
  pendingWrites = request;
  request.then(
    () => {
      writeFailure = null;
    },
    () => {},
  );
  request.catch((error) => {
    writeFailure = error;
    toast("个人数据未保存：" + error.message);
  });
  return request;
}
function setStore(key, value) {
  if (key === "dark") {
    try {
      localStorage.setItem("llmforge.local.dark", JSON.stringify(value));
      return true;
    } catch {
      return false;
    }
  }
  if (key.startsWith("draft.")) {
    accountState[key] = value;
    clearTimeout(draftTimers.get(key));
    draftTimers.set(
      key,
      setTimeout(() => {
        draftTimers.delete(key);
        queueWrite(key, value);
      }, 450),
    );
  } else queueWrite(key, value);
  return true;
}
async function flushPersonal() {
  for (const [key, timer] of draftTimers) {
    clearTimeout(timer);
    queueWrite(key, accountState[key]);
  }
  draftTimers.clear();
  await pendingWrites;
  if (writeFailure) throw writeFailure;
}
window.addEventListener("beforeunload", () => {
  if (isGuest) {
    for (const [key, timer] of draftTimers) {
      clearTimeout(timer);
      try {
        localStorage.setItem(
          GUEST_STATE_PREFIX + key,
          JSON.stringify(accountState[key]),
        );
      } catch {}
    }
    draftTimers.clear();
    return;
  }
  for (const [key, timer] of draftTimers) {
    clearTimeout(timer);
    fetch("/api/state", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ key, value: accountState[key] }),
      keepalive: true,
    }).catch(() => {});
  }
  draftTimers.clear();
});
let progress = getStore("progress", {}),
  saved = getStore("saved", {}),
  externalBookmarks = getStore("externalBookmarks", []),
  savedTags = getStore("savedTags", {}),
  index = null,
  byId = {};
let fullIndexReady = false,
  fullIndexPromise = null,
  cacheLookupPromise = null,
  idleWarmupScheduled = false;
const partialIndexPromises = new Map();
const loadedPartialScopes = new Set();
const ARTICLE_CACHE_MAX = 80;
const RENDERED_ARTICLE_CACHE_MAX = 48;
const articleCache = new Map();
const articlePromises = new Map();
const renderedArticleCache = new Map();
let learningBundleLoadedVersion = null;
let learningBundlePromise = null;
let articleLoadingTimer = null;

function clearArticleLoadingTimer() {
  if (articleLoadingTimer !== null) {
    clearTimeout(articleLoadingTimer);
    articleLoadingTimer = null;
  }
}

function getCachedArticle(id) {
  if (!articleCache.has(id)) return null;
  const data = articleCache.get(id);
  articleCache.delete(id);
  articleCache.set(id, data);
  return data;
}

function setCachedArticle(id, data) {
  if (!id || !data) return;
  if (articleCache.has(id)) articleCache.delete(id);
  articleCache.set(id, data);
  while (articleCache.size > ARTICLE_CACHE_MAX) {
    const oldest = articleCache.keys().next().value;
    articleCache.delete(oldest);
  }
}

function getCachedRenderedHtml(id, body, section, isIndex) {
  const entry = renderedArticleCache.get(id);
  if (
    entry &&
    entry.body === body &&
    entry.section === section &&
    entry.isIndex === isIndex
  ) {
    renderedArticleCache.delete(id);
    renderedArticleCache.set(id, entry);
    return entry.rendered;
  }
  return null;
}

function setCachedRenderedHtml(id, body, section, isIndex, rendered) {
  if (!id) return;
  if (renderedArticleCache.has(id)) renderedArticleCache.delete(id);
  renderedArticleCache.set(id, { body, section, isIndex, rendered });
  while (renderedArticleCache.size > RENDERED_ARTICLE_CACHE_MAX) {
    const oldest = renderedArticleCache.keys().next().value;
    renderedArticleCache.delete(oldest);
  }
}

function clearArticleCaches() {
  articleCache.clear();
  articlePromises.clear();
  renderedArticleCache.clear();
  learningBundleLoadedVersion = null;
  learningBundlePromise = null;
}

async function fetchArticleData(id, { includeMeta = false } = {}) {
  if (!includeMeta) {
    const cached = getCachedArticle(id);
    if (cached) return cached;
  }
  const key = includeMeta ? `${id}:meta` : id;
  if (articlePromises.has(key)) return articlePromises.get(key);
  const url = `/data/articles/${encodeURIComponent(id)}.json${includeMeta ? "?meta=1" : ""}`;
  const pending = fetch(url)
    .then(async (response) => {
      if (!response.ok) throw Error("内容文件未找到");
      const data = await response.json();
      setCachedArticle(id, data);
      return data;
    })
    .finally(() => {
      articlePromises.delete(key);
    });
  articlePromises.set(key, pending);
  return pending;
}

function prefetchArticle(id) {
  if (!id) return;
  loadMarkdownRenderer().catch(() => {});
  if (articleCache.has(id) || articlePromises.has(id)) return;
  fetchArticleData(id).catch(() => {});
}

async function prefetchLearningArticles() {
  if (!sectionVisible("learning")) return;
  const expectedVersion = indexVersion || "loaded";
  if (learningBundleLoadedVersion === expectedVersion) return;
  if (learningBundlePromise) return learningBundlePromise;
  learningBundlePromise = (async () => {
    if (indexVersion) {
      const cached = await readCachedLearningBundle(cacheUserId, indexVersion);
      if (cached && typeof cached === "object") {
        for (const [id, data] of Object.entries(cached)) {
          setCachedArticle(id, data);
        }
        learningBundleLoadedVersion = indexVersion;
        return;
      }
    }
    const response = await fetch("/data/articles-bundle?section=learning");
    if (!response.ok) return;
    const payload = await response.json();
    const articles = payload?.articles;
    if (articles && typeof articles === "object") {
      for (const [id, data] of Object.entries(articles)) {
        setCachedArticle(id, data);
      }
      const version = payload.version || indexVersion || "loaded";
      learningBundleLoadedVersion = version;
      if (payload.version || indexVersion) {
        writeCachedLearningBundle(
          cacheUserId,
          payload.version || indexVersion,
          articles,
        ).catch(() => {});
      }
    }
  })()
    .catch(() => {})
    .finally(() => {
      learningBundlePromise = null;
    });
  return learningBundlePromise;
}

function warmLearningSection() {
  if (!sectionVisible("learning")) return;
  loadMarkdownRenderer().catch(() => {});
  if (!fullIndexReady && !loadedPartialScopes.has("learning")) {
    ensureSectionIndex("learning").catch(() => {});
  }
  prefetchLearningArticles().catch(() => {});
}

function hydrateSummaryPayload(data) {
  const paths = { ...(data.paths || {}) };
  for (const item of data.items || []) {
    if (item.path && !paths[item.path]) paths[item.path] = item.id;
  }
  data.paths = paths;
  return data;
}

function syncTagColorsFromItems(items) {
  registerTagColors([
    ...items.map((item) => documentCategory(item).key),
    ...items.map((item) => `${item.section}/${item.category}`),
    ...items.flatMap((item) =>
      (item.companies || []).map((name) => `news/company/${name}`),
    ),
    ...items.flatMap((item) =>
      (item.tags || []).map((name) => `news/tag/${name}`),
    ),
    "problems/group:traditional",
    "problems/group:other",
    ...Object.values(labels),
    ...Object.values(savedTags).flat(),
    "传统算法",
    "知识点合集",
    "网络文章",
  ]);
}

function applyFullIndex(data) {
  hydrateSummaryPayload(data);
  index = data;
  byId = Object.fromEntries(data.items.map((item) => [item.id, item]));
  fullIndexReady = true;
  if (data.version) indexVersion = data.version;
  if (Array.isArray(data.sections)) {
    sectionCounts = Object.fromEntries(
      data.sections.map((section) => [section.id, section.count]),
    );
  }
  syncTagColorsFromItems(data.items);
  resolveDeferredArticleLinks();
}

function mergePartialIndex(data, scopeKey) {
  hydrateSummaryPayload(data);
  loadedPartialScopes.add(scopeKey);
  if (fullIndexReady) return;
  if (!index) {
    index = {
      generatedAt: data.generatedAt,
      sources: data.sources || [],
      items: [...data.items],
      paths: { ...data.paths },
      sections: data.sections || [],
      partial: true,
    };
  } else {
    const mergedById = new Map(index.items.map((item) => [item.id, item]));
    for (const item of data.items) mergedById.set(item.id, item);
    index.items = [...mergedById.values()];
    Object.assign(index.paths, data.paths);
    if (data.sections?.length) index.sections = data.sections;
    index.generatedAt = data.generatedAt;
  }
  for (const item of data.items) byId[item.id] = item;
  syncTagColorsFromItems(index.items);
}

async function tryLoadCachedSummary() {
  if (fullIndexReady) return true;
  if (!indexVersion) return false;
  cacheLookupPromise ??= readCachedSummary(cacheUserId, indexVersion)
    .then((cached) => {
      if (cached && !fullIndexReady) {
        applyFullIndex(cached);
        return true;
      }
      return fullIndexReady;
    })
    .catch(() => false);
  return cacheLookupPromise;
}

function scheduleIdleRendererWarmup() {
  if (idleWarmupScheduled) return;
  idleWarmupScheduled = true;
  const run = () => {
    loadMarkdownRenderer().catch(() => {});
    if (sectionVisible("learning")) {
      prefetchLearningArticles().catch(() => {});
    }
  };
  if (typeof requestIdleCallback === "function") {
    requestIdleCallback(run, { timeout: 1200 });
  } else {
    setTimeout(run, 250);
  }
}

async function ensureFullSummaryIndex() {
  if (fullIndexReady) return index;
  if (await tryLoadCachedSummary()) {
    scheduleIdleRendererWarmup();
    return index;
  }
  if (!fullIndexPromise) {
    fullIndexPromise = (async () => {
      const response = await fetch("/data/index.json?view=summary");
      if (!response.ok) throw Error("索引加载失败");
      const data = await response.json();
      applyFullIndex(data);
      writeCachedSummary(cacheUserId, data.version || indexVersion, data).catch(
        () => {},
      );
      scheduleIdleRendererWarmup();
      return index;
    })().catch((error) => {
      fullIndexPromise = null;
      throw error;
    });
  }
  return fullIndexPromise;
}

function startBackgroundWarmup() {
  ensureFullSummaryIndex().catch(() => {});
}

async function ensureSectionIndex(section, { featured = false } = {}) {
  if (fullIndexReady) return index;
  if (await tryLoadCachedSummary()) {
    scheduleIdleRendererWarmup();
    return index;
  }
  const scopeKey =
    section === "papers" && featured ? "papers:featured" : section;
  if (
    loadedPartialScopes.has(scopeKey) ||
    (scopeKey === "papers:featured" && loadedPartialScopes.has("papers"))
  ) {
    return index;
  }
  if (!partialIndexPromises.has(scopeKey)) {
    const query =
      section === "papers" && featured
        ? `/data/index.json?view=summary&section=papers&featured=1`
        : `/data/index.json?view=summary&section=${encodeURIComponent(section)}`;
    const pending = (async () => {
      const response = await fetch(query);
      if (!response.ok) throw Error("索引加载失败");
      const data = await response.json();
      mergePartialIndex(data, scopeKey);
      return index;
    })().finally(() => {
      partialIndexPromises.delete(scopeKey);
    });
    partialIndexPromises.set(scopeKey, pending);
  }
  await partialIndexPromises.get(scopeKey);
  startBackgroundWarmup();
  return index;
}

async function refreshFullIndex() {
  clearArticleCaches();
  const response = await fetch("/data/index.json?view=summary", {
    cache: "no-cache",
  });
  if (!response.ok) throw Error("索引加载失败，请刷新网页");
  const data = await response.json();
  applyFullIndex(data);
  searchText = undefined;
  searchVersion = undefined;
  fullIndexPromise = Promise.resolve(index);
  writeCachedSummary(cacheUserId, data.version || indexVersion, data).catch(
    () => {},
  );
  return index;
}

function resolveDeferredArticleLinks() {
  const article = document.querySelector("#article-body");
  if (!article || !index?.paths) return;
  article.querySelectorAll("a[data-kb-rel-path]").forEach((a) => {
    const relPath = a.dataset.kbRelPath;
    const id =
      index.paths[relPath] ||
      index.paths[relPath.replace(/\/$/, "") + "/目录.md"];
    if (id && byId[id]) {
      a.href = href(byId[id]);
      a.removeAttribute("title");
      a.classList.remove("unavailable");
      delete a.dataset.kbRelPath;
    } else if (fullIndexReady) {
      a.title = "归档中未包含此链接目标";
      a.classList.add("unavailable");
      delete a.dataset.kbRelPath;
    }
  });
}

let searchText, searchVersion, searchLoading;
async function ensureSearchIndex() {
  await ensureFullSummaryIndex();
  const version = index.generatedAt;
  if (searchVersion === version && searchText) return;
  if (!searchLoading) {
    searchLoading = (async () => {
      const response = await fetch("/data/index.json");
      if (!response.ok) throw Error("全文搜索暂时无法加载，请重试");
      const full = await response.json();
      searchText = Object.fromEntries(
        full.items.map((item) => [item.id, item.search]),
      );
      searchVersion = version;
    })().finally(() => {
      searchLoading = null;
    });
  }
  await searchLoading;
}
let toastTimer;
function toast(s) {
  const el = $("#toast");
  el.textContent = s;
  el.classList.toggle("is-error", /失败|错误|无法|未保存/.test(String(s)));
  el.style.display = "block";
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.style.display = "none"), 2200);
}
const refreshIcon =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/></svg>';
const rebuildButton = document.createElement("button");
rebuildButton.id = "rebuild-index";
rebuildButton.className = "icon-button rebuild-button";
rebuildButton.innerHTML = refreshIcon;
rebuildButton.setAttribute("aria-label", "重建索引");
rebuildButton.title = "重建索引：重新扫描知识库源文件，更新列表与搜索";
const headerActions = document.createElement("div");
headerActions.className = "header-actions";
headerActions.append(rebuildButton, $("#theme"));
$(".header-inner").append(headerActions);
rebuildButton.hidden = !currentUser.admin;
if (isGuest) {
  mountLoginButton(headerActions);
} else {
  mountAccountMenu(
    currentUser,
    headerActions,
    flushPersonal,
    session.guestEnabled,
  );
}
rebuildButton.onclick = async () => {
  rebuildButton.disabled = true;
  rebuildButton.setAttribute("aria-busy", "true");
  try {
    const response = await fetch("/api/index/rebuild", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      }),
      result = await response.json();
    if (!response.ok) throw Error(result.message || "重建失败");
    await refreshFullIndex();
    if (!hasUnsavedRichChanges()) await render();
    toast(
      `索引已重建 · ${result.sections.reduce((sum, section) => sum + section.count, 0)} 篇内容${hasUnsavedRichChanges() ? "，未保存编辑已保留" : ""}`,
    );
  } catch (error) {
    toast(error.message || "重建失败");
  } finally {
    rebuildButton.disabled = false;
    rebuildButton.removeAttribute("aria-busy");
  }
};
function defaultPapersFeatured() {
  return typeof accountState.papersFeatured === "boolean"
    ? accountState.papersFeatured
    : true;
}
function route() {
  const p = new URL(location.href);
  const slug = p.pathname.slice(1);
  const section =
    p.pathname === "/" ||
    p.pathname === "/index.html" ||
    p.pathname === "/login"
      ? "home"
      : Object.hasOwn(labels, slug)
        ? slug
        : "home";
  const featuredParam = p.searchParams.get("featured");
  return {
    section,
    id: p.searchParams.get("id"),
    q: p.searchParams.get("q") || "",
    category: p.searchParams.get("category") || "",
    company: p.searchParams.get("company") || "",
    tag: p.searchParams.get("tag") || "",
    untagged: p.searchParams.get("untagged") === "1",
    scope: p.searchParams.get("scope") || "current",
    sort: p.searchParams.get("sort") || "",
    difficulty: p.searchParams.get("difficulty") || "",
    done: p.searchParams.get("done") === "1",
    featured:
      section === "papers" &&
      (featuredParam === "0"
        ? false
        : featuredParam === "1"
          ? true
          : defaultPapersFeatured()),
    page: Math.max(1, Number(p.searchParams.get("page")) || 1),
  };
}
function href(item) {
  return `/${item.section}?id=${item.id}`;
}
function go(url, replace = false) {
  history[replace ? "replaceState" : "pushState"]({}, "", url);
  render();
  window.scrollTo(0, 0);
}
function listingUrl(s) {
  const p = new URLSearchParams();
  for (const k of [
    "q",
    "category",
    "company",
    "difficulty",
    "group",
    "tag",
    "sort",
  ])
    if (s[k]) p.set(k, s[k]);
  if (s.scope === "all") p.set("scope", "all");
  if (s.done) p.set("done", "1");
  if (s.section === "papers" && s.featured !== defaultPapersFeatured())
    p.set("featured", s.featured ? "1" : "0");
  if (s.untagged) p.set("untagged", "1");
  if (s.page > 1) p.set("page", s.page);
  return "/" + s.section + (p.size ? "?" + p : "");
}
function update(patch) {
  go(
    listingUrl({
      ...route(),
      group: new URL(location.href).searchParams.get("group") || "",
      page: 1,
      ...patch,
    }),
  );
}
function download(name, body, type = "text/plain") {
  const url = URL.createObjectURL(new Blob([body], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 500);
}
async function toggleSaved(id) {
  if (isGuest) {
    toast("请先登录后使用收藏功能");
    return;
  }
  const next = { ...saved };
  next[id] ? delete next[id] : (next[id] = new Date().toISOString());
  try {
    await queueWrite("saved", next);
    saved = next;
    document.querySelectorAll(`[data-save="${id}"]`).forEach((b) => {
      b.classList.toggle("saved", !!saved[id]);
      b.classList.toggle("selected", !!saved[id]);
      b.setAttribute("aria-pressed", !!saved[id]);
      b.innerHTML = b.classList.contains("card-save")
        ? actionIcon("save")
        : articleAction("save", saved[id] ? "已收藏" : "收藏");
      b.classList.remove("stamp");
      void b.offsetWidth;
      b.classList.add("stamp");
    });
    toast(saved[id] ? "已加入收藏" : "已取消收藏");
    if (route().section === "saved" && !route().id) render();
  } catch {}
}
function resolveArticleImageSrc(item, src) {
  if (!src || /^(?:[a-z][a-z\d+.-]*:|\/)/i.test(src)) return null;
  if (item.personal || !item.path) return null;
  const base =
    "https://local.invalid/" +
    item.path.split("/").map(encodeURIComponent).join("/");
  if (item.section === "notes") {
    let rel;
    if (src.startsWith("assets/")) rel = src;
    else {
      try {
        rel = decodeURIComponent(new URL(src, base).pathname.slice(1)).replace(
          /^notes\//,
          "",
        );
      } catch {
        rel = src;
      }
    }
    return "/note-files/" + rel.split("/").map(encodeURIComponent).join("/");
  }
  try {
    const rel = decodeURIComponent(new URL(src, base).pathname.slice(1));
    return "/content-files/" + rel.split("/").map(encodeURIComponent).join("/");
  } catch {
    return null;
  }
}
function sectionVisible(key) {
  if (key === "saved") return !isGuest;
  if (currentUser.admin || currentUser.permissions.visible == null) return true;
  if (fullIndexReady && index) {
    return (
      index.items.some((item) => item.section === key) ||
      (Array.isArray(currentUser.permissions.visible) &&
        currentUser.permissions.visible.some((entry) =>
          entry.startsWith(key + "::"),
        ))
    );
  }
  if (bootstrapVisibleSections) return bootstrapVisibleSections.includes(key);
  return (
    Array.isArray(currentUser.permissions.visible) &&
    currentUser.permissions.visible.some((entry) =>
      entry.startsWith(key + "::"),
    )
  );
}
function nav(section) {
  const homeLink = $(".brand-home");
  homeLink.href = "/";
  if (section === "home") homeLink.setAttribute("aria-current", "page");
  else homeLink.removeAttribute("aria-current");
  const visibleEntries = Object.entries(labels).filter(([key]) =>
    sectionVisible(key),
  );
  const navEl = $("#nav");
  const existingLinks = [...navEl.querySelectorAll(":scope > a")];
  const matches =
    existingLinks.length === visibleEntries.length &&
    visibleEntries.every(
      ([key], idx) => existingLinks[idx].getAttribute("href") === `/${key}`,
    );
  if (matches) {
    visibleEntries.forEach(([key], idx) => {
      const link = existingLinks[idx];
      const active = key === section;
      link.classList.toggle("active", active);
      if (active) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    });
    return;
  }
  navEl.innerHTML = visibleEntries
    .map(
      ([key, label]) =>
        `<a href="/${key}" class="${key === section ? "active" : ""}" ${key === section ? 'aria-current="page"' : ""}>${label}</a>`,
    )
    .join("");
}
function documentTag(item) {
  const { label, key } = documentCategory(item);
  return categoryTag(label, key);
}
function card(item) {
  return `<article class="card"${progress[item.id] ? ' data-done="1"' : ""}>${item.personal || isGuest ? "" : `<button class="card-save ${saved[item.id] ? "saved" : ""}" data-save="${item.id}" aria-label="收藏 ${esc(item.title)}" aria-pressed="${!!saved[item.id]}">${actionIcon("save")}</button>`}<a href="${href(item)}"><div class="card-meta">${item.section === "papers" ? paperCategoryBadge(item.category) : documentTag(item)}${item.difficulty ? `<span class="tag ${esc(item.difficulty.toLowerCase())}">${esc(item.difficulty)}</span>` : ""}${item.judgeable ? '<span class="tag accent">可评测</span>' : ""}${progress[item.id] ? '<span class="tag accent">✓ 已学完</span>' : ""}${item.date ? `<span class="card-date">${esc(item.date.slice(0, 10))}</span>` : ""}${modifiedTime(item)}</div><h2>${esc(item.title)}</h2>${item.section === "interview" ? "" : `<p>${esc(item.excerpt)}</p>`}<div class="card-footer"><span>${labels[item.section]}</span><span class="read">${item.section === "problems" ? "开始练习" : "开始阅读"}${actionIcon("arrowUpRight", "read-arrow")}</span></div></a></article>`;
}
function bookmarkTags(key) {
  return (
    savedTags[key] ??
    (key.startsWith("external:")
      ? externalBookmarks.find((item) => "external:" + item.id === key)?.tags
      : []) ??
    []
  );
}
function matchesTags(key, s) {
  const tags = bookmarkTags(key);
  return (!s.tag || tags.includes(s.tag)) && (!s.untagged || !tags.length);
}
function tagControls(key) {
  return `<div class="bookmark-tags">${bookmarkTags(key)
    .map(
      (tag) =>
        `<button class="tag ${tagClass(tag)}" data-saved-tag="${esc(tag)}">${esc(tag)}</button>`,
    )
    .join(
      "",
    )}<button class="bookmark-tag-edit" data-edit-tags="${esc(key)}">编辑标签</button></div>`;
}
function editBookmarkTags(key) {
  const dialog = document.createElement("dialog");
  dialog.className = "external-bookmark-dialog";
  dialog.innerHTML = `<form><div class="external-bookmark-heading"><h2>编辑收藏标签</h2><button type="button" class="outline-button">取消</button></div><label>标签<input name="tags" maxlength="650" placeholder="例如：大模型、待读、工程实践" value="${esc(bookmarkTags(key).join("、"))}"></label><p>用逗号、顿号或换行分隔，最多 20 个标签，每个不超过 30 字。清空即可移除标签。</p><p role="alert"></p><div class="external-bookmark-footer"><button class="primary-button" type="submit">保存标签</button></div></form>`;
  document.body.append(dialog);
  dialog.querySelector('[type="button"]').onclick = () => dialog.close();
  dialog.addEventListener("close", () => dialog.remove(), { once: true });
  dialog.querySelector("form").onsubmit = async (event) => {
    event.preventDefault();
    const tags = [
      ...new Set(
        dialog
          .querySelector("input")
          .value.split(/[,，、\n]+/)
          .map((tag) => tag.trim())
          .filter(Boolean),
      ),
    ];
    const error = dialog.querySelector('[role="alert"]');
    if (tags.length > 20 || tags.some((tag) => tag.length > 30)) {
      error.textContent = "最多 20 个标签，每个不超过 30 字。";
      return;
    }
    const next = { ...savedTags };
    next[key] = tags;
    const button = dialog.querySelector('[type="submit"]');
    button.disabled = true;
    try {
      await queueWrite("savedTags", next);
      savedTags = next;
      dialog.close();
      toast("标签已保存");
      render();
    } catch (err) {
      error.textContent = err.message;
    } finally {
      button.disabled = false;
    }
  };
  dialog.showModal();
  dialog.querySelector("input").focus();
}
function externalCard(item) {
  const url = safeLink(item.url),
    image = safeImage(item.image),
    favicon = safeImage(item.favicon);
  let host;
  try {
    host = new URL(url).hostname.replace(/^www\./, "");
  } catch {
    host = "外部网站";
  }
  return `<article class="external-bookmark-card"><a class="external-bookmark-main" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${image ? `<span class="external-bookmark-preview"><img src="${esc(image)}" alt="" loading="lazy" referrerpolicy="no-referrer"></span>` : ""}<span class="external-bookmark-content"><strong>${favicon ? `<img class="external-bookmark-favicon" src="${esc(favicon)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ""}${esc(host)}</strong><span class="external-bookmark-title">${esc(item.title)}</span>${item.description ? `<span class="external-bookmark-description">${esc(item.description)}</span>` : ""}<span class="external-bookmark-url">${esc(url)}</span></span></a><button class="external-bookmark-remove" data-remove-external="${esc(item.id)}" aria-label="移除 ${esc(item.title)}" title="移除收藏">${actionIcon("close")}</button></article>`;
}
function renderList(s) {
  destroyRichEditor();
  cleanupTocSpy?.();
  cleanupTocSpy = null;
  const collections = problemCollections;
  const requestedGroup = new URL(location.href).searchParams.get("group");
  s.group = "";
  if (s.section === "problems" && s.scope !== "all") {
    if (["other", "traditional"].includes(requestedGroup))
      s.group = requestedGroup;
    else if (s.category === "传统算法") {
      s.group = "traditional";
      s.category = "";
    } else if (s.category && !collections.includes(s.category)) {
      s.group = baseGroupForCategory(s.category);
    }
  }
  function baseGroupForCategory(category) {
    const candidates = index.items.filter(
      (item) => item.section === "problems" && item.category === category,
    );
    return candidates.length &&
      candidates.every((item) => problemGroup(item) === "traditional")
      ? "traditional"
      : "other";
  }
  const base = index.items.filter(
    (x) =>
      !x.isIndex &&
      (s.section !== "papers" || !s.featured || isRecentPaper(x)) &&
      (s.section === "saved"
        ? saved[x.id] || x.personal
        : s.scope === "all" || x.section === s.section),
  );
  const cats = [
    ...new Set([
      ...base.map((x) => x.category),
      ...(s.section === "saved" && externalBookmarks.length
        ? ["网络文章"]
        : []),
    ]),
  ].sort((a, b) => a.localeCompare(b, "zh-CN"));
  const finished = base.filter((x) => progress[x.id]).length;
  const categoryLabel = (
    category,
    key = s.section === "saved" &&
    base.some((item) => item.category === category)
      ? documentCategory(base.find((item) => item.category === category)).key
      : `${s.section}/${category}`,
  ) =>
    `<span class="category-label">${s.section === "papers" || (s.section === "saved" && base.some((item) => item.section === "papers" && item.category === category)) ? paperCategoryDot(category) : categoryDot(category, key)}${esc(category)}</span>`;
  $("#app").innerHTML =
    `<div class="layout"><aside class="sidebar"><p class="side-label">${s.section === "papers" ? "研究领域" : "内容分类"}</p><div class="side-links"><button data-category="" class="${!s.category ? "active" : ""}">全部内容 <span class="count">${base.length + (s.section === "saved" ? externalBookmarks.length : 0)}</span></button>${cats.map((c) => `<button data-category="${esc(c)}" class="${c === s.category ? "active" : ""}">${categoryLabel(c)}<span class="count">${c === "网络文章" ? externalBookmarks.length : base.filter((x) => x.category === c).length}</span></button>`).join("")}</div><div class="study-box"><strong>一点一滴，持续进步</strong><div class="progress-track"><span style="width:${base.length ? (finished / base.length) * 100 : 0}%"></span></div><p class="study-ratio">已完成 <span>${finished} / ${base.length}</span> 篇</p><p>${isGuest ? "未登录：学习进度仅保存在当前浏览器，登录后可使用收藏并跨设备同步。" : "收藏与学习进度保存在你的账号中。"}</p><button class="outline-button" id="export" style="margin-top:14px">导出学习记录</button></div></aside><main id="main"><div class="page-title"><div class="page-title-main"><h1>${labels[s.section]}</h1><div class="masthead-sub"><p class="eyebrow">${english[s.section]}</p><span class="masthead-line" aria-hidden="true"></span><span class="masthead-tally" aria-hidden="true"><b id="masthead-num">00</b><em>ENTRIES</em></span></div></div>${["interview", "problems"].includes(s.section) ? `<button class="outline-button" id="random">${articleAction("random", "随机一题")}</button>` : ""}</div><form class="toolbar" id="search-form"><div class="search-wrap">${articleAction("search", "")}<input id="search" type="search" placeholder="搜索标题、知识点或正文…" aria-label="搜索内容" value="${esc(s.q)}"></div><select id="sort" aria-label="排列顺序"><option value="">排列顺序</option>${sortOptions(
      s.section,
    )
      .map(
        ([value, label]) =>
          `<option value="${value}" ${s.sort === value ? "selected" : ""}>${label}</option>`,
      )
      .join(
        "",
      )}</select><select id="difficulty" aria-label="难度"><option value="">全部难度</option>${["EASY", "MEDIUM", "HARD"].map((x) => `<option ${s.difficulty === x ? "selected" : ""}>${x}</option>`).join("")}</select></form><div class="results-head"><span id="result-count"></span><label><input type="checkbox" id="done" ${s.done ? "checked" : ""}> 只看未完成</label></div><div id="results"></div><div id="pagination" class="pagination"></div></main></div>`;
  const newButton = document.createElement("button");
  newButton.className = [
    "notes",
    "news",
    "interview",
    "problems",
    "learning",
  ].includes(s.section)
    ? "primary-button"
    : "outline-button";
  newButton.id =
    s.section === "saved" ? "add-external-bookmark" : "new-document";
  newButton.innerHTML = articleAction(
    "plus",
    s.section === "saved" ? "添加外链" : "新建文档",
  );
  const actions = document.createElement("div");
  actions.className = "page-title-actions";
  if ($("#random")) actions.append($("#random"));
  if (s.section === "news") {
    const oldestFirst = s.sort === "created-asc" || s.sort === "modified-asc";
    const orderButton = document.createElement("button");
    orderButton.id = "news-order";
    orderButton.type = "button";
    orderButton.className = "outline-button news-order-button";
    orderButton.innerHTML = articleAction(
      "order",
      oldestFirst ? "最早在前" : "最新在前",
    );
    orderButton.setAttribute("aria-pressed", String(oldestFirst));
    orderButton.title = oldestFirst
      ? "当前按时间正序展示，点击切换为最新在前"
      : "当前按时间倒序展示，点击切换为最早在前";
    orderButton.onclick = () =>
      update({ sort: oldestFirst ? "created-desc" : "created-asc" });
    actions.append(orderButton);
    $("#difficulty").hidden = true;
    $("#search").placeholder = "搜索新闻标题、公司、标签或正文…";
  }
  actions.append(newButton);
  if (s.section === "papers") {
    const featuredButton = document.createElement("button");
    featuredButton.id = "today-papers";
    featuredButton.className = "outline-button paper-featured-button";
    featuredButton.innerHTML = articleAction("sparkles", "今日精选");
    featuredButton.setAttribute("aria-pressed", String(s.featured));
    featuredButton.title = "显示最近七天（含今天）发布的论文，再次点击显示全部";
    featuredButton.onclick = () => {
      const nextFeatured = !s.featured;
      queueWrite("papersFeatured", nextFeatured).catch(() => {});
      update({
        featured: nextFeatured,
        scope: "current",
        sort: "created-desc",
      });
    };
    actions.append(featuredButton);
  }
  if (s.section === "saved" && !isGuest) {
    const personalButton = document.createElement("button");
    personalButton.id = "new-document";
    personalButton.className = "outline-button";
    personalButton.innerHTML = articleAction("plus", "新建文档");
    newButton.className = "primary-button";
    actions.insertBefore(personalButton, newButton);
    personalButton.onclick = () =>
      ensureFullSummaryIndex()
        .then(() =>
          openNewDocument(index, "saved", "", async (result) => {
            await refreshFullIndex();
            toast(result.message);
            go(href(byId[result.id]));
          }),
        )
        .catch((error) => toast(error.message));
  }
  $(".page-title").append(actions);
  if (isGuest || (s.section !== "saved" && !can("create"))) newButton.remove();
  newButton.onclick =
    s.section === "saved"
      ? () =>
          openExternalBookmarkForm(async (entry) => {
            if (externalBookmarks.some((item) => item.url === entry.url)) {
              toast("这条网址已经收藏");
              return false;
            }
            const next = [
              {
                id:
                  Date.now().toString(36) +
                  "-" +
                  Array.from(crypto.getRandomValues(new Uint32Array(2)), (n) =>
                    n.toString(36),
                  ).join("-"),
                ...entry,
                addedAt: new Date().toISOString(),
              },
              ...externalBookmarks,
            ];
            await queueWrite("externalBookmarks", next);
            externalBookmarks = next;
            toast("已添加网络文章收藏");
            render();
            return true;
          })
      : () =>
          ensureFullSummaryIndex()
            .then(() =>
              openNewDocument(
                index,
                s.section,
                s.group === "traditional" ? "传统算法" : s.category,
                async (result) => {
                  await refreshFullIndex();
                  toast(result.message);
                  go(href(byId[result.id]));
                },
              ),
            )
            .catch((error) => toast("编辑器加载失败：" + error.message));
  if (s.section === "problems" && s.scope !== "all") {
    const groups = [
      ["traditional", "传统算法"],
      ["other", "知识点合集"],
    ];
    const groupMenus = groups
      .map(([group, label]) => {
        const entries = base.filter((item) => problemGroup(item) === group);
        const categories = [...new Set(entries.map(problemSubcategory))].sort(
          (a, b) => a.localeCompare(b, "zh-CN"),
        );
        return `<button data-problem-group="${group}" class="${s.group === group && !s.category ? "active" : ""}" aria-expanded="${s.group === group}">${categoryLabel(label, `problems/group:${group}`)}<span class="count">${entries.length}</span></button>${s.group === group ? `<div class="problem-subcategories" role="group" aria-label="${label}分类">${categories.map((category) => `<button data-category="${esc(category)}" data-category-group="${group}" class="${s.category === category ? "active" : ""}">${categoryLabel(category, `problems/${group}/${category}`)}<span class="count">${entries.filter((item) => problemSubcategory(item) === category).length}</span></button>`).join("")}</div>` : ""}`;
      })
      .join("");
    $(".side-links").innerHTML =
      `<button data-category="" class="${!s.category && !s.group ? "active" : ""}">全部内容<span class="count">${base.length}</span></button>${collections.map((category) => `<button data-category="${category}" class="${s.category === category ? "active" : ""}">${categoryLabel(category)}<span class="count">${base.filter((item) => item.category === category).length}</span></button>`).join("")}${groupMenus}`;
  }
  if (s.section === "news") {
    const facets = collectNewsFacets(base);
    const hasCustomCats =
      cats.length > 1 || (cats.length === 1 && cats[0] !== "综合");
    const showCats =
      hasCustomCats ||
      (!facets.companies.length && !facets.tags.length && cats.length > 0);
    const hasGroups = facets.companies.length > 0 || facets.tags.length > 0;
    $(".sidebar > .side-label").textContent = "新闻标签";
    $(".side-links").classList.add("news-sidebar-links");
    $(".side-links").innerHTML =
      `<button type="button" id="all-news" class="${!s.company && !s.tag && !s.category ? "active" : ""}">全部新闻<span class="count">${base.length}</span></button>${
        facets.companies.length
          ? renderNewsFacetGroup({
              kind: "company",
              label: "公司 / 机构",
              activePrefix: "公司",
              entries: facets.companies,
              activeValue: s.company,
              renderButton: (name, count, active, extra) =>
                newsSidebarFacetButton("company", name, count, active, extra),
            })
          : ""
      }${
        facets.tags.length
          ? renderNewsFacetGroup({
              kind: "tag",
              label: "主题标签",
              activePrefix: "标签",
              entries: facets.tags,
              activeValue: s.tag,
              renderButton: (name, count, active, extra) =>
                newsSidebarFacetButton("tag", name, count, active, extra),
            })
          : ""
      }${
        showCats
          ? renderNewsFacetGroup({
              kind: "category",
              label: "栏目分类",
              activePrefix: "分类",
              showSublabel: hasGroups,
              entries: cats.map((c) => [
                c,
                base.filter((x) => x.category === c).length,
              ]),
              activeValue: !s.company && !s.tag ? s.category : "",
              renderButton: (c, count, active, extra) =>
                `<button type="button" data-category="${esc(c)}"${extra ? ' data-news-extra="1"' : ""} class="${active ? "active" : ""}">${categoryLabel(c)}<span class="count">${count}</span></button>`,
            })
          : ""
      }${
        !base.length
          ? '<p class="news-side-hint">在新闻文档顶部填写 <code>**发布时间**</code>、<code>**公司**</code> 与 <code>**标签**</code>，此处会自动生成筛选入口。</p>'
          : ""
      }`;
    const resetFacetFilter = (group) => {
      const input = group.querySelector(".news-facet-search");
      if (input) input.value = "";
      group.querySelectorAll(".news-facet-list button").forEach((button) => {
        button.hidden = false;
      });
      const empty = group.querySelector(".news-facet-empty");
      if (empty) empty.hidden = true;
    };
    document.querySelectorAll(".news-facet-toggle").forEach((toggle) => {
      toggle.onclick = () => {
        const group = toggle.closest(".news-facet-group");
        if (!group) return;
        const expand = !group.hasAttribute("data-open");
        document.querySelectorAll(".news-facet-group").forEach((other) => {
          const open = other === group && expand;
          other.toggleAttribute("data-open", open);
          other
            .querySelector(".news-facet-toggle")
            ?.setAttribute("aria-expanded", String(open));
        });
        if (expand) {
          resetFacetFilter(group);
          const list = group.querySelector(".news-facet-list");
          const activeBtn = list?.querySelector("button.active");
          if (list && activeBtn) {
            list.scrollTop = Math.max(
              0,
              activeBtn.offsetTop - list.offsetTop - 8,
            );
          }
        }
      };
    });
    document.querySelectorAll(".news-facet-more").forEach((button) => {
      button.onclick = () => {
        const group = button.closest(".news-facet-group");
        if (!group) return;
        const expanded = !group.hasAttribute("data-desktop-expanded");
        group.toggleAttribute("data-desktop-expanded", expanded);
        button.setAttribute("aria-expanded", String(expanded));
        button.textContent = expanded
          ? "收起"
          : `展开其余 ${button.dataset.hiddenCount} 项`;
        if (!expanded) resetFacetFilter(group);
      };
    });
    document.querySelectorAll(".news-facet-search").forEach((input) => {
      input.oninput = () => {
        const group = input.closest(".news-facet-group");
        if (!group) return;
        const query = input.value.trim().toLowerCase();
        let visibleCount = 0;
        group.querySelectorAll(".news-facet-list button").forEach((button) => {
          const label = (
            button.dataset.newsCompany ||
            button.dataset.newsTag ||
            button.dataset.category ||
            ""
          ).toLowerCase();
          const match = !query || label.includes(query);
          button.hidden = !match;
          if (match) visibleCount += 1;
        });
        const empty = group.querySelector(".news-facet-empty");
        if (empty) empty.hidden = visibleCount > 0;
      };
    });
    $("#all-news").onclick = () =>
      update({ company: "", tag: "", category: "" });
  }
  if (s.section === "saved") {
    const keys = [
      ...base.map((item) => "local:" + item.id),
      ...externalBookmarks.map((item) => "external:" + item.id),
    ];
    const tags = [...new Set(keys.flatMap(bookmarkTags))].sort((a, b) =>
      a.localeCompare(b, "zh-CN"),
    );
    $(".sidebar > .side-label").textContent = "收藏分类";
    $(".side-links").classList.add("saved-sidebar-links");
    $(".side-links").innerHTML =
      `<button id="all-bookmarks" class="${!s.category && !s.tag && !s.untagged ? "active" : ""}">全部收藏<span class="count">${keys.length}</span></button><div class="saved-filter-group" ${s.category ? "data-open" : ""}><button class="saved-filter-toggle" aria-expanded="${!!s.category}">内容分类<span class="count">${keys.length}</span></button><div class="problem-subcategories" role="group" aria-label="内容分类">${cats.map((category) => `<button data-category="${esc(category)}" class="${s.category === category ? "active" : ""}">${categoryLabel(category)}<span class="count">${category === "网络文章" ? externalBookmarks.length : base.filter((item) => item.category === category).length}</span></button>`).join("")}</div></div><div class="saved-filter-group" ${s.tag || s.untagged ? "data-open" : ""}><button class="saved-filter-toggle" aria-expanded="${!!(s.tag || s.untagged)}">标签分类<span class="count">${tags.length}</span></button><div class="problem-subcategories" role="group" aria-label="标签分类"><button id="untagged-bookmarks" class="${s.untagged ? "active" : ""}">未打标签<span class="count">${keys.filter((key) => !bookmarkTags(key).length).length}</span></button>${tags.map((tag) => `<button data-saved-tag="${esc(tag)}" class="${s.tag === tag ? "active" : ""}">${categoryLabel(tag, tag)}<span class="count">${keys.filter((key) => bookmarkTags(key).includes(tag)).length}</span></button>`).join("")}</div></div>`;
    document.querySelectorAll(".saved-filter-toggle").forEach((button) => {
      button.onclick = () => {
        const group = button.parentElement;
        const expand = !group.hasAttribute("data-open");
        document.querySelectorAll(".saved-filter-group").forEach((other) => {
          const open = other === group && expand;
          other.toggleAttribute("data-open", open);
          other
            .querySelector(".saved-filter-toggle")
            .setAttribute("aria-expanded", String(open));
        });
      };
    });
    $("#all-bookmarks").onclick = () =>
      update({ category: "", tag: "", untagged: false });
    $("#untagged-bookmarks").onclick = () =>
      update({ category: "", tag: "", untagged: true });
  }
  const filter = () =>
    base.filter(
      (x) =>
        (s.section !== "saved" || matchesTags("local:" + x.id, s)) &&
        (s.section !== "news" ||
          ((!s.company || (x.companies || []).includes(s.company)) &&
            (!s.tag || (x.tags || []).includes(s.tag)))) &&
        (!s.group || problemGroup(x) === s.group) &&
        (!s.category ||
          (s.group ? problemSubcategory(x) : x.category) === s.category) &&
        (!s.difficulty || x.difficulty === s.difficulty) &&
        (!s.done || !progress[x.id]) &&
        s.q
          .toLowerCase()
          .trim()
          .split(/\s+/)
          .every((w) =>
            (
              searchText?.[x.id] ||
              x.search ||
              `${x.title} ${x.excerpt} ${(x.companies || []).join(" ")} ${(x.tags || []).join(" ")} ${x.source || ""} ${x.date || ""}`.toLowerCase()
            ).includes(w),
          ),
    );
  const filterExternal = () =>
    s.section === "saved" && (!s.category || s.category === "网络文章")
      ? externalBookmarks.filter(
          (item) =>
            matchesTags("external:" + item.id, s) &&
            s.q
              .toLowerCase()
              .trim()
              .split(/\s+/)
              .every((word) =>
                `${item.title} ${item.description} ${item.url}`
                  .toLowerCase()
                  .includes(word),
              ),
        )
      : [];
  let filtered = filter(),
    filteredExternal = filterExternal();
  const draw = () => {
    const entries =
      s.section === "saved"
        ? sortBookmarks(filtered, filteredExternal, saved)
        : filtered.map((item) => ({ type: "local", item }));
    const activeSort =
      s.sort ||
      (s.section === "saved"
        ? ""
        : ["papers", "news"].includes(s.section)
          ? "created-desc"
          : "modified-desc");
    const visible = sortEntries(entries, activeSort, saved);
    const pageSize = s.section === "news" ? 30 : 18;
    const pages = Math.max(1, Math.ceil(visible.length / pageSize));
    s.page = Math.min(s.page, pages);
    const mastheadNum = $("#masthead-num");
    if (mastheadNum)
      mastheadNum.textContent = String(visible.length).padStart(2, "0");
    $("#result-count").textContent =
      `${s.q ? "搜索结果 · " : ""}${visible.length.toLocaleString()} 篇内容${s.company ? " / 公司：" + s.company : ""}${s.category ? " / " + s.category : ""}${s.tag ? " / 标签：" + s.tag : s.untagged ? " / 未打标签" : ""}`;
    const hasFilter = !!(
      s.q ||
      s.company ||
      s.tag ||
      s.untagged ||
      s.category ||
      s.difficulty ||
      s.done
    );
    const isSectionEmpty =
      s.section !== "saved" &&
      s.section !== "papers" &&
      !index.items.some((item) => !item.isIndex && item.section === s.section);
    const firstVisibleSection =
      Object.keys(labels).find(
        (key) => key !== "saved" && sectionVisible(key),
      ) || "";
    const emptySavedActionLabel = firstVisibleSection
      ? `浏览${labels[firstVisibleSection]}`
      : "返回主页";
    const emptySavedText = isGuest
      ? "点击文章卡片上的收藏按钮可暂存到当前浏览器；登录后可跨设备同步、添加外链并新建私有文档。"
      : "新建自己的文档、收藏站内内容，或添加网络文章外链。";
    const pageSlice = visible.slice((s.page - 1) * pageSize, s.page * pageSize);
    $("#results").innerHTML = visible.length
      ? s.section === "news"
        ? renderNewsTree(pageSlice, {
            saved,
            progress,
            sort: activeSort,
            activeCompany: s.company,
            activeTag: s.tag,
            href,
            canSave: !isGuest,
          })
        : `<div class="cards ${["learning", "papers"].includes(s.section) ? "grid-cards" : ""} ${s.section === "saved" ? "saved-cards" : ""}" style="--start:${(s.page - 1) * pageSize}">${pageSlice
            .map((entry) =>
              entry.type === "external"
                ? `<div class="saved-entry">${externalCard(entry.item)}${tagControls("external:" + entry.item.id)}</div>`
                : s.section === "saved"
                  ? `<div class="saved-entry">${card(entry.item)}${tagControls("local:" + entry.item.id)}</div>`
                  : card(entry.item),
            )
            .join("")}</div>`
      : isSectionEmpty && !hasFilter
        ? `<div class="empty"><h2>还没有${labels[s.section]}</h2><p>点击右上角「新建文档」，或在知识库目录中添加 Markdown 文件后重建索引。</p></div>`
        : `<div class="empty"><h2>${s.section === "saved" && !hasFilter ? "还没有收藏" : "没有匹配的内容"}</h2><p>${s.section === "saved" && !hasFilter ? emptySavedText : "试试其他关键词，或清除筛选。"}</p><button class="outline-button" id="clear">${s.section === "saved" && !base.length && !externalBookmarks.length ? emptySavedActionLabel : "清除筛选"}</button></div>`;
    $("#results")
      .querySelectorAll(".external-bookmark-main img")
      .forEach((img) => {
        img.onerror = () => {
          const preview = img.closest(".external-bookmark-preview");
          if (preview) preview.remove();
          else img.remove();
        };
      });
    $("#pagination").innerHTML =
      pages > 1
        ? `<button class="outline-button" id="prev" ${s.page <= 1 ? "disabled" : ""}>← 上一页</button><span>${s.page} / ${pages}</span><button class="outline-button" id="next" ${s.page >= pages ? "disabled" : ""}>下一页 →</button>`
        : "";
    if ($("#prev"))
      $("#prev").onclick = () => update({ ...s, page: s.page - 1 });
    if ($("#next"))
      $("#next").onclick = () => update({ ...s, page: s.page + 1 });
    if ($("#clear"))
      $("#clear").onclick = () =>
        go(
          "/" +
            (s.section === "saved" && !base.length && !externalBookmarks.length
              ? firstVisibleSection
              : s.section),
        );
  };
  draw();
  document.querySelectorAll(".sidebar [data-category]").forEach(
    (b) =>
      (b.onclick = () =>
        update({
          category: b.dataset.category,
          ...(s.section === "news" ? { company: "", tag: "" } : {}),
          ...(s.section === "saved" ? { tag: "", untagged: false } : {}),
          group: b.dataset.categoryGroup || "",
        })),
  );
  document.querySelectorAll("[data-problem-group]").forEach(
    (b) =>
      (b.onclick = () =>
        update({
          group:
            s.group === b.dataset.problemGroup ? "" : b.dataset.problemGroup,
          category: "",
        })),
  );
  $("#search-form").onsubmit = (e) => {
    e.preventDefault();
  };
  let timer;
  $("#search").oninput = (e) => {
    const value = e.target.value;
    clearTimeout(timer);
    const input = e.target;
    timer = setTimeout(async () => {
      try {
        if (value.trim()) await ensureSearchIndex();
      } catch (error) {
        toast(error.message);
        return;
      }
      if (!input.isConnected || input.value !== value) return;
      s.q = value;
      s.page = 1;
      filtered = filter();
      filteredExternal = filterExternal();
      history.replaceState({}, "", listingUrl(s));
      draw();
    }, 140);
  };
  $("#sort").onchange = (e) =>
    update({ sort: e.target.value, q: $("#search").value });
  $("#difficulty").onchange = (e) =>
    update({ difficulty: e.target.value, q: $("#search").value });
  $("#done").onchange = (e) =>
    update({ done: e.target.checked, q: $("#search").value });
  if ($("#random"))
    $("#random").onclick = () => {
      if (filtered.length)
        go(href(filtered[Math.floor(Math.random() * filtered.length)]));
      else toast("当前筛选下没有题目");
    };
  $("#export").onclick = () => {
    const drafts = Object.fromEntries(
      Object.entries(accountState).filter(([key]) => key.startsWith("draft.")),
    );
    download(
      "mykb-learning-records.json",
      JSON.stringify(
        {
          version: 2,
          username: currentUser.username,
          exportedAt: new Date().toISOString(),
          saved,
          externalBookmarks,
          savedTags,
          progress,
          drafts,
        },
        null,
        2,
      ),
      "application/json",
    );
  };
}
let renderSequence = 0;
function learningItems() {
  const order = new Map(
    (accountState.learningOrder ?? []).map((id, position) => [id, position]),
  );
  return index.items
    .filter((item) => item.section === "learning" && !item.isIndex)
    .sort(
      (a, b) =>
        (order.get(a.id) ?? Infinity) - (order.get(b.id) ?? Infinity) ||
        a.path.localeCompare(b.path, "zh-CN"),
    );
}
function learningSidebar(activeId) {
  const items = learningItems();
  return `<aside class="sidebar learning-sidebar"><p class="side-label">学习路径</p><nav class="learning-files" aria-label="学习路径文档">${items
    .map((item) => {
      const name = item.path.split("/").pop().replace(/\.md$/, "");
      return `<a href="${href(item)}" draggable="true" data-learning-id="${item.id}" title="拖动调整顺序" ${item.id === activeId ? 'class="active" aria-current="page"' : ""}>${esc(name)}</a>`;
    })
    .join(
      "",
    )}</nav>${can("create") ? `<div class="page-title-actions"><button class="primary-button" id="new-learning-document">${articleAction("plus", "新建文档")}</button></div>` : ""}</aside>`;
}
function bindLearningCreate() {
  const files = $(".learning-files");
  let dragged = null;
  const clearDrop = () => {
    files.querySelectorAll(".drop-before, .drop-after").forEach((link) => {
      link.classList.remove("drop-before", "drop-after");
    });
  };
  files.addEventListener("dragstart", (event) => {
    dragged = event.target.closest("[data-learning-id]");
    if (!dragged) return;
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", dragged.dataset.learningId);
    dragged.classList.add("dragging");
  });
  files.addEventListener("dragover", (event) => {
    const target = event.target.closest("[data-learning-id]");
    if (!dragged || !target || target === dragged) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    clearDrop();
    const box = target.getBoundingClientRect();
    const horizontal = getComputedStyle(files).flexDirection === "row";
    const after = horizontal
      ? event.clientX > box.left + box.width / 2
      : event.clientY > box.top + box.height / 2;
    target.classList.add(after ? "drop-after" : "drop-before");
  });
  files.addEventListener("drop", (event) => {
    if (!dragged) return;
    event.preventDefault();
    const target = event.target.closest("[data-learning-id]");
    if (target && target !== dragged) {
      const before = [...files.children].map((link) => link.dataset.learningId);
      target[target.classList.contains("drop-after") ? "after" : "before"](
        dragged,
      );
      const order = [...files.children].map((link) => link.dataset.learningId);
      if (order.some((id, position) => before[position] !== id)) {
        const hidden = (accountState.learningOrder ?? []).filter(
          (id) => !order.includes(id),
        );
        queueWrite("learningOrder", [...order, ...hidden]).catch(() => {});
      }
    }
    clearDrop();
  });
  files.addEventListener("dragend", () => {
    dragged?.classList.remove("dragging");
    dragged = null;
    clearDrop();
  });
  const button = $("#new-learning-document");
  if (button)
    button.onclick = () =>
      ensureFullSummaryIndex()
        .then(() =>
          openNewDocument(index, "learning", "", async (result) => {
            await refreshFullIndex();
            toast(result.message);
            go(href(byId[result.id]));
          }),
        )
        .catch((error) => toast(error.message));
}
function ensureLearningShell(activeId) {
  const items = learningItems();
  const layout = $("#app > .learning-layout");
  const files = layout?.querySelector(
    ":scope > .learning-sidebar .learning-files",
  );
  const main = layout?.querySelector(":scope > main#main");
  if (layout && files && main) {
    const existingLinks = [...files.querySelectorAll("[data-learning-id]")];
    const matches =
      existingLinks.length === items.length &&
      existingLinks.every(
        (link, position) => link.dataset.learningId === items[position]?.id,
      );
    if (matches) {
      existingLinks.forEach((link) => {
        const active = link.dataset.learningId === activeId;
        link.classList.toggle("active", active);
        if (active) link.setAttribute("aria-current", "page");
        else link.removeAttribute("aria-current");
      });
      return { layout, main, reused: true };
    }
  }
  $("#app").innerHTML =
    `<div class="layout learning-layout">${learningSidebar(activeId)}<main id="main"></main></div>`;
  bindLearningCreate();
  return {
    layout: $("#app > .learning-layout"),
    main: $("#app > .learning-layout > main#main"),
    reused: false,
  };
}
async function renderArticle(item, sequence, prefetched = null) {
  destroyRichEditor();
  cleanupTocSpy?.();
  cleanupTocSpy = null;
  clearArticleLoadingTimer();
  const isLearning = item.section === "learning";
  const learningShell =
    isLearning && index ? ensureLearningShell(item.id) : null;
  if (prefetched?.data) setCachedArticle(item.id, prefetched.data);
  let data = prefetched?.data || getCachedArticle(item.id);
  let renderer = prefetched?.renderer || getLoadedMarkdownRenderer();
  if (!data || !renderer) {
    if (learningShell) {
      if (learningShell.reused) {
        learningShell.main.classList.add("is-loading");
        learningShell.main.setAttribute("aria-busy", "true");
      }
      articleLoadingTimer = setTimeout(
        () => {
          articleLoadingTimer = null;
          if (sequence === renderSequence && learningShell.main.isConnected) {
            learningShell.main.classList.remove("is-loading");
            learningShell.main.innerHTML =
              '<div class="loading">正在打开内容…</div>';
          }
        },
        learningShell.reused ? 180 : 120,
      );
    } else {
      articleLoadingTimer = setTimeout(() => {
        articleLoadingTimer = null;
        if (sequence === renderSequence) {
          $("#app").innerHTML =
            '<main id="main" class="loading">正在打开内容…</main>';
        }
      }, 120);
    }
    let fetchedData, loadedRenderer;
    try {
      [fetchedData, loadedRenderer] = await Promise.all([
        data ? Promise.resolve(data) : fetchArticleData(item.id),
        renderer ? Promise.resolve(renderer) : loadMarkdownRenderer(),
      ]);
    } finally {
      clearArticleLoadingTimer();
    }
    if (sequence !== renderSequence) return;
    data = fetchedData;
    renderer = loadedRenderer;
  }
  if (sequence !== renderSequence) return;
  const { renderMarkdown, mountDraftHighlight } = renderer;
  if (accountState.last !== item.id) setStore("last", item.id);
  const sourceBody = data.body.replace(/^# .*(?:\r?\n|$)/, "");
  const paper =
    item.section === "papers" && !item.isIndex
      ? paperHeader(item, sourceBody)
      : null;
  const news =
    item.section === "news" && !item.isIndex
      ? newsHeader(item, sourceBody)
      : null;
  const body = paper ? paper.body : news ? news.body : sourceBody;
  let rendered = getCachedRenderedHtml(
    item.id,
    body,
    item.section,
    !!item.isIndex,
  );
  if (rendered === null) {
    const answerAt =
      item.section === "interview" ? body.indexOf("## 参考答案") : -1;
    rendered =
      answerAt >= 0
        ? renderMarkdown(body.slice(0, answerAt)) +
          `<details class="answer"><summary>查看参考答案</summary>${renderMarkdown(body.slice(answerAt))}</details>`
        : renderMarkdown(body);
    setCachedRenderedHtml(
      item.id,
      body,
      item.section,
      !!item.isIndex,
      rendered,
    );
  }
  const breadcrumbTarget =
    item.section === "news" && item.companies?.length
      ? `<a href="/news?company=${encodeURIComponent(item.companies[0])}">${esc(item.companies[0])}</a>`
      : `<a href="/${item.section}?category=${encodeURIComponent(item.category)}">${esc(item.category)}</a>`;
  const articleHeading = paper
    ? paper.html
    : news
      ? news.html
      : `${isLearning ? "" : documentTag(item)}${item.difficulty ? ` <span class="tag ${esc(item.difficulty.toLowerCase())}">${esc(item.difficulty)}</span>` : ""}<h1 class="article-title">${esc(item.title)}</h1>`;
  const articleCardHtml = `<article class="article-card">${articleHeading}<div class="article-actions"><button class="outline-button ${saved[item.id] ? "selected" : ""}" data-save="${item.id}" aria-pressed="${!!saved[item.id]}">${articleAction("save", saved[item.id] ? "已收藏" : "收藏")}</button><button class="outline-button ${progress[item.id] ? "selected" : ""}" id="complete" aria-pressed="${!!progress[item.id]}">${articleAction("complete", progress[item.id] ? "已学完" : "标记学完")}</button><button class="outline-button" id="download">${articleAction("download", "下载 Markdown")}</button><button class="outline-button" id="copy-link">${articleAction("copy", "复制链接")}</button><button class="outline-button" id="edit-markdown">${articleAction("edit", "编辑文章")}</button></div><div class="prose" id="article-body"></div><section class="markdown-editor" id="markdown-editor" hidden><div class="markdown-editor-head"><div><h2>编辑 Markdown</h2><p>保存后将直接更新知识库中的原始文件。</p></div><div class="markdown-editor-actions"><button class="outline-button" id="markdown-preview">预览</button><button class="primary-button" id="save-markdown">保存修改</button></div></div><textarea id="markdown-source" spellcheck="false" aria-label="Markdown 内容"></textarea><div class="prose markdown-preview" id="markdown-preview-body" hidden></div><p class="markdown-status" id="markdown-status">尚未保存</p></section>${item.section === "problems" && !item.isIndex && !["专题合集", "公司合集"].includes(item.category) ? `<section class="editor"><div class="editor-head"><h2>我的练习草稿</h2><span class="editor-badge" aria-hidden="true">PYTHON<span class="editor-caret">▍</span></span></div><textarea id="draft" spellcheck="false" aria-label="练习代码草稿"></textarea><div class="editor-toolbar">${item.judgeable ? '<button class="primary-button" id="judge-code">▶ 提交评测</button>' : '<button class="outline-button" disabled>暂未配置自动评测</button>'}<button class="outline-button" id="download-code">下载代码</button><button class="outline-button" id="reset-code">恢复起步代码</button></div><div id="judge-result" class="judge-result" hidden></div></section>` : ""}</article>`;
  if (isLearning) {
    const shell =
      learningShell && learningShell.main.isConnected
        ? learningShell
        : ensureLearningShell(item.id);
    shell.main.className = "";
    shell.main.removeAttribute("aria-busy");
    shell.main.innerHTML = articleCardHtml;
    prefetchLearningArticles().catch(() => {});
  } else {
    $("#app").innerHTML =
      `<div class="detail-layout"><main id="main"><div class="breadcrumb"><a href="/${item.section}">${labels[item.section]}</a><span> / </span>${breadcrumbTarget}<span> / 阅读</span></div>${articleCardHtml}</main><aside class="toc"><div class="section-rule"></div><h3>CONTENTS · 本页目录</h3><div id="toc-links"></div><hr><a class="back-to-section" href="/${item.section}">${articleAction("back", `返回 ${labels[item.section]}`)}</a></aside></div>`;
  }
  const paperCopy = $(".paper-copy-id");
  if (paperCopy)
    paperCopy.onclick = async () => {
      try {
        await navigator.clipboard.writeText(paperCopy.dataset.arxiv);
        toast("arXiv 编号已复制");
      } catch {
        toast("复制失败，请手动复制 arXiv 编号");
      }
    };
  const practice = $(".editor");
  if (practice) {
    const rail = document.createElement("aside");
    rail.className = "practice-rail";
    const toc = $(".toc");
    toc.before(rail);
    rail.append(toc, practice);
    $(".detail-layout").classList.add("practice-layout");
  }
  const article = $("#article-body");
  const fragment = document.createElement("template");
  fragment.innerHTML = rendered;
  fragment.content.querySelectorAll("img").forEach((img) => {
    const src = img.getAttribute("src") || "";
    const resolved = resolveArticleImageSrc(item, src);
    if (resolved) img.src = resolved;
    const isLocal =
      resolved !== null || /^\/(?:note|content)-files\//.test(src);
    img.loading = "lazy";
    img.referrerPolicy = "no-referrer";
    img.onerror = () => {
      const note = document.createElement("p");
      note.className = "footer-note";
      note.textContent = isLocal
        ? "本地图片加载失败（附件缺失或未同步索引）。"
        : "图片未缓存，联网后可查看原文图片。";
      img.replaceWith(note);
    };
  });
  article.append(fragment.content);
  if (item.modifiedAt) {
    const metadata = document.createElement("div");
    metadata.className = "article-modified";
    metadata.innerHTML = modifiedTime(item);
    if (paper) $(".paper-heading").append(metadata);
    else if (news) $(".news-heading").append(metadata);
    else $(".article-title").after(metadata);
  }
  if (item.section === "interview") {
    $(".article-card").classList.add("interview-article");
    const normalize = (text) => text.replace(/\s+/g, "").trim();
    // Remove only metadata and statements already shown in the article header.
    for (const list of article.querySelectorAll(":scope > ul")) {
      for (const row of [...list.children]) {
        if (normalize(row.textContent) === normalize(`分类：${item.category}`))
          row.remove();
      }
      if (!list.children.length) list.remove();
    }
    for (const heading of article.querySelectorAll(":scope > h2")) {
      if (heading.textContent.trim() !== "题目") continue;
      const statement = heading.nextElementSibling;
      if (
        statement?.tagName === "P" &&
        normalize(statement.textContent) === normalize(item.title)
      ) {
        statement.remove();
        heading.remove();
      }
    }
  }
  const tocLinks = $("#toc-links");
  const tocPairs = [];
  article.querySelectorAll("h1,h2,h3").forEach((h, i) => {
    h.id = "heading-" + i;
    if (!tocLinks) return;
    const a = document.createElement("a");
    a.href = "#" + h.id;
    a.textContent = h.textContent;
    if (h.tagName === "H3") a.className = "sub";
    a.onclick = (e) => {
      e.preventDefault();
      const details = h.closest("details");
      if (details) details.open = true;
      h.scrollIntoView({ behavior: "smooth", block: "start" });
    };
    const answer = h.closest("details.answer");
    if (answer && item.section === "interview") {
      const isAnswerTitle = h.textContent.trim() === "参考答案";
      const sync = () => {
        a.hidden = !isAnswerTitle && !answer.open;
        if (isAnswerTitle)
          a.textContent = answer.open ? "参考答案" : "查看参考答案";
      };
      answer.addEventListener("toggle", sync);
      sync();
    }
    tocLinks.append(a);
    tocPairs.push([h, a]);
  });
  if (tocPairs.length) {
    const syncToc = () => {
      let active = tocPairs.find(([, a]) => !a.hidden)?.[1] || null;
      for (const [h, a] of tocPairs) {
        if (a.hidden) continue;
        if (h.getBoundingClientRect().top <= 128) active = a;
      }
      for (const [, a] of tocPairs) a.classList.toggle("active", a === active);
    };
    window.addEventListener("scroll", syncToc, { passive: true });
    syncToc();
    cleanupTocSpy = () => window.removeEventListener("scroll", syncToc);
  }
  article.querySelectorAll("table").forEach((t) => {
    const wrap = document.createElement("div");
    wrap.className = "table-scroll";
    t.before(wrap);
    wrap.append(t);
  });
  article.querySelectorAll("pre").forEach((pre) => {
    const b = document.createElement("button");
    b.className = "copy-code";
    b.type = "button";
    b.innerHTML = `${actionIcon("copy")}<span>COPY</span>`;
    let copiedTimer;
    b.onclick = async () => {
      try {
        await navigator.clipboard.writeText(
          pre.querySelector("code")?.textContent || "",
        );
        b.classList.add("copied");
        b.querySelector("span").textContent = "COPIED";
        clearTimeout(copiedTimer);
        copiedTimer = setTimeout(() => {
          b.classList.remove("copied");
          b.querySelector("span").textContent = "COPY";
        }, 1600);
        toast("代码已复制");
      } catch {
        toast("无法访问剪贴板，请手动选择代码");
      }
    };
    pre.append(b);
  });
  article.querySelectorAll("a[href]").forEach((a) => {
    const link = a.getAttribute("href");
    if (link.startsWith("#")) return;
    if (/^https?:\/\//i.test(link)) {
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      return;
    }
    if (/^[a-z][a-z\d+.-]*:/i.test(link)) return;
    try {
      const resolved = new URL(
        link,
        "https://local.invalid/" +
          item.path.split("/").map(encodeURIComponent).join("/"),
      );
      const path = decodeURIComponent(resolved.pathname.slice(1));
      const id =
        index?.paths?.[path] ||
        index?.paths?.[path.replace(/\/$/, "") + "/目录.md"];
      if (id && byId[id]) a.href = href(byId[id]);
      else if (!fullIndexReady) {
        a.removeAttribute("href");
        a.dataset.kbRelPath = path;
      } else {
        a.removeAttribute("href");
        a.title = "归档中未包含此链接目标";
        a.classList.add("unavailable");
      }
    } catch {
      a.removeAttribute("href");
    }
  });
  if (item.personal || isGuest) $(".article-actions [data-save]").remove();
  $("#complete").onclick = () => {
    progress[item.id]
      ? delete progress[item.id]
      : (progress[item.id] = new Date().toISOString());
    setStore("progress", progress);
    $("#complete").innerHTML = articleAction(
      "complete",
      progress[item.id] ? "已学完" : "标记学完",
    );
    $("#complete").setAttribute("aria-pressed", !!progress[item.id]);
    $("#complete").classList.toggle("selected", !!progress[item.id]);
    toast(progress[item.id] ? "已记录学习进度" : "已取消完成标记");
  };
  $("#download").onclick = () =>
    download(item.title.replace(/[\\/:*?"<>|]/g, "_") + ".md", data.body);
  $("#copy-link").onclick = async () => {
    try {
      await navigator.clipboard.writeText(location.href);
      toast("链接已复制");
    } catch {
      toast("请复制浏览器地址栏中的链接");
    }
  };
  if (item.personal || can("edit"))
    mountRichEditor(
      item,
      async (result) => {
        await refreshFullIndex();
        toast(result.message);
        go(href(byId[result.id] || item), true);
      },
      toast,
    );
  if (!item.personal && !can("edit")) $("#edit-markdown").remove();
  const deleteButton = document.createElement("button");
  deleteButton.id = "delete-document";
  deleteButton.className = "outline-button danger-button";
  deleteButton.innerHTML = articleAction("trash", "删除文档");
  if (item.personal || can("delete"))
    $(".article-actions").append(deleteButton);
  deleteButton.onclick = async () => {
    deleteButton.disabled = true;
    try {
      const response = await fetch(`/api/articles/${item.id}`),
        data = await response.json();
      if (!response.ok) throw Error(data.message);
      const copies =
        data.copies > 1
          ? `\n知识库中有 ${data.copies} 份相同正文的源文件，将一并移入回收目录。`
          : "";
      if (
        !confirm(
          item.personal
            ? `确定删除个人文档「${item.title}」？删除后无法恢复。`
            : `确定删除「${item.title}」？${copies}\n文件可从回收目录恢复，未保存的编辑将被放弃。`,
        )
      )
        return;
      const deleted = await fetch(`/api/articles/${item.id}/delete`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            revision: data.revision,
            copies: data.copies,
          }),
        }),
        result = await deleted.json();
      if (!deleted.ok) throw Error(result.message);
      await refreshFullIndex();
      delete saved[item.id];
      delete progress[item.id];
      setStore("saved", saved);
      setStore("progress", progress);
      destroyRichEditor();
      go("/" + item.section, true);
      toast(result.message);
    } catch (error) {
      toast(error.message || "删除失败");
    } finally {
      deleteButton.disabled = false;
    }
  };
  if ($("#draft")) {
    const starter =
      data.body.match(
        /## 起步代码[\s\S]*?```(?:python|py)?\n([\s\S]*?)```/,
      )?.[1] || "# 在这里编写你的解法\n";
    const draft = $("#draft");
    draft.value = getStore("draft." + item.id, starter);
    const highlightDraft = mountDraftHighlight(draft);
    const save = () => {
      highlightDraft();
      if (!setStore("draft." + item.id, draft.value))
        toast("保存失败，请下载备份");
    };
    draft.oninput = save;
    draft.onkeydown = (e) => {
      if (e.key === "Tab") {
        e.preventDefault();
        draft.setRangeText(
          "    ",
          draft.selectionStart,
          draft.selectionEnd,
          "end",
        );
        save();
      }
    };
    $("#download-code").onclick = () => download("solution.py", draft.value);
    $("#reset-code").onclick = () => {
      if (confirm("恢复起步代码将替换当前草稿，是否继续？")) {
        draft.value = starter;
        save();
      }
    };
    if ($("#judge-code")) {
      $("#judge-code").onclick = async () => {
        const button = $("#judge-code"),
          panel = $("#judge-result");
        if (isGuest) {
          panel.hidden = false;
          panel.className = "judge-result failed";
          panel.textContent = "请先登录后再提交评测";
          return;
        }
        button.disabled = true;
        panel.hidden = false;
        panel.className = "judge-result running";
        panel.textContent = "正在沙箱中运行隐藏测试…";
        try {
          const response = await fetch("/api/judge", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ problemId: item.id, source: draft.value }),
          });
          const result = await response.json();
          const accepted = result.status === "accepted";
          panel.className =
            "judge-result " + (accepted ? "accepted" : "failed");
          panel.textContent =
            (accepted ? "✓ " : "✕ ") +
            result.message +
            " · " +
            (result.durationMs ?? "—") +
            " ms" +
            (result.output ? "\n\n程序输出：\n" + result.output : "");
          if (accepted) {
            progress[item.id] = new Date().toISOString();
            setStore("progress", progress);
            $("#complete").innerHTML = articleAction("complete", "已学完");
            $("#complete").setAttribute("aria-pressed", "true");
            $("#complete").classList.add("selected");
          }
        } catch {
          panel.className = "judge-result failed";
          panel.textContent = "评测服务不可用，请稍后重试";
        } finally {
          button.disabled = false;
        }
      };
    }
  }
}
async function render() {
  const sequence = ++renderSequence;
  clearArticleLoadingTimer();
  const s = route();
  if (s.section === "home" && !s.id) {
    if (location.pathname !== "/") {
      history.replaceState({}, "", "/");
    }
    destroyRichEditor();
    cleanupTocSpy?.();
    cleanupTocSpy = null;
    cleanupHome?.();
    cleanupHome = null;
    document.title = siteName;
    const fromLogin = pendingLoginTransition;
    pendingLoginTransition = false;
    try {
      if (!homeProfile) {
        homeProfile = (await api("/api/profile")).profile;
        if (sequence !== renderSequence) return;
      }
      const doMount = () => {
        document.body.classList.remove("signed-out");
        nav("home");
        cleanupHome = mountHome({
          container: $("#app"),
          profile: homeProfile,
          siteName,
          sectionCounts,
          isAdmin: currentUser.admin,
          onProfileUpdated: (updated) => {
            homeProfile = updated;
          },
          toast,
          intro: fromLogin,
        });
      };
      const loginCard = fromLogin
        ? document.querySelector(".login-card")
        : null;
      const reduced = window.matchMedia(
        "(prefers-reduced-motion: reduce)",
      ).matches;
      if (loginCard && document.startViewTransition && !reduced) {
        loginCard.style.viewTransitionName = "kb-card";
        try {
          const transition = document.startViewTransition(() => {
            doMount();
            const homeCard = document.querySelector(".home-card");
            if (homeCard) homeCard.style.viewTransitionName = "kb-card";
          });
          transition.finished
            .catch(() => {})
            .finally(() => {
              const homeCard = document.querySelector(".home-card");
              if (homeCard) homeCard.style.viewTransitionName = "";
            });
        } catch {
          loginCard.style.viewTransitionName = "";
          doMount();
        }
      } else {
        doMount();
      }
      startBackgroundWarmup();
    } catch (e) {
      document.body.classList.remove("signed-out");
      nav("home");
      if (sequence === renderSequence)
        $("#app").innerHTML =
          `<main id="main" class="empty"><h2>主页暂时无法打开</h2><p>${esc(e.message)}</p></main>`;
    } finally {
      if (sequence === renderSequence) syncScrollIndicators();
    }
    return;
  }
  pendingLoginTransition = false;
  document.body.classList.remove("signed-out");
  cleanupHome?.();
  cleanupHome = null;
  if (isGuest && s.section === "saved") {
    location.assign("/saved");
    return;
  }
  if (
    !s.id &&
    s.section !== "saved" &&
    s.section !== "learning" &&
    !sectionVisible(s.section)
  ) {
    const fallback = Object.keys(labels).find(
      (key) => key !== "saved" && sectionVisible(key),
    );
    if (!fallback && isGuest) {
      go("/", true);
      return;
    }
    s.section = fallback || "saved";
    s.featured = s.section === "papers" && defaultPapersFeatured();
    history.replaceState({}, "", listingUrl(s));
  }
  nav(s.section);
  document.title = `${s.id && byId[s.id] ? byId[s.id].title : labels[s.section] || siteName} · ${siteName}`;
  try {
    if (s.section === "learning" && !s.id) {
      if (!fullIndexReady && !loadedPartialScopes.has("learning")) {
        if (!index)
          $("#app").innerHTML = '<div class="loading">正在载入学习库…</div>';
        loadMarkdownRenderer().catch(() => {});
        prefetchLearningArticles().catch(() => {});
        await ensureSectionIndex("learning");
        if (sequence !== renderSequence) return;
      }
      const first = learningItems()[0];
      if (first) {
        history.replaceState({}, "", href(first));
        document.title = `${first.title} · ${siteName}`;
        await renderArticle(first, sequence);
        startBackgroundWarmup();
      } else {
        destroyRichEditor();
        $("#app").innerHTML =
          `<div class="layout learning-layout">${learningSidebar()}<main id="main" class="empty"><h2>还没有学习路径</h2><p>新建一份文档，开始整理学习路线。</p></main></div>`;
        bindLearningCreate();
        startBackgroundWarmup();
      }
      return;
    }
    if (s.id) {
      if (!byId[s.id] && !fullIndexReady) {
        await tryLoadCachedSummary();
        if (sequence !== renderSequence) return;
      }
      let item = byId[s.id];
      let prefetched = null;
      if (!item && !fullIndexReady) {
        articleLoadingTimer = setTimeout(() => {
          articleLoadingTimer = null;
          if (sequence === renderSequence) {
            $("#app").innerHTML =
              '<main id="main" class="loading">正在打开内容…</main>';
          }
        }, 120);
        const tasks = [
          fetch(`/data/articles/${encodeURIComponent(s.id)}.json?meta=1`),
          loadMarkdownRenderer(),
        ];
        if (s.section === "learning" && !loadedPartialScopes.has("learning")) {
          tasks.push(ensureSectionIndex("learning"));
          prefetchLearningArticles().catch(() => {});
        }
        let articleRes, renderer;
        try {
          [articleRes, renderer] = await Promise.all(tasks);
        } finally {
          clearArticleLoadingTimer();
        }
        if (sequence !== renderSequence) return;
        if (articleRes.ok) {
          const data = await articleRes.json();
          if (sequence !== renderSequence) return;
          item = data.item || (data.personal ? data : null);
          if (item) {
            byId[item.id] = item;
            syncTagColorsFromItems([item]);
            setCachedArticle(item.id, data);
            prefetched = { data, renderer };
            startBackgroundWarmup();
          }
        }
        if (!item) {
          await ensureFullSummaryIndex();
          if (sequence !== renderSequence) return;
          item = byId[s.id];
        }
      }
      if (!item) {
        $("#app").innerHTML =
          '<main id="main" class="empty"><h2>没有找到这篇内容</h2><a href="/">返回主页</a></main>';
        return;
      }
      if (
        item.section === "learning" &&
        !fullIndexReady &&
        !loadedPartialScopes.has("learning")
      ) {
        loadMarkdownRenderer().catch(() => {});
        prefetchLearningArticles().catch(() => {});
        await ensureSectionIndex("learning");
        if (sequence !== renderSequence) return;
      }
      nav(item.section);
      document.title = `${item.title} · ${siteName}`;
      await renderArticle(item, sequence, prefetched);
      startBackgroundWarmup();
    } else {
      const needsFull =
        s.scope === "all" ||
        !!s.q.trim() ||
        (s.section === "papers" && !s.featured);
      if (!fullIndexReady) {
        const cacheHit = await tryLoadCachedSummary();
        if (sequence !== renderSequence) return;
        if (!cacheHit) {
          if (needsFull) {
            if (!index)
              $("#app").innerHTML =
                '<div class="loading">正在载入学习库…</div>';
            await ensureFullSummaryIndex();
          } else {
            const scopeKey =
              s.section === "papers" && s.featured
                ? "papers:featured"
                : s.section;
            if (!loadedPartialScopes.has(scopeKey)) {
              $("#app").innerHTML =
                '<div class="loading">正在载入学习库…</div>';
              await ensureSectionIndex(s.section, { featured: s.featured });
            }
          }
          if (sequence !== renderSequence) return;
        }
      }
      if (s.q.trim()) await ensureSearchIndex();
      if (sequence !== renderSequence) return;
      renderList(s);
      startBackgroundWarmup();
    }
  } catch (e) {
    clearArticleLoadingTimer();
    if (sequence === renderSequence)
      $("#app").innerHTML =
        `<main id="main" class="empty"><h2>内容暂时无法打开</h2><p>${esc(e.message)}</p><a href="${s.section === "home" ? "/" : "/" + s.section}">返回</a></main>`;
  } finally {
    if (sequence === renderSequence) syncScrollIndicators();
  }
}
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  const openGroups = document.querySelectorAll(".news-facet-group[data-open]");
  if (!openGroups.length) return;
  openGroups.forEach((group) => {
    const shouldRestoreFocus = group.contains(document.activeElement);
    group.removeAttribute("data-open");
    const toggle = group.querySelector(".news-facet-toggle");
    toggle?.setAttribute("aria-expanded", "false");
    if (shouldRestoreFocus) toggle?.focus();
  });
});
document.addEventListener("click", async (e) => {
  if (!e.target.closest(".news-sidebar-links")) {
    document
      .querySelectorAll(".news-facet-group[data-open]")
      .forEach((group) => {
        group.removeAttribute("data-open");
        group
          .querySelector(".news-facet-toggle")
          ?.setAttribute("aria-expanded", "false");
      });
  }
  const newsCompany = e.target.closest("[data-news-company]");
  if (newsCompany) {
    const company = newsCompany.dataset.newsCompany;
    const current = route();
    if (current.section === "news" && !current.id) {
      update({
        company: current.company === company ? "" : company,
        tag: "",
        category: "",
      });
    } else {
      go(`/news?company=${encodeURIComponent(company)}`);
    }
    return;
  }
  const newsTag = e.target.closest("[data-news-tag]");
  if (newsTag) {
    const tagValue = newsTag.dataset.newsTag;
    const current = route();
    if (current.section === "news" && !current.id) {
      update({
        tag: current.tag === tagValue ? "" : tagValue,
        company: "",
        category: "",
      });
    } else {
      go(`/news?tag=${encodeURIComponent(tagValue)}`);
    }
    return;
  }
  const newsCategory = e.target.closest(".news-category-pill[data-category]");
  if (newsCategory) {
    const category = newsCategory.dataset.category;
    const current = route();
    if (current.section === "news" && !current.id) {
      update({
        category: current.category === category ? "" : category,
        company: "",
        tag: "",
      });
    } else {
      go(`/news?category=${encodeURIComponent(category)}`);
    }
    return;
  }
  const tag = e.target.closest("[data-saved-tag]");
  if (tag) {
    update({ category: "", tag: tag.dataset.savedTag, untagged: false });
    return;
  }
  const editTags = e.target.closest("[data-edit-tags]");
  if (editTags) {
    editBookmarkTags(editTags.dataset.editTags);
    return;
  }
  const external = e.target.closest("[data-remove-external]");
  if (external) {
    const next = externalBookmarks.filter(
      (item) => item.id !== external.dataset.removeExternal,
    );
    try {
      await queueWrite("externalBookmarks", next);
      externalBookmarks = next;
      toast("已移除网络文章收藏");
      render();
    } catch {}
    return;
  }
  const b = e.target.closest("[data-save]");
  if (b) {
    await toggleSaved(b.dataset.save);
    return;
  }
  const a = e.target.closest("a[href]");
  if (
    !a ||
    e.defaultPrevented ||
    e.button !== 0 ||
    e.metaKey ||
    e.ctrlKey ||
    e.shiftKey ||
    e.altKey ||
    a.target ||
    a.hasAttribute("download") ||
    a.getAttribute("href").startsWith("#")
  )
    return;
  const url = new URL(a.href);
  if (
    url.origin === location.origin &&
    (Object.hasOwn(labels, url.pathname.slice(1)) || url.pathname === "/")
  ) {
    e.preventDefault();
    go(url.pathname + url.search);
  }
});
let lastPrefetchTarget = null;
function prefetchLinkIntent(event) {
  const a = event.target?.closest?.("a[href]");
  if (!a || (event.type !== "pointerdown" && a === lastPrefetchTarget)) return;
  if (
    a.target ||
    a.hasAttribute("download") ||
    a.getAttribute("href")?.startsWith("#")
  )
    return;
  lastPrefetchTarget = a;
  let url;
  try {
    url = new URL(a.href);
  } catch {
    return;
  }
  if (url.origin !== location.origin) return;
  const slug = url.pathname.slice(1);
  if (!Object.hasOwn(labels, slug)) return;
  const id = url.searchParams.get("id");
  if (slug === "learning" && !id) {
    warmLearningSection();
  } else if (id) {
    prefetchArticle(id);
  }
}
document.addEventListener("pointerover", prefetchLinkIntent, { passive: true });
document.addEventListener("focusin", prefetchLinkIntent, { passive: true });
document.addEventListener("pointerdown", prefetchLinkIntent, { passive: true });
window.addEventListener("popstate", render);
if (bootstrap?.user && Array.isArray(bootstrap.learningItems)) {
  mergePartialIndex(
    {
      generatedAt: "",
      items: bootstrap.learningItems,
      paths: bootstrap.learningPaths || {},
      sections: [],
    },
    "learning",
  );
}
if (
  bootstrap?.user &&
  bootstrap.learningArticles &&
  typeof bootstrap.learningArticles === "object"
) {
  for (const [id, data] of Object.entries(bootstrap.learningArticles)) {
    setCachedArticle(id, data);
  }
  if (bootstrap.learningArticlesComplete) {
    learningBundleLoadedVersion = indexVersion || "loaded";
    if (indexVersion) {
      writeCachedLearningBundle(
        cacheUserId,
        indexVersion,
        bootstrap.learningArticles,
      ).catch(() => {});
    }
  }
}
if (
  bootstrap?.user &&
  bootstrap.initialArticle?.id &&
  bootstrap.initialArticle.data
) {
  setCachedArticle(bootstrap.initialArticle.id, bootstrap.initialArticle.data);
  if (bootstrap.initialArticle.item) {
    byId[bootstrap.initialArticle.item.id] = bootstrap.initialArticle.item;
    syncTagColorsFromItems([bootstrap.initialArticle.item]);
  }
}
await render();
