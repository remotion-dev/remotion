import { afterAll, beforeEach, expect, test } from "bun:test";
import {
  addElement,
  applyCodemodChanges,
  getNodes,
  type CodemodNode,
  type CodemodProject,
  type CodemodResult,
} from "@remotion/codemods";
import type { EditorSelectionItem } from "@remotion/sdk";
import type { ActionCore } from "../editor/use-editor-actions";
import { createLayerActions } from "./actions";
import { getDroppedAddress, mayContainMedia } from "./media-drag";
import { getMediaRefusalText } from "./media-texts";

const png = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44,
  0x52, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0,
]);
const webm = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0, 0, 0, 0]);
const mp3 = new Uint8Array([0x49, 0x44, 0x33, 4, 0, 0, 0, 0, 0, 0]);
const gif = new TextEncoder().encode("GIF89a\u0001\u0000\u0001\u0000");
const text = new TextEncoder().encode("<!doctype html><p>A page</p>");

const globals = ["fetch", "Image", "document", "window", "HTMLVideoElement"];
const originals = globals.map(
  (name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)] as const,
);
const setGlobal = (name: string, value: unknown) =>
  Object.defineProperty(globalThis, name, {
    configurable: true,
    writable: true,
    value,
  });

afterAll(() => {
  for (const [name, descriptor] of originals) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

let requests: { url: string; init: RequestInit }[] = [];
let measured: { src: string; crossOrigin: string | null }[] = [];
let respond: () => Response | Promise<Response>;
let image: { width: number; height: number } | "error" | "stalled";
let playable: { width: number; height: number; duration: number } | "error";

class FakeElement {
  crossOrigin: string | null = null;
  onload: (() => void) | null = null;
  onloadedmetadata: (() => void) | null = null;
  onerror: (() => void) | null = null;
  naturalWidth = 0;
  naturalHeight = 0;
  videoWidth = 0;
  videoHeight = 0;
  duration = Number.NaN;
  removeAttribute = () => undefined;
  load = () => undefined;
  set src(src: string) {
    measured.push({ src, crossOrigin: this.crossOrigin });
    queueMicrotask(() => {
      if (this.onload) {
        if (image === "stalled") return;
        if (image === "error") return this.onerror?.();
        this.naturalWidth = image.width;
        this.naturalHeight = image.height;
        this.onload();
        return;
      }

      if (playable === "error") return this.onerror?.();
      this.videoWidth = playable.width;
      this.videoHeight = playable.height;
      this.duration = playable.duration;
      this.onloadedmetadata?.();
    });
  }
}

class FakeVideo extends FakeElement {}

beforeEach(() => {
  requests = [];
  measured = [];
  image = { width: 400, height: 200 };
  playable = { width: 640, height: 360, duration: 2 };
  setGlobal("fetch", async (url: string, init: RequestInit) => {
    requests.push({ url, init });
    return respond();
  });
  setGlobal("Image", FakeElement);
  setGlobal("HTMLVideoElement", FakeVideo);
  setGlobal("document", {
    createElement: (tag: string) =>
      tag === "video" ? new FakeVideo() : new FakeElement(),
  });
  setGlobal("window", {
    setTimeout,
    clearTimeout,
    location: { origin: "https://editor.example.com" },
  });
});

const getSource = (
  root: string,
) => `import {Composition, Solid} from 'remotion';

const Video = () => ${root};

export const Root = () => (
	<Composition id="Video" component={Video} durationInFrames={100} fps={30} width={1280} height={720} />
);
`;

const openProject = (
  root = '<><Solid name="A" width={100} height={100} /></>',
) => {
  const filePath = "/Root.tsx";
  const original = { [filePath]: getSource(root) };
  let files = original;
  let selectedItems: EditorSelectionItem[] = [];
  const notices: string[] = [];
  const getProject = (): CodemodProject => ({ rootDir: "/", files });
  const context = {
    activeComposition: { id: "Video" },
    compositionFile: filePath,
    compositionWidth: 1280,
    compositionHeight: 720,
    compositionFps: 30,
    layers: [] as { track: object }[],
    state: { files, appliedFiles: files },
    host: {
      controller: {
        selection: {
          setSelectedItems: (items: EditorSelectionItem[]) => {
            selectedItems = items;
          },
        },
      },
    },
  };
  const { addMedia, selectNewLayers } = createLayerActions({
    ref: { current: context },
    sourceState: {
      get current() {
        return { files };
      },
    },
    notifyError: (error: Error) => notices.push(error.message),
    getProject,
    requireComposition: () => context,
    applyCodemod: (run: (project: CodemodProject) => CodemodResult) => {
      files = applyCodemodChanges(getProject(), run(getProject()).changes)
        .files as typeof files;
      return true;
    },
  } as unknown as ActionCore);

  return {
    context,
    addMedia,
    selectNewLayers,
    notices,
    selection: () => selectedItems,
    source: () => files[filePath],
    files: () => files,
    expected: (
      element: Parameters<typeof addElement>[0]["element"],
      from: number | null,
    ) =>
      applyCodemodChanges(
        { rootDir: "/", files: original },
        addElement({
          project: { rootDir: "/", files: original },
          element,
          from,
          target: {
            type: "composition",
            compositionFile: filePath,
            compositionId: "Video",
          },
        }).changes,
      ).files[filePath],
    unchanged: () => files === original,
  };
};

const onCanvas = {
  acceptDataUrl: false,
  dropPosition: { centerX: 500, centerY: 300 },
  frame: 30,
  preferCompositionStart: true,
};
const onTimeline = {
  acceptDataUrl: false,
  dropPosition: null,
  frame: 45,
  preferCompositionStart: false,
};
const fromMenu = { ...onTimeline, acceptDataUrl: true };

const remote = { type: "asset", srcType: "remote" } as const;

test("media is written with its type, size, length, position and start", async () => {
  const cases = [
    {
      url: "https://example.com/logo",
      contents: png,
      place: onCanvas,
      element: {
        ...remote,
        assetType: "image",
        src: "https://example.com/logo",
        dimensions: { width: 400, height: 200 },
        durationInFrames: null,
        position: { x: 300, y: 200 },
      },
      from: null,
    },
    {
      url: "https://example.com/badge.SVG?v=2",
      contents: new TextEncoder().encode("<svg></svg>"),
      place: onCanvas,
      element: {
        ...remote,
        assetType: "image",
        src: "https://example.com/badge.SVG?v=2",
        dimensions: { width: 400, height: 200 },
        durationInFrames: null,
        position: { x: 300, y: 200 },
      },
      from: null,
    },
    {
      url: "https://example.com/badge/stars",
      contents: new TextEncoder().encode("<svg></svg>"),
      contentType: "image/svg+xml; charset=utf-8",
      place: onCanvas,
      element: {
        ...remote,
        assetType: "image",
        src: "https://example.com/badge/stars",
        dimensions: { width: 400, height: 200 },
        durationInFrames: null,
        position: { x: 300, y: 200 },
      },
      from: null,
    },
    {
      url: "https://example.com/clip.webm",
      contents: webm,
      place: onTimeline,
      element: {
        ...remote,
        assetType: "video",
        src: "https://example.com/clip.webm",
        dimensions: { width: 640, height: 360 },
        durationInFrames: 60,
        position: null,
      },
      from: 45,
    },
    {
      url: "http://example.com/a song.mp3",
      contents: mp3,
      place: onTimeline,
      element: {
        ...remote,
        assetType: "audio",
        src: "http://example.com/a%20song.mp3",
        dimensions: null,
        durationInFrames: 60,
        position: null,
      },
      from: 45,
    },
  ] as const;

  for (const testCase of cases) {
    const { url, contents, place, element, from } = testCase;
    const project = openProject();
    respond = () =>
      new Response(contents, {
        headers:
          "contentType" in testCase
            ? { "content-type": testCase.contentType }
            : {},
      });
    expect(await project.addMedia({ url, ...place })).toBe(true);
    expect(project.notices).toEqual([]);
    expect(project.source()).toBe(project.expected(element, from));
  }

  expect(measured.map(({ crossOrigin }) => crossOrigin)).toEqual(
    cases.map(() => "anonymous"),
  );
});

test("a size or a length that is not known is left out", async () => {
  respond = () => new Response(webm);
  for (const metadata of [
    { width: 0, height: 0, duration: Infinity },
    "error",
  ] as const) {
    playable = metadata;
    const project = openProject();
    await project.addMedia({
      url: "https://example.com/a.webm",
      ...onTimeline,
    });
    expect(project.source()).toBe(
      project.expected(
        {
          ...remote,
          assetType: "video",
          src: "https://example.com/a.webm",
          dimensions: null,
          durationInFrames: null,
          position: null,
        },
        45,
      ),
    );
  }
});

test("an image that never finishes loading is added without its size", async () => {
  respond = () => new Response(png);
  image = "stalled";
  setGlobal("window", {
    ...window,
    setTimeout: (callback: () => void) => setTimeout(callback, 0),
  });
  const project = openProject();
  const src = "https://example.com/a.png";
  expect(await project.addMedia({ url: src, ...onTimeline })).toBe(true);
  expect(project.source()).toBe(
    project.expected(
      {
        ...remote,
        assetType: "image",
        src,
        dimensions: null,
        durationInFrames: null,
        position: null,
      },
      45,
    ),
  );
});

test("media on the origin of the editor is not loaded with cookies", async () => {
  for (const [contents, assetType] of [
    [png, "image"],
    [webm, "video"],
    [mp3, "audio"],
  ] as const) {
    const project = openProject();
    const src = "https://editor.example.com/file";
    respond = () => new Response(contents);
    expect(await project.addMedia({ url: src, ...onTimeline })).toBe(true);
    expect(project.source()).toBe(
      project.expected(
        {
          ...remote,
          assetType,
          src,
          dimensions: null,
          durationInFrames: null,
          position: null,
        },
        45,
      ),
    );
  }

  expect(requests.map(({ init }) => init.credentials)).toEqual([
    "omit",
    "omit",
    "omit",
  ]);
  expect(measured).toEqual([]);
});

test("the menu accepts a data: URL, a drop does not", async () => {
  setGlobal("fetch", originals[0][1]!.value);
  const svg = '<svg xmlns="http://www.w3.org/2000/svg"></svg>';
  for (const [src, assetType] of [
    [`data:image/png;base64,${Buffer.from(png).toString("base64")}`, "image"],
    [`data:image/svg+xml;base64,${btoa(svg)}`, "image"],
    [`data:image/svg+xml,${encodeURIComponent(svg)}`, "image"],
    [`data:video/webm;base64,${Buffer.from(webm).toString("base64")}`, "video"],
  ] as const) {
    const project = openProject();
    expect(await project.addMedia({ url: src, ...fromMenu })).toBe(true);
    expect(project.source()).toBe(
      project.expected(
        {
          ...remote,
          assetType,
          src,
          dimensions:
            assetType === "video"
              ? { width: 640, height: 360 }
              : { width: 400, height: 200 },
          durationInFrames: assetType === "video" ? 60 : null,
          position: null,
        },
        45,
      ),
    );

    const dropped = openProject();
    expect(await dropped.addMedia({ url: src, ...onTimeline })).toBe(false);
    expect(dropped.notices).toEqual([
      getMediaRefusalText("unsupported-address"),
    ]);
    expect(dropped.unchanged()).toBe(true);
  }

  for (const url of ["data:text/html,<p>Text</p>", "data:image/png"]) {
    const project = openProject();
    expect(await project.addMedia({ url, ...fromMenu })).toBe(false);
    expect(project.notices).toEqual([getMediaRefusalText("not-media")]);
    expect(project.unchanged()).toBe(true);
  }
});

test("media that cannot be added changes nothing and shows a text", async () => {
  const cases = [
    { url: null, reason: "local-file", requested: false },
    { url: "file:///home/me/clip.mp4", reason: "local-file", requested: false },
    { url: "", reason: "unsupported-address", requested: false },
    { url: "logo.png", reason: "unsupported-address", requested: false },
    ...["data:image/png;base64,AA==", "blob:null/1", "javascript:alert(1)"].map(
      (url) =>
        ({ url, reason: "unsupported-address", requested: false }) as const,
    ),
    {
      url: "https://example.com/a.png",
      respond: () => Promise.reject(new TypeError("Failed to fetch")),
      reason: "unreachable",
      requested: true,
    },
    {
      url: "https://example.com/a.png",
      respond: () => new Response(png, { status: 404 }),
      reason: "error-response",
      requested: true,
    },
    {
      url: "https://example.com/video.mp4",
      respond: () => new Response(text),
      reason: "not-media",
      requested: true,
    },
    {
      url: "https://example.com/nothing.png",
      respond: () => new Response(null),
      reason: "not-media",
      requested: true,
    },
    {
      url: "https://example.com/a.gif",
      respond: () => new Response(gif),
      reason: "gif",
      requested: true,
    },
    {
      url: "https://example.com/a.png",
      respond: () => {
        image = "error";
        return new Response(png);
      },
      reason: "unreadable-image",
      requested: true,
    },
  ] as const;

  for (const testCase of cases) {
    requests = [];
    if ("respond" in testCase) respond = testCase.respond;
    const project = openProject();
    expect(await project.addMedia({ url: testCase.url, ...onCanvas })).toBe(
      false,
    );
    expect(project.notices).toEqual([getMediaRefusalText(testCase.reason)]);
    expect(project.unchanged()).toBe(true);
    expect(requests.length).toBe(testCase.requested ? 1 : 0);
  }
});

test("nothing is requested for a component that takes no layer", async () => {
  const project = openProject(
    "Math.random() > 0.5 ? <Solid width={1} height={1} /> : null",
  );
  await project.addMedia({ url: "https://example.com/a.png", ...onCanvas });
  expect(project.notices).toEqual([getMediaRefusalText("no-content-accepted")]);
  expect(requests).toEqual([]);
  expect(project.unchanged()).toBe(true);
});

test("the request has no cookies and stops after the first bytes", async () => {
  let sent = 0;
  let cancelled = false;
  respond = () =>
    new Response(
      new ReadableStream({
        pull: (controller) => {
          const chunk = new Uint8Array(16 * 1024);
          if (sent === 0) chunk.set(webm);
          sent += chunk.length;
          controller.enqueue(chunk);
        },
        cancel: () => {
          cancelled = true;
        },
      }),
    );
  const project = openProject();
  expect(
    await project.addMedia({ url: "https://example.com/endless", ...onCanvas }),
  ).toBe(true);
  expect(requests[0].init.credentials).toBe("omit");
  expect(cancelled).toBe(true);
  expect(sent).toBeLessThanOrEqual(96 * 1024);
});

test("a layer goes into the composition of the drop and is selected once it is mounted", async () => {
  const project = openProject();
  let answer: (response: Response) => void = () => undefined;
  respond = () =>
    new Promise((resolve) => {
      answer = resolve;
    });
  const adding = project.addMedia({
    url: "https://example.com/a.png",
    ...onCanvas,
  });
  project.context.activeComposition = { id: "Another" };
  project.context.compositionWidth = 400;
  project.context.compositionHeight = 200;
  answer(new Response(png));
  expect(await adding).toBe(true);
  expect(project.source()).toBe(
    project.expected(
      {
        ...remote,
        assetType: "image",
        src: "https://example.com/a.png",
        dimensions: { width: 400, height: 200 },
        durationInFrames: null,
        position: { x: 300, y: 200 },
      },
      null,
    ),
  );

  const { context, selectNewLayers, selection } = project;
  const files = project.files();
  context.state = { files, appliedFiles: context.state.appliedFiles };
  selectNewLayers();
  expect(selection()).toEqual([]);

  context.state = { files, appliedFiles: files };
  selectNewLayers();
  expect(selection()).toEqual([]);

  const nodes = getNodes({
    project: { rootDir: "/", files },
    filePath: "/Root.tsx",
  });
  const image = nodes.find(({ tagName }) => tagName === "CanvasImage")!;
  const solid = nodes.find(({ tagName }) => tagName === "Solid")!;
  const getLayer = (
    id: string,
    node: CodemodNode,
    nodePath: CodemodNode["nodePath"],
  ) => ({
    track: {
      nodePathInfo: {
        sequenceSubscriptionKey: { absolutePath: "/Root.tsx", nodePath },
      },
      sequence: {
        controls: { overrideId: id, schema: null },
        getStack: () =>
          `Error\n    at V (studio-original:///Root.tsx:${node.location!.line}:${node.location!.column})`,
      },
    },
  });

  context.layers = [getLayer("solid", solid, image.nodePath)];
  selectNewLayers();
  expect(selection()).toEqual([]);

  const added = getLayer("image", image, image.nodePath);
  context.layers = [getLayer("solid", solid, solid.nodePath), added];
  selectNewLayers();
  expect(selection()).toEqual([
    { type: "sequence", nodePathInfo: added.track.nodePathInfo },
  ] as unknown as EditorSelectionItem[]);
});

test("only drags with a file or a URL may contain media", () => {
  const drag = (data: Record<string, string>) =>
    ({
      types: Object.keys(data),
      getData: (type: string) =>
        type === "URL" ? (data["text/uri-list"] ?? "") : (data[type] ?? ""),
    }) as unknown as DataTransfer;

  const file = drag({ Files: "" });
  const link = drag({ "text/uri-list": "https://example.com/a.png" });
  // Chromium adds a file to the image of another page.
  const both = drag({ "text/uri-list": "https://example.com/a", Files: "" });
  const noAddress = drag({ "text/uri-list": "" });
  const blob = drag({
    "text/uri-list": "blob:https://example.com/id",
    "text/html": '<img src="blob:https://example.com/id">',
  });
  expect([file, link, both, noAddress].map(mayContainMedia)).toEqual([
    true,
    true,
    true,
    true,
  ]);
  expect([file, link, both, noAddress, blob].map(getDroppedAddress)).toEqual([
    null,
    "https://example.com/a.png",
    "https://example.com/a",
    "",
    "blob:https://example.com/id",
  ]);
  expect(
    [
      null,
      drag({ "text/plain": "Launch" }),
      drag({ "application/x-remotion-layer-reorder": "move" }),
      drag({ "text/html": "<p>Text</p>", "text/plain": "Text" }),
    ].map(mayContainMedia),
  ).toEqual([false, false, false, false]);
});
