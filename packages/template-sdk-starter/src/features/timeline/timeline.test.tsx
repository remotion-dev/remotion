import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { expect, spyOn, test } from "bun:test";
import { getNodes, type CodemodProject } from "@remotion/codemods";
import { createEditorController, EditorInternals } from "@remotion/sdk";
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { InteractivitySchema, TSequence } from "remotion";
import {
  EditorContext,
  type EditorContextValue,
} from "../editor/editor-context";
import { TooltipProvider } from "../../components/ui/tooltip";
import { buildLayers } from "../layers/layers";
import { getKeyframedProps } from "./keyframes";
import { Timeline } from "./timeline";

test("draws the easing line of every loop pass of a callback prop", async () => {
  const file = "/src/Video.tsx";
  const project: CodemodProject = {
    rootDir: "/",
    files: {
      [file]: `import {interpolate, Loop} from 'remotion';
import {Audio} from '@remotion/media';

export const Video = () => (
  <Loop durationInFrames={30} times={3}>
    <Audio src="whoosh.wav" volume={(f) => interpolate(f, [5, 25], [0, 1])} />
  </Loop>
);
`,
    },
  };
  const audio = getNodes({ project, filePath: file }).find(
    ({ tagName }) => tagName === "Audio",
  );
  if (!audio) throw new Error("No <Audio> in the source");

  const schema: InteractivitySchema = {
    volume: { type: "number", default: 1, hiddenFromList: false },
  };
  const sequence: TSequence = {
    type: "audio",
    src: "whoosh.wav",
    muted: false,
    startMediaFrom: 0,
    mediaFrameAtSequenceZero: null,
    playbackRate: 1,
    frozenMediaFrame: null,
    loopVolumeCurveBehavior: "repeat",
    sequencePlaybackRate: 1,
    playbackRateCurve: null,
    from: 0,
    trimBefore: null,
    duration: 90,
    id: "audio",
    displayName: "Audio",
    documentationLink: null,
    parent: null,
    showInTimeline: true,
    timelineOrder: 0,
    loopDisplay: {
      sourceDurationInFrames: 30,
      durationInFrames: 30,
      startOffset: 0,
      numberOfTimes: 3,
    },
    getStack: () => null,
    marker: null,
    refForOutline: null,
    isInsideSeries: false,
    premountDisplay: null,
    postmountDisplay: null,
    controls: {
      schema,
      runtimeValues: {
        getSnapshot: () => ({}),
        subscribe: () => () => undefined,
      },
      videoConfigValues: null,
      overrideId: "audio",
      supportsEffects: false,
      componentIdentity: null,
      componentName: "<Audio>",
    },
    effects: [],
    effectRuntimeValues: null,
    frozenFrame: null,
  };
  const { tracks } = EditorInternals.createTimelineCalculator()({
    sequences: [sequence],
    overrideIdsToNodePaths: {
      audio: {
        absolutePath: file,
        nodePath: audio.nodePath,
        sequenceKeys: ["volume"],
        effectKeys: [],
        videoConfigValues: null,
      },
    },
  });
  const layers = buildLayers(tracks, project);
  const keyframedProps = getKeyframedProps({
    layers,
    project,
    videoConfig: { width: 1920, height: 1080, fps: 30, durationInFrames: 90 },
  });
  const context = {
    host: { controller: createEditorController() },
    layers,
    keyframedProps,
    composition: { durationInFrames: 90, fps: 30 },
    playback: {
      subscribe: () => () => undefined,
      getSnapshot: () => ({
        frame: 0,
        playing: false,
        muted: false,
        volume: 1,
        hasPlayer: false,
      }),
      getPlayer: () => null,
    },
    actions: {},
    state: {
      playback: { inFrame: null, outFrame: null },
      layout: { showTimeline: true },
    },
    project,
    dispatch: () => undefined,
  } as unknown as EditorContextValue;

  GlobalRegistrator.register();
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  const consoleError = spyOn(console, "error").mockImplementation(() => {});
  const container = document.createElement("div");
  const root = createRoot(container);
  await act(() =>
    root.render(
      <TooltipProvider>
        <EditorContext.Provider value={context}>
          <Timeline />
        </EditorContext.Provider>
      </TooltipProvider>,
    ),
  );
  const easingLabels = [
    ...container.querySelectorAll('button[aria-label*="easing"]'),
  ].map((button) => button.getAttribute("aria-label"));
  const errors = consoleError.mock.calls.map((args) => args.join(" "));
  await act(() => root.unmount());
  consoleError.mockRestore();
  await GlobalRegistrator.unregister();

  expect(easingLabels).toEqual([
    "Volume easing from frame 5 to 25",
    "Volume easing from frame 35 to 55",
    "Volume easing from frame 65 to 85",
  ]);
  expect(errors).toEqual([]);
});
