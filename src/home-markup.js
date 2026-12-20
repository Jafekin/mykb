// Pure SSR/CSR shared homepage markup renderer (must match scripts/serve.py::render_home_html byte-for-byte).

export const escHtml = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );

export function homeNameLines(name, fallback) {
  const clean = String(name || fallback || "Jafekin")
    .trim()
    .replace(/‘/g, "’");
  const words = clean.split(/\s+/).filter(Boolean);
  return words.length ? words : ["Jafekin"];
}

export function homeSealMonogram(name) {
  const clean = String(name || "").trim();
  const words = clean.split(/\s+/).filter(Boolean);
  if (
    words.length >= 2 &&
    /^[A-Za-z0-9]/.test(words[0]) &&
    /^[A-Za-z0-9]/.test(words[words.length - 1])
  ) {
    return (words[0][0] + words[words.length - 1][0]).toUpperCase();
  }
  const ascii = clean.replace(/[^A-Za-z0-9]/g, "");
  if (ascii) return ascii.slice(0, 2).toUpperCase();
  return clean.slice(0, 2) || "KB";
}

export function homeCopyrightOwner(profile, cleanSite) {
  const eyebrow = String(profile?.eyebrow || "").trim();
  const match = eyebrow.match(/^@([A-Za-z0-9_.-]+)/);
  if (match) return match[1].toUpperCase();
  return String(profile?.name || cleanSite || "MYKB")
    .trim()
    .toUpperCase();
}

export function formatUtc8Parts(nowMs = Date.now()) {
  const d = new Date(Number(nowMs) + 8 * 3600000);
  const pad = (n) => String(n).padStart(2, "0");
  const year = d.getUTCFullYear();
  const month = pad(d.getUTCMonth() + 1);
  const day = pad(d.getUTCDate());
  const hh = pad(d.getUTCHours());
  const mm = pad(d.getUTCMinutes());
  const ss = pad(d.getUTCSeconds());
  return {
    year,
    hh,
    mm,
    ss,
    iso: `${year}-${month}-${day}T${hh}:${mm}:${ss}+08:00`,
  };
}

