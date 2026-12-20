import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";
import { build } from "esbuild";
import {
  cp,
  mkdir,
  readFile,
  writeFile,
  access,
  readdir,
  rm,
} from "node:fs/promises";
import { basename } from "node:path";

function shortHash(buffer) {
  return createHash("sha256")
    .update(buffer)
    .digest("hex")
    .slice(0, 8)
    .toUpperCase();
}

await mkdir("dist/assets", { recursive: true });
for (const entry of await readdir("dist/assets", { withFileTypes: true })) {
  if (entry.isFile() && /\.(js|css|gz)$/.test(entry.name)) {
    await rm(`dist/assets/${entry.name}`, { force: true });
  }
}

const katexCssRaw = await readFile("node_modules/katex/dist/katex.min.css");
const katexCssFile = `katex-${shortHash(katexCssRaw)}.css`;
await writeFile(`dist/assets/${katexCssFile}`, katexCssRaw);
await cp("node_modules/katex/dist/fonts", "dist/assets/fonts", {
  recursive: true,
});

const editorCssBuild = await build({
  entryPoints: ["node_modules/@toast-ui/editor/dist/toastui-editor.css"],
  bundle: true,
  minify: true,
  outdir: "dist/assets",
  entryNames: "editor-[hash]",
  metafile: true,
});
const editorCssOutput = Object.keys(editorCssBuild.metafile.outputs).find((p) =>
  p.endsWith(".css"),
);
if (!editorCssOutput) throw Error("Failed to build editor stylesheet");
const editorCssFile = basename(editorCssOutput);

const appBuild = await build({
  entryPoints: ["src/app.js"],
  bundle: true,
  minify: true,
  format: "esm",
  outdir: "dist/assets",
  splitting: true,
  metafile: true,
  entryNames: "[name]-[hash]",
  chunkNames: "[name]-[hash]",
  define: {
    __EDITOR_CSS__: JSON.stringify(`/assets/${editorCssFile}`),
    __KATEX_CSS__: JSON.stringify(`/assets/${katexCssFile}`),
  },
  plugins: [
    {
      name: "editor-resize-lifecycle",
      setup(builder) {
        builder.onLoad(
          { filter: /@toast-ui\/editor\/dist\/esm\/index\.js$/ },
          async ({ path }) => {
            const contents = await readFile(path, "utf8");
            // Toast UI 3.2.2 leaves a trailing toolbar resize callback queued after
            // destroy. Avoid rendering into a detached toolbar after closing/saving.
            const target = "this.handleResize = throttle_1(function () {";
            if (!contents.includes(target))
              throw Error(
                "Review Toast UI resize lifecycle patch after upgrading the editor",
              );
            return {
              contents: contents.replace(
                target,
                target +
                  "\n            if (!_this.refs.el || !_this.refs.el.isConnected) return;",
              ),
              loader: "js",
            };
          },
        );
      },
    },
  ],
});

const appOutputEntry = Object.entries(appBuild.metafile.outputs).find(
  ([, meta]) => meta.entryPoint === "src/app.js",
);
if (!appOutputEntry) throw Error("Failed to locate built app entry");
const [appJsPath, appJsMeta] = appOutputEntry;
const appJsFile = basename(appJsPath);
const appCssFile = appJsMeta.cssBundle ? basename(appJsMeta.cssBundle) : null;
const modulePreloads = (appJsMeta.imports || [])
  .filter((imp) => imp.kind === "import-statement" && imp.path.endsWith(".js"))
  .map((imp) => `/assets/${basename(imp.path)}`);

for (const name of [
  "index.html",
  "favicon.ico",
  "favicon.svg",
  "favicon-16x16.png",
  "favicon-32x32.png",
  "apple-touch-icon.png",
  "icon-192.png",
  "icon-512.png",
  "site.webmanifest",
  "logo.svg",
  "logo-mark.svg",
])
  await cp(`src/${name}`, `dist/${name}`);
await cp("src/logo-warm.svg", "dist/assets/logo-warm.svg");
try {
  await access("src/jkb-logo-v2.png");
  await cp("src/jkb-logo-v2.png", "dist/jkb-logo-v2.png");
} catch {}
await rm("dist/style.css", { force: true });
await rm("dist/style.css.gz", { force: true });

const html = await readFile("dist/index.html", "utf8");
// Use the same local config and environment overrides as the API so the
// initial document already has the configured name before JavaScript loads.
let localConfig = {};
try {
  localConfig = JSON.parse(await readFile("config.local.json", "utf8"));
} catch (error) {
  if (error.code !== "ENOENT") throw error;
}
const siteName = String(
  process.env.MYKB_SITE_NAME ?? localConfig.site_name ?? "MyKB",
);
const escapedSiteName = siteName.replace(
  /[&<>"']/g,
  (character) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
      character
    ],
);
const headInjections = [
  appCssFile ? `<link rel="stylesheet" href="/assets/${appCssFile}" />` : "",
  ...modulePreloads.map(
    (href) => `<link rel="modulepreload" href="${href}" />`,
  ),
]
  .filter(Boolean)
  .join("\n    ");
await writeFile(
  "dist/index.html",
  html
    .replaceAll("MyKB", () => escapedSiteName)
    .replace("</head>", `    ${headInjections}\n  </head>`)
    .replace(
      '<script type="module" src="/assets/app.js"></script>',
      `<script type="module" src="/assets/${appJsFile}"></script>`,
    ),
);
const manifest = JSON.parse(await readFile("dist/site.webmanifest", "utf8"));
manifest.name = siteName;
manifest.short_name = siteName;
await writeFile(
  "dist/site.webmanifest",
  JSON.stringify(manifest, null, 2) + "\n",
);

async function compressText(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = `${directory}/${entry.name}`;
    if (entry.isDirectory()) await compressText(path);
    else if (/\.(js|css|html|svg)$/.test(entry.name))
      await writeFile(
        path + ".gz",
        gzipSync(await readFile(path), { level: 9 }),
      );
  }
}
await compressText("dist/assets");
for (const path of [
  "dist/index.html",
  "dist/logo.svg",
  "dist/logo-mark.svg",
  "dist/favicon.svg",
])
  await writeFile(path + ".gz", gzipSync(await readFile(path), { level: 9 }));
console.log(
  `Built portable site in dist/ (${appJsFile}${appCssFile ? ", " + appCssFile : ""}, ${editorCssFile}, ${katexCssFile})`,
);
