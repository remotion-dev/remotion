import { afterAll, expect, test } from "bun:test";
import type { PlayerRef } from "@remotion/player";
import type { PreviewMediaDrop } from "./bridge";
import { observeMediaDrops } from "./media-drop";

const original = Object.getOwnPropertyDescriptor(globalThis, "window");
const target = new EventTarget();
Object.defineProperty(globalThis, "window", {
  configurable: true,
  value: target,
});

afterAll(() => {
  if (original) Object.defineProperty(globalThis, "window", original);
  else Reflect.deleteProperty(globalThis, "window");
});

const dispatch = (type: string, data: Record<string, string>, x = 0, y = 0) => {
  const event = Object.assign(new Event(type, { cancelable: true }), {
    clientX: x,
    clientY: y,
    dataTransfer: {
      types: Object.keys(data),
      dropEffect: "none",
      getData: () => data["text/uri-list"] ?? "",
    },
  });
  target.dispatchEvent(event);
  return {
    accepted: event.defaultPrevented,
    dropEffect: event.dataTransfer.dropEffect,
  };
};

const link = { "text/uri-list": "https://example.com/a.png" };

test("a drop is reported in pixels of the composition", () => {
  const drops: PreviewMediaDrop[] = [];
  let scale = 0.5;
  // The container is wider than the composition, which is centered in it.
  let rect = { left: 20, top: 10, width: 1000, height: 360 };
  let player: PlayerRef | null = {
    getScale: () => scale,
    getContainerNode: () => ({ getBoundingClientRect: () => rect }),
  } as unknown as PlayerRef;
  const stop = observeMediaDrops({
    getCanvas: () => ({ player, composition: { width: 1280, height: 720 } }),
    onDrop: (drop) => drops.push(drop),
  });

  expect(dispatch("dragover", link)).toEqual({
    accepted: true,
    dropEffect: "copy",
  });
  expect(dispatch("dragover", { "text/plain": "Text" }).accepted).toBe(false);
  expect(dispatch("drop", { "text/plain": "Text" }).accepted).toBe(false);

  // The top left corner of the composition, and a point 40 pixels away.
  expect(dispatch("drop", link, 200, 10).accepted).toBe(true);
  dispatch("drop", { Files: "" }, 220, 30);
  // Next to the composition, on both sides.
  dispatch("drop", link, 100, 5);
  dispatch("drop", link, 1000, 400);
  // Scrolled at 200 %.
  scale = 2;
  rect = { left: -300, top: -100, width: 2560, height: 1440 };
  dispatch("drop", link, 100, 100);

  // Without a player the browser must still not open the file.
  player = null;
  expect(dispatch("drop", { Files: "" }).accepted).toBe(true);

  stop();
  expect(dispatch("dragover", link).accepted).toBe(false);
  expect(dispatch("drop", link).accepted).toBe(false);
  expect(drops).toEqual([
    { url: link["text/uri-list"], dropPosition: { centerX: 0, centerY: 0 } },
    { url: null, dropPosition: { centerX: 40, centerY: 40 } },
    { url: link["text/uri-list"], dropPosition: { centerX: 0, centerY: 0 } },
    {
      url: link["text/uri-list"],
      dropPosition: { centerX: 1280, centerY: 720 },
    },
    {
      url: link["text/uri-list"],
      dropPosition: { centerX: 200, centerY: 100 },
    },
  ]);
});
