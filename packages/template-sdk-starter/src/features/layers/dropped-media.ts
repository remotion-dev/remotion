import { getAssetType, type AssetType } from "@remotion/sdk";

export type MediaRefusal =
  | "local-file"
  | "unsupported-address"
  | "unreachable"
  | "error-response"
  | "not-media"
  | "gif"
  | "unreadable-image";

type Dimensions = { width: number; height: number };

export type Media =
  | {
      type: "media";
      src: string;
      assetType: AssetType;
      /** `null` if not known. */
      dimensions: Dimensions | null;
      durationInSeconds: number | null;
    }
  | { type: "refused"; reason: MediaRefusal };

const BYTES_TO_RECOGNIZE = 64 * 1024;
const TIMEOUT_IN_MILLISECONDS = 15_000;

/** Reads the first bytes and stops the download. */
const readFirstBytes = async (response: Response) => {
  const reader = response.body?.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  while (reader && length < BYTES_TO_RECOGNIZE) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    length += value.length;
  }

  // Not awaited: it can fail if the server closed the connection.
  reader?.cancel().catch(() => undefined);
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }

  return bytes.subarray(0, BYTES_TO_RECOGNIZE);
};

// A video file that only has sound reports 0x0.
const toDimensions = (width: number, height: number): Dimensions | null =>
  width > 0 && height > 0 ? { width, height } : null;

const measureImage = (src: string) =>
  new Promise<Dimensions | null | "unreadable">((resolve) => {
    const image = new Image();
    const finish = (result: Dimensions | null | "unreadable") => {
      window.clearTimeout(timeout);
      image.onload = null;
      image.onerror = null;
      resolve(result);
      image.removeAttribute("src");
    };

    const timeout = window.setTimeout(
      () => finish(null),
      TIMEOUT_IN_MILLISECONDS,
    );
    image.onload = () =>
      finish(toDimensions(image.naturalWidth, image.naturalHeight));
    image.onerror = () => finish("unreadable");
    image.crossOrigin = "anonymous";
    image.src = src;
  });

/**
 * `<Video>` and `<Audio>` play files that the elements of the browser cannot
 * read, so an error only means that the size and the length are not known.
 */
const measurePlayable = (type: "video" | "audio", src: string) =>
  new Promise<{
    dimensions: Dimensions | null;
    durationInSeconds: number | null;
  }>((resolve) => {
    const element = document.createElement(type);
    const finish = (loaded: boolean) => {
      window.clearTimeout(timeout);
      element.onloadedmetadata = null;
      element.onerror = null;
      resolve({
        dimensions:
          loaded && element instanceof HTMLVideoElement
            ? toDimensions(element.videoWidth, element.videoHeight)
            : null,
        durationInSeconds: loaded ? element.duration : null,
      });
      element.removeAttribute("src");
      element.load();
    };

    const timeout = window.setTimeout(
      () => finish(false),
      TIMEOUT_IN_MILLISECONDS,
    );
    element.onloadedmetadata = () => finish(true);
    element.onerror = () => finish(false);
    element.crossOrigin = "anonymous";
    element.preload = "metadata";
    element.src = src;
  });

/**
 * Finds out what is behind an address that was dropped or typed. A dropped
 * address can come from the preview, which runs code the editor cannot trust,
 * so only web addresses are requested, and without the cookies of the user.
 */
export const readMedia = async ({
  address,
  acceptDataUrl,
}: {
  /** `null` for a local file. */
  address: string | null;
  /** For an address that the user typed. */
  acceptDataUrl: boolean;
}): Promise<Media> => {
  if (address === null) {
    return { type: "refused", reason: "local-file" };
  }

  const url = URL.canParse(address) ? new URL(address) : null;
  if (url?.protocol === "file:") {
    return { type: "refused", reason: "local-file" };
  }

  const isDataUrl = url?.protocol === "data:";
  if (
    url === null ||
    !(isDataUrl ? acceptDataUrl : ["http:", "https:"].includes(url.protocol))
  ) {
    return { type: "refused", reason: "unsupported-address" };
  }

  const src = url.href;
  let contents: Uint8Array;
  try {
    const response = await fetch(src, {
      credentials: "omit",
      signal: AbortSignal.timeout(TIMEOUT_IN_MILLISECONDS),
    });
    if (!response.ok) {
      response.body?.cancel().catch(() => undefined);
      return { type: "refused", reason: "error-response" };
    }

    contents = await readFirstBytes(response);
  } catch {
    return {
      type: "refused",
      reason: isDataUrl ? "not-media" : "unreachable",
    };
  }

  const assetType = getAssetType({
    // An SVG is recognized by its ending, which a data: URL does not have.
    src:
      isDataUrl && /^image\/svg\+xml[;,]/i.test(url.pathname)
        ? "image.svg"
        : url.pathname,
    contents,
  });
  if (assetType === null) {
    return { type: "refused", reason: "not-media" };
  }

  if (assetType === "gif") {
    return { type: "refused", reason: "gif" };
  }

  // To the origin of the editor, the elements of the browser send cookies.
  if (url.origin === window.location.origin) {
    return {
      type: "media",
      src,
      assetType,
      dimensions: null,
      durationInSeconds: null,
    };
  }

  if (assetType === "video" || assetType === "audio") {
    return {
      type: "media",
      src,
      assetType,
      ...(await measurePlayable(assetType, src)),
    };
  }

  const dimensions = await measureImage(src);
  return dimensions === "unreadable"
    ? { type: "refused", reason: "unreadable-image" }
    : { type: "media", src, assetType, dimensions, durationInSeconds: null };
};
