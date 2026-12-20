import { api } from "./account-ui.js";
import { escHtml, formatUtc8Parts, renderHomeMarkup } from "./home-markup.js";

export { renderHomeMarkup };

function openProfileEditor(profile, onSaved) {
  const dialog = document.createElement("dialog");
  dialog.className = "account-dialog profile-dialog";
  const projectsText = (profile.projects || [])
    .map((item) =>
      [item.name || "", item.desc || "", item.tags || "", item.url || ""].join(
        " | ",
      ),
    )
    .join("\n");
  const linksText = (profile.links || [])
    .map((item) => `${item.label} | ${item.url}`)
    .join("\n");
  dialog.innerHTML =
    `<div class="account-dialog-head"><h2>编辑主页简介</h2><button type="button" class="outline-button" data-close>关闭</button></div>` +
    `<div class="account-dialog-body"><form class="account-form">` +
    `<label>姓名 / 主标题<input name="name" required maxlength="80" value="${escHtml(profile.name)}"></label>` +
    `<label>眉题（身份 / 学校 / 账号）<input name="eyebrow" maxlength="80" value="${escHtml(profile.eyebrow)}"></label>` +
    `<label>一句话介绍<input name="tagline" maxlength="160" value="${escHtml(profile.tagline)}"></label>` +
    `<label>签名 / 座右铭<input name="motto" maxlength="60" value="${escHtml(profile.motto || "")}"></label>` +
    `<label>底部技术栈（顿号或逗号分隔）<input name="focusAreas" maxlength="400" value="${escHtml((profile.focusAreas || []).join("、"))}"></label>` +
    `<label>精选项目（每行：名称 | 简述 | 标签 | 链接）<textarea class="profile-mono" name="projects" rows="6" placeholder="colab-mcp | 给 AI 智能体的 Colab 本地终端 | PY · MCP | https://github.com/Jafekin/colab-mcp">${escHtml(projectsText)}</textarea></label>` +
    `<p class="profile-hint">前 4 条展示在主卡片，其余显示在 ALSO 行；每条简述建议不超过 20 字。</p>` +
    `<label>联系方式 / 链接（每行：名称 | 链接）<textarea class="profile-mono" name="links" rows="3" placeholder="GitHub | https://github.com/Jafekin">${escHtml(linksText)}</textarea></label>` +
    `<p class="profile-hint">保存后立即对所有访问者生效。</p>` +
    `<p class="account-error" role="alert"></p>` +
    `<div class="account-form-actions"><button class="primary-button" type="submit">保存简介</button></div>` +
    `</form></div>`;
  dialog.querySelector("[data-close]").onclick = () => dialog.close();
  dialog.addEventListener("close", () => dialog.remove(), { once: true });
  document.body.append(dialog);
  dialog.showModal();
  const form = dialog.querySelector("form");
  form.onsubmit = async (event) => {
    event.preventDefault();
    const button = form.querySelector("[type=submit]");
    const errorEl = form.querySelector("[role=alert]");
    errorEl.textContent = "";

    const projects = [];
    for (const rawLine of form.elements
      .namedItem("projects")
      .value.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line) continue;
      const parts = line.split("|").map((part) => part.trim());
      if (parts.length < 2) {
        errorEl.textContent =
          "精选项目请按「名称 | 简述 | 标签 | https://...」格式填写";
        return;
      }
      const url = parts[parts.length - 1];
      const name = parts[0];
      const desc = parts.length >= 3 ? parts[1] : "";
      const tags = parts.length >= 4 ? parts[2] : "";
      projects.push({ name, desc, tags, url });
    }

    const links = [];
    for (const rawLine of form.elements
      .namedItem("links")
      .value.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line) continue;
      const parts = line.split("|");
      if (parts.length < 2) {
        errorEl.textContent = "相关链接请按「名称 | https://...」格式填写";
        return;
      }
      links.push({
        label: parts[0].trim(),
        url: parts.slice(1).join("|").trim(),
      });
    }

    button.disabled = true;
    try {
      const result = await api("/api/profile", {
        name: form.elements.namedItem("name").value,
        eyebrow: form.elements.namedItem("eyebrow").value,
        tagline: form.elements.namedItem("tagline").value,
        motto: form.elements.namedItem("motto").value,
        aboutMe: profile.aboutMe || "",
        aboutSite: profile.aboutSite || "",
        focusAreas: form.elements.namedItem("focusAreas").value,
        projects,
        links,
      });
      dialog.close();
      onSaved(result.profile, result.message);
    } catch (error) {
      errorEl.textContent = error.message;
    } finally {
      button.disabled = false;
    }
  };
}

function scheduleIdle(fn) {
  if (typeof window.requestIdleCallback === "function") {
    const id = window.requestIdleCallback(fn, { timeout: 600 });
    return () => window.cancelIdleCallback(id);
  }
  const id = setTimeout(fn, 60);
  return () => clearTimeout(id);
}

