import { afterAll, afterEach, beforeAll, expect, test } from "bun:test";
import {
  applyCodemodChanges,
  getNodes,
  type CodemodFileChange,
  type CodemodProject,
} from "@remotion/codemods";
import type {
  EditorLayer,
  EditorSelectionItem,
  SequenceNodePathInfo,
} from "@remotion/sdk";
import type { ActionCore } from "../editor/use-editor-actions";
import { createClipboardActions } from "./clipboard-actions";
import { createEffectActions } from "./effect-actions";

const filePath = "/Layers.tsx";

const source = `import {Solid, interpolate, useCurrentFrame} from 'remotion';
import {brightness} from '@remotion/effects/brightness';
import {invert} from '@remotion/effects/invert';

const Pair = () => (
	<>
		<Solid name="C" width={100} effects={[brightness({amount: 0.3}), brightness({amount: 0.4})]} />
		<Solid name="D" width={100} effects={[brightness({amount: 0.5})]} />
	</>
);

export const Layers = () => {
	const frame = useCurrentFrame();
	return (
		<>
			<Solid name="A" width={100} effects={[brightness({amount: 0.2}), invert(), brightness({amount: interpolate(frame, [0, 30], [0, 1])})]} />
			<Solid name="B" width={300} />
			<Solid name="Computed" effects={[brightness({amount: Math.sin(frame)})]} />
			<Pair />
		</>
	);
};
`;

const effectSchema = {
  amount: { type: "number", default: 1, hiddenFromList: false },
};
const layerSchema = {
  width: { type: "number", default: 0, hiddenFromList: false },
};

let clipboard: { text: string; html: string } = { text: "", html: "" };
let writing: Promise<void> = Promise.resolve();
const originalNavigator = Object.getOwnPropertyDescriptor(
  globalThis,
  "navigator",
);
const originalClipboardItem = globalThis.ClipboardItem;

/** The browser writes what the listeners set, if one prevented the default. */
const createClipboardEvent = () => {
  const data: Record<string, string> = {};
  let prevented = false;
  const event = {
    clipboardData: {
      setData: (type: string, value: string) => {
        data[type] = value;
      },
    },
    preventDefault: () => {
      prevented = true;
    },
  } as unknown as ClipboardEvent;
  return {
    event,
    finish: () => {
      if (prevented) {
        clipboard = { text: data["text/plain"], html: data["text/html"] };
      }
    },
  };
};

beforeAll(() => {
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: {
      clipboard: {
        writeText: async (text: string) => {
          await writing;
          clipboard = { text, html: "" };
        },
        write: async ([{ data }]: { data: Record<string, Blob> }[]) => {
          await writing;
          clipboard = {
            text: await data["text/plain"].text(),
            html: await data["text/html"].text(),
          };
        },
      },
    },
  });
  globalThis.ClipboardItem = class {
    data: Record<string, Blob>;
    constructor(data: Record<string, Blob>) {
      this.data = data;
    }
  } as unknown as typeof ClipboardItem;
});

afterEach(() => {
  clipboard = { text: "", html: "" };
  writing = Promise.resolve();
});

afterAll(() => {
  if (originalNavigator) {
    Object.defineProperty(globalThis, "navigator", originalNavigator);
  } else {
    Reflect.deleteProperty(globalThis, "navigator");
  }
  globalThis.ClipboardItem = originalClipboardItem;
});

