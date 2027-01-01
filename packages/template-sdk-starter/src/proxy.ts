import { NextResponse, type NextRequest } from "next/server";
import { getPreviewOrigin } from "./lib/preview-origin";

const previewFiles = new Set(["/preview.html", "/preview.js"]);

// Decides per request how the preview document is isolated, so that
// PREVIEW_ORIGIN can change without building the app again.
export const proxy = (request: NextRequest) => {
  const previewOrigin = getPreviewOrigin();
  const host =
    request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  const onPreviewHost =
    previewOrigin !== null && host === new URL(previewOrigin).host;
  const isPreviewFile = previewFiles.has(request.nextUrl.pathname);

  // The preview origin runs the code of the project. It must not serve the
  // editor, whose data would be stored where that code can read it.
  if (onPreviewHost && !isPreviewFile) {
    return new NextResponse("Not found", { status: 404 });
  }

  const response = NextResponse.next();
  // On the host of the editor the preview is always sandboxed, also when
  // it is opened directly or embedded by another site. Otherwise the code
  // of the project would run with the origin of the editor.
  if (isPreviewFile && !onPreviewHost) {
    response.headers.set("Content-Security-Policy", "sandbox allow-scripts");
  }

  return response;
};
