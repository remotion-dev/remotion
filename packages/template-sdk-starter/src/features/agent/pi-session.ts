import { BACKGROUND_CONTEXT } from "@earendil-works/chord/context";
import type { Message } from "@earendil-works/pi-ai";
import { openAICompletionsApi } from "@earendil-works/pi-ai/api/openai-completions.lazy";
import {
  createModels,
  createProvider,
  hasApi,
} from "@earendil-works/pi-ai/models";
import { openrouterProvider } from "@earendil-works/pi-ai/providers/openrouter";
import { InlineCodemodeSandbox } from "@earendil-works/pi-codemode/portable";
import {
  AssistantEntry,
  type ConversationView,
  createRegistry,
  defineExtension,
  defineTool,
  GenerationTask,
  Harness,
  hook,
  type LiveState,
  ToolResultEntry,
  UserEntry,
} from "@earendil-works/pi-durable";
import { createCodemodeExtension } from "@earendil-works/pi-durable/codemode";
import { IndexedDbStorage } from "@earendil-works/pi-durable/storage/indexeddb";
import { MemoryStorage } from "@earendil-works/pi-durable/storage/memory";
import { BASE_PATH } from "../../lib/base-path";
import { AGENT_PROXY_PATH } from "./proxy";
import type { AgentTool } from "./tools";

const INSTRUCTIONS = `You are the assistant inside a video editor that runs in the browser. The user edits a Remotion project: React components that render a video, in files below src/remotion. They see a live preview, a timeline and a code editor next to this conversation.

- Find out what the user means before you change something: get_selection tells what they selected, get_project lists the files and read_file returns one.
- Change the video with edit_file, and with write_file for new files or rewrites. The preview follows by itself.
- Every write answers with the compile and runtime errors of the project. If there are any, fix them before you reply.
- Use get_frame_image when you need to see the result.
- When a step needs several tool calls, or a result is large and you need only a part of it, write one codemode script that makes the calls and returns what you need.
- Keep replies short and say what you changed. Do not paste whole files into the conversation.`;

const FRAME_IMAGES_SENT = 3;

export type AgentViewItem =
  | { kind: "user"; id: string; text: string }
  | { kind: "assistant"; id: string; text: string }
  | {
      kind: "tool";
      id: string;
      name: string;
      summary: string;
      status: "running" | "done" | "error";
    }
  | { kind: "notice"; id: string; text: string };

export type AgentView = {
  items: AgentViewItem[];
  busy: boolean;
};

export type AgentSession = {
  send(text: string): Promise<void>;
  setModel(modelId: string): Promise<void>;
  stop(): Promise<void>;
  close(): Promise<void>;
  forget(): Promise<void>;
};

const OPENROUTER_URL = "https://openrouter.ai/api/v1";

// OpenRouter serves the Claude models in the format of the Anthropic API as
// well, and pi prefers that. A browser cannot use it: the client sends
// headers (`anthropic-version`) that OpenRouter does not allow from another
// origin. So every model goes through the chat completions endpoint, with the
// settings that the catalog has for Claude models on that endpoint.
const catalog = openrouterProvider()
  .getModels()
  .map((model) =>
    hasApi(model, "openai-completions")
      ? model
      : {
          ...model,
          api: "openai-completions" as const,
          baseUrl: OPENROUTER_URL,
          compat: {
            thinkingFormat: "openrouter" as const,
            supportsStrictMode: true,
            cacheControlFormat: "anthropic" as const,
            sendSessionAffinityHeaders: true,
          },
        },
  );

// Batch variants answer later and at once, which is no use in a conversation.
const interactive = catalog.filter(({ id }) => !id.endsWith(":batch"));

export const agentModels = [
  ...interactive.filter(({ id }) => id.includes("anthropic/")),
  ...interactive.filter(({ id }) => !id.includes("anthropic/")),
].map(({ id, name }) => ({ id, name }));

