import { afterAll, beforeAll, expect, test } from "bun:test";
import {
  applyCodemodChanges,
  getNodeProps,
  getNodes,
  type CodemodNode,
  type CodemodProject,
} from "@remotion/codemods";
import type {
  EditorLayer,
  EditorSelectionItem,
  SequenceNodePathInfo,
} from "@remotion/sdk";
import type { TSequence } from "remotion";
import type { ActionCore } from "../editor/use-editor-actions";
import { createLayerActions } from "./actions";
import { createEffectActions } from "./effect-actions";
import type { ResolvedLayer } from "./layers";

const filePath = "/Layers.tsx";

const source = `import {AbsoluteFill, Series, Solid} from 'remotion';
import {brightness} from '@remotion/effects/brightness';
import {invert} from '@remotion/effects/invert';

const shared = [brightness({amount: 0.5})];

export const Layers = () => (
	<AbsoluteFill>
		<Solid name="A" width={100} />
		<Solid name="B" width={100} effects={[...shared, invert()]} />
		{[0, 1].map((i) => <Solid name="Twin" from={i * 10} />)}
		<Series>
			<Series.Sequence name="S1" durationInFrames={30}><Solid name="One" /></Series.Sequence>
			<Series.Sequence name="S2" durationInFrames={30}><Solid name="Two" /></Series.Sequence>
			<Series.Sequence name="S3" durationInFrames={Infinity}><Solid name="Three" /></Series.Sequence>
		</Series>
	</AbsoluteFill>
);
`;

const getName = (contents: string, node: CodemodNode) => {
  if (node.location === null) throw new Error("Expected a location");
  const line = contents.split("\n")[node.location.line - 1];
  const match = /name="([^"]+)"/.exec(line.slice(node.location.column));
  if (!match) throw new Error("Expected a name");
  return match[1];
};

const getLayers = (project: CodemodProject) => {
  const contents = project.files[filePath];
  const nodes = getNodes({ project, filePath }).filter(
    (node) => node.tagName !== "AbsoluteFill" && node.tagName !== "Series",
  );
  return nodes.flatMap((node) => {
    const name = getName(contents, node);
    const count = node.nodePath.includes("arguments") ? 2 : 1;
    const parent = nodes.findLast(
      (candidate) =>
        candidate.nodePath.length < node.nodePath.length &&
        candidate.nodePath
          .slice(0, -1)
          .every((part, index) => node.nodePath[index] === part),
    );
    const durationInFrames = contents.includes(
      `name="${name}" durationInFrames={Infinity}`,
    )
      ? Infinity
      : 30;
    const nodePathInfo: SequenceNodePathInfo = {
      sequenceSubscriptionKey: {
        absolutePath: filePath,
        nodePath: node.nodePath,
        sequenceKeys: [],
        effectKeys: [],
        videoConfigValues: null,
      },
      auxiliaryKeys: [],
      index: 0,
      numberOfSequencesWithThisNodePath: count,
      supportsEffects: true,
    };
    return Array.from({ length: count }, (_, instance): ResolvedLayer => {
      const sequence = {
        controls: {
          schema: { from: { type: "number", default: 0 } },
          runtimeValues: {
            getSnapshot: () => ({ durationInFrames }),
            subscribe: () => () => undefined,
          },
          videoConfigValues: null,
          overrideId: `${name}-${instance}`,
          supportsEffects: true,
          componentIdentity: node.componentIdentity,
          componentName: node.tagName,
        },
        displayName: name,
        duration: 30,
        effects: [],
        from: 0,
        id: `${name}-${instance}`,
        parent: parent ? `${getName(contents, parent)}-0` : null,
        playbackRateCurve: null,
        sequencePlaybackRate: 1,
        showInTimeline: true,
        type: "sequence",
      } as unknown as TSequence;
      const track: EditorLayer = {
        sequence: { ...sequence, loopDisplay: undefined, timelineClock: null },
        nodePathInfo,
        depth: 0,
        keyframeDisplayOffset: 0,
        keyframePlaybackRate: 1,
        sequenceFrameOffset: 0,
        cascadedStart: 0,
        localStart: 0,
        parentVisibleStart: 0,
        parentVisibleEnd: null,
      };
      return {
        track,
        source: node,
        nodePathInfo,
        selectionItem: { type: "sequence", nodePathInfo },
        timingPropStatuses: null,
      };
    });
  });
};

