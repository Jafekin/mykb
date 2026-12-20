import { loadStylesheet } from "./stylesheet-loader.js";

let loading;
export function loadEditor() {
  loading ??= Promise.all([
    import("./editor-runtime.js"),
    loadStylesheet(typeof __EDITOR_CSS__ !== "undefined" ? __EDITOR_CSS__ : ""),
  ])
    .then(([module]) => module.default)
    .catch((error) => {
      loading = null;
      throw error;
    });
  return loading;
}
