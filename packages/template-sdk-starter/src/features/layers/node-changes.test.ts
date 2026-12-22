import { expect, test } from "bun:test";
import {
  applyCodemodChanges,
  getNodes,
  type CodemodNodeResult,
  type CodemodProject,
  type CodemodResult,
} from "@remotion/codemods";
import type {
  EditorKeyframeChange,
  SequenceNodePathInfo,
} from "@remotion/sdk";
import type { InteractivitySchema } from "remotion";
import type { ActionContext, ActionCore } from "../editor/use-editor-actions";
import { commitNodeChanges } from "./node-changes";

const file = "/src/Video.tsx";
const schema = {
  opacity: { type: "number", default: 1, hiddenFromList: false },
  "style.fontWeight": { type: "font-weight", default: "400" },
} satisfies InteractivitySchema;

const commit = ({
  source,
  changes,
  requireExistingKeyframes,
}: {
  source: string;
  changes: (nodePathInfo: SequenceNodePathInfo) => EditorKeyframeChange[];
  requireExistingKeyframes: boolean;
}) => {
  const project: CodemodProject = { rootDir: "/", files: { [file]: source } };
  const node = getNodes({ project, filePath: file }).find(
    ({ tagName }) => tagName === "Title",
  );
  if (!node) throw new Error("No <Title> in the source");
  const nodePathInfo: SequenceNodePathInfo = {
    sequenceSubscriptionKey: {
      absolutePath: file,
      nodePath: node.nodePath,
      sequenceKeys: [],
      effectKeys: [],
      videoConfigValues: null,
    },
    auxiliaryKeys: [],
    index: 0,
    numberOfSequencesWithThisNodePath: 1,
    supportsEffects: true,
  };
  const written: { project: CodemodProject | null } = { project: null };
  const context: Pick<
    ActionContext,
    | "host"
    | "compositionWidth"
    | "compositionHeight"
    | "compositionFps"
    | "compositionDurationInFrames"
  > = {
    host: null,
    compositionWidth: 1920,
    compositionHeight: 1080,
    compositionFps: 30,
    compositionDurationInFrames: 120,
  };
  const core: Pick<ActionCore, "applyPreviewedCodemod" | "resolveNode"> & {
    ref: { current: typeof context };
  } = {
    ref: { current: context },
    resolveNode: (reference) => reference,
    applyPreviewedCodemod: (_nodePathInfos, run) => {
      const result: CodemodResult | CodemodNodeResult = run(project);
      written.project = applyCodemodChanges(project, result.changes);
      return true;
    },
  };
  commitNodeChanges(
    core as ActionCore,
    changes(nodePathInfo),
    requireExistingKeyframes,
  );
  return written.project?.files[file].match(/<Title[\s\S]*\/>/)?.[0] ?? null;
};

const source = `import {interpolate, useCurrentFrame} from 'remotion';
import {Title} from './Title';
export const Video = () => {
	const frame = useCurrentFrame();
	return <Title opacity={interpolate(frame, [0, 60], [0, 1])} style={{fontWeight: interpolate(frame, [0, 60], [400, 700])}} />;
};
`;

test("two keyframes added to one prop in one commit are both written", () => {
  expect(
    commit({
      source,
      requireExistingKeyframes: false,
      changes: (nodePathInfo) =>
        [
          { frame: 30, value: 0.5 },
          { frame: 90, value: 0.2 },
        ].map(({ frame, value }) => ({
          nodePathInfo,
          effectIndex: null,
          key: "opacity",
          schema,
          operation: { type: "add", frame, value },
        })),
    }),
  ).toBe(
    [
      "<Title",
      "\t\topacity={interpolate(frame, [0, 30, 60, 90], [0, 0.5, 1, 0.2])}",
      "\t\tstyle={{fontWeight: interpolate(frame, [0, 60], [400, 700])}}",
      "\t/>",
    ].join("\n"),
  );
});

test("the value of an existing keyframe is replaced, and a font weight keyword is written as a number", () => {
  expect(
    commit({
      source,
      requireExistingKeyframes: true,
      changes: (nodePathInfo) => [
        {
          nodePathInfo,
          effectIndex: null,
          key: "style.fontWeight",
          schema,
          operation: { type: "add", frame: 60, value: "normal" },
        },
      ],
    }),
  ).toBe(
    [
      "<Title",
      "\t\topacity={interpolate(frame, [0, 60], [0, 1])}",
      "\t\tstyle={{",
      "\t\t\tfontWeight: interpolate(frame, [0, 60], [400, 400], {",
      "\t\t\t\toutputType: 'font-weight'",
      "\t\t\t})",
      "\t\t}}",
      "\t/>",
    ].join("\n"),
  );
});

test("a value for a frame without a keyframe is refused when an existing keyframe is required", () => {
  expect(() =>
    commit({
      source,
      requireExistingKeyframes: true,
      changes: (nodePathInfo) => [
        {
          nodePathInfo,
          effectIndex: null,
          key: "opacity",
          schema,
          operation: { type: "add", frame: 30, value: 0.5 },
        },
      ],
    }),
  ).toThrow(
    "The selected keyframe changed. Select it again before editing its value.",
  );
});
