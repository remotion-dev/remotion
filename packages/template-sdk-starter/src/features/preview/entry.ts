import ReactRefreshRuntime from "react-refresh/runtime";
import { CONNECT_MESSAGE, createMessageHub } from "./bridge";

// The React Refresh hook must be installed before React DOM is evaluated,
// which is why the runtime is imported lazily.
ReactRefreshRuntime.injectIntoGlobalHook(globalThis);

const showError = (text: string) => {
  const message = document.createElement("p");
  message.setAttribute("role", "alert");
  message.style.cssText = "color:#fca5a5;font:13px sans-serif;padding:16px";
  message.textContent = text;
  document.body.replaceChildren(message);
};

const canReachParent = () => {
  try {
    return window.parent.document !== undefined;
  } catch {
    return false;
  }
};

if (window.parent === window) {
  showError("The preview only runs inside the editor.");
} else if (canReachParent()) {
  // The code of the project would run with the privileges of the editor.
  showError(
    "The preview is not isolated from the editor. Load it in a sandboxed iframe or from another origin.",
  );
} else {
  const runtime = import("./runtime");
  // The first port wins. The preview holds nothing worth protecting before
  // that, so it takes the port from any parent; the editor is the side that
  // decides which window it hands a port to.
  const onMessage = (event: MessageEvent) => {
    const [port] = event.ports;
    if (
      event.source !== window.parent ||
      event.data !== CONNECT_MESSAGE ||
      !port
    ) {
      return;
    }

    window.removeEventListener("message", onMessage);
    runtime
      .then(({ startPreview }) => startPreview(createMessageHub(port)))
      .catch((error: unknown) => {
        showError(
          `Could not load the preview: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      });
  };

  window.addEventListener("message", onMessage);
}
