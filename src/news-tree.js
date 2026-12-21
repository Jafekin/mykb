import { actionIcon } from "./article-action.js";
import { categoryDot, tagClass } from "./category-tag.js";
import { safeLink } from "./external-bookmarks.js";

const esc = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (char) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[char],
  );

const WEEKDAYS = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];

function beijingDateParts(date) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: "Asia/Shanghai",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(date)
      .map(({ type, value }) => [type, value]),
  );
  return {
    year: parts.year,
    month: parts.month,
    day: parts.day,
    clock: `${parts.hour}:${parts.minute}`,
  };
}

function dayNumber(year, month, day) {
  return Math.floor(
    Date.UTC(Number(year), Number(month) - 1, Number(day)) / 86400000,
  );
}

function relativeDayLabel(year, month, day, todayParts) {
  const diff =
    dayNumber(todayParts.year, todayParts.month, todayParts.day) -
    dayNumber(year, month, day);
  if (diff === 0) return "今天";
  if (diff === 1) return "昨天";
  if (diff === 2) return "前天";
  return "";
}

function weekdayLabel(year, month, day) {
  const index = new Date(
    Date.UTC(Number(year), Number(month) - 1, Number(day)),
  ).getUTCDay();
  return WEEKDAYS[index] || "";
}

export function newsTimestamp(item, sortOrder = "created-desc") {
  const useModified = String(sortOrder).startsWith("modified");
  if (!useModified && item.date) {
    const match = String(item.date).match(
      /^(\d{4})-(\d{2})-(\d{2})(?:\s+(\d{2}:\d{2}))?/,
    );
    if (match) {
      const [, year, month, day, clock = ""] = match;
      return {
        year,
        month,
        day,
        clock,
        monthKey: `${year}-${month}`,
        monthLabel: `${year} · ${Number(month)}月`,
        dayKey: `${year}-${month}-${day}`,
        dayLabel: `${month}-${day}`,
        weekday: weekdayLabel(year, month, day),
        fullDate: `${year}-${month}-${day}`,
      };
    }
  }
  const raw = useModified ? item.modifiedAt : item.createdAt || item.modifiedAt;
  const parsed = new Date(raw);
  if (!Number.isNaN(parsed.getTime())) {
    const { year, month, day, clock } = beijingDateParts(parsed);
    return {
      year,
      month,
      day,
      clock,
      monthKey: `${year}-${month}`,
      monthLabel: `${year} · ${Number(month)}月`,
      dayKey: `${year}-${month}-${day}`,
      dayLabel: `${month}-${day}`,
      weekday: weekdayLabel(year, month, day),
      fullDate: `${year}-${month}-${day}`,
    };
  }
  return {
    year: "",
    month: "",
    day: "",
    clock: "",
    monthKey: "undated",
    monthLabel: "未标注时间",
    dayKey: "undated",
    dayLabel: "未标注",
    weekday: "",
    fullDate: "",
  };
}

export function collectNewsFacets(items) {
  const companyCounts = new Map();
  const tagCounts = new Map();
  for (const item of items) {
    for (const company of item.companies || []) {
      companyCounts.set(company, (companyCounts.get(company) || 0) + 1);
    }
    for (const tag of item.tags || []) {
      tagCounts.set(tag, (tagCounts.get(tag) || 0) + 1);
    }
  }
  const sortFacet = (map) =>
    [...map.entries()].sort(
      (a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "zh-CN"),
    );
  return {
    companies: sortFacet(companyCounts),
    tags: sortFacet(tagCounts),
  };
}

function newsPills(item, activeCompany = "", activeTag = "") {
  const companies = (item.companies || []).map(
    (company) =>
      `<button type="button" class="tag news-pill news-company-pill ${tagClass(`news/company/${company}`)}${activeCompany === company ? " is-active" : ""}" data-news-company="${esc(company)}" title="仅看 ${esc(company)} 的新闻树">${esc(company)}</button>`,
  );
  const tags = (item.tags || []).map(
    (tag) =>
      `<button type="button" class="tag news-pill news-tag-pill ${tagClass(`news/tag/${tag}`)}${activeTag === tag ? " is-active" : ""}" data-news-tag="${esc(tag)}" title="仅看「${esc(tag)}」标签的新闻树">${esc(tag)}</button>`,
  );
  const category =
    item.category &&
    item.category !== "综合" &&
    !(item.tags || []).includes(item.category) &&
    !(item.companies || []).includes(item.category)
      ? `<button type="button" class="tag news-pill news-category-pill ${tagClass(`news/${item.category}`)}" data-category="${esc(item.category)}">${esc(item.category)}</button>`
      : "";
  return companies.join("") + tags.join("") + category;
}

