# Timeline markers

You can add and read markers ([`<Marker>`](https://www.remotion.dev/docs/marker)) to add, view and remove comments on the timeline.

## Add a marker

Add `from` to specify the frame of your comment. Put it in the top level of the composition. Put the comment inside `<Marker>`. Keep the props inline with literal values so Studio can edit them.

```tsx
import {Marker} from 'remotion';
import {Video} from '@remotion/media';

export const MyVideo = () => (
  <>
    <Video src="https://remotion.media/video.mp4" />
    <Marker from={45}>Fix the typo in the title</Marker>
    <Marker from={120} durationInFrames={30} name="Voiceover" color="#ff3b30">
      Trim this pause
    </Marker>
  </>
);
```

To leave a note at the Studio playhead with WebMCP, call `add_marker` with `{from: null, name: null, color: null, children: "Fix the typo in the title"}`.

## Find markers

With [Studio WebMCP](https://www.remotion.dev/docs/agents/webmcp#get_markers), wait for the composition to load and call `get_markers`. Check that `currentContent` identifies the intended composition.

Markers are sorted by frame. Read the comment from `children`.

Without the `get_markers` tool, look for `<Marker>` elements in the code.

## Remove a marker

Delete the entire `<Marker>` element, including its comment, from the code.

With WebMCP, pass the `markerId` of a selectable marker from `get_markers` to [`remove_marker`](https://www.remotion.dev/docs/agents/webmcp#remove_marker).
