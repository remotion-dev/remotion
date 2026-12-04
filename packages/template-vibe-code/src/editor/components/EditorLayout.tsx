"use client";

import React, { Suspense, useRef, useSyncExternalStore } from "react";
import { Spinner } from "@/components/ui/spinner";
import { useEditor } from "../state/editor-context";
import { CanvasPanel } from "./CanvasPanel";
import { CodePanel } from "./CodePanel";
import { InspectorPanel } from "./Inspector/InspectorPanel";
import { ResizeHandle } from "./ResizeHandle";
import { SidebarPanel } from "./SidebarPanel";
import { Timeline } from "./Timeline/Timeline";
import { TopBar } from "./TopBar";
import { Transport } from "./Transport";

const MIN_PREVIEW_WIDTH = 360;

const subscribeToResize = (onChange: () => void) => {
  window.addEventListener("resize", onChange);
  return () => window.removeEventListener("resize", onChange);
};

export const EditorLayout: React.FC<{
  readonly iframeRef: React.RefObject<HTMLIFrameElement | null>;
}> = ({ iframeRef }) => {
  const { state, dispatch, agent, projects } = useEditor();
  const windowWidth = useSyncExternalStore(
    subscribeToResize,
    () => window.innerWidth,
    () => Number.POSITIVE_INFINITY,
  );
  // On a window that is too narrow for every open panel, the preview keeps
  // its room and panels give way, the agent last. What the user chose is kept
  // for when the window is wider again.
  const layout = { ...state.layout };
  const used = () =>
    MIN_PREVIEW_WIDTH +
    (layout.showSidebar ? layout.sidebarWidth : 0) +
    (layout.showCode ? layout.codeWidth : 0) +
    (layout.showInspector ? layout.inspectorWidth : 0) +
    (layout.showAgent && agent ? layout.agentWidth : 0);
  for (const panel of [
    "showSidebar",
    "showInspector",
    "showCode",
    "showAgent",
  ] as const) {
    if (used() > windowWidth) {
      layout[panel] = false;
    }
  }

  // Closing the panel hides it, so the conversation is still there when it
  // is opened again.
  const agentOpened = useRef(false);
  agentOpened.current ||= state.layout.showAgent;
  const setLayout = (patch: Partial<typeof layout>) =>
    dispatch({ type: "set-layout", patch });

  return (
    <div className="bg-background text-foreground flex h-screen w-screen flex-col overflow-hidden">
      <TopBar />
      <div className="flex min-h-0 flex-1">
        {layout.showSidebar ? (
          <>
            <aside
              className="bg-background-panel flex shrink-0 flex-col"
              style={{ width: layout.sidebarWidth }}
            >
              <SidebarPanel />
            </aside>
            <ResizeHandle
              axis="x"
              value={layout.sidebarWidth}
              min={180}
              max={480}
              onChange={(sidebarWidth) => setLayout({ sidebarWidth })}
            />
          </>
        ) : null}
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex min-h-0 flex-1">
            {layout.showCode ? (
              <>
                <section
                  aria-label="Code"
                  className="bg-background-editor flex shrink-0 flex-col"
                  style={{ width: layout.codeWidth }}
                >
                  <CodePanel />
                </section>
                <ResizeHandle
                  axis="x"
                  value={layout.codeWidth}
                  min={280}
                  max={1200}
                  onChange={(codeWidth) => setLayout({ codeWidth })}
                />
              </>
            ) : null}
            <section
              aria-label="Preview"
              className="flex min-w-0 flex-1 flex-col"
            >
              <CanvasPanel iframeRef={iframeRef} />
              <Transport />
            </section>
          </div>
          {layout.showTimeline ? (
            <>
              <ResizeHandle
                axis="y"
                value={layout.timelineHeight}
                min={120}
                max={600}
                invert
                onChange={(timelineHeight) => setLayout({ timelineHeight })}
              />
              <section
                aria-label="Timeline"
                className="bg-background-panel flex shrink-0 flex-col"
                style={{ height: layout.timelineHeight }}
              >
                <Timeline />
              </section>
            </>
          ) : null}
        </div>
        {layout.showInspector ? (
          <>
            <ResizeHandle
              axis="x"
              value={layout.inspectorWidth}
              min={240}
              max={520}
              invert
              onChange={(inspectorWidth) => setLayout({ inspectorWidth })}
            />
            <aside
              className="bg-background-panel flex shrink-0 flex-col"
              style={{ width: layout.inspectorWidth }}
            >
              <InspectorPanel />
            </aside>
          </>
        ) : null}
        {agent && agentOpened.current ? (
          <>
            {layout.showAgent ? (
              <ResizeHandle
                axis="x"
                value={layout.agentWidth}
                min={280}
                max={640}
                invert
                onChange={(agentWidth) => setLayout({ agentWidth })}
              />
            ) : null}
            <aside
              aria-label="Agent"
              hidden={!layout.showAgent}
              className="bg-background-panel flex shrink-0 flex-col [&[hidden]]:hidden"
              style={{ width: layout.agentWidth }}
            >
              <Suspense
                fallback={
                  <div className="flex flex-1 items-center justify-center">
                    <Spinner className="text-muted-foreground" />
                  </div>
                }
              >
                <agent.Panel
                  tools={agent.tools}
                  project={projects?.current ?? null}
                />
              </Suspense>
            </aside>
          </>
        ) : null}
      </div>
    </div>
  );
};