export const DEFAULT_AGENT_MODEL =
  agentModels.find(({ id }) => id === "openai/gpt-6.2-sol")?.id ??
  agentModels[0]?.id ??
  "";

const toAgentView = (view: ConversationView): AgentView => {
  const items: AgentViewItem[] = [];
  const toolItems = new Map<string, AgentViewItem & { kind: "tool" }>();
  const addMessage = (id: string, message: Message) => {
    if (message.role === "user") {
      items.push({
        kind: "user",
        id,
        text:
          typeof message.content === "string"
            ? message.content
            : message.content
                .map((part) => (part.type === "text" ? part.text : "[image]"))
                .join("\n"),
      });
      return;
    }

    if (message.role === "toolResult") {
      const item = toolItems.get(message.toolCallId);
      if (item) {
        item.status = message.isError ? "error" : "done";
      }

      return;
    }

    if (message.role !== "assistant") {
      return;
    }

    message.content.forEach((part, index) => {
      if (part.type === "text" && part.text.trim() !== "") {
        items.push({
          kind: "assistant",
          id: `${id}:${index}`,
          text: part.text,
        });
      }

      if (part.type === "toolCall") {
        const { path, code, ...rest } = part.arguments;
        const calls =
          typeof code === "string"
            ? [
                ...new Set(
                  [...code.matchAll(/\btools\.(\w+)/g)].map(([, name]) => name),
                ),
              ].join(", ")
            : null;
        const others = Object.entries(rest)
          .filter(
            ([key]) => !["contents", "old_text", "new_text"].includes(key),
          )
          .map(([key, value]) => `${key} ${JSON.stringify(value)}`)
          .join(", ");
        const item = {
          kind: "tool" as const,
          id: part.id,
          name: part.name,
          summary: [typeof path === "string" ? path : null, calls, others]
            .filter(Boolean)
            .join(" · "),
          status: "running" as const,
        };
        toolItems.set(part.id, item);
        items.push(item);
      }
    });
    if (message.stopReason === "error") {
      items.push({
        kind: "notice",
        id: `${id}:error`,
        text: message.errorMessage ?? "The request to the model failed.",
      });
    }
  };

  for (const entry of view.entries) {
    if (
      UserEntry.is(entry) ||
      AssistantEntry.is(entry) ||
      ToolResultEntry.is(entry)
    ) {
      for (const message of entry.model ?? []) {
        addMessage(String(entry.id), message);
      }
    }
  }

  const live = view.docs["pi.live"] as LiveState | undefined;
  const partial = live?.generation?.message;
  if (partial) {
    addMessage("live", partial as Message);
  }

  if (live?.generation?.retry) {
    items.push({
      kind: "notice",
      id: "retry",
      text: `Trying again: ${live.generation.retry.error}`,
    });
  }

  const busy = live?.run !== undefined;
  if (!busy) {
    for (const item of toolItems.values()) {
      if (item.status === "running") {
        item.status = "error";
      }
    }
  }

  const failure = live?.runFailure;
  if (failure && !busy) {
    items.push({
      kind: "notice",
      id: "failure",
      text:
        failure.reason === "aborted"
          ? "Stopped."
          : failure.reason === "model_error"
            ? (failure.detail ?? "The request to the model failed.")
            : `The run ended without an answer: ${failure.detail ?? failure.reason}`,
    });
  }

  return { items, busy };
};