const openProject = () => {
  let files: Record<string, string> = { [filePath]: source };
  let selectedItems: EditorSelectionItem[] = [];
  const notices: string[] = [];
  const getProject = (): CodemodProject => ({ rootDir: "/", files });
  const context = {
    compositionDurationInFrames: 60,
    layers: getLayers(getProject()),
    host: {
      controller: {
        layers: {
          getSnapshot: () => context.layers.map(({ track }) => track),
          getSequences: () =>
            context.layers.map(({ track }): TSequence => track.sequence),
        },
        selection: {
          getSnapshot: () => ({ selectedItems }),
          setSelectedItems: (items: EditorSelectionItem[]) => {
            selectedItems = items;
          },
        },
      },
    },
  };
  const core = {
    ref: { current: context },
    sourceState: {
      get current() {
        return { files };
      },
    },
    notify: (message: string) => notices.push(message),
    notifyError: (error: unknown) => notices.push(String(error)),
    getProject,
    resolveNode: (node: unknown) => node,
    applyCodemod: (run: (project: CodemodProject) => { changes: never[] }) => {
      files = applyCodemodChanges(
        getProject(),
        run(getProject()).changes,
      ).files;
      context.layers = getLayers(getProject());
      return true;
    },
  } as unknown as ActionCore;
  const layer = (name: string) => {
    const found = context.layers.find(
      ({ track }) => track.sequence.displayName === name,
    );
    if (!found) throw new Error(`Expected the layer ${name}`);
    return found;
  };

  return {
    layers: createLayerActions(core),
    effects: createEffectActions(core),
    layer,
    select: (...items: EditorSelectionItem[]) => {
      selectedItems = items;
    },
    selection: () => selectedItems,
    names: () =>
      [...files[filePath].matchAll(/name="([^"]+)"/g)].map((match) => match[1]),
    effectsOf: (name: string) =>
      getNodeProps({
        project: getProject(),
        node: {
          filePath,
          nodePath: layer(name).nodePathInfo.sequenceSubscriptionKey.nodePath,
        },
        keys: [],
      }).effects.length,
    file: () => files[filePath],
    notices,
  };
};

const confirmAnswers: boolean[] = [];
const originalWindow = globalThis.window;

beforeAll(() => {
  globalThis.window = {
    confirm: () => confirmAnswers.shift() ?? false,
  } as unknown as typeof globalThis.window;
});

afterAll(() => {
  globalThis.window = originalWindow;
});

test("duplicating layers asks before copying a layer that the code renders twice", () => {
  const project = openProject();
  const a = project.layer("A").selectionItem;
  const twin = project.layer("Twin").selectionItem;

  confirmAnswers.push(false);
  expect(project.layers.duplicateLayers([a, twin])).toBe(true);
  expect(project.names().slice(0, 3)).toEqual(["A", "A-copy", "B"]);
  expect(project.names().filter((name) => name === "Twin-copy")).toEqual([]);

  confirmAnswers.push(true);
  expect(
    project.layers.duplicateLayers([project.layer("Twin").selectionItem]),
  ).toBe(true);
  expect(project.names()).toContain("Twin-copy");
});

test("deleting layers asks first, keeps a declined layer and deletes nothing for a mixed selection", () => {
  const project = openProject();
  const a = project.layer("A").selectionItem;
  const twin = project.layer("Twin").selectionItem;
  const effectOfB: EditorSelectionItem = {
    type: "sequence-effect",
    nodePathInfo: project.layer("B").nodePathInfo,
    i: 1,
  };

  expect(project.layers.deleteLayers([a, effectOfB], true)).toBe(false);
  confirmAnswers.push(false);
  expect(project.layers.deleteLayers([twin], true)).toBe(false);
  expect(project.file()).toBe(source);

  project.select(a);
  expect(project.layers.deleteLayers([a], true)).toBe(true);
  expect(project.names().slice(0, 2)).toEqual(["B", "Twin"]);
  expect(project.selection()).toEqual([]);
});

test("moving a layer one step uses the rows and the clips of a <Series>", () => {
  const project = openProject();
  project.select(project.layer("A").selectionItem);
  expect(
    project.layers.moveSelectedLayersOneStep(project.layer("A"), "down"),
  ).toBe(true);
  expect(project.names().slice(0, 3)).toEqual(["B", "A", "Twin"]);

  expect(
    project.layers.moveSelectedLayersOneStep(project.layer("A"), "down"),
  ).toBe(false);
  expect(project.notices.at(-1)).toBe(
    "Layers that the code renders more than once cannot be reordered.",
  );

  project.select(project.layer("S1").selectionItem);
  expect(
    project.layers.moveSelectedLayersOneStep(project.layer("S1"), "down"),
  ).toBe(true);
  expect(project.names().filter((name) => /^S\d$/.test(name))).toEqual([
    "S2",
    "S1",
    "S3",
  ]);

  project.select(project.layer("S1").selectionItem);
  expect(
    project.layers.moveSelectedLayersOneStep(project.layer("S1"), "down"),
  ).toBe(false);
  expect(project.notices.at(-1)).toBe(
    "A <Series.Sequence> with an infinite duration must stay the last one.",
  );
});

test("moving a layer in time reads the source, and refuses a computed position", () => {
  const project = openProject();
  const move = project.layers.getLayerMove(project.layer("A"));
  if (!move?.canMove) throw new Error("Expected a layer that can be moved");
  const [change] = move.getResult({ delta: 10, snapping: null }).propChanges;
  expect(change).toMatchObject({
    nodePathInfo: project.layer("A").nodePathInfo,
    key: "from",
    value: 10,
  });

  expect(project.layers.getLayerMove(project.layer("Twin"))).toMatchObject({
    canMove: false,
    reason: "from-not-static",
  });
});

test("duplicating effects leaves out an effect from a spread and selects the copy", () => {
  const project = openProject();
  const b = project.layer("B").nodePathInfo;
  const effect = (i: number): EditorSelectionItem => ({
    type: "sequence-effect",
    nodePathInfo: b,
    i,
  });

  expect(project.effects.duplicateEffects([effect(0)])).toBe(false);
  expect(project.effects.duplicateEffects([effect(0), effect(1)])).toBe(true);
  expect(project.file().replace(/\s/g, "")).toContain(
    "effects={[...shared,invert(),invert()]}",
  );
  expect(project.effectsOf("B")).toBe(3);
  expect(project.selection()).toEqual([effect(2)]);
});