const openProject = (input = source) => {
  let files: Record<string, string> = { [filePath]: input };
  let selectedItems: readonly EditorSelectionItem[] = [];
  let playheadFrame = 0;
  let edits = 0;
  const notices: string[] = [];
  const deleted: (readonly EditorSelectionItem[])[] = [];
  const getProject = (): CodemodProject => ({ rootDir: "/", files });
  const getLayers = () =>
    getNodes({ project: getProject(), filePath }).flatMap(
      (node): (EditorLayer & { nodePathInfo: SequenceNodePathInfo })[] => {
        if (node.tagName !== "Solid" || node.location === null) return [];
        const [element] = files[filePath]
          .split("\n")
          .slice(node.location.line - 1)
          .join("\n")
          .split("/>");
        const name = /name="(\w+)"/.exec(element)?.[1] ?? "";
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
          numberOfSequencesWithThisNodePath: 1,
          supportsEffects: true,
        };
        return [
          {
            nodePathInfo,
            sequence: {
              displayName: name,
              id: name,
              controls: { schema: layerSchema },
              effects: [...element.matchAll(/(brightness|invert)\(/g)].map(
                ([, callee]) => ({
                  schema: callee === "invert" ? {} : effectSchema,
                }),
              ),
            },
            keyframeDisplayOffset: 0,
            keyframePlaybackRate: 1,
          } as unknown as EditorLayer & { nodePathInfo: SequenceNodePathInfo },
        ];
      },
    );
  const applyCodemod = (
    run: (project: CodemodProject) => { changes: CodemodFileChange[] },
  ) => {
    files = applyCodemodChanges(getProject(), run(getProject()).changes).files;
    edits++;
    return true;
  };
  const core = {
    ref: {
      current: {
        compositionWidth: 100,
        compositionHeight: 100,
        compositionFps: 30,
        compositionDurationInFrames: 60,
        host: {
          sourceVersions: { optimisticValues: { set: () => undefined } },
          controller: {
            layers: { getSnapshot: getLayers },
            selection: {
              getSnapshot: () => ({ selectedItems }),
              setSelectedItems: (items: readonly EditorSelectionItem[]) => {
                selectedItems = items;
              },
            },
          },
        },
      },
    },
    notify: (message: string) => notices.push(message),
    notifyError: (error: unknown) => notices.push(String(error)),
    getProject,
    currentFrame: () => playheadFrame,
    resolveNode: (node: unknown) => node,
    applyCodemod,
    applyPreviewedCodemod: (
      _: unknown,
      run: Parameters<typeof applyCodemod>[0],
    ) => applyCodemod(run),
  } as unknown as ActionCore;
  const nodePathInfo = (name: string) => {
    const layer = getLayers().find(
      ({ sequence }) => sequence.displayName === name,
    );
    if (!layer) throw new Error(`Expected the layer ${name}`);
    return layer.nodePathInfo;
  };
  const rowNodePathInfo = (name: string, effectIndex: number | null) => ({
    ...nodePathInfo(name),
    auxiliaryKeys:
      effectIndex === null
        ? ["controls", "width"]
        : ["effects", String(effectIndex), "amount"],
  });

  return {
    keyframe: (
      name: string,
      effectIndex: number | null,
      frame: number,
    ): EditorSelectionItem => ({
      type: "keyframe",
      nodePathInfo: rowNodePathInfo(name, effectIndex),
      frame,
    }),
    easing: (
      name: string,
      effectIndex: number | null,
      segmentIndex: number,
      fromFrame: number,
      toFrame: number,
    ): EditorSelectionItem => ({
      type: "easing",
      nodePathInfo: rowNodePathInfo(name, effectIndex),
      segmentIndex,
      fromFrame,
      toFrame,
    }),
    seek: (frame: number) => {
      playheadFrame = frame;
    },
    actions: createClipboardActions(core),
    deleteEffects: createEffectActions(core).deleteEffects,
    select: (items: readonly EditorSelectionItem[]) => {
      selectedItems = items;
    },
    layer: (name: string): EditorSelectionItem => ({
      type: "sequence",
      nodePathInfo: nodePathInfo(name),
    }),
    effect: (name: string, i: number): EditorSelectionItem => ({
      type: "sequence-effect",
      nodePathInfo: nodePathInfo(name),
      i,
    }),
    prop: (name: string, key: string): EditorSelectionItem => ({
      type: "sequence-prop",
      nodePathInfo: nodePathInfo(name),
      key,
    }),
    effectProp: (name: string, i: number): EditorSelectionItem => ({
      type: "sequence-effect-prop",
      nodePathInfo: nodePathInfo(name),
      i,
      key: "amount",
    }),
    deleteItems: (items: readonly EditorSelectionItem[]) => {
      deleted.push(items);
    },
    deleted,
    file: () => files[filePath],
    compactFile: () => files[filePath].replace(/\s/g, ""),
    selection: () => selectedItems,
    edits: () => edits,
    notices,
  };
};

