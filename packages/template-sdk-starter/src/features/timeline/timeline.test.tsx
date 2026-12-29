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
import type { ActionCore } from "../editor/use-editor-actions";
import { InspectorPanel } from "../inspector/inspector-panel";
import { buildLayers } from "../layers/layers";
import { createPlaybackActions } from "../playback/actions";
import { createKeyframeActions } from "./actions";
import { getKeyframedProps } from "./keyframes";
import { Timeline } from "./timeline";

test("draws and inspects the easing line of every loop pass of a callback prop", async () => {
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
  const controller = createEditorController();
  const ref = { current: null as unknown as EditorContextValue };
  const { selectKeyframe } = createKeyframeActions({
    ref,
  } as unknown as ActionCore);
  const context = {
    host: {
      controller,
      sourceVersions: { optimisticValues: controller.optimisticValues },
    },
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
    actions: { selectKeyframe },
    state: {
      playback: { inFrame: null, outFrame: null },
      layout: { showTimeline: true, inspectorTab: "inspector" },
      renders: [],
    },
    project,
    dispatch: () => undefined,
  } as unknown as EditorContextValue;
  ref.current = context;

  GlobalRegistrator.register();
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  const consoleError = spyOn(console, "error").mockImplementation(() => {});
  const container = document.createElement("div");
  // Releasing the pointer is handled on the window.
  document.body.append(container);
  const root = createRoot(container);
  await act(() =>
    root.render(
      <TooltipProvider>
        <EditorContext.Provider value={context}>
          <Timeline />
          <InspectorPanel />
        </EditorContext.Provider>
      </TooltipProvider>,
    ),
  );
  const easingLines = [
    ...container.querySelectorAll('button[aria-label*="easing"]'),
  ];
  const easingLabels = easingLines.map((button) =>
    button.getAttribute("aria-label"),
  );
  const inspectedFrames: (string | null | undefined)[] = [];
  const input = document.createElement("input");
  const text = document.createElement("p");
  text.textContent = "Some text";
  document.body.append(input, text);
  const focusAndSelectedText: [string | undefined, string | undefined][] = [];
  const readFocusAndSelectedText = () =>
    focusAndSelectedText.push([
      document.activeElement?.tagName,
      window.getSelection()?.toString(),
    ]);
  input.focus();
  window.getSelection()?.selectAllChildren(text);
  readFocusAndSelectedText();
  // Click every pass, then Shift-click the middle pass.
  for (const [line, shiftKey] of [
    ...easingLines.map((line) => [line, false] as const),
    [easingLines[1], true] as const,
  ]) {
    // happy-dom has no pointer capture.
    Object.assign(line, {
      setPointerCapture: () => undefined,
      releasePointerCapture: () => undefined,
    });
    await act(() => {
      line.dispatchEvent(
        new PointerEvent("pointerdown", {
          button: 0,
          shiftKey,
          pointerId: 1,
          bubbles: true,
        }),
      );
      line.dispatchEvent(
        new PointerEvent("pointerup", { pointerId: 1, bubbles: true }),
      );
    });
    readFocusAndSelectedText();
    inspectedFrames.push(
      [...container.querySelectorAll("div")].find((div) =>
        div.textContent?.startsWith("Frames "),
      )?.textContent,
    );
  }
  const errors = consoleError.mock.calls.map((args) => args.join(" "));
  await act(() => root.unmount());
  consoleError.mockRestore();
  await GlobalRegistrator.unregister();

  expect(easingLabels).toEqual([
    "Volume easing from frame 5 to 25",
    "Volume easing from frame 35 to 55",
    "Volume easing from frame 65 to 85",
  ]);
  expect(inspectedFrames).toEqual([
    "Frames 5 – 25",
    "Frames 35 – 55",
    "Frames 65 – 85",
    "Frames 35 – 55",
  ]);
  expect(focusAndSelectedText.slice(0, 2)).toEqual([
    ["INPUT", "Some text"],
    ["BODY", ""],
  ]);
  expect(errors).toEqual([]);
});

test("typing a frame into the frame input seeks, while text and Escape keep the frame", async () => {
  const seekedFrames: number[] = [];
  let frame = 0;
  const player = {
    seekTo: (value: number) => {
      // Like the Player, which throws for frames that are not finite.
      if (!Number.isFinite(value)) {
        throw new TypeError(`Frame ${value} is not finite`);
      }

      seekedFrames.push(value);
      frame = value;
    },
  };
  const ref = { current: null as unknown as EditorContextValue };
  const playback = {
    subscribe: () => () => undefined,
    getSnapshot: () => ({
      frame,
      playing: false,
      muted: false,
      volume: 1,
      hasPlayer: true,
    }),
    getPlayer: () => player,
  };
  const controller = createEditorController();
  const context = {
    host: {
      controller,
      sourceVersions: { optimisticValues: controller.optimisticValues },
    },
    layers: [],
    keyframedProps: [],
    composition: { durationInFrames: 90, fps: 30 },
    playback,
    actions: createPlaybackActions({
      ref,
      playback,
      dispatch: () => undefined,
      currentFrame: () => frame,
    } as unknown as ActionCore),
    state: {
      playback: { inFrame: null, outFrame: null },
      layout: { showTimeline: true, inspectorTab: "inspector" },
      renders: [],
    },
    compositionDurationInFrames: 90,
    dispatch: () => undefined,
  } as unknown as EditorContextValue;
  ref.current = context;

  GlobalRegistrator.register();
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.createElement("div");
  document.body.append(container);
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
  const input = container.querySelector<HTMLInputElement>("[data-frame-input]");
  if (!input) throw new Error("No frame input");
  const setValue = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    "value",
  )!.set!;
  const shownFrames: string[] = [];
  const errors: string[] = [];
  for (const [text, key] of [
    ["abc", "Enter"],
    ["abc", "Tab"],
    ["abc", "Escape"],
    ["12", "Escape"],
    ["12", "Enter"],
  ] as const) {
    try {
      await act(() => input.focus());
      await act(() => {
        setValue.call(input, text);
        input.dispatchEvent(new Event("input", { bubbles: true }));
        // React listens to keyup instead if it loaded before happy-dom.
        input.dispatchEvent(new KeyboardEvent("keyup", { bubbles: true }));
      });
      await act(() => {
        input.dispatchEvent(
          new KeyboardEvent("keydown", { key, bubbles: true }),
        );
        input.blur();
      });
    } catch (error) {
      errors.push((error as Error).message);
    }

    shownFrames.push(input.value);
  }

  await act(() => root.unmount());
  await GlobalRegistrator.unregister();

  expect(errors).toEqual([]);
  expect(seekedFrames).toEqual([12]);
  expect(shownFrames).toEqual(["0", "0", "0", "0", "12"]);
});
