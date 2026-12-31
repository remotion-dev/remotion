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

To leave a note at the Studio playhead with WebMCP, get the target panel's `activeTabId` from `get_workspace`. Call `add_marker` with `{tabId: activeTabId, from: null, name: null, color: null, children: "Fix the typo in the title"}`.

## Find markers

With [Studio WebMCP](https://www.remotion.dev/docs/agents/webmcp#get_markers), wait for the composition to load and call `get_markers`. Check that `currentContent` identifies the intended composition.

Markers are sorted by frame. Read the comment from `children` without calling `select_marker` or moving the playhead.
When working through comments, skip blank notes and markers where `selectable` is false, `editing` is true or `saving` is true. Check again on the next pass.

Without the `get_markers` tool, look for `<Marker>` elements in the code.

## Remove a marker

Prefer [`remove_marker`](https://www.remotion.dev/docs/agents/webmcp#remove_marker) when WebMCP is available.
After resolving a comment, call `get_markers` again. Source edits can change which marker an ID refers to.
Check the composition, frame, comment and edit state. If the match is unambiguous and the comment is unchanged, pass the current `tabId`, `currentContent.compositionId` as `compositionId`, and `markerId` to `remove_marker`.
If the comment is being edited or saved, leave it for the next pass.

Without WebMCP, re-read the source and delete only the `<Marker>` element whose frame and comment still match the resolved note.