test("copied effects are appended to a layer in one edit", async () => {
  const project = openProject();
  await project.actions.copyItems([
    project.effect("A", 0),
    project.effect("A", 1),
  ]);
  expect(project.notices).toEqual(["Copied 2 effects."]);
  expect(clipboard.html).toBe("");

  expect(
    await project.actions.pasteOntoItems([project.layer("B")], clipboard),
  ).toBe(true);
  expect(project.edits()).toBe(1);
  expect(project.compactFile()).toContain(
    'name="B"width={300}effects={[brightness({amount:0.2}),invert({})]}',
  );
  expect(project.selection()).toEqual([project.layer("B")]);
});

test("cut effects return to their place, and the selected effect stays selected", async () => {
  const project = openProject();
  const items = [project.effect("A", 0)];
  const cut = createClipboardEvent();
  void project.actions.cutItems(items, project.deleteItems, cut.event);
  expect(project.deleted).toEqual([items]);
  cut.finish();
  expect(project.file()).toBe(source);

  await project.actions.pasteOntoItems([project.effect("A", 1)], clipboard);
  expect(project.edits()).toBe(1);
  expect(project.compactFile()).toContain(
    "effects={[brightness({amount:0.2}),brightness({amount:0.2}),invert()",
  );
  expect(project.selection()).toEqual([project.effect("A", 2)]);
});

test("a refused cut deletes nothing and leaves the clipboard alone", async () => {
  const project = openProject();
  const cut = createClipboardEvent();
  await project.actions.cutItems(
    [project.effect("Computed", 0)],
    project.deleteItems,
    cut.event,
  );
  cut.finish();
  expect(project.deleted).toEqual([]);
  expect(clipboard).toEqual({ text: "", html: "" });
  expect(project.notices).toEqual([
    "The effects cannot be cut, because one of them is computed in the code.",
  ]);
});

test("effects that are cut in the editor and pasted at once are pasted, and a second cut does not delete the next effect", async () => {
  const project = openProject();
  await project.actions.copyItems([project.effect("D", 0)]);
  project.select([project.effect("A", 1)]);
  const cut = createClipboardEvent();
  void project.actions.cutItems(
    project.selection(),
    project.deleteEffects,
    cut.event,
  );
  cut.finish();
  expect(
    await project.actions.pasteOntoItems(project.selection(), clipboard),
  ).toBe(true);
  expect(project.edits()).toBe(2);
  expect(project.compactFile()).toContain(
    "effects={[brightness({amount:0.2}),invert({}),brightness({amount:interpolate(",
  );
  expect(project.selection()).toEqual([project.layer("A")]);

  project.select([project.effect("A", 0)]);
  for (let i = 0; i < 2; i++) {
    const again = createClipboardEvent();
    void project.actions.cutItems(
      project.selection(),
      project.deleteEffects,
      again.event,
    );
    again.finish();
  }
  expect(project.edits()).toBe(3);
  expect(project.compactFile()).toContain(
    'name="A"width={100}effects={[invert({}),brightness({amount:interpolate(',
  );
  expect(project.selection()).toEqual([project.layer("A")]);
});

test("nothing is deleted if the clipboard cannot be written", async () => {
  const project = openProject();
  writing = Promise.reject(new Error("Denied"));
  await project.actions.cutItems(
    [project.effect("A", 0)],
    project.deleteItems,
    null,
  );
  expect(project.deleted).toEqual([]);
  expect(project.notices).toEqual(["Error: Could not cut: Denied"]);

  writing = Promise.resolve();
  await project.actions.cutItems(
    [project.effect("A", 0)],
    project.deleteItems,
    null,
  );
  expect(project.deleted.length).toBe(1);
});

