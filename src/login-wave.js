// Login screen adapter for the shared halftone dot-wave engine.
import { mountHalftoneWave } from "./halftone-wave.js";

export function mountLoginWave(page) {
  const poster = page.querySelector(".login-poster");
  if (!poster) return null;
  return mountHalftoneWave(page, {
    canvasClass: "login-wave",
    getSplit(box) {
      const posterBox = poster.getBoundingClientRect();
      const sideBySide = posterBox.width < box.width - 2;
      return sideBySide
        ? { axis: "x", at: posterBox.right - box.left }
        : { axis: "y", at: posterBox.bottom - box.top };
    },
    getField(box) {
      const posterBox = poster.getBoundingClientRect();
      const sideBySide = posterBox.width < box.width - 2;
      const meta = poster.querySelector(".login-poster-center");
      const card = page.querySelector(".login-card");
      const index = poster.querySelector(".login-poster-index");
      const metaBottom = meta
        ? meta.getBoundingClientRect().bottom - box.top
        : 0;
      const cardBottom = card
        ? card.getBoundingClientRect().bottom - box.top
        : 0;
      if (sideBySide) {
        const padBottom = meta
          ? parseFloat(getComputedStyle(meta).paddingBottom) || 0
          : 0;
        const titleEnd = metaBottom - padBottom;
        const bottom = index
          ? index.getBoundingClientRect().top - box.top - 10
          : box.height - 10;
        return { top: Math.max(titleEnd, cardBottom + 10) + 28, bottom };
      }
      return { top: cardBottom + 24, bottom: box.height - 8 };
    },
  });
}
