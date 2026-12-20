// Builds the assets that Next.js does not bundle itself:
//
// 1. public/preview.js – the preview iframe. It needs a *development* build of
//    React so that Fast Refresh can hot-swap the compiled composition without
//    losing state. Next.js serves production React, so the preview is bundled
//    separately with esbuild and loaded in an iframe.
//
// 2. public/compiler/ – the browser bundler's Web Worker together with the
//    Rspack WebAssembly binary and its WASI worker. Serving them as plain
//    static files keeps them out of the Next.js build (they must not be
//    transpiled) and works with both Turbopack and webpack.
//
// 3. public/_headers – only for the static export, which has no server to
//    run next.config.mjs and src/proxy.ts. Cloudflare and Netlify read the
//    response headers from this file.

import { build } from "esbuild";
import { copyFile, mkdir, realpath, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { compilerAssets } from "./compiler-assets.mjs";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);

const start = Date.now();
await build({
  absWorkingDir: root,
  entryPoints: ["src/features/preview/entry.ts"],
  bundle: true,
  format: "iife",
  platform: "browser",
  target: ["es2020"],
  outfile: "public/preview.js",
  define: { "process.env.NODE_ENV": JSON.stringify("development") },
  jsx: "automatic",
  minify: true,
  sourcemap: false,
  legalComments: "none",
  logLevel: "warning",
});

const compilerDist = path.join(
  path.dirname(require.resolve("@remotion/browser-bundler/package.json")),
  "dist",
);
const compilerDir = path.join(root, "public", "compiler");
await mkdir(compilerDir, { recursive: true });
for (const asset of compilerAssets) {
  await copyFile(path.join(compilerDist, asset), path.join(compilerDir, asset));
}

// The binary belongs to a dependency of pi-codemode and is installed next to
// it.
await copyFile(
  path.join(
    await realpath(
      fileURLToPath(
        import.meta.resolve("@earendil-works/pi-codemode/portable"),
      ),
    ),
    "../../../../quickjs-wasi/quickjs.wasm",
  ),
  path.join(compilerDir, "quickjs.wasm"),
);

const headersFile = path.join(root, "public", "_headers");
const staticExportBasePath = process.env.STATIC_EXPORT_BASE_PATH;
if (staticExportBasePath === undefined) {
  await rm(headersFile, { force: true });
} else {
  const basePath = staticExportBasePath.replace(/\/+$/, "");
  const previewOrigin = process.env.PREVIEW_ORIGIN
    ? new URL(process.env.PREVIEW_ORIGIN).origin
    : null;
  await writeFile(
    headersFile,
    [
      `${basePath}/*`,
      "  Cross-Origin-Opener-Policy: same-origin",
      "  Cross-Origin-Embedder-Policy: require-corp",
      // On the host of the editor the preview is always sandboxed, also when
      // it is opened directly or embedded by another site.
      `${basePath}/preview.html`,
      "  Content-Security-Policy: sandbox allow-scripts",
      "  Cross-Origin-Resource-Policy: cross-origin",
      `${basePath}/preview.js`,
      "  Cross-Origin-Resource-Policy: cross-origin",
      // Cloudflare syntax: on the preview origin the document keeps its
      // origin. The rule must come after the one it detaches from.
      ...(previewOrigin === null
        ? []
        : [
            `${previewOrigin}${basePath}/preview.html`,
            "  ! Content-Security-Policy",
          ]),
      "",
    ].join("\n"),
  );
}

console.log(
  `Built public/preview.js and public/compiler in ${Date.now() - start}ms`,
);
