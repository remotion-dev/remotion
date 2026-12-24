import type { MediaRefusal } from "./dropped-media";

export const getMediaRefusalText = (
  reason: MediaRefusal | "no-content-accepted",
) => {
  const texts: Record<typeof reason, string> = {
    "local-file":
      "Files from this computer cannot be added, because the editor has no storage for media. Host the file and add its URL.",
    "unsupported-address":
      "Only media with an http:// or https:// address can be added. The “Add layer” menu also accepts a data: URL.",
    unreachable:
      "The media could not be loaded. Its server may be offline, or it does not allow requests from other origins (CORS).",
    "error-response":
      "The media could not be loaded. Its server answered with an error.",
    "not-media": "This address is not an image, a video or audio.",
    gif: "GIFs cannot be added, because this editor does not include @remotion/gif. Use a video or an animated WebP instead.",
    "unreadable-image": "This browser cannot show the image.",
    "no-content-accepted":
      "The component of this composition does not accept new layers.",
  };
  return texts[reason];
};
