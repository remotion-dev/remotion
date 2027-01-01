import type { PreviewRenderRequest } from "../preview/bridge";
import { getErrorMessage } from "../preview/use-preview-host";
import { filesAreEqual } from "../project/project-files";
import type { RenderJob } from "./render-state";
import type { ActionCore } from "../editor/use-editor-actions";

const renderControllers = new Map<string, AbortController>();

export const createRenderActions = (core: ActionCore) => {
  const { ref, sourceState, dispatch, notifyError } = core;

  return {
    startRender: async (request: PreviewRenderRequest) => {
      if (
        ref.current.state.appliedFiles === null ||
        !filesAreEqual(
          sourceState.current.files,
          ref.current.state.appliedFiles,
        )
      ) {
        notifyError(
          new Error(
            "Wait for the preview to finish updating before rendering.",
          ),
        );
        return;
      }
      const { host, activeComposition } = ref.current;
      if (!host || !activeComposition) {
        notifyError(new Error("Nothing to render yet."));
        return;
      }

      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const extension =
        request.kind === "still" ? request.format : request.container;
      const job: RenderJob = {
        id,
        compositionId: activeComposition.id,
        fileName: `${activeComposition.id}.${extension}`,
        kind: request.kind,
        status: "rendering",
        progress: 0,
        url: null,
        sizeInBytes: null,
        error: null,
        startedAt: Date.now(),
        finishedAt: null,
      };
      const controller = new AbortController();
      renderControllers.set(id, controller);
      dispatch({ type: "add-render", job });
      dispatch({
        type: "set-layout",
        patch: { inspectorTab: "renders", showInspector: true },
      });
      try {
        const result = await host.render(request, {
          signal: controller.signal,
          onProgress: (progress) =>
            dispatch({
              type: "update-render",
              id,
              patch: { progress: progress.progress },
            }),
        });
        dispatch({
          type: "update-render",
          id,
          patch: {
            status: "done",
            progress: 1,
            url: result.url,
            sizeInBytes: result.sizeInBytes,
            finishedAt: Date.now(),
          },
        });
      } catch (error) {
        dispatch({
          type: "update-render",
          id,
          patch: {
            status: controller.signal.aborted ? "cancelled" : "error",
            error: controller.signal.aborted ? null : getErrorMessage(error),
            finishedAt: Date.now(),
          },
        });
      } finally {
        renderControllers.delete(id);
      }
    },
    cancelRender: (id: string) => renderControllers.get(id)?.abort(),
    removeRender: (id: string) => {
      renderControllers.get(id)?.abort();
      const job = ref.current.state.renders.find((render) => render.id === id);
      if (job?.url) {
        URL.revokeObjectURL(job.url);
      }

      dispatch({ type: "remove-render", id });
    },
  };
};
