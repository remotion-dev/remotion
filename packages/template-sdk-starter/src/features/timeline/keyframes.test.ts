import { expect, test } from "bun:test";
import { getNodes, type CodemodProject } from "@remotion/codemods";
import type {
  EditorLayer,
  EditorOptimisticValuesSetOptions,
  SequenceNodePathInfo,
} from "@remotion/sdk";
import { Internals, type InteractivitySchema } from "remotion";
import type { ActionCore } from "../editor/use-editor-actions";
import { getSchemaForTag } from "../inspector/schemas";
import { createLayerActions } from "../layers/actions";
import type { ResolvedLayer } from "../layers/layers";
import { getKeyframedProps } from "./keyframes";

const file = "/src/Video.tsx";
const videoConfig = {
  width: 1920,
  height: 1080,
  fps: 30,
  durationInFrames: 120,
};

const resolve = (
  source: string,
  tagName: string,
  schema: InteractivitySchema,
) => {
  const project: CodemodProject = { rootDir: "/", files: { [file]: source } };
  const node = getNodes({ project, filePath: file }).find(
    (item) => item.tagName === tagName,
  );
  if (!node) throw new Error(`No <${tagName}> in the source`);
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
  const track = {
    sequence: {
      controls: { schema, videoConfigValues: videoConfig },
      effects: [],
    },
    nodePathInfo,
    keyframeDisplayOffset: 0,
    keyframePlaybackRate: 1,
    sequenceFrameOffset: 0,
  } as unknown as EditorLayer;
  const layer: ResolvedLayer = {
    track,
    source: node,
    nodePathInfo,
    selectionItem: { type: "sequence", nodePathInfo },
    timingPropStatuses: null,
  };
  return { project, layer };
};

test("a keyframed style of a <Sequence> gets a timeline row", () => {
  const { project, layer } = resolve(
    `import {AbsoluteFill, interpolate, Sequence, useCurrentFrame} from 'remotion';

export const MyComp = () => {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill>
      <Sequence
        name="Box"
        style={{
          backgroundColor: 'red',
          opacity: interpolate(frame, [0, 60], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'}),
        }}
      >
        <div />
      </Sequence>
    </AbsoluteFill>
  );
};
`,
    "Sequence",
    Internals.sequenceSchema,
  );

  const rows = getKeyframedProps({ layers: [layer], project, videoConfig });

  expect(
    rows.map(({ key, label, keyframes }) => ({
      key,
      label,
      frames: keyframes.map(({ frame }) => frame),
    })),
  ).toEqual([{ key: "style.opacity", label: "Opacity", frames: [0, 60] }]);
});

test("dragging an animated prop previews a keyframe at the current frame", () => {
  const { project, layer } = resolve(
    `import {interpolate, Interactive, Sequence, useCurrentFrame} from 'remotion';

export const MyComp = () => {
  const frame = useCurrentFrame();
  return (
    <Sequence name="Fade" durationInFrames={90}>
      <Interactive.Div
        name="Fade box"
        style={{
          backgroundColor: 'blue',
          opacity: interpolate(frame, [0, 60], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'}),
        }}
      />
    </Sequence>
  );
};
`,
    "Interactive.Div",
    getSchemaForTag("Interactive.Div") ?? {},
  );
  const previews: EditorOptimisticValuesSetOptions[] = [];
  const core = {
    ref: {
      current: {
        host: {
          sourceVersions: {
            optimisticValues: {
              set: (options: EditorOptimisticValuesSetOptions) =>
                previews.push(options),
            },
          },
        },
        keyframedProps: getKeyframedProps({
          layers: [layer],
          project,
          videoConfig,
        }),
      },
    },
    currentFrame: () => 30,
  } as unknown as ActionCore;

  createLayerActions(core).previewLayerProps(layer, { "style.opacity": 0.7 });

  expect(previews).toHaveLength(1);
  const [{ key, value }] = previews;
  expect(key).toBe("style.opacity");
  if (value.type !== "keyframed") {
    throw new Error(`Previewed a ${value.type} value instead of keyframes`);
  }
  const at = (frame: number) =>
    Internals.interpolateKeyframedStatus({
      status: value.status,
      frame,
      forceSpringAllowTail: null,
    });
  expect([at(0), at(30), at(60)]).toEqual([0, 0.7, 1]);
});