function newsNode(item, stamp, options) {
  const {
    saved,
    progress,
    activeCompany,
    activeTag,
    href,
    showFullDate,
    canSave = true,
  } = options;
  const timeText = showFullDate
    ? [stamp.fullDate, stamp.clock].filter(Boolean).join(" ") || "未标注时间"
    : stamp.clock || stamp.dayLabel;
  const timeAttr = stamp.fullDate
    ? `${stamp.fullDate}${stamp.clock ? "T" + stamp.clock + "+08:00" : ""}`
    : item.createdAt || item.modifiedAt || "";
  const pills = newsPills(item, activeCompany, activeTag);
  const doneBadge = progress[item.id]
    ? '<span class="tag accent">✓ 已读</span>'
    : "";
  const sourceLabel = item.source
    ? `<span class="news-node-source">来源 · ${esc(item.source)}</span>`
    : `<span class="news-node-source">${esc(item.category || "综合")}</span>`;
  return `<article class="news-node"${progress[item.id] ? ' data-done="1"' : ""}>${item.personal || !canSave ? "" : `<button class="card-save ${saved[item.id] ? "saved" : ""}" data-save="${item.id}" aria-label="收藏 ${esc(item.title)}" aria-pressed="${!!saved[item.id]}">${actionIcon("save")}</button>`}<div class="news-node-meta"><time class="news-node-time" datetime="${esc(timeAttr)}">${esc(timeText)}</time>${pills}${doneBadge}</div><a class="news-node-link" href="${href(item)}"><h2>${esc(item.title)}</h2>${item.excerpt ? `<p>${esc(item.excerpt)}</p>` : ""}<div class="news-node-footer">${sourceLabel}<span class="read">阅读详情${actionIcon("arrowUpRight", "read-arrow")}</span></div></a></article>`;
}

export function renderNewsTree(entries, options) {
  const { sort = "created-desc" } = options;
  const todayParts = beijingDateParts(new Date());
  if (String(sort).startsWith("title")) {
    return `<div class="news-tree news-tree-flat"><ol class="news-tree-items">${entries
      .map(({ item }) => {
        const stamp = newsTimestamp(item, "created-desc");
        return `<li class="news-tree-branch">${newsNode(item, stamp, { ...options, showFullDate: true })}</li>`;
      })
      .join("")}</ol></div>`;
  }
  const months = [];
  const monthMap = new Map();
  for (const { item } of entries) {
    const stamp = newsTimestamp(item, sort);
    let month = monthMap.get(stamp.monthKey);
    if (!month) {
      month = {
        key: stamp.monthKey,
        label: stamp.monthLabel,
        total: 0,
        days: [],
        dayMap: new Map(),
      };
      monthMap.set(stamp.monthKey, month);
      months.push(month);
    }
    let day = month.dayMap.get(stamp.dayKey);
    if (!day) {
      day = {
        key: stamp.dayKey,
        label: stamp.dayLabel,
        fullDate: stamp.fullDate,
        weekday: stamp.weekday,
        relative: stamp.year
          ? relativeDayLabel(stamp.year, stamp.month, stamp.day, todayParts)
          : "",
        items: [],
      };
      month.dayMap.set(stamp.dayKey, day);
      month.days.push(day);
    }
    day.items.push({ item, stamp });
    month.total += 1;
  }
  const direction = sort.endsWith("-asc") ? "asc" : "desc";
  return `<div class="news-tree" data-order="${direction}">${months
    .map(
      (month) =>
        `<details class="news-tree-month" open><summary class="news-tree-month-head"><span class="news-tree-month-node" aria-hidden="true"></span><span class="news-tree-month-title">${esc(month.label)}</span><span class="news-tree-month-line" aria-hidden="true"></span><span class="news-tree-month-count">${month.total} 条</span></summary><div class="news-tree-days">${month.days
          .map(
            (day) =>
              `<section class="news-tree-day"><div class="news-tree-day-head"><span class="news-tree-day-node" aria-hidden="true"></span><time class="news-tree-day-date" datetime="${esc(day.fullDate)}">${esc(day.label)}</time>${day.weekday ? `<span class="news-tree-day-week">${esc(day.weekday)}</span>` : ""}${day.relative ? `<span class="news-tree-day-rel">${esc(day.relative)}</span>` : ""}<span class="news-tree-day-count">${day.items.length} 条</span></div><ol class="news-tree-items">${day.items
                .map(
                  ({ item, stamp }) =>
                    `<li class="news-tree-branch">${newsNode(item, stamp, { ...options, showFullDate: false })}</li>`,
                )
                .join("")}</ol></section>`,
          )
          .join("")}</div></details>`,
    )
    .join("")}</div>`;
}