test("a second cut while the clipboard is written does not delete the next effect", async () => {
  const project = openProject();
  let finish = () => {};
  writing = new Promise((resolve) => {
    finish = resolve;
  });
  const items = [project.effect("A", 0)];
  const cuts = [
    project.actions.cutItems(items, project.deleteItems, null),
    project.actions.cutItems(items, project.deleteItems, null),
  ];
  expect(project.deleted).toEqual([]);
  finish();
  await Promise.all(cuts);
  expect(project.deleted).toEqual([items]);
});

test("a cut in the editor while a cut from the preview is written does not delete the next effect", async () => {
  const project = openProject();
  let finish = () => {};
  writing = new Promise((resolve) => {
    finish = resolve;
  });
  const items = [project.effect("A", 0)];
  const previewCut = project.actions.cutItems(items, project.deleteItems, null);
  let prevented = false;
  const event = {
    clipboardData: { setData: () => {} },
    preventDefault: () => {
      prevented = true;
    },
  } as unknown as ClipboardEvent;
  await project.actions.cutItems(items, project.deleteItems, event);
  expect(prevented).toBe(false);
  expect(project.deleted).toEqual([]);
  finish();
  await previewCut;
  expect(project.deleted).toEqual([items]);
});

test("an edit while the clipboard is written does not make the cut delete another effect", async () => {
  const project = openProject();
  let finish = () => {};
  writing = new Promise((resolve) => {
    finish = resolve;
  });
  const items = [project.effect("A", 0)];
  const cut = project.actions.cutItems(items, project.deleteEffects, null);
  project.deleteEffects(items);
  const afterDelete = project.file();
  finish();
  await cut;
  expect(project.edits()).toBe(1);
  expect(project.file()).toBe(afterDelete);
  expect(clipboard.text).not.toBe("");
  expect(project.notices).toEqual([
    "The project changed during the cut. The effects are in the clipboard.",
  ]);
});

test("a paste while the clipboard is written waits for the cut and pastes it", async () => {
  const project = openProject();
  await project.actions.cutItems(
    [project.effect("A", 0)],
    project.deleteItems,
    null,
  );
  const older = clipboard;
  let finish = () => {};
  writing = new Promise((resolve) => {
    finish = resolve;
  });

  const items = [project.effect("A", 1)];
  project.select(items);
  const cut = project.actions.cutItems(items, project.deleteEffects, null);
  const paste = project.actions.pasteOntoItems(items, older);
  expect(project.edits()).toBe(0);
  finish();
  await cut;
  expect(await paste).toBe(true);
  expect(project.edits()).toBe(2);
  expect(project.compactFile()).toContain(
    "effects={[brightness({amount:0.2}),invert({}),brightness({amount:interpolate(",
  );
  expect(project.selection()).toEqual([project.layer("A")]);

  // The layer that was selected after the shortcut is still the target.
  const cutAgain = project.actions.cutItems(items, project.deleteEffects, null);
  const pasteOntoB = project.actions.pasteOntoItems(
    [project.layer("B")],
    older,
  );
  await cutAgain;
  expect(await pasteOntoB).toBe(true);
  expect(project.compactFile()).toContain(
    'name="B"width={300}effects={[invert({})]}',
  );
  expect(project.selection()).toEqual([project.layer("B")]);
});

test("a paste while a cut fails uses the clipboard that is still there", async () => {
  const project = openProject();
  await project.actions.copyItems([project.effect("D", 0)]);
  const older = clipboard;
  const items = [project.effect("A", 1)];
  writing = Promise.reject(new Error("Denied"));
  const cut = project.actions.cutItems(items, project.deleteEffects, null);
  const paste = project.actions.pasteOntoItems([project.layer("B")], older);
  await cut;
  expect(await paste).toBe(true);
  expect(project.edits()).toBe(1);
  expect(project.compactFile()).toContain(
    'name="B"width={300}effects={[brightness({amount:0.5})]}',
  );
});

