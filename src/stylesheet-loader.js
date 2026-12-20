const loaded = new Map();

export function loadStylesheet(href) {
  if (!href) return Promise.resolve();
  const existing = loaded.get(href);
  if (existing) return existing;
  const current = document.querySelector(
    `link[rel="stylesheet"][href="${href}"]`,
  );
  if (current) {
    const ready = Promise.resolve();
    loaded.set(href, ready);
    return ready;
  }
  const pending = new Promise((resolve) => {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = href;
    link.onload = () => resolve();
    link.onerror = () => {
      loaded.delete(href);
      resolve();
    };
    document.head.append(link);
  });
  loaded.set(href, pending);
  return pending;
}