export function newsHeader(item, source) {
  const lines = source.split(/\r?\n/);
  const firstSection = lines.findIndex((line) => /^##\s/.test(line));
  const end = firstSection < 0 ? lines.length : firstSection;
  const removed = new Set();
  for (let i = 0; i < end; i++) {
    if (
      /^\s*(?:[-*]\s+)?\*\*(?:发布时间|时间|发布日期|公司|机构|公司\/机构|标签|主题|话题|来源|原文|出处|分类)(?:[：:]\*\*|\*\*[：:])/.test(
        lines[i],
      )
    ) {
      removed.add(i);
    }
  }
  const pills = newsPills(item);
  const stamp = newsTimestamp(item, "created-desc");
  const dateDisplay = stamp.fullDate
    ? `${stamp.fullDate.replaceAll("-", "/")}${stamp.clock ? " " + stamp.clock : ""}`
    : "";
  const safeUrl = item.sourceUrl ? safeLink(item.sourceUrl) : "";
  const metaParts = [];
  if (dateDisplay)
    metaParts.push(
      `<time datetime="${esc(item.createdAt || stamp.fullDate)}">${esc(dateDisplay)}</time>`,
    );
  if (safeUrl)
    metaParts.push(
      `<a class="news-source-link" href="${esc(safeUrl)}" target="_blank" rel="noopener noreferrer">来源：${esc(item.source || safeUrl)}${actionIcon("arrowUpRight", "read-arrow")}</a>`,
    );
  else if (item.source)
    metaParts.push(
      `<span class="news-source-text">来源：${esc(item.source)}</span>`,
    );
  return {
    html: `<div class="news-heading">${pills ? `<div class="news-heading-tags">${pills}</div>` : ""}<h1 class="article-title news-title">${esc(item.title)}</h1>${metaParts.length ? `<div class="news-meta">${metaParts.join("")}</div>` : ""}</div>`,
    body: lines
      .filter((_, i) => !removed.has(i))
      .join("\n")
      .trimStart(),
  };
}

export function newsSidebarFacetButton(
  kind,
  label,
  count,
  active,
  extra = false,
) {
  const key = `news/${kind}/${label}`;
  const attr =
    kind === "company"
      ? `data-news-company="${esc(label)}"`
      : `data-news-tag="${esc(label)}"`;
  return `<button type="button" ${attr}${extra ? ' data-news-extra="1"' : ""} class="${active ? "active" : ""}"><span class="category-label">${categoryDot(label, key)}${esc(label)}</span><span class="count">${count}</span></button>`;
}

export function renderNewsFacetGroup({
  kind,
  label,
  activePrefix,
  entries,
  activeValue = "",
  renderButton,
  showSublabel = true,
  desktopLimit = 10,
  searchThreshold = 10,
}) {
  const hiddenCount = entries.filter(
    ([name], index) => index >= desktopLimit && name !== activeValue,
  ).length;
  const showSearch = entries.length > searchThreshold;
  const buttons = entries
    .map(([name, count], index) =>
      renderButton(
        name,
        count,
        activeValue === name,
        index >= desktopLimit && activeValue !== name,
      ),
    )
    .join("");
  const sublabel = showSublabel
    ? `<p class="side-sublabel">${esc(label)}<span class="side-sublabel-count">${entries.length}</span></p>`
    : "";
  const toggleText = activeValue
    ? `${esc(activePrefix)}：${esc(activeValue)}`
    : esc(label);
  const toggleCount = activeValue
    ? ""
    : `<span class="count">${entries.length}</span>`;
  const toggle = `<button type="button" class="news-facet-toggle${activeValue ? " has-active" : ""}" data-news-facet-toggle="${esc(kind)}" aria-expanded="false"${activeValue ? ` title="${esc(label)}：${esc(activeValue)}"` : ""}><span class="news-facet-toggle-label">${toggleText}</span>${toggleCount}</button>`;
  const search = showSearch
    ? `<div class="news-facet-search-wrap"><input type="search" class="news-facet-search" data-news-facet-search="${esc(kind)}" placeholder="筛选${esc(label)}（共 ${entries.length} 项）…" aria-label="筛选${esc(label)}" autocomplete="off" /></div>`
    : "";
  const more =
    hiddenCount > 0
      ? `<button type="button" class="news-facet-more" data-news-facet-more="${esc(kind)}" data-hidden-count="${hiddenCount}" aria-expanded="false">展开其余 ${hiddenCount} 项</button>`
      : "";
  return `<div class="news-facet-group" data-news-facet-group="${esc(kind)}">${sublabel}${toggle}<div class="news-facet-panel">${search}<div class="news-facet-list">${buttons}<p class="news-facet-empty" hidden>没有匹配的${esc(label)}</p></div>${more}</div></div>`;
}
