import { loadStylesheet } from "./stylesheet-loader.js";

let loading;
let loaded = null;

export function getLoadedMarkdownRenderer() {
  return loaded;
}

export function loadMarkdownRenderer() {
  if (loaded) return Promise.resolve(loaded);
  loading ??= Promise.all([
    import("./markdown-renderer.js"),
    loadStylesheet(typeof __KATEX_CSS__ !== "undefined" ? __KATEX_CSS__ : ""),
  ])
    .then(([module]) => {
      loaded = module;
      return module;
    })
    .catch((error) => {
      loading = null;
      throw error;
    });
  return loading;
}
