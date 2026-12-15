/**
 * The origin that serves the preview, from the `PREVIEW_ORIGIN` environment
 * variable, or `null` to load it into a sandboxed iframe on the origin of the
 * editor. Read on the server: per request in the Next.js app, at build time
 * in the static export.
 */
export const getPreviewOrigin = (): string | null => {
  const value = process.env.PREVIEW_ORIGIN;
  if (value === undefined || value.trim() === "") {
    return null;
  }

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(
      `PREVIEW_ORIGIN must be an origin such as https://preview.example.com, got "${value}".`,
    );
  }

  return url.origin;
};
