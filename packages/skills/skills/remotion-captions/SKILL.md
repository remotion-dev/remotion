---
name: remotion-captions
description: Add and style captions
version: 4.0.552
---

All captions must be processed in JSON. The captions must use the [`Caption`](https://www.remotion.dev/docs/captions/caption.md) type which is the following:

```ts
import type { Caption } from "@remotion/captions";
```

This is the definition:

```ts
type Caption = {
  text: string;
  startMs: number;
  endMs: number;
  timestampMs: number | null;
  confidence: number | null;
  pageBreakAfter?: boolean;
};
```

## Generating captions

To transcribe video and audio files to generate captions, load the [transcribe-captions.md](transcribe-captions.md) file for more instructions.

## Displaying captions

To display captions in your video, load the [display-captions.md](display-captions.md) file for more instructions.

## Importing captions

To import captions from a .srt file, load the [import-srt-captions.md](import-srt-captions.md) file for more instructions.

## Exporting collected captions

Available from Remotion 4.0.553.

For an SRT or VTT from caption elements, use the render result rather than the original source timestamps. A component created with `Interactive.create()` and `Interactive.captionsSchema` opts its `captions` prop into collection. Keep that interactive component mounted while rendering; return `null` from its visual component when `useRemotionEnvironment().isRendering` is true. Unmounting the interactive component stops collection.

`renderMedia()`, `renderFrames()`, and `renderMediaOnWeb()` return a `captionTrack`. Its `captions` are `Caption[]` in output time, relative to the first rendered frame. Save the array as JSON, then group it into `Caption[][]` for `serializeSrt()` or `serializeVtt()`:

```ts
import {writeFileSync} from 'node:fs';
import {serializeSrt, serializeVtt} from '@remotion/captions';
import {renderMedia, selectComposition} from '@remotion/renderer';

const serveUrl = '/path/to/bundle';
const composition = await selectComposition({serveUrl, id: 'MyVideo'});
const {captionTrack} = await renderMedia({serveUrl, composition, codec: 'h264', outputLocation: 'out.mp4'});
const captions = captionTrack.captions;
writeFileSync('captions.json', JSON.stringify(captions, null, 2));
const lines = captions.map((caption) => [caption]);
writeFileSync('captions.srt', serializeSrt({lines}));
writeFileSync('captions.vtt', serializeVtt({lines}));
```

The serializers take `Caption[][]`: each inner array is one subtitle cue. For complete phrases, keep one caption per cue as above. For word-level captions, preserve token spaces and group words instead. Set a silence threshold to avoid keeping unrelated phrases on screen through a long pause; `pageBreakAfter` can force a new cue. For example, replace the `lines` assignment above with `groupWordCaptions(captions)` using this helper:

```ts
import type {Caption} from '@remotion/captions';
import {createTikTokStyleCaptions} from '@remotion/captions';

export const groupWordCaptions = (captions: Caption[]): Caption[][] => {
  const {pages} = createTikTokStyleCaptions({
    captions,
    combineTokensWithinMilliseconds: 3000,
    breakOnSilenceAfterMilliseconds: 1000,
  });
  return pages.map(({tokens}) => tokens.map(({text, fromMs, toMs}) => ({
    text, startMs: fromMs, endMs: toMs, timestampMs: null, confidence: null,
  })));
};
```

Choose durations and breaks that suit the speech. For distributed rendering, retain each complete `CaptionTrack` including boundaries and use `concatCaptionTracks(tracks)` in output order, with matching fps, before serializing. This restores captions spanning a cut; concatenating flat arrays does not.

See [Exporting subtitles](https://www.remotion.dev/docs/captions/exporting), [CaptionTrack](https://www.remotion.dev/docs/captions/caption-track), and [concatCaptionTracks()](https://www.remotion.dev/docs/captions/concat-caption-tracks).

## Post-creation

After you're done, load this skill: [Remotion Best Practices](../remotion-best-practices/SKILL.md)

If not already done, open the Remotion Studio, unless instructed otherwise.