export function renderHomeMarkup(
  profile,
  siteName,
  sectionCounts,
  isAdmin = false,
  { intro = false, nowMs } = {},
) {
  const cleanSite = String(siteName || "MyKB").replace(/‘/g, "’");
  const counts = sectionCounts || {};
  const totalEntries = Object.values(counts).reduce(
    (sum, n) => sum + Number(n || 0),
    0,
  );
  const activeSections = Object.entries(counts).filter(
    ([key, value]) => key !== "saved" && Number(value || 0) > 0,
  ).length;
  const clock = formatUtc8Parts(typeof nowMs === "number" ? nowMs : Date.now());

  const lines = homeNameLines(profile?.name, cleanSite);
  const nameHtml = lines
    .map((line, idx) => {
      if (idx === lines.length - 1) {
        const trimmed =
          line.length > 1 && line.endsWith(".") ? line.slice(0, -1) : line;
        return `<span class="home-name-line">${escHtml(trimmed)}<span class="home-name-dot" aria-hidden="true"></span></span>`;
      }
      return `<span class="home-name-line">${escHtml(line)}</span>`;
    })
    .join("");

  const eyebrow = profile?.eyebrow || "PRIVATE MARKDOWN ARCHIVE";
  const taglineHtml = profile?.tagline
    ? `<p class="home-tagline">${escHtml(profile.tagline)}</p>`
    : "";
  const mottoHtml = profile?.motto
    ? `<p class="home-motto"><span class="home-motto-rule" aria-hidden="true"></span><span>${escHtml(profile.motto)}</span></p>`
    : "";

  const projects = Array.isArray(profile?.projects) ? profile.projects : [];
  const pinned = projects.slice(0, 4);
  const also = projects.slice(4);
  const seal = homeSealMonogram(profile?.name || cleanSite);
  const extAttrs = (url) =>
    /^https?:\/\//i.test(String(url || ""))
      ? ' target="_blank" rel="noopener noreferrer"'
      : "";

  let cardBody = "";
  if (pinned.length) {
    const pad2 = (n) => String(n).padStart(2, "0");
    const countLabel =
      projects.length > pinned.length
        ? `${pad2(pinned.length)} / ${pad2(projects.length)}`
        : pad2(pinned.length);
    const workRows = pinned
      .map((item, idx) => {
        const url = item?.url || "";
        const descHtml = item?.desc
          ? `<span class="home-work-desc">${escHtml(item.desc)}</span>`
          : "";
        const tagsHtml = item?.tags
          ? `<span class="home-work-tags">${escHtml(item.tags)}</span>`
          : "";
        return (
          `<li><a href="${escHtml(url)}"${extAttrs(url)}>` +
          `<span class="home-work-num">${pad2(idx + 1)}</span>` +
          `<span class="home-work-main"><span class="home-work-title">${escHtml(item?.name)}</span>${descHtml}</span>` +
          `${tagsHtml}` +
          `<span class="home-work-arrow" aria-hidden="true">↗</span>` +
          `</a></li>`
        );
      })
      .join("");
    cardBody =
      `<div class="home-card-head">` +
      `<span class="home-card-label">PINNED</span>` +
      `<span class="home-card-count">${countLabel}</span>` +
      `</div>` +
      `<ol class="home-work">${workRows}</ol>`;
    if (also.length) {
      const alsoLinks = also
        .map((item, idx) => {
          const sep =
            idx > 0
              ? '<span class="home-also-sep" aria-hidden="true">·</span>'
              : "";
          const url = item?.url || "";
          return `${sep}<a href="${escHtml(url)}"${extAttrs(url)}>${escHtml(item?.name)}</a>`;
        })
        .join("");
      cardBody +=
        `<div class="home-also">` +
        `<span class="home-also-label">ALSO</span>` +
        `<div class="home-also-list">${alsoLinks}</div>` +
        `</div>`;
    }
  } else {
    cardBody =
      `<div class="home-card-head">` +
      `<span class="home-card-label">ARCHIVE</span>` +
      `<span class="home-card-count">${String(activeSections).padStart(2, "0")}</span>` +
      `</div>` +
      `<dl class="home-spec">` +
      `<div><dt>SITE</dt><dd>${escHtml(cleanSite)}</dd></div>` +
      `<div><dt>ENTRIES</dt><dd>${totalEntries.toLocaleString("en-US")}</dd></div>` +
      `<div><dt>SECTIONS</dt><dd>${activeSections}</dd></div>` +
      `</dl>`;
  }

  const links = Array.isArray(profile?.links) ? profile.links : [];
  const connectHtml = links.length
    ? `<div class="home-connect">${links
        .map((item) => {
          const url = item?.url || "";
          return (
            `<a class="home-connect-link" href="${escHtml(url)}"${extAttrs(url)}>` +
            `<span>${escHtml(item?.label)}</span>` +
            `<span class="home-work-arrow" aria-hidden="true">↗</span>` +
            `</a>`
          );
        })
        .join("")}</div>`
    : "";

  const editBtn = isAdmin
    ? '<button type="button" class="home-edit-trigger" id="edit-home-profile" aria-label="编辑主页简介">EDIT ✎</button>'
    : "";
  const focusHtml = (profile?.focusAreas || [])
    .map((tag) => `<span>${escHtml(tag)}</span>`)
    .join("");
  const owner = homeCopyrightOwner(profile, cleanSite);
  const classes = intro ? "home-page is-intro" : "home-page";

  return (
    `<main id="main" class="${classes}">` +
    `<div class="home-stage">` +
    `<section class="home-id">` +
    `<p class="home-eyebrow">${escHtml(eyebrow)}</p>` +
    `<h1 class="home-name">${nameHtml}</h1>` +
    `${taglineHtml}` +
    `${mottoHtml}` +
    `</section>` +
    `<section class="home-panel">` +
    `${editBtn}` +
    `<article class="home-card" aria-label="精选项目与联系方式">` +
    `<span class="home-seal" aria-hidden="true">${escHtml(seal)}</span>` +
    `${cardBody}` +
    `${connectHtml}` +
    `</article>` +
    `</section>` +
    `<div class="home-wave-field" aria-hidden="true"></div>` +
    `<div class="home-band home-band--ink" aria-label="技术栈">${focusHtml}</div>` +
    `<div class="home-band home-band--paper">` +
    `<span class="home-band-copy">© ${clock.year} ${escHtml(owner)}</span>` +
    `<span class="home-band-entries">${totalEntries.toLocaleString("en-US")} ENTRIES</span>` +
    `<time class="home-clock" datetime="${clock.iso}"><span class="home-clock-tz">UTC+8</span><span class="home-clock-val">${clock.hh}<span class="home-clock-sep">:</span>${clock.mm}<span class="home-clock-sep">:</span>${clock.ss}</span></time>` +
    `</div>` +
    `</div>` +
    `</main>`
  );
}
