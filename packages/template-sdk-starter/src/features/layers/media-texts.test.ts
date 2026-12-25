import { expect, test } from "bun:test";
import { getMediaRefusalText } from "./media-texts";

test("media that cannot be added has a text for each reason", () => {
  const texts: Record<Parameters<typeof getMediaRefusalText>[0], string> = {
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

  for (const reason of Object.keys(texts) as (keyof typeof texts)[]) {
    expect(getMediaRefusalText(reason)).toBe(texts[reason]);
  }
});
