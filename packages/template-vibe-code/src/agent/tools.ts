import {
  getCanvasSelectionItemKey,
  getCanvasSequenceSourceLocation,
} from "@remotion/sdk";
import type { SourceFileEdit } from "@/document/source-files";
import type { PlaybackStore } from "../editor/hooks/use-playback";
import { getLayerLabel, type Layer } from "../editor/model/layers";
import type { EditorState } from "../editor/state/editor-store";
import { isAllowedProjectPath, PROJECT_DIR } from "../lib/project-paths";
import type { PreviewHost } from "../preview/bridge";

export type AgentToolResult = {
  content: (
    | { type: "text"; text: string }
    | { type: "image"; data: string; mimeType: string }
  )[];
  isError?: boolean;
};

export type AgentTool = {
  name: string;
  title: string;
  description: string;
  inputSchema: Record<string, unknown>;
  readOnly: boolean;
  execute: (input: Record<string, unknown>) => Promise<AgentToolResult>;
};

/**
 * What the tools read and where they write; the editor hands over its latest
 * values on each call.
 */
export type AgentToolContext = {
  host: PreviewHost | null;
  state: EditorState;
  layers: Layer[];
  playback: PlaybackStore;
  entryPoint: string;
  /** The folder the file paths are relative to, if the shell knows it. */
  /**
   * Writes to the store of the project like another program does, so the
   * change comes back to the editor as an outside change.
   */
  writeOutside: (changes: readonly SourceFileEdit[]) => Promise<void>;
};

// How long a tool waits for the editor to pick up a change and to compile it.
const PICKUP_TIMEOUT_MS = 8000;
const COMPILE_TIMEOUT_MS = 20000;

const noInput = {
  type: "object",
  properties: {},
  additionalProperties: false,
};

const json = (value: unknown): AgentToolResult => ({
  content: [{ type: "text", text: JSON.stringify(value, null, 2) }],
});

