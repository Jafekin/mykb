import { marked } from "marked";
import DOMPurify from "dompurify";
import katex from "katex";
import hljs from "highlight.js/lib/common";
import dockerfile from "highlight.js/lib/languages/dockerfile";
import powershell from "highlight.js/lib/languages/powershell";
import { mountDraftHighlight } from "./draft-highlight.js";

hljs.registerLanguage("dockerfile", dockerfile);
hljs.registerLanguage("powershell", powershell);
hljs.registerAliases(["dotenv", "env"], { languageName: "ini" });

const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );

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

export function renderMarkdown(source) {
  return DOMPurify.sanitize(marked.parse(source), {
    ADD_TAGS: ["annotation", "semantics"],
    ADD_ATTR: ["encoding"],
  });
}

export { mountDraftHighlight };
