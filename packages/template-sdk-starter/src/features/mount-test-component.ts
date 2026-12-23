import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { onTestFinished } from "bun:test";
import { act, type ReactElement } from "react";
import type { Root } from "react-dom/client";

export const mountTestComponent = async (element: ReactElement) => {
  GlobalRegistrator.register();
  const env = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
  const previous = env.IS_REACT_ACT_ENVIRONMENT;
  env.IS_REACT_ACT_ENVIRONMENT = true;

  let root: Root | null = null;
  onTestFinished(async () => {
    try {
      await act(() => root?.unmount());
    } finally {
      if (previous === undefined) {
        delete env.IS_REACT_ACT_ENVIRONMENT;
      } else {
        env.IS_REACT_ACT_ENVIRONMENT = previous;
      }
      await GlobalRegistrator.unregister();
    }
  });

  // React DOM checks for input event support when the module first loads.
  const { createRoot } = await import("react-dom/client");
  const container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(() => root.render(element));
  return container;
};
