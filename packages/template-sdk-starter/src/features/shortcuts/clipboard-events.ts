import type { PreviewClipboardEvent } from "../preview/bridge";

export const isTextField = (element: EventTarget | null) =>
  element instanceof HTMLElement &&
  (element.isContentEditable ||
    // Monaco takes text input through the EditContext API where available.
    ("editContext" in element && element.editContext !== null) ||
    element.tagName === "INPUT" ||
    element.tagName === "TEXTAREA");

/**
 * What a `copy`, `cut` or `paste` event asks the editor to do. `null` if it is
 * about text, which is left to the browser.
 */
export const readClipboardEvent = (
  event: ClipboardEvent,
): PreviewClipboardEvent | null => {
  if (event.defaultPrevented || isTextField(document.activeElement)) {
    return null;
  }

  if (event.type === "paste") {
    return {
      type: "paste",
      text: event.clipboardData?.getData("text/plain") ?? "",
      html: event.clipboardData?.getData("text/html") ?? "",
    };
  }

  if (window.getSelection()?.isCollapsed === false) {
    return null;
  }

  return { type: event.type === "cut" ? "cut" : "copy" };
};
