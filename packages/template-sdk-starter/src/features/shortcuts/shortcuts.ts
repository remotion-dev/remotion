import type { PreviewKeyEvent } from "../preview/bridge";

export type ShortcutGroup = {
  title: string;
  shortcuts: { keys: string[]; description: string }[];
};

export const shortcutGroups: ShortcutGroup[] = [
  {
    title: "Playback",
    shortcuts: [
      { keys: ["Space"], description: "Play / pause" },
      { keys: ["K"], description: "Pause" },
      { keys: ["L"], description: "Play, press again to speed up" },
      {
        keys: ["←", "→"],
        description: "Previous / next frame, if no layer is selected",
      },
      {
        keys: ["⇧ ←", "⇧ →"],
        description: "Jump 1 second, if no layer is selected",
      },
      { keys: ["A", "Home"], description: "Jump to start" },
      { keys: ["E", "End"], description: "Jump to end" },
      { keys: ["↵"], description: "Pause and return to start" },
      { keys: ["G"], description: "Go to frame" },
      { keys: ["⇧ L"], description: "Toggle loop" },
      { keys: ["M"], description: "Mute / unmute" },
    ],
  },
  {
    title: "Timeline",
    shortcuts: [
      { keys: ["I"], description: "Set in point" },
      { keys: ["O"], description: "Set out point" },
      { keys: ["X"], description: "Clear in / out" },
      { keys: ["⌘ A"], description: "Select all layers" },
      { keys: ["Esc"], description: "Clear selection" },
      {
        keys: ["⌫"],
        description: "Delete selected layers or keyframes, reset easings",
      },
      {
        keys: ["⌘ C"],
        description: "Copy selected effects or keyframes, or an easing",
      },
      { keys: ["⌘ X"], description: "Cut selected effects" },
      {
        keys: ["⌘ V"],
        description: "Paste onto the selection, keyframes at the playhead",
      },
      { keys: ["⌘ D"], description: "Duplicate selected layers" },
      { keys: ["⌘ ⇧ D"], description: "Split selected layers at playhead" },
      { keys: ["⌥ ↑", "⌥ ↓"], description: "Move layer up / down" },
    ],
  },
  {
    title: "Canvas",
    shortcuts: [
      {
        keys: ["←", "→", "↑", "↓"],
        description: "Move selected layers by 1 pixel",
      },
      { keys: ["⇧ ←→↑↓"], description: "Move selected layers by 10 pixels" },
      { keys: ["+", "−"], description: "Zoom in / out" },
      { keys: ["0"], description: "Fit to screen" },
      { keys: ["⇧ O"], description: "Toggle outlines (select vs. interact)" },
      { keys: ["T"], description: "Toggle checkerboard" },
      { keys: ["F"], description: "Fullscreen" },
    ],
  },
  {
    title: "Project",
    shortcuts: [
      { keys: ["⌘ Z"], description: "Undo" },
      { keys: ["⌘ ⇧ Z"], description: "Redo" },
      { keys: ["R"], description: "Render" },
      { keys: ["PgUp", "PgDn"], description: "Previous / next composition" },
    ],
  },
  {
    title: "Panels",
    shortcuts: [
      { keys: ["⌘ B"], description: "Toggle sidebar" },
      { keys: ["⌘ J"], description: "Toggle inspector" },
      { keys: ["⌘ E"], description: "Toggle code editor" },
      { keys: ["⌘ ."], description: "Toggle timeline" },
      { keys: ["?"], description: "Show keyboard shortcuts" },
    ],
  },
];

const modifierKeys = new Set([
  "z",
  "y",
  "d",
  "a",
  "b",
  "j",
  "e",
  ".",
  "=",
  "+",
  "-",
  "0",
]);
const plainKeys = new Set([
  " ",
  "ArrowLeft",
  "ArrowRight",
  "Home",
  "End",
  "Enter",
  "Escape",
  "Backspace",
  "Delete",
  "PageUp",
  "PageDown",
  "+",
  "=",
  "-",
  "_",
  "0",
  "?",
]);
const letterKeys = new Set([
  "k",
  "l",
  "a",
  "e",
  "i",
  "o",
  "x",
  "m",
  "t",
  "f",
  "r",
  "g",
]);

/**
 * Whether a key press belongs to the editor. The preview runs in another
 * document and has to prevent the default of the browser right away, before
 * the editor could answer, so it decides with this list. Keep it in sync
 * with `useEditorShortcuts()`.
 */
export const isEditorShortcut = (
  event: PreviewKeyEvent,
  selectionUsesArrowKeys: () => boolean,
): boolean => {
  const mod = event.metaKey || event.ctrlKey;
  const lower = event.key.toLowerCase();
  if (mod && lower === "s") {
    return true;
  }

  if (event.isEditable) {
    return false;
  }

  if (mod && !event.altKey) {
    return modifierKeys.has(lower) && !(lower === "y" && event.shiftKey);
  }

  if (event.key === "ArrowUp" || event.key === "ArrowDown") {
    // Otherwise they scroll a preview that is zoomed in.
    return event.altKey || selectionUsesArrowKeys();
  }

  if (event.altKey) {
    return false;
  }

  if (plainKeys.has(event.key)) {
    return true;
  }

  return event.shiftKey
    ? lower === "l" || lower === "o"
    : letterKeys.has(lower);
};
