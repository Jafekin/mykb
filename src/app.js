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
import { sortBookmarks } from "./bookmark-order.js";
import { sortEntries, sortOptions } from "./list-order.js";
import {
  documentCategory,
  problemCollections,
  problemGroup,
  problemSubcategory,
} from "./problem-categories.js";
import { marked } from "marked";
import DOMPurify from "dompurify";
import katex from "katex";
import hljs from "highlight.js/lib/common";
import "./code-highlight.css";
import { mountDraftHighlight } from "./draft-highlight.js";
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
import { requireSession, mountAccountMenu, api } from "./account-ui.js";
import { mountPageScroll } from "./page-scroll.js";
const syncScrollIndicators = mountPageScroll();
let cleanupTocSpy = null;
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
applyAccentTheme("blue");
const { siteName, siteLogo } = await api("/api/config");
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
const { user: currentUser, state: accountState } =
  await requireSession(siteName);
const can = (action) =>
  currentUser.admin || currentUser.permissions[action] === true;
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
  learning: "学习路径",
  interview: "面试题",
  problems: "手撕题",
  saved: "我的收藏",
};
const english = {
  interview: "Interview Collection",
  problems: "Learn by Coding",
  learning: "Learning Paths",
  papers: "Research Library",
  notes: "Personal Notes",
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
  index,
  byId;
let searchText, searchVersion, searchLoading;
async function ensureSearchIndex() {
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
mountAccountMenu(currentUser, headerActions, flushPersonal);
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
    const refreshed = await fetch("/data/index.json?view=summary");
    if (!refreshed.ok) throw Error("索引已重建，请刷新网页加载");
    index = await refreshed.json();
    byId = Object.fromEntries(index.items.map((item) => [item.id, item]));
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
function route() {
  const p = new URL(location.href);
  return {
    section: labels[p.pathname.slice(1)] ? p.pathname.slice(1) : "interview",
    id: p.searchParams.get("id"),
    q: p.searchParams.get("q") || "",
    category: p.searchParams.get("category") || "",
    tag: p.searchParams.get("tag") || "",
    untagged: p.searchParams.get("untagged") === "1",
    scope: p.searchParams.get("scope") || "current",
    sort: p.searchParams.get("sort") || "",
    difficulty: p.searchParams.get("difficulty") || "",
    done: p.searchParams.get("done") === "1",
    featured:
      p.pathname === "/papers" && p.searchParams.get("featured") !== "0",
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
  for (const k of ["q", "category", "difficulty", "group", "tag", "sort"])
    if (s[k]) p.set(k, s[k]);
  if (s.scope === "all") p.set("scope", "all");
  if (s.done) p.set("done", "1");
  if (s.section === "papers" && !s.featured) p.set("featured", "0");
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
function mathHTML(text, displayMode) {
  try {
    return katex.renderToString(text.replace(/\\\\(?=[a-zA-Z])/g, "\\"), {
      displayMode,
      throwOnError: false,
      strict: "ignore",
      trust: false,
    });
  } catch {
    return esc(text);
  }
}
marked.use({
  extensions: [
    {
      name: "mathBlock",
      level: "block",
      start: (s) => s.indexOf("$$"),
      tokenizer(s) {
        const m = /^\$\$([\s\S]+?)\$\$(?:\n|$)/.exec(s);
        if (m) return { type: "mathBlock", raw: m[0], text: m[1] };
      },
      renderer(t) {
        return mathHTML(t.text, true);
      },
    },
    {
      name: "mathInline",
      level: "inline",
      start: (s) => s.indexOf("$"),
      tokenizer(s) {
        const m = /^\$\$([\s\S]+?)\$\$|^\$([^$\n]+?)\$/.exec(s);
        if (m)
          return {
            type: "mathInline",
            raw: m[0],
            text: m[1] || m[2],
            display: !!m[1],
          };
      },
      renderer(t) {
        return mathHTML(t.text, t.display);
      },
    },
  ],
});
marked.use({
  renderer: {
    code({ text, lang }) {
      const language = (lang || "").trim().split(/\s+/)[0].toLowerCase();
      let html = esc(text);
      if (text.length <= 100000) {
        if (language && hljs.getLanguage(language))
          html = hljs.highlight(text, { language, ignoreIllegals: true }).value;
        else if (!language)
          html = hljs.highlightAuto(text, [
            "python",
            "javascript",
            "typescript",
            "cpp",
            "java",
            "bash",
            "json",
            "sql",
          ]).value;
      }
      return `<pre data-lang="${esc((language || "CODE").toUpperCase())}"><code class="hljs${language ? " language-" + esc(language) : ""}">${html}\n</code></pre>`;
    },
  },
});
function markdown(s) {
  return DOMPurify.sanitize(marked.parse(s), {
    ADD_TAGS: ["annotation", "semantics"],
    ADD_ATTR: ["encoding"],
  });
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
function nav(section) {
  $(".brand-home").href =
    "/" +
    (Object.keys(labels).find(
      (key) =>
        key !== "saved" && index.items.some((item) => item.section === key),
    ) || "saved");
  $("#nav").innerHTML = Object.entries(labels)
    .filter(
      ([key]) =>
        key === "saved" || index.items.some((item) => item.section === key),
    )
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
  return `<article class="card"${progress[item.id] ? ' data-done="1"' : ""}>${item.personal ? "" : `<button class="card-save ${saved[item.id] ? "saved" : ""}" data-save="${item.id}" aria-label="收藏 ${esc(item.title)}" aria-pressed="${!!saved[item.id]}">${actionIcon("save")}</button>`}<a href="${href(item)}"><div class="card-meta">${item.section === "papers" ? paperCategoryBadge(item.category) : documentTag(item)}${item.difficulty ? `<span class="tag ${esc(item.difficulty.toLowerCase())}">${esc(item.difficulty)}</span>` : ""}${item.judgeable ? '<span class="tag accent">可评测</span>' : ""}${progress[item.id] ? '<span class="tag accent">✓ 已学完</span>' : ""}${item.date ? `<span class="card-date">${esc(item.date.slice(0, 10))}</span>` : ""}${modifiedTime(item)}</div><h2>${esc(item.title)}</h2>${item.section === "interview" ? "" : `<p>${esc(item.excerpt)}</p>`}<div class="card-footer"><span>${labels[item.section]}</span><span class="read">${item.section === "problems" ? "开始练习" : "开始阅读"}${actionIcon("arrowUpRight", "read-arrow")}</span></div></a></article>`;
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
    `<div class="layout"><aside class="sidebar"><p class="side-label">${s.section === "papers" ? "研究领域" : "内容分类"}</p><div class="side-links"><button data-category="" class="${!s.category ? "active" : ""}">全部内容 <span class="count">${base.length + (s.section === "saved" ? externalBookmarks.length : 0)}</span></button>${cats.map((c) => `<button data-category="${esc(c)}" class="${c === s.category ? "active" : ""}">${categoryLabel(c)}<span class="count">${c === "网络文章" ? externalBookmarks.length : base.filter((x) => x.category === c).length}</span></button>`).join("")}</div><div class="study-box"><strong>一点一滴，持续进步</strong><div class="progress-track"><span style="width:${base.length ? (finished / base.length) * 100 : 0}%"></span></div><p class="study-ratio">已完成 <span>${finished} / ${base.length}</span> 篇</p><p>收藏与学习进度保存在你的账号中。</p><button class="outline-button" id="export" style="margin-top:14px">导出学习记录</button></div></aside><main id="main"><div class="page-title"><div class="page-title-main"><h1>${labels[s.section]}</h1><div class="masthead-sub"><p class="eyebrow">${english[s.section]}</p><span class="masthead-line" aria-hidden="true"></span><span class="masthead-tally" aria-hidden="true"><b id="masthead-num">00</b><em>ENTRIES</em></span></div></div>${["interview", "problems"].includes(s.section) ? `<button class="outline-button" id="random">${articleAction("random", "随机一题")}</button>` : ""}</div><form class="toolbar" id="search-form"><div class="search-wrap">${articleAction("search", "")}<input id="search" type="search" placeholder="搜索标题、知识点或正文…" aria-label="搜索内容" value="${esc(s.q)}"></div><select id="sort" aria-label="排列顺序"><option value="">排列顺序</option>${sortOptions(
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
  newButton.className = ["notes", "interview", "problems", "learning"].includes(
    s.section,
  )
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
  actions.append(newButton);
  if (s.section === "papers") {
    const featuredButton = document.createElement("button");
    featuredButton.id = "today-papers";
    featuredButton.className = "outline-button paper-featured-button";
    featuredButton.innerHTML = articleAction("sparkles", "今日精选");
    featuredButton.setAttribute("aria-pressed", String(s.featured));
    featuredButton.title = "显示最近七天（含今天）发布的论文，再次点击显示全部";
    featuredButton.onclick = () =>
      update({ featured: !s.featured, scope: "current", sort: "created-desc" });
    actions.append(featuredButton);
  }
  if (s.section === "saved") {
    const personalButton = document.createElement("button");
    personalButton.id = "new-document";
    personalButton.className = "outline-button";
    personalButton.innerHTML = articleAction("plus", "新建文档");
    newButton.className = "primary-button";
    actions.insertBefore(personalButton, newButton);
    personalButton.onclick = () =>
      openNewDocument(index, "saved", "", async (result) => {
        const response = await fetch("/data/index.json?view=summary");
        if (!response.ok) throw Error("文档已创建，请刷新页面");
        index = await response.json();
        byId = Object.fromEntries(index.items.map((item) => [item.id, item]));
        searchText = undefined;
        toast(result.message);
        go(href(byId[result.id]));
      }).catch((error) => toast(error.message));
  }
  $(".page-title").append(actions);
  if (s.section !== "saved" && !can("create")) newButton.remove();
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
          openNewDocument(
            index,
            s.section,
            s.group === "traditional" ? "传统算法" : s.category,
            async (result) => {
              const response = await fetch("/data/index.json?view=summary");
              if (!response.ok)
                throw Error("文档已创建，索引加载失败，请刷新页面");
              index = await response.json();
              byId = Object.fromEntries(
                index.items.map((item) => [item.id, item]),
              );
              toast(result.message);
              go(href(byId[result.id]));
            },
          ).catch((error) => toast("编辑器加载失败：" + error.message));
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
              `${x.title} ${x.excerpt}`.toLowerCase()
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
    const visible = sortEntries(
      entries,
      s.sort ||
        (s.section === "saved"
          ? ""
          : s.section === "papers"
            ? "created-desc"
            : "modified-desc"),
      saved,
    );
    const pages = Math.max(1, Math.ceil(visible.length / 18));
    s.page = Math.min(s.page, pages);
    const mastheadNum = $("#masthead-num");
    if (mastheadNum)
      mastheadNum.textContent = String(visible.length).padStart(2, "0");
    $("#result-count").textContent =
      `${s.q ? "搜索结果 · " : ""}${visible.length.toLocaleString()} 篇内容${s.category ? " / " + s.category : ""}${s.tag ? " / 标签：" + s.tag : s.untagged ? " / 未打标签" : ""}`;
    $("#results").innerHTML = visible.length
      ? `<div class="cards ${["learning", "papers"].includes(s.section) ? "grid-cards" : ""} ${s.section === "saved" ? "saved-cards" : ""}" style="--start:${(s.page - 1) * 18}">${visible
          .slice((s.page - 1) * 18, s.page * 18)
          .map((entry) =>
            entry.type === "external"
              ? `<div class="saved-entry">${externalCard(entry.item)}${tagControls("external:" + entry.item.id)}</div>`
              : s.section === "saved"
                ? `<div class="saved-entry">${card(entry.item)}${tagControls("local:" + entry.item.id)}</div>`
                : card(entry.item),
          )
          .join("")}</div>`
      : `<div class="empty"><h2>${s.section === "saved" && !s.q && !s.tag && !s.untagged && !s.category && !s.difficulty && !s.done ? "还没有收藏" : "没有匹配的内容"}</h2><p>${s.section === "saved" && !s.q && !s.tag && !s.untagged && !s.category && !s.difficulty && !s.done ? "新建自己的文档、收藏站内内容，或添加网络文章外链。" : "试试其他关键词，或清除筛选。"}</p><button class="outline-button" id="clear">${s.section === "saved" && !base.length && !externalBookmarks.length ? "浏览面试题" : "清除筛选"}</button></div>`;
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
              ? "interview"
              : s.section),
        );
  };
  draw();
  document.querySelectorAll("[data-category]").forEach(
    (b) =>
      (b.onclick = () =>
        update({
          category: b.dataset.category,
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
      openNewDocument(index, "learning", "", async (result) => {
        const response = await fetch("/data/index.json?view=summary");
        if (!response.ok) throw Error("文档已创建，请刷新页面");
        index = await response.json();
        byId = Object.fromEntries(index.items.map((item) => [item.id, item]));
        searchText = undefined;
        toast(result.message);
        go(href(byId[result.id]));
      }).catch((error) => toast(error.message));
}
async function renderArticle(item, sequence) {
  destroyRichEditor();
  cleanupTocSpy?.();
  cleanupTocSpy = null;
  $("#app").innerHTML = '<main id="main" class="loading">正在打开内容…</main>';
  const response = await fetch(`/data/articles/${item.id}.json`);
  if (!response.ok) throw Error("内容文件未找到");
  const data = await response.json();
  if (sequence !== renderSequence) return;
  setStore("last", item.id);
  const sourceBody = data.body.replace(/^# .*(?:\r?\n|$)/, "");
  const paper =
    item.section === "papers" && !item.isIndex
      ? paperHeader(item, sourceBody)
      : null;
  const body = paper ? paper.body : sourceBody;
  const answerAt =
    item.section === "interview" ? body.indexOf("## 参考答案") : -1;
  const rendered =
    answerAt >= 0
      ? markdown(body.slice(0, answerAt)) +
        `<details class="answer"><summary>查看参考答案</summary>${markdown(body.slice(answerAt))}</details>`
      : markdown(body);
  $("#app").innerHTML =
    `<div class="detail-layout"><main id="main"><div class="breadcrumb"><a href="/${item.section}">${labels[item.section]}</a><span> / </span><a href="/${item.section}?category=${encodeURIComponent(item.category)}">${esc(item.category)}</a><span> / 阅读</span></div><article class="article-card">${paper ? paper.html : `${documentTag(item)}${item.difficulty ? ` <span class="tag ${esc(item.difficulty.toLowerCase())}">${esc(item.difficulty)}</span>` : ""}<h1 class="article-title">${esc(item.title)}</h1>`}<div class="article-actions"><button class="outline-button ${saved[item.id] ? "selected" : ""}" data-save="${item.id}" aria-pressed="${!!saved[item.id]}">${articleAction("save", saved[item.id] ? "已收藏" : "收藏")}</button><button class="outline-button ${progress[item.id] ? "selected" : ""}" id="complete" aria-pressed="${!!progress[item.id]}">${articleAction("complete", progress[item.id] ? "已学完" : "标记学完")}</button><button class="outline-button" id="download">${articleAction("download", "下载 Markdown")}</button><button class="outline-button" id="copy-link">${articleAction("copy", "复制链接")}</button><button class="outline-button" id="edit-markdown">${articleAction("edit", "编辑文章")}</button></div><div class="prose" id="article-body"></div><section class="markdown-editor" id="markdown-editor" hidden><div class="markdown-editor-head"><div><h2>编辑 Markdown</h2><p>保存后将直接更新知识库中的原始文件。</p></div><div class="markdown-editor-actions"><button class="outline-button" id="markdown-preview">预览</button><button class="primary-button" id="save-markdown">保存修改</button></div></div><textarea id="markdown-source" spellcheck="false" aria-label="Markdown 内容"></textarea><div class="prose markdown-preview" id="markdown-preview-body" hidden></div><p class="markdown-status" id="markdown-status">尚未保存</p></section>${item.section === "problems" && !item.isIndex && !["专题合集", "公司合集"].includes(item.category) ? `<section class="editor"><div class="editor-head"><h2>我的练习草稿</h2><span class="editor-badge" aria-hidden="true">PYTHON<span class="editor-caret">▍</span></span></div><textarea id="draft" spellcheck="false" aria-label="练习代码草稿"></textarea><div class="editor-toolbar">${item.judgeable ? '<button class="primary-button" id="judge-code">▶ 提交评测</button>' : '<button class="outline-button" disabled>暂未配置自动评测</button>'}<button class="outline-button" id="download-code">下载代码</button><button class="outline-button" id="reset-code">恢复起步代码</button></div><div id="judge-result" class="judge-result" hidden></div></section>` : ""}</article></main><aside class="toc"><div class="section-rule"></div><h3>CONTENTS · 本页目录</h3><div id="toc-links"></div><hr><a class="back-to-section" href="/${item.section}">${articleAction("back", `返回 ${labels[item.section]}`)}</a></aside></div>`;
  if (item.section === "learning") {
    const layout = $(".detail-layout");
    layout.className = "layout learning-layout";
    layout.insertAdjacentHTML("afterbegin", learningSidebar(item.id));
    $(".breadcrumb").remove();
    $(".article-card > .colored-tag")?.remove();
    // Keep the existing heading navigation within the reading pane.
    $(".toc").hidden = true;
    bindLearningCreate();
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
  const tocPairs = [];
  article.querySelectorAll("h1,h2,h3").forEach((h, i) => {
    h.id = "heading-" + i;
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
    $("#toc-links").append(a);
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
        index.paths[path] || index.paths[path.replace(/\/$/, "") + "/目录.md"];
      if (id) a.href = href(byId[id]);
      else {
        a.removeAttribute("href");
        a.title = "归档中未包含此链接目标";
        a.classList.add("unavailable");
      }
    } catch {
      a.removeAttribute("href");
    }
  });
  if (item.personal) $(".article-actions [data-save]").remove();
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
        const response = await fetch("/data/index.json?view=summary");
        index = await response.json();
        byId = Object.fromEntries(index.items.map((x) => [x.id, x]));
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
      const refreshed = await fetch("/data/index.json?view=summary");
      if (!refreshed.ok) throw Error("文档已删除，请刷新网页更新列表");
      index = await refreshed.json();
      byId = Object.fromEntries(index.items.map((x) => [x.id, x]));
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
  const s = route();
  if (
    !s.id &&
    s.section !== "saved" &&
    s.section !== "learning" &&
    !index.items.some((item) => item.section === s.section)
  ) {
    s.section =
      Object.keys(labels).find(
        (key) =>
          key !== "saved" && index.items.some((item) => item.section === key),
      ) || "saved";
    history.replaceState({}, "", listingUrl(s));
  }
  nav(s.section);
  document.title = `${s.id && byId[s.id] ? byId[s.id].title : labels[s.section]} · ${siteName}`;
  try {
    if (s.section === "learning" && !s.id) {
      const first = learningItems()[0];
      if (first) {
        history.replaceState({}, "", href(first));
        document.title = `${first.title} · ${siteName}`;
        await renderArticle(first, sequence);
      } else {
        destroyRichEditor();
        $("#app").innerHTML =
          `<div class="layout learning-layout">${learningSidebar()}<main id="main" class="empty"><h2>还没有学习路径</h2><p>新建一份文档，开始整理学习路线。</p></main></div>`;
        bindLearningCreate();
      }
      return;
    }
    if (s.id) {
      const item = byId[s.id];
      if (!item) {
        $("#app").innerHTML =
          '<main id="main" class="empty"><h2>没有找到这篇内容</h2><a href="/interview">返回面试题</a></main>';
        return;
      }
      nav(item.section);
      await renderArticle(item, sequence);
    } else {
      if (s.q.trim()) await ensureSearchIndex();
      if (sequence !== renderSequence) return;
      renderList(s);
    }
  } catch (e) {
    if (sequence === renderSequence)
      $("#app").innerHTML =
        `<main id="main" class="empty"><h2>内容暂时无法打开</h2><p>${esc(e.message)}</p><a href="/${s.section}">返回栏目</a></main>`;
  } finally {
    if (sequence === renderSequence) syncScrollIndicators();
  }
}
document.addEventListener("click", async (e) => {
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
    (/^\/(interview|problems|learning|papers|notes|saved)$/.test(
      url.pathname,
    ) ||
      url.pathname === "/")
  ) {
    e.preventDefault();
    go(url.pathname + url.search);
  }
});
window.addEventListener("popstate", render);
try {
  const r = await fetch("/data/index.json?view=summary");
  if (!r.ok) throw Error("索引加载失败");
  index = await r.json();
  registerTagColors([
    ...index.items.map((item) => documentCategory(item).key),
    ...index.items.map((item) => `${item.section}/${item.category}`),
    "problems/group:traditional",
    "problems/group:other",
    ...Object.values(labels),
    ...Object.values(savedTags).flat(),
    "传统算法",
    "知识点合集",
    "网络文章",
  ]);
  byId = Object.fromEntries(index.items.map((x) => [x.id, x]));
  await render();
} catch (e) {
  $("#app").innerHTML =
    `<main id="main" class="empty"><h2>学习库未能载入</h2><p>${esc(e.message)}。请确认本地服务正在运行。</p><button class="outline-button" onclick="location.reload()">重新加载</button></main>`;
}