export const openAgentSession = async ({
  apiKey,
  modelId,
  tools,
  onView,
  conversationName,
}: {
  apiKey: string | null;
  modelId: string;
  conversationName: string;
  tools: readonly AgentTool[];
  onView: (view: AgentView) => void;
}): Promise<AgentSession> => {
  const context = BACKGROUND_CONTEXT;
  const models = createModels();
  const provider = createProvider({
    id: "openrouter",
    name: "OpenRouter",
    baseUrl: OPENROUTER_URL,
    auth: {
      apiKey: {
        name: "API key",
        resolve: () =>
          Promise.resolve({
            auth:
              apiKey === null
                ? {
                    apiKey: "kept-by-the-server",
                    baseUrl: `${window.location.origin}${BASE_PATH}${AGENT_PROXY_PATH}`,
                  }
                : { apiKey },
            source: "agent panel",
          }),
      },
    },
    models: catalog,
    api: openAICompletionsApi(),
  });
  models.setProvider(provider);
  const registry = createRegistry();
  registry.install(
    defineExtension({
      name: "remotion-editor",
      tools: tools.map((tool) =>
        defineTool({
          name: tool.name,
          description: tool.description,
          parameters: tool.inputSchema,
          execute: async (args) => {
            const result = await tool.execute(args as Record<string, unknown>);
            return { output: result.content, isError: result.isError };
          },
        }),
      ),
    }),
  );
  registry.install(
    defineExtension({
      name: "recent-frame-images",
      hooks: [
        hook(GenerationTask, {
          beforeRequest: ({ messages }) => {
            let withImage = 0;
            return {
              messages: [...messages]
                .reverse()
                .map((message) => {
                  if (
                    message.role !== "toolResult" ||
                    !message.content.some(({ type }) => type === "image")
                  ) {
                    return message;
                  }

                  withImage++;
                  return withImage <= FRAME_IMAGES_SENT
                    ? message
                    : {
                        ...message,
                        content: message.content.map((part) =>
                          part.type === "image"
                            ? {
                                type: "text" as const,
                                text: "(This image is no longer attached. Call get_frame_image again to see the frame.)",
                              }
                            : part,
                        ),
                      };
                })
                .reverse(),
            };
          },
        }),
      ],
    }),
  );
  registry.install(
    createCodemodeExtension({
      sandbox: new InlineCodemodeSandbox({
        wasm: WebAssembly.compileStreaming(
          fetch(`${BASE_PATH}/compiler/quickjs.wasm`),
        ),
      }),
      models: false,
    }),
  );
  let releaseLock = () => undefined as void;
  const owns = await new Promise<boolean>((resolve) => {
    navigator.locks
      .request(conversationName, { ifAvailable: true }, (lock) => {
        resolve(lock !== null);
        return lock === null
          ? undefined
          : new Promise<void>((release) => {
              releaseLock = release;
            });
      })
      .catch(() => resolve(false));
  });
  const harness = await Harness.open(
    owns ? await IndexedDbStorage.open(conversationName) : new MemoryStorage(),
    {
      models,
      registry,
      // Whom the provider attributes the requests to; pi itself otherwise.
      identity: {
        attribution: { name: "SDK Starter", url: window.location.origin },
      },
    },
    context,
  );
  try {
    const agent = {
      model: { provider: provider.id, modelId },
      instructions: INSTRUCTIONS,
    };
    const conversation = await harness.root(context, { agent });
    await conversation.configure(agent, context);
    const watch = await conversation.watch(context, { min: 500, max: 1000 });
    onView(toAgentView(watch.value));
    watch.start((call) => {
      if (call.kind === "value") {
        onView(toAgentView(call.value));
      }

      return Promise.resolve();
    });
    harness.resume();
    const close = async () => {
      try {
        await watch.stop();
      } finally {
        try {
          await harness.close(context);
        } finally {
          releaseLock();
        }
      }
    };

    return {
      send: async (text) => {
        await conversation.submit(
          { type: "input", content: text, whenBusy: "reject" },
          context,
        );
      },
      setModel: (id) =>
        conversation.configure(
          { model: { provider: provider.id, modelId: id } },
          context,
        ),
      stop: () => conversation.abort(context),
      close,
      forget: async () => {
        try {
          await conversation.abort(context);
        } finally {
          await close();
          if (owns) {
            await IndexedDbStorage.delete(conversationName);
          }
        }
      },
    };
  } catch (error) {
    await harness.close(context);
    releaseLock();
    throw error;
  }
};
