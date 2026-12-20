// Reusable perspective halftone dot-wave canvas engine.
//
// Renders a continuous sea of perspective dots across a split ink/paper stage.
// Each dot takes the foreground colour of the panel it sits on, inverting
// cleanly across the split boundary (vertical on desktop, horizontal on mobile).
//
// Pointer interaction uses a 60 Hz spring-mass lattice: the cursor hooks the
// nearest dot and tugs its four neighbours with fading tension and damping.
// External callers can also inject subtle ripples via controller.pulse(x, y, power).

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

export function mountHalftoneWave(
  host,
  {
    getSplit,
    getField,
    canvasClass = "login-wave",
    highlightGrabbed = false,
  } = {},
) {
  if (!host || typeof getSplit !== "function" || typeof getField !== "function")
    return { destroy() {}, pulse() {}, redraw() {} };

  const canvas = document.createElement("canvas");
  canvas.className = canvasClass;
  canvas.setAttribute("aria-hidden", "true");
  host.prepend(canvas);
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    canvas.remove();
    return { destroy() {}, pulse() {}, redraw() {} };
  }

  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");

  let w = 0,
    h = 0,
    top = 0,
    bottom = 0,
    axis = "x",
    split = 0,
    inkOnPoster = "#fff",
    inkOnPaper = "#000",
    sealInk = "#b8331f",
    useSealAccent = false,
    frame = 0,
    inView = true,
    destroyed = false;
  const start = performance.now();

  // Perspective wave geometry (recomputed on resize).
  const Z_NEAR = 1,
    Z_FAR = 5.5,
    S_FAR = 1 / Z_FAR;
  let rows = 0,
    gapNear = 16,
    cx = 0,
    half = 0,
    cols = 0;

  // Spring-mass dot mesh state.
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
    if (span < 40 || w < 10) {
      rows = 0;
      cols = 0;
      ox = new Float32Array(0);
      oy = ox;
      vx = ox;
      vy = ox;
      energy = 0;
      grabbed = -1;
      return;
    }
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
    sealInk = css.getPropertyValue("--seal").trim() || "#b8331f";
    useSealAccent = document.body.classList.contains("yellow-theme");
  }

  function measure() {
    const box = canvas.getBoundingClientRect();
    w = box.width;
    h = box.height;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.round(w * dpr));
    canvas.height = Math.max(1, Math.round(h * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const splitInfo = getSplit(box) || { axis: "x", at: w * 0.5 };
    axis = splitInfo.axis === "y" ? "y" : "x";
    split = Number(splitInfo.at) || 0;

    const field = getField(box) || { top: 0, bottom: h };
    top = Number(field.top) || 0;
    bottom = Number(field.bottom) || 0;

    buildMesh();
  }

  function isGrabCluster(k) {
    if (!highlightGrabbed || grabbed < 0) return false;
    if (k === grabbed) return true;
    const gi = Math.floor(grabbed / cols);
    const gc = grabbed - gi * cols;
    const ki = Math.floor(k / cols);
    const kc = k - ki * cols;
    return Math.abs(ki - gi) + Math.abs(kc - gc) === 1;
  }

  function draw(t) {
    ctx.clearRect(0, 0, w, h);
    const span = bottom - top;
    if (span < 64 || w < 10 || !rows) return;
    const rNear = gapNear * 0.14;
    const amp = span * 0.17 * smooth(0, 1.4, t);
    const active = energy >= 0.05;
    const onPoster = new Path2D(),
      onPaper = new Path2D(),
      onAccent = highlightGrabbed && grabbed >= 0 ? new Path2D() : null;
    let best = -1,
      bestDist = GRAB_RADIUS * GRAB_RADIUS,
      bestBaseX = 0,
      bestBaseY = 0;

    for (let i = rows - 1; i >= 0; i--) {
      const z = Z_NEAR + ((Z_FAR - Z_NEAR) * i) / (rows - 1);
      const s = 1 / z;
      const ny = (s - S_FAR) / (1 - S_FAR);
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
        let r = rNear * s * (0.28 + 0.92 * crest * crest) * fade;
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
        if (onAccent && isGrabCluster(k)) {
          const boost = k === grabbed ? 1.55 : 1.25;
          r *= boost;
          if (useSealAccent) {
            onAccent.moveTo(x + r, y);
            onAccent.arc(x, y, r, 0, TAU);
            continue;
          }
        }
        const inPoster = axis === "x" ? x < split : y < split;
        const path = inPoster ? onPoster : onPaper;
        path.moveTo(x + r, y);
        path.arc(x, y, r, 0, TAU);
      }
    }

    ctx.fillStyle = inkOnPoster;
    ctx.fill(onPoster);
    ctx.fillStyle = inkOnPaper;
    ctx.fill(onPaper);
    if (onAccent && useSealAccent) {
      ctx.fillStyle = sealInk;
      ctx.fill(onAccent);
    }

    if (!pointer) grabbed = -1;
    else if (
      grabbed < 0 &&
      best >= 0 &&
      performance.now() - lastMove < IDLE_RELEASE
    ) {
      grabbed = best;
      heldBaseX = bestBaseX;
      heldBaseY = bestBaseY;
    }
  }

  function pulse(clientX, clientY, power = 1) {
    if (destroyed || motion.matches || !rows || !cols) return;
    const box = canvas.getBoundingClientRect();
    const px = clientX - box.left;
    const py = clientY - box.top;
    const span = bottom - top;
    if (span < 64) return;
    const radius = clamp(span * 0.65, 72, 160);
    const radiusSq = radius * radius;
    const strength = clamp(power, 0.15, 2.5) * 4.4;
    let injected = 0;

    for (let i = 0; i < rows; i++) {
      const z = Z_NEAR + ((Z_FAR - Z_NEAR) * i) / (rows - 1);
      const s = 1 / z;
      const ny = (s - S_FAR) / (1 - S_FAR);
      const yBase = top + span * 0.085 + (span - span * 0.187) * ny;
      const dy = yBase - py;
      if (dy * dy > radiusSq) continue;
      const gap = gapNear * s;
      const from = Math.max(-half, Math.floor((px - radius - cx) / gap)),
        to = Math.min(half, Math.ceil((px + radius - cx) / gap));
      const rowStart = i * cols;
      for (let X = from; X <= to; X++) {
        const xBase = cx + X * gap;
        const dx = xBase - px;
        const dSq = dx * dx + dy * dy;
        if (dSq >= radiusSq) continue;
        const dist = Math.sqrt(dSq);
        const falloff = 1 - dist / radius;
        const k = rowStart + X + half;
        const dirX = dist > 1 ? dx / dist : 0;
        const dirY = dist > 1 ? dy / dist : 1;
        vx[k] += dirX * strength * falloff * falloff;
        vy[k] += (dirY * 0.7 + 0.55) * strength * falloff * falloff;
        injected += strength * falloff;
      }
    }
    if (injected > 0) energy = Math.max(energy, injected + 1);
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
    if (destroyed) return;
    if (!canvas.isConnected) return destroy();
    measure();
    if (motion.matches) draw(4);
  }

  function tick(now) {
    if (destroyed || !canvas.isConnected) return destroy();
    frame = requestAnimationFrame(tick);
    if (document.hidden || !inView) {
      simClock = now;
      return;
    }
    simLag = Math.min(simLag + (simClock ? now - simClock : 0), STEP * 5);
    simClock = now;
    while (simLag >= STEP) {
      stepMesh();
      simLag -= STEP;
    }
    draw((now - start) / 1000);
  }

  const resize = new ResizeObserver(redraw);
  resize.observe(host);

  const themes = new MutationObserver(() => {
    readColours();
    if (motion.matches) draw(4);
  });
  themes.observe(document.body, {
    attributes: true,
    attributeFilter: ["class"],
  });

  let visibilityObserver = null;
  if ("IntersectionObserver" in window) {
    visibilityObserver = new IntersectionObserver(
      (entries) => {
        inView = entries.some((entry) => entry.isIntersecting);
      },
      { threshold: 0 },
    );
    visibilityObserver.observe(host);
  }

  function destroy() {
    if (destroyed) return;
    destroyed = true;
    cancelAnimationFrame(frame);
    resize.disconnect();
    themes.disconnect();
    visibilityObserver?.disconnect();
    window.removeEventListener("pointermove", onPointer);
    document.documentElement.removeEventListener("pointerleave", onLeave);
    if (canvas.isConnected) canvas.remove();
  }

  document.fonts?.ready.then(redraw);
  readColours();
  measure();
  if (motion.matches) {
    draw(4);
  } else {
    window.addEventListener("pointermove", onPointer, { passive: true });
    document.documentElement.addEventListener("pointerleave", onLeave);
    frame = requestAnimationFrame(tick);
  }
  requestAnimationFrame(() => {
    if (!destroyed) canvas.classList.add("is-ready");
  });

  return { destroy, pulse, redraw };
}