export function mountHome({
  container,
  profile,
  siteName,
  sectionCounts,
  isAdmin,
  onProfileUpdated,
  toast,
  intro = false,
}) {
  let activeCleanup = null;

  function setup(currentProfile, { useSsr, playIntro }) {
    activeCleanup?.();
    activeCleanup = null;

    const ssrHome = useSsr
      ? container.querySelector(':scope > main.home-page[data-ssr="home"]')
      : null;
    if (ssrHome) {
      ssrHome.removeAttribute("data-ssr");
    } else {
      container.innerHTML = renderHomeMarkup(
        currentProfile,
        siteName,
        sectionCounts,
        isAdmin,
        { intro: playIntro },
      );
    }

    const stage = container.querySelector(".home-stage");
    const idPane = container.querySelector(".home-id");
    const waveField = container.querySelector(".home-wave-field");
    const card = container.querySelector(".home-card");
    const clockEl = container.querySelector(".home-clock");
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");

    let destroyed = false;
    let waveController = null;
    let cancelIdle = null;
    let shadowFrame = 0;
    let pendingShadow = null;

    // 1. Live UTC+8 clock (SSR already renders the exact initial time).
    let clockTimer = null;
    if (clockEl) {
      const updateClock = () => {
        if (destroyed || !clockEl.isConnected) return;
        const c = formatUtc8Parts();
        clockEl.setAttribute("datetime", c.iso);
        const val = clockEl.querySelector(".home-clock-val");
        if (val) {
          val.innerHTML = `${c.hh}<span class="home-clock-sep">:</span>${c.mm}<span class="home-clock-sep">:</span>${c.ss}`;
        }
      };
      clockTimer = setInterval(updateClock, 1000);
    }

    // 2. Lazy-load the shared halftone dot-wave canvas after first paint.
    if (stage && idPane && waveField) {
      cancelIdle = scheduleIdle(() => {
        if (destroyed || !stage.isConnected) return;
        import("./halftone-wave.js")
          .then(({ mountHalftoneWave }) => {
            if (destroyed || !stage.isConnected) return;
            waveController = mountHalftoneWave(stage, {
              canvasClass: "home-wave",
              highlightGrabbed: true,
              getSplit(box) {
                const stacked = window.innerWidth <= 899;
                if (stacked) {
                  return {
                    axis: "y",
                    at: idPane.getBoundingClientRect().bottom - box.top,
                  };
                }
                return { axis: "x", at: box.width * 0.5 };
              },
              getField(box) {
                const stacked = window.innerWidth <= 899;
                if (stacked) {
                  const seam = idPane.getBoundingClientRect().bottom - box.top;
                  return { top: Math.max(0, seam - 108), bottom: seam + 62 };
                }
                const fieldBox = waveField.getBoundingClientRect();
                return {
                  top: fieldBox.top - box.top,
                  bottom: fieldBox.bottom - box.top,
                };
              },
            });
          })
          .catch(() => {});
      });
    }

    // 3. Subtle pointer-reactive hard offset shadow on .home-card (desktop only).
    const onPointerMove = (event) => {
      if (destroyed || motion.matches || !card || window.innerWidth <= 899)
        return;
      const rect = card.getBoundingClientRect();
      const nx = Math.max(
        -1,
        Math.min(1, (event.clientX - (rect.left + rect.width / 2)) / 360),
      );
      const ny = Math.max(
        -1,
        Math.min(1, (event.clientY - (rect.top + rect.height / 2)) / 300),
      );
      pendingShadow = {
        x: (10 - nx * 3).toFixed(2),
        y: (10 - ny * 3).toFixed(2),
      };
      if (!shadowFrame) {
        shadowFrame = requestAnimationFrame(() => {
          shadowFrame = 0;
          if (!destroyed && pendingShadow && card.isConnected) {
            card.style.setProperty("--sx", `${pendingShadow.x}px`);
            card.style.setProperty("--sy", `${pendingShadow.y}px`);
          }
        });
      }
    };
    const onPointerLeave = () => {
      if (!card || !card.isConnected) return;
      card.style.removeProperty("--sx");
      card.style.removeProperty("--sy");
    };
    if (stage && card && !motion.matches) {
      stage.addEventListener("pointermove", onPointerMove, { passive: true });
      stage.addEventListener("pointerleave", onPointerLeave);
    }

    // 4. Hovering a pinned project row sends a gentle ripple into the halftone wave.
    const workLinks = container.querySelectorAll(".home-work a");
    let lastPulse = 0;
    const onWorkEnter = (event) => {
      if (!waveController || motion.matches || !waveField || !card) return;
      const now = performance.now();
      if (now - lastPulse < 140) return;
      lastPulse = now;
      const cardRect = card.getBoundingClientRect();
      const waveRect = waveField.getBoundingClientRect();
      const rowRect = event.currentTarget.getBoundingClientRect();
      const ratio =
        (rowRect.top + rowRect.height * 0.5 - cardRect.top) /
        Math.max(1, cardRect.height);
      const px = cardRect.left + cardRect.width * (0.12 + 0.5 * ratio);
      const py = waveRect.top + Math.min(waveRect.height * 0.32, 36);
      waveController.pulse(px, py, 0.72);
    };
    workLinks.forEach((link) =>
      link.addEventListener("pointerenter", onWorkEnter, { passive: true }),
    );

    // 5. Admin profile editor.
    const editButton = container.querySelector("#edit-home-profile");
    if (editButton && isAdmin) {
      editButton.onclick = () =>
        openProfileEditor(currentProfile, (updated, message) => {
          onProfileUpdated(updated);
          setup(updated, { useSsr: false, playIntro: false });
          toast?.(message || "个人简介已保存");
        });
    }

    activeCleanup = () => {
      if (destroyed) return;
      destroyed = true;
      cancelIdle?.();
      cancelAnimationFrame(shadowFrame);
      if (clockTimer) clearInterval(clockTimer);
      waveController?.destroy();
      if (stage) {
        stage.removeEventListener("pointermove", onPointerMove);
        stage.removeEventListener("pointerleave", onPointerLeave);
      }
      workLinks.forEach((link) =>
        link.removeEventListener("pointerenter", onWorkEnter),
      );
    };
  }

  setup(profile, { useSsr: true, playIntro: intro });
  return () => {
    activeCleanup?.();
    activeCleanup = null;
  };
}
