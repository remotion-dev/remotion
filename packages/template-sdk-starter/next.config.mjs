// The browser bundler compiles your Remotion project inside a Web Worker using
// WebAssembly with shared memory. That requires the page to be cross-origin
// isolated, which is why COOP/COEP headers are set on every route that hosts
// the editor and the compiler assets.
// See: https://www.remotion.dev/docs/browser-bundler

// Setting STATIC_EXPORT_BASE_PATH (for example "/" or "/editor") exports the
// editor as static files, with the starter project embedded at build time and
// projects kept in the storage of the browser. Only the *.static.tsx routes take part in the export, so the
// page that reads the initial state from disk on every request stays out.
// scripts/build-preview.mjs writes the response headers of the export to
// public/_headers, which Cloudflare and Netlify apply. Set them yourself on
// other hosts.
const staticExportBasePath = process.env.STATIC_EXPORT_BASE_PATH;
const basePath =
  staticExportBasePath === undefined
    ? ""
    : staticExportBasePath.replace(/\/+$/, "");

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  agentRules: false,
  basePath,
  env: {
    NEXT_PUBLIC_BASE_PATH: basePath,
    NEXT_PUBLIC_AGENT_PROXY: staticExportBasePath === undefined ? "1" : "",
  },
  ...(staticExportBasePath === undefined
    ? {
        outputFileTracingIncludes: {
          "/": ["./src/features/project/initial-state/**/*"],
        },
        async headers() {
          return [
            // The compiler needs a cross-origin isolated page.
            ...["/", "/compiler/:path*", "/_next/:path*"].map((source) => ({
              source,
              headers: [
                { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
                { key: "Cross-Origin-Embedder-Policy", value: "require-corp" },
              ],
            })),
            // The preview is embedded from another origin: an opaque one in
            // a sandboxed iframe, or the one of PREVIEW_ORIGIN. The editor
            // only embeds documents that allow it with these headers.
            // src/proxy.ts adds the header that sandboxes the document.
            ...["/preview.html", "/preview.js"].map((source) => ({
              source,
              headers: [
                { key: "Cross-Origin-Embedder-Policy", value: "require-corp" },
                { key: "Cross-Origin-Resource-Policy", value: "cross-origin" },
              ],
            })),
          ];
        },
      }
    : {
        output: "export",
        pageExtensions: ["static.tsx"],
      }),
};

export default nextConfig;
