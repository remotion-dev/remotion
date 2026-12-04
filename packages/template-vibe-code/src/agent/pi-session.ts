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
  Harness,
  type LiveState,
  ToolResultEntry,
  UserEntry,
} from "@earendil-works/pi-durable";
import { createCodemodeExtension } from "@earendil-works/pi-durable/codemode";
import { IndexedDbStorage } from "@earendil-works/pi-durable/storage/indexeddb";
import { MemoryStorage } from "@earendil-works/pi-durable/storage/memory";
import { BASE_PATH } from "@/lib/base-path";
import type { AgentTool } from "./tools";

const INSTRUCTIONS = `You are the assistant inside a video editor that runs in the browser. The user edits a Remotion project: React components that render a video, in files below src/remotion. They see a live preview, a timeline and a code editor next to this conversation.

- Find out what the user means before you change something: get_selection tells what they selected, get_project lists the files and read_file returns one.
- Change the video with edit_file, and with write_file for new files or rewrites. The preview follows by itself.
- Every write answers with the compile and runtime errors of the project. If there are any, fix them before you reply.
- Use get_frame_image when you need to see the result.
- When a step needs several tool calls, or a result is large and you need only a part of it, write one codemode script that makes the calls and returns what you need.
- Keep replies short and say what you changed. Do not paste whole files into the conversation.`;

export type AgentViewItem =
  | { kind: "user"; id: string; text: string }
  | { kind: "assistant"; id: string; text: string }
  | {
      kind: "tool";
      id: string;
      name: string;
      /** The arguments in a few words. */
      summary: string;
      status: "running" | "done" | "error";
    }
  | { kind: "notice"; id: string; text: string };

export type AgentView = {
  items: AgentViewItem[];
  /** A run is going: the model answers or tools run. */
  busy: boolean;
};

export type AgentSession = {
  send(text: string): Promise<void>;
  setModel(modelId: string): Promise<void>;
  /** Stops the run that is going. */
  stop(): Promise<void>;
  /** Leaves the conversation as it is stored, for the next visit. */
  close(): Promise<void>;
  /** Stops the run and deletes the stored conversation. */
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

/**
 * The models of the provider's catalog, the Claude models first; not every
 * account can use each.
 */
export const agentModels = [
  ...interactive.filter(({ id }) => id.includes("anthropic/")),
  ...interactive.filter(({ id }) => !id.includes("anthropic/")),
].map(({ id, name }) => ({ id, name }));

export const DEFAULT_AGENT_MODEL =
  agentModels.find(({ id }) => id === "openai/gpt-6.2-sol")?.id ??
  agentModels[0]?.id ??
  "";

// Turns what the harness has committed into the rows of the conversation.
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
        // Of a script, the tools that it calls say more than its source.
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
    // A call without a result was cut off.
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

/**
 * Starts an agent that runs in this page: the pi harness sends the requests
 * straight from the browser to the model provider with `apiKey`. The agent
 * works with `tools`, the same ones that agents outside the page reach over
 * MCP. `onView` gets the conversation whenever it changes.
 *
 * The conversation is stored in the browser under `conversationName`, so a
 * reload continues it, a run that was going included. A database takes one
 * owner: a second tab on the same conversation keeps its own in memory.
 */
export const openAgentSession = async ({
  apiKey,
  modelId,
  tools,
  onView,
  conversationName,
}: {
  apiKey: string;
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
          Promise.resolve({ auth: { apiKey }, source: "agent panel" }),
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
  // Lets the model write a script that calls several tools and returns only
  // what it needs. The script runs in a QuickJS sandbox in this page, without
  // access to the page, the network or the storage.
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
        attribution: { name: "Vibe Code", url: window.location.origin },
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
    // A stored conversation keeps what it was created with.
    await conversation.configure(agent, context);
    // The window is the part of the transcript that is shown.
    const watch = await conversation.watch(context, { min: 500, max: 1000 });
    onView(toAgentView(watch.value));
    watch.start((call) => {
      if (call.kind === "value") {
        onView(toAgentView(call.value));
      }

      return Promise.resolve();
    });
    // Continues a run that a reload interrupted.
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