// The compiler roots the project at "/"; the editor and the folder do not.
const toProjectPath = (file: string) => file.replace(/^\//, "");

// The location is read from the build that the preview runs, so it points
// into the file as it was compiled last.
const describeLayer = (layer: Layer) => {
  const location = getCanvasSequenceSourceLocation(layer.track);
  const { sequence, depth } = layer.track;
  return {
    sequenceId: sequence.id,
    name: getLayerLabel(layer),
    parentSequenceId: sequence.parent,
    depth,
    from: sequence.from,
    durationInFrames: sequence.duration,
    source: location
      ? {
          file: toProjectPath(location.fileName),
          line: location.line,
          column: location.column + 1,
        }
      : null,
  };
};

const describeErrors = (state: EditorState) => ({
  status: state.compile.type,
  compile:
    state.compile.type !== "error"
      ? []
      : state.compile.diagnostics.length > 0
        ? state.compile.diagnostics.map((diagnostic) => ({
            ...diagnostic,
            file:
              diagnostic.file === null ? null : toProjectPath(diagnostic.file),
            // Only what a loader reports is located in the file as it was
            // written.
            approximate: !diagnostic.message.includes("Module build failed"),
          }))
        : [
            {
              message: state.compile.message,
              file: null,
              line: null,
              column: null,
              approximate: true,
            },
          ],
  runtime: state.runtimeError,
});

const filePathInput = {
  type: "string",
  description: `Path of a file of the project as \`get_project\` lists it, for example ${PROJECT_DIR}/Launch.tsx.`,
};

const ERRORS_AFTER_WRITE =
  "Answers once the preview runs the new files, with the same `compile` and `runtime` errors as `get_errors`: both empty means that the project still works.";

/**
 * The tools an agent gets to see what the user sees and to change the files
 * of the project. They are defined once and offered over every transport,
 * see `useAgentTools()`.
 */
export const createAgentTools = (
  getContext: () => AgentToolContext,
): AgentTool[] => {
  const sleep = (ms: number) =>
    new Promise((resolve) => {
      setTimeout(resolve, ms);
    });

  // The editor compiles a moment after the files changed, so the revision is
  // what tells a finished compilation from one that has not started.
  const untilCompiled = async () => {
    const deadline = Date.now() + COMPILE_TIMEOUT_MS;
    for (;;) {
      const { state } = getContext();
      if (state.compiledRevision === state.sourceRevision) {
        return;
      }

      if (Date.now() > deadline) {
        throw new Error("The editor did not finish compiling the project.");
      }

      await sleep(50);
    }
  };

  const getFilePath = (input: Record<string, unknown>) => {
    const { path } = input;
    if (typeof path !== "string" || !isAllowedProjectPath(path)) {
      throw new Error(
        `path must be a file inside ${PROJECT_DIR}, like ${PROJECT_DIR}/Launch.tsx.`,
      );
    }

    return path;
  };

  const readFile = (path: string) => {
    const contents = getContext().state.files[path];
    if (contents === undefined) {
      throw new Error(`The project has no file ${path}.`);
    }

    return contents;
  };

  const writeFile = async (path: string, contents: string | null) => {
    await getContext().writeOutside([{ path, contents }]);
    const deadline = Date.now() + PICKUP_TIMEOUT_MS;
    while ((getContext().state.files[path] ?? null) !== contents) {
      if (Date.now() > deadline) {
        throw new Error(
          `${path} was written, but the editor did not pick the change up.`,
        );
      }

      await sleep(50);
    }

    await untilCompiled();
    // An error thrown while the new build renders is reported after the
    // build was applied.
    await sleep(100);
    const { state } = getContext();
    return json({
      path,
      previewUpToDate: state.appliedFiles === state.files,
      ...describeErrors(state),
    });
  };

  const tools: AgentTool[] = [
    {
      name: "get_selection",
      title: "Get selection",
      description:
        "Returns what the user has selected in the editor: the current frame, the composition and, per selected item, the layer with the file, line and column (both 1-based) of its JSX element. `previewUpToDate` is false while an edit is still compiling or does not compile; the locations then describe the last build that compiled.",
      inputSchema: noInput,
      readOnly: true,
      execute: async () => {
        const { host, state, layers, playback } = getContext();
        return json({
          frame: playback.getSnapshot().frame,
          compositionId: state.compositionId,
          previewUpToDate: state.appliedFiles === state.files,
          items: (host?.controller.selection.getSnapshot().selectedItems ?? [])
            .filter((item) => item.type !== "guide")
            .map((item) => {
              const key = getCanvasSelectionItemKey({
                type: "sequence",
                nodePathInfo: item.nodePathInfo,
              });
              const layer = layers.find(
                (candidate) =>
                  getCanvasSelectionItemKey(candidate.selectionItem) === key,
              );
              return {
                type: item.type,
                ...("key" in item ? { fieldKey: item.key } : {}),
                ...("frame" in item ? { keyframe: item.frame } : {}),
                ...(layer
                  ? describeLayer(layer)
                  : { sequenceId: null, name: null, source: null }),
              };
            }),
        });
      },
    },
    {
      name: "get_errors",
      title: "Get errors",
      description:
        "Returns the errors the editor shows: `compile` lists the problems of the last compilation with file, line and column (1-based, null when unknown), `runtime` is the error thrown while rendering the preview. The position of a syntax error is exact. Other problems, like an import that cannot be resolved, are located in the transpiled file and can be a few lines off; they have `approximate: true`. Both are empty when the project compiles and renders.",
      inputSchema: noInput,
      readOnly: true,
      execute: async () => {
        return json(describeErrors(getContext().state));
      },
    },
    {
      name: "get_sequences",
      title: "Get sequences",
      description:
        "Lists the layers of the composition in the preview, in timeline order: id, name, parent, depth, start frame relative to the parent, duration and the file, line and column (1-based) of the JSX element.",
      inputSchema: noInput,
      readOnly: true,
      execute: async () => json(getContext().layers.map(describeLayer)),
    },
    {
      name: "get_frame_image",
      title: "Get frame image",
      description:
        "Renders one frame of the composition in the preview and returns it as a PNG. Use it to look at the result of an edit: a change of the files that is still compiling is waited for. `previewUpToDate` is false if the files do not compile; the image then shows the last build that compiled.",
      inputSchema: {
        type: "object",
        properties: {
          frame: {
            type: "integer",
            minimum: 0,
            description: "Defaults to the frame the playhead is on.",
          },
          scale: {
            type: "number",
            exclusiveMinimum: 0,
            maximum: 4,
            description:
              "Multiplies the composition size. Defaults to 1; pass less for a smaller image.",
          },
        },
        additionalProperties: false,
      },
      readOnly: true,
      execute: async (input) => {
        await untilCompiled();
        const { host, playback, state } = getContext();
        const composition = host?.getSnapshot().composition ?? null;
        if (!host || !composition) {
          throw new Error("The preview shows no composition yet.");
        }

        const frame = input.frame ?? playback.getSnapshot().frame;
        const scale = input.scale ?? 1;
        if (
          typeof frame !== "number" ||
          !Number.isInteger(frame) ||
          frame < 0 ||
          frame >= composition.durationInFrames
        ) {
          throw new Error(
            `frame must be an integer from 0 to ${composition.durationInFrames - 1}.`,
          );
        }

        if (typeof scale !== "number" || !(scale > 0) || scale > 4) {
          throw new Error("scale must be a number above 0, at most 4.");
        }

        const { url } = await host.render(
          { kind: "still", frame, format: "png", scale },
          { onProgress: () => undefined, signal: new AbortController().signal },
        );
        try {
          const blob = await (await fetch(url)).blob();
          const dataUrl = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result as string);
            reader.onerror = () => reject(reader.error);
            reader.readAsDataURL(blob);
          });
          return {
            content: [
              {
                type: "image",
                mimeType: "image/png",
                data: dataUrl.slice(dataUrl.indexOf(",") + 1),
              },
              {
                type: "text",
                text: JSON.stringify({
                  compositionId: composition.id,
                  previewUpToDate: state.appliedFiles === state.files,
                  frame,
                  width: Math.round(composition.width * scale),
                  height: Math.round(composition.height * scale),
                }),
              },
            ],
          };
        } finally {
          URL.revokeObjectURL(url);
        }
      },
    },
    {
      name: "get_project",
      title: "Get project",
      description:
        "Returns the files of the project the editor has open and the entry point. To change the video, use `edit_file` and `write_file`.",
      inputSchema: noInput,
      readOnly: true,
      execute: async () => {
        const { state, entryPoint } = getContext();
        return json({
          entryPoint,
          files: Object.keys(state.files).sort(),
        });
      },
    },
    {
      name: "read_file",
      title: "Read file",
      description:
        "Returns the contents of a file of the project as the editor has it, including edits of the user that are not saved yet.",
      inputSchema: {
        type: "object",
        properties: { path: filePathInput },
        required: ["path"],
        additionalProperties: false,
      },
      readOnly: true,
      execute: async (input) => ({
        content: [{ type: "text", text: readFile(getFilePath(input)) }],
      }),
    },
    {
      name: "write_file",
      title: "Write file",
      description: `Creates a file of the project or replaces all of its contents. The preview follows and the selection of the user stays. ${ERRORS_AFTER_WRITE}`,
      inputSchema: {
        type: "object",
        properties: {
          path: filePathInput,
          contents: { type: "string", description: "The whole file." },
        },
        required: ["path", "contents"],
        additionalProperties: false,
      },
      readOnly: false,
      execute: async (input) => {
        const path = getFilePath(input);
        if (typeof input.contents !== "string") {
          throw new Error("contents must be a string.");
        }

        return writeFile(path, input.contents);
      },
    },
    {
      name: "edit_file",
      title: "Edit file",
      description: `Replaces one piece of text in a file of the project. \`old_text\` has to occur exactly once in the file, so include enough of the lines around the change. ${ERRORS_AFTER_WRITE}`,
      inputSchema: {
        type: "object",
        properties: {
          path: filePathInput,
          old_text: {
            type: "string",
            description: "The exact text to replace, with its whitespace.",
          },
          new_text: {
            type: "string",
            description: "What to put in its place.",
          },
        },
        required: ["path", "old_text", "new_text"],
        additionalProperties: false,
      },
      readOnly: false,
      execute: async (input) => {
        const path = getFilePath(input);
        const { old_text: oldText, new_text: newText } = input;
        if (typeof oldText !== "string" || oldText === "") {
          throw new Error("old_text must be a string that is not empty.");
        }

        if (typeof newText !== "string") {
          throw new Error("new_text must be a string.");
        }

        const contents = readFile(path);
        const occurrences = contents.split(oldText).length - 1;
        if (occurrences !== 1) {
          throw new Error(
            occurrences === 0
              ? `old_text does not occur in ${path}. Read the file again; it may have changed.`
              : `old_text occurs ${occurrences} times in ${path}. Include more of the surrounding lines.`,
          );
        }

        const at = contents.indexOf(oldText);
        return writeFile(
          path,
          contents.slice(0, at) + newText + contents.slice(at + oldText.length),
        );
      },
    },
    {
      name: "delete_file",
      title: "Delete file",
      description: `Deletes a file of the project. ${ERRORS_AFTER_WRITE}`,
      inputSchema: {
        type: "object",
        properties: { path: filePathInput },
        required: ["path"],
        additionalProperties: false,
      },
      readOnly: false,
      execute: async (input) => {
        const path = getFilePath(input);
        readFile(path);
        return writeFile(path, null);
      },
    },
  ];

  return tools.map((tool) => ({
    ...tool,
    execute: async (input) => {
      try {
        return await tool.execute(input);
      } catch (error) {
        return {
          content: [
            {
              type: "text",
              text: error instanceof Error ? error.message : String(error),
            },
          ],
          isError: true,
        };
      }
    },
  }));
};
