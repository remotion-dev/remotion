# Timeline markers

Studio saves timeline notes as [`<Marker>`](https://www.remotion.dev/docs/marker) elements in the composition's source. They do not appear in the rendered video.

## Add a marker

Put the comment inside `<Marker>`. Keep the props inline with literal values so Studio can edit them.

```tsx
import {Marker} from 'remotion';

export const MyVideo = () => (
  <>
    <Marker from={45}>Fix the typo in the title</Marker>
    <Marker from={120} durationInFrames={30} name="Voiceover" color="#ff3b30">
      Trim this pause
    </Marker>
  </>
);
```

The first marker covers frame 45. The second covers frames 120 through 149. Inside a `<Sequence>`, `from` is relative to the start of that sequence.

To leave a note at the Studio playhead with WebMCP, call `add_marker` with `{from: null, name: null, color: null, children: "Fix the typo in the title"}`.

## Find markers

With [Studio WebMCP](https://www.remotion.dev/docs/agents/webmcp#get_markers), wait for the composition to load and call `get_markers`. Check that `currentContent` identifies the intended composition. An empty list can also mean no composition is open.

Markers are sorted by frame. Read the comment from `children` and the label from `name`. Pass `{frame: marker.from}` to `seek_to_frame` to inspect the marked frame. WebMCP already includes the enclosing sequence's offset in `from`.

Without WebMCP, look for `<Marker>` elements in the composition and the components it renders. Account for enclosing sequences when locating the frame in Studio.

## Resolve comments in a loop

When the user asks to keep resolving comments until no markers remain, work through the requested composition one comment at a time.

1. Find the first actionable comment and inspect the marked frame or range.
2. Make the requested change and verify it in the preview.
3. Read the markers again and match the resolved comment. IDs can change after an edit.
4. Remove only the resolved marker. If it is selectable and Studio can edit the source, call `remove_marker` with its current `markerId`. Otherwise, delete the corresponding `<Marker>` in the code.
5. Refresh the list to pick up new comments. Repeat until no markers remain or you need clarification to make further progress.

Removing a shared `<Marker>` removes every instance it produces. Verify all affected instances before deleting it. Leave unrelated notes and unresolved comments in place and tell the user what remains.
