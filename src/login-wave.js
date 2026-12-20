// Halftone dot-wave for the login screen.
//
// One perspective "sea" of dots spans both halves. Each dot takes the
// foreground colour of the panel it sits on, so the wave stays continuous
// while inverting across the split: white dots on the ink poster, ink dots on
// the paper panel. Crests are drawn with larger dots (halftone shading).
//
// Pointer interaction is a spring-mass mesh (see "Dot mesh"): the pointer
// grabs one dot at a time, and that dot tugs its neighbours, which tug
// theirs, with the pull fading at every hop and over time.

const TAU = Math.PI * 2;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

function swell(X, z, t) {
  return (
    0.55 * Math.sin(X * 0.21 + z * 1.9 - t * 1.05) +
    0.45 * Math.sin(X * 0.083 - z * 2.7 + t * 0.62) +
    0.22 * Math.sin(X * 0.5 + z * 3.1 + t * 1.6)
  );
}

export function mountLoginWave(page) {
  const poster = page.querySelector(".login-poster");
  if (!poster) return;
  const canvas = document.createElement("canvas");
  canvas.className = "login-wave";
  canvas.setAttribute("aria-hidden", "true");
  page.prepend(canvas);
  const ctx = canvas.getContext("2d");
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");

  let w = 0,
    h = 0,
    top = 0,
    bottom = 0,
    sideBySide = true,
    split = 0,
    inkOnPoster = "#fff",
    inkOnPaper = "#000",
    frame = 0;
  const start = performance.now();

  // Wave geometry (recomputed on resize).
  const Z_NEAR = 1,
    Z_FAR = 5.5,
    S_FAR = 1 / Z_FAR;
  let rows = 0,
    gapNear = 16,
    cx = 0,
    half = 0, // column offset so that X maps to a non-negative index
    cols = 0;

  // ---- Dot mesh -----------------------------------------------------------
  // Every dot carries an offset and a velocity on top of its wave position.
  // - The pointer grabs only the single dot nearest its tip. While held, that
  //   dot is steered straight to the pointer tip, so it sticks to the cursor
  //   until it has been pulled REACH px from home or the pointer rests.
  // - Each dot is linked to its four neighbours (left/right in its row, and
  //   the same column in the rows in front and behind). A moving dot pulls
  //   its neighbours along, so their motion is their own plus the tug from
  //   around them.
  // - The tug fades with distance (each hop is resisted by the dots' own
  //   springs) and with time (damping), until everything settles home.
  const GRAB_RADIUS = 26,
    REACH = 210,
    FOLLOW = 0.5,
    IDLE_RELEASE = 320,
    COUPLE = 0.2,
    SPRING = 0.01,
    DAMP = 0.92,
    MAX_OFFSET = 240,
    STEP = 1000 / 60;
  let ox = new Float32Array(0),
    oy = ox,
    vx = ox,
    vy = ox,
    energy = 0,
    pointer = null,
    lastMove = 0,
    grabbed = -1,
    heldBaseX = 0,
    heldBaseY = 0,
    simClock = 0,
    simLag = 0;

  function buildMesh() {
    const span = bottom - top;
    rows = Math.round(clamp(span / 8, 18, 46));
    gapNear = clamp(w / 95, 12, 22);
    cx = w * 0.5;
    half = Math.ceil(Math.max(cx, w - cx) / (gapNear * S_FAR)) + 2;
    cols = half * 2 + 1;
    const n = Math.max(0, rows * cols);
    ox = new Float32Array(n);
    oy = new Float32Array(n);
    vx = new Float32Array(n);
    vy = new Float32Array(n);
    energy = 0;
    grabbed = -1;
  }

  function stepMesh() {
    let tx = 0,
      ty = 0;
    if (grabbed >= 0) {
      if (!pointer || performance.now() - lastMove > IDLE_RELEASE) grabbed = -1;
      else {
        tx = pointer.x - heldBaseX;
        ty = pointer.y - heldBaseY;
        if (Math.hypot(tx, ty) > REACH) grabbed = -1;
      }
    }
    const holding = grabbed >= 0;
    if (!holding && energy < 0.05) return;
    let e = 0;
    for (let i = 0; i < rows; i++) {
      const rowStart = i * cols;
      for (let c = 0; c < cols; c++) {
        const k = rowStart + c;
        let sx = 0,
          sy = 0,
          n = 0;
        if (c > 0) ((sx += ox[k - 1]), (sy += oy[k - 1]), n++);
        if (c < cols - 1) ((sx += ox[k + 1]), (sy += oy[k + 1]), n++);
        if (i > 0) ((sx += ox[k - cols]), (sy += oy[k - cols]), n++);
        if (i < rows - 1) ((sx += ox[k + cols]), (sy += oy[k + cols]), n++);
        const tugX = sx - n * ox[k],
          tugY = sy - n * oy[k];
        vx[k] = (vx[k] + tugX * COUPLE - ox[k] * SPRING) * DAMP;
        vy[k] = (vy[k] + tugY * COUPLE - oy[k] * SPRING) * DAMP;
      }
    }
    // The held dot is steered towards the pointer tip after the mesh update,
    // so its neighbours barely hold it back while it drags them along.
    if (holding) {
      vx[grabbed] = (tx - ox[grabbed]) * FOLLOW;
      vy[grabbed] = (ty - oy[grabbed]) * FOLLOW;
    }
    for (let k = 0; k < ox.length; k++) {
      ox[k] = clamp(ox[k] + vx[k], -MAX_OFFSET, MAX_OFFSET);
      oy[k] = clamp(oy[k] + vy[k], -MAX_OFFSET, MAX_OFFSET);
      e +=
        Math.abs(ox[k]) + Math.abs(oy[k]) + Math.abs(vx[k]) + Math.abs(vy[k]);
    }
    energy = e;
  }

  function readColours() {
    const css = getComputedStyle(document.body);
    inkOnPoster = css.getPropertyValue("--invert-fg").trim() || "#fff";
    inkOnPaper = css.getPropertyValue("--ink").trim() || "#000";
  }

  function measure() {
    const box = canvas.getBoundingClientRect();
    w = box.width;
    h = box.height;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const posterBox = poster.getBoundingClientRect();
    sideBySide = posterBox.width < box.width - 2;
    split = sideBySide
      ? posterBox.right - box.left
      : posterBox.bottom - box.top;

    // The wave fills the field below the title and the card, down to the
    // bottom rule (desktop) or the page end (stacked mobile layout).
    const meta = poster.querySelector(".login-poster-center");
    const card = page.querySelector(".login-card");
    const index = poster.querySelector(".login-poster-index");
    const metaBottom = meta.getBoundingClientRect().bottom - box.top;
    const cardBottom = card ? card.getBoundingClientRect().bottom - box.top : 0;
    if (sideBySide) {
      const titleEnd =
        metaBottom - parseFloat(getComputedStyle(meta).paddingBottom);
      top = Math.max(titleEnd, cardBottom + 10) + 28;
      bottom = index.getBoundingClientRect().top - box.top - 10;
    } else {
      top = cardBottom + 24;
      bottom = h - 8;
    }
    buildMesh();
  }

  function draw(t) {
    ctx.clearRect(0, 0, w, h);
    const span = bottom - top;
    if (span < 70 || w < 10 || !rows) return;
    const rNear = gapNear * 0.14;
    // Ease the swell in on first paint instead of popping to full height.
    const amp = span * 0.17 * smooth(0, 1.4, t);
    const active = energy >= 0.05;
    const onPoster = new Path2D(),
      onPaper = new Path2D();
    let best = -1,
      bestDist = GRAB_RADIUS * GRAB_RADIUS,
      bestBaseX = 0,
      bestBaseY = 0;

    for (let i = rows - 1; i >= 0; i--) {
      const z = Z_NEAR + ((Z_FAR - Z_NEAR) * i) / (rows - 1);
      const s = 1 / z;
      const ny = (s - S_FAR) / (1 - S_FAR); // 0 at the horizon, 1 nearest
      const yBase = top + span * 0.085 + (span - span * 0.187) * ny;
      const fade = 0.15 + 0.85 * smooth(0, 0.55, ny);
      const gap = gapNear * s;
      const from = Math.max(-half, -Math.ceil(cx / gap) - 1),
        to = Math.min(half, Math.ceil((w - cx) / gap) + 1);
      for (let X = from; X <= to; X++) {
        const v = swell(X, z, t);
        let x = cx + X * gap;
        let y = yBase - v * amp * s * 0.5;
        const crest = clamp((v + 1.25) / 2.5, 0, 1);
        const r = rNear * s * (0.28 + 0.92 * crest * crest) * fade;
        if (r < 0.32) continue;
        const k = i * cols + X + half;
        const baseX = x,
          baseY = y;
        if (k === grabbed) {
          heldBaseX = baseX;
          heldBaseY = baseY;
        }
        if (active) {
          x += ox[k];
          y += oy[k];
        }
        if (pointer) {
          const px = x - pointer.x,
            py = y - pointer.y,
            dist = px * px + py * py;
          if (dist < bestDist) {
            bestDist = dist;
            best = k;
            bestBaseX = baseX;
            bestBaseY = baseY;
          }
        }
        const path = (sideBySide ? x < split : y < split) ? onPoster : onPaper;
        path.moveTo(x + r, y);
        path.arc(x, y, r, 0, TAU);
      }
    }
    ctx.fillStyle = inkOnPoster;
    ctx.fill(onPoster);
    ctx.fillStyle = inkOnPaper;
    ctx.fill(onPaper);
    if (!pointer) grabbed = -1;
    else if (
      grabbed < 0 &&
      best >= 0 &&
      performance.now() - lastMove < IDLE_RELEASE
    ) {
      // Hook a new dot; remember its home so it can be steered to the tip.
      grabbed = best;
      heldBaseX = bestBaseX;
      heldBaseY = bestBaseY;
    }
  }

  function stop() {
    cancelAnimationFrame(frame);
    resize.disconnect();
    themes.disconnect();
    window.removeEventListener("pointermove", onPointer);
    document.documentElement.removeEventListener("pointerleave", onLeave);
  }

  function tick(now) {
    if (!canvas.isConnected) return stop();
    frame = requestAnimationFrame(tick);
    if (document.hidden) {
      simClock = now;
      return;
    }
    // Fixed 60 Hz physics so the drag feels identical on 60/120 Hz screens.
    simLag = Math.min(simLag + (simClock ? now - simClock : 0), STEP * 5);
    simClock = now;
    while (simLag >= STEP) {
      stepMesh();
      simLag -= STEP;
    }
    draw((now - start) / 1000);
  }

  function onPointer(event) {
    const box = canvas.getBoundingClientRect();
    pointer = { x: event.clientX - box.left, y: event.clientY - box.top };
    lastMove = performance.now();
  }
  function onLeave() {
    pointer = null;
  }

  function redraw() {
    if (!canvas.isConnected) return stop();
    measure();
    if (motion.matches) draw(4);
  }

  const resize = new ResizeObserver(redraw);
  resize.observe(page);
  const themes = new MutationObserver(() => {
    readColours();
    if (motion.matches) draw(4);
  });
  themes.observe(document.body, {
    attributes: true,
    attributeFilter: ["class"],
  });
  document.fonts?.ready.then(redraw);

  readColours();
  measure();
  if (motion.matches) draw(4);
  else {
    window.addEventListener("pointermove", onPointer, { passive: true });
    document.documentElement.addEventListener("pointerleave", onLeave);
    frame = requestAnimationFrame(tick);
  }
}