test("copying says what was copied, or why it failed", async () => {
  const project = openProject();
  await project.actions.copyItems([project.effect("A", 0)]);
  writing = Promise.reject(new Error("Denied"));
  await project.actions.copyItems([project.effect("A", 0)]);
  expect(project.notices).toEqual([
    "Copied the effect.",
    "Error: Could not copy: Denied",
  ]);
});

test("a value is pasted onto several layers in one edit", async () => {
  const project = openProject();
  await project.actions.copyItems([project.prop("B", "width")]);
  expect(project.notices).toEqual(["Copied the value."]);

  expect(
    await project.actions.pasteOntoItems(
      [project.layer("A"), project.layer("C")],
      clipboard,
    ),
  ).toBe(true);
  expect(project.edits()).toBe(1);
  expect(project.compactFile().match(/width={"?300"?}/g)?.length).toBe(3);
});

test("keyframes are pasted onto effects of several layers although the first one adds a hook", async () => {
  const project = openProject();
  await project.actions.copyItems([project.effectProp("A", 2)]);
  expect(
    await project.actions.pasteOntoItems(
      [project.effect("C", 0), project.effect("C", 1), project.effect("D", 0)],
      clipboard,
    ),
  ).toBe(true);
  expect(project.edits()).toBe(1);
  expect(project.file().match(/interpolate\(frame/g)?.length).toBe(4);
  expect(project.file().match(/= useCurrentFrame\(\)/g)?.length).toBe(2);
});

test("keyframes are refused outside of a component, also for a param that is not written", async () => {
  const project = openProject(
    `${source}
export const outside = <Solid name="Outside" effects={[brightness({})]} />;
`,
  );
  await project.actions.copyItems([project.effectProp("A", 2)]);
  expect(
    await project.actions.pasteOntoItems(
      [project.effect("Outside", 0)],
      clipboard,
    ),
  ).toBe(false);
  expect(project.edits()).toBe(0);
  expect(project.notices.at(-1)).not.toContain("Error");
});

const animatedSource = `import {Easing, Solid, interpolate, useCurrentFrame} from 'remotion';
import {brightness} from '@remotion/effects/brightness';

const Still = () => <Solid name="Static" width={300} />;

export const Layers = () => {
	const frame = useCurrentFrame();
	return (
		<>
			<Solid name="Source" width={interpolate(frame, [10, 20, 40], [1, 2, 4], {easing: [Easing.step1, Easing.linear]})} />
			<Solid name="Target" width={interpolate(frame, [0, 32, 50], [5, 6, 7])} />
			<Solid name="Effect" effects={[brightness({amount: interpolate(frame, [0, 30], [0.1, 0.2])})]} />
			<Still />
		</>
	);
};
`;

test("keyframes are pasted at the playhead onto a layer, a prop and an effect", async () => {
  const project = openProject(animatedSource);
  await project.actions.copyItems([
    project.keyframe("Source", null, 10),
    project.keyframe("Source", null, 20),
  ]);

  project.seek(30);
  expect(
    await project.actions.pasteOntoItems([project.layer("Static")], clipboard),
  ).toBe(true);
  expect(project.edits()).toBe(1);
  expect(project.compactFile()).toContain(
    "width={interpolate(frame,[30,40],[1,2],{extrapolateLeft:'clamp',extrapolateRight:'clamp',easing:[Easing.step1]",
  );
  expect(project.file().match(/= useCurrentFrame\(\)/g)?.length).toBe(2);

  await project.actions.pasteOntoItems(
    [project.keyframe("Target", null, 0)],
    clipboard,
  );
  expect(project.edits()).toBe(2);
  expect(project.compactFile()).toContain(
    'name="Target"width={interpolate(frame,[0,30,40,50],[5,1,2,7],{easing:[Easing.linear,Easing.step1,Easing.linear]',
  );

  await project.actions.pasteOntoItems(
    [project.keyframe("Effect", 0, 0)],
    clipboard,
  );
  expect(project.edits()).toBe(3);
  expect(project.compactFile()).toContain(
    "amount:interpolate(frame,[0,30,40],[0.1,1,2],{easing:[Easing.linear,Easing.step1]",
  );
  expect(project.notices).toEqual([]);
});

test("an easing is pasted onto several easings in one edit", async () => {
  const project = openProject(animatedSource);
  await project.actions.copyItems([project.easing("Source", null, 0, 10, 20)]);
  expect(project.notices).toEqual(["Copied the easing."]);

  expect(
    await project.actions.pasteOntoItems(
      [
        project.easing("Target", null, 1, 32, 50),
        project.easing("Effect", 0, 0, 0, 30),
      ],
      clipboard,
    ),
  ).toBe(true);
  expect(project.edits()).toBe(1);
  expect(project.compactFile()).toContain(
    "interpolate(frame,[0,32,50],[5,6,7],{easing:[Easing.linear,Easing.step1]",
  );
  expect(project.compactFile()).toContain(
    "interpolate(frame,[0,30],[0.1,0.2],{easing:[Easing.step1]",
  );
});

test("keyframes that are pasted during a cut go to where the playhead was", async () => {
  const project = openProject(animatedSource);
  await project.actions.copyItems([project.keyframe("Source", null, 10)]);
  const older = clipboard;
  writing = Promise.reject(new Error("Denied"));
  const cut = project.actions.cutItems(
    [project.effect("Effect", 0)],
    project.deleteEffects,
    null,
  );
  project.seek(30);
  const paste = project.actions.pasteOntoItems(
    [project.keyframe("Target", null, 0)],
    older,
  );
  project.seek(45);
  await cut;
  expect(await paste).toBe(true);
  expect(project.compactFile()).toContain("[0,30,32,50],[5,1,6,7]");
});

test("keyframes and easings that cannot be copied or pasted change nothing", async () => {
  const project = openProject(animatedSource);
  await project.actions.copyItems([
    project.keyframe("Source", null, 10),
    project.keyframe("Source", null, 40),
  ]);
  await project.actions.copyItems([
    project.easing("Source", null, 0, 10, 20),
    project.easing("Source", null, 1, 20, 40),
  ]);
  await project.actions.copyItems([project.easing("Source", null, 5, 80, 90)]);
  await project.actions.cutItems(
    [project.keyframe("Source", null, 10)],
    project.deleteItems,
    null,
  );
  expect(clipboard.text).toBe("");
  expect(project.deleted).toEqual([]);
  expect(project.notices.splice(0)).toEqual([
    "Select keyframes of one prop without a gap, and only easings between them.",
    "Select a single easing to copy it.",
  ]);

  await project.actions.copyItems([project.keyframe("Source", null, 10)]);
  await project.actions.pasteOntoItems(
    [project.effect("Effect", 0)],
    clipboard,
  );
  await project.actions.copyItems([project.easing("Source", null, 0, 10, 20)]);
  await project.actions.pasteOntoItems([project.layer("Target")], clipboard);
  await project.actions.pasteOntoItems(
    [project.easing("Target", null, 5, 80, 90)],
    clipboard,
  );
  expect(project.edits()).toBe(0);
  expect(project.notices).toEqual([
    "Select one layer or a keyframe to paste the keyframes onto. Keyframes of an effect cannot be pasted onto a layer.",
    "Copied the easing.",
    "Select only easings to paste the easing onto.",
  ]);
});

test("a refused paste changes nothing and says why", async () => {
  const project = openProject();
  await project.actions.copyItems([project.effect("A", 0)]);
  expect(
    await project.actions.pasteOntoItems(
      [project.layer("B"), project.layer("C")],
      clipboard,
    ),
  ).toBe(false);
  expect(project.notices.at(-1)).toBe(
    "Select a single layer to paste the effects onto.",
  );

  const { length } = project.notices;
  expect(
    await project.actions.pasteOntoItems([project.layer("B")], {
      text: "Some text",
      html: "",
    }),
  ).toBe(false);
  await project.actions.copyItems([project.layer("B")]);
  expect(project.notices.length).toBe(length);
  expect(project.edits()).toBe(0);
});
