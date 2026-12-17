import { getEditorCanvasNudgeDelta } from "@remotion/sdk";

/**
 * Follows what the user holds down in this document. A source edit must not
 * swap the preview in the middle of a gesture, such as dragging a layer,
 * scrubbing a value or moving a layer with an arrow key.
 */
export const observeGestures = ({
  onArrowKeyReleased,
}: {
  /** Also called when the window loses focus, because no key-up follows then. */
  onArrowKeyReleased: () => void;
}) => {
  let pointerDown = false;
  let arrowKeyDown = false;
  let waiters: (() => void)[] = [];

  const onRelease = () => {
    // Later, so that the result of the gesture is written first.
    window.setTimeout(() => {
      if (pointerDown || arrowKeyDown) {
        return;
      }

      const pending = waiters;
      waiters = [];
      for (const resolve of pending) {
        resolve();
      }
    });
  };

  const onPointerDown = () => {
    pointerDown = true;
  };
  const onPointerUpdate = (event: PointerEvent) => {
    // Also a move without buttons: the release may have happened outside.
    if (pointerDown && event.buttons === 0) {
      pointerDown = false;
      onRelease();
    }
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (
      getEditorCanvasNudgeDelta(event) !== null &&
      !event.altKey &&
      !event.metaKey &&
      !event.ctrlKey
    ) {
      arrowKeyDown = true;
    }
  };
  const releaseArrowKey = () => {
    if (arrowKeyDown) {
      arrowKeyDown = false;
      onArrowKeyReleased();
      onRelease();
    }
  };
  const onKeyUp = (event: KeyboardEvent) => {
    // macOS sends no key-up for a key that is released while ⌘ is held.
    if (getEditorCanvasNudgeDelta(event) !== null || event.key === "Meta") {
      releaseArrowKey();
    }
  };

  window.addEventListener("pointerdown", onPointerDown, true);
  window.addEventListener("pointerup", onPointerUpdate, true);
  window.addEventListener("pointercancel", onPointerUpdate, true);
  window.addEventListener("pointermove", onPointerUpdate, true);
  window.addEventListener("keydown", onKeyDown, true);
  window.addEventListener("keyup", onKeyUp, true);
  window.addEventListener("blur", releaseArrowKey);

  return {
    waitForRelease: () =>
      pointerDown || arrowKeyDown
        ? new Promise<void>((resolve) => {
            waiters.push(resolve);
          })
        : Promise.resolve(),
    dispose: () => {
      window.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("pointerup", onPointerUpdate, true);
      window.removeEventListener("pointercancel", onPointerUpdate, true);
      window.removeEventListener("pointermove", onPointerUpdate, true);
      window.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("keyup", onKeyUp, true);
      window.removeEventListener("blur", releaseArrowKey);
      for (const resolve of waiters) {
        resolve();
      }
    },
  };
};
