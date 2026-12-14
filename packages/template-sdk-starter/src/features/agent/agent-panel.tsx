"use client";

import {
  ArrowUpIcon,
  CheckIcon,
  LogOutIcon,
  SquarePenIcon,
  SquareIcon,
  XIcon,
} from "lucide-react";
import React, { useEffect, useRef, useState } from "react";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../../components/ui/select";
import { Spinner } from "../../components/ui/spinner";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "../../components/ui/tooltip";
import { BASE_PATH } from "../../lib/base-path";
import { cn } from "../../lib/utils";
import {
  agentModels,
  type AgentSession,
  DEFAULT_AGENT_MODEL,
  type AgentView,
  openAgentSession,
} from "./pi-session";
import { AGENT_PROXY_PATH, AGENT_USES_PROXY } from "./proxy";
import type { AgentTool } from "./tools";

const SUGGESTIONS = [
  "Make the selected layer bigger",
  "Change the accent color to orange",
  "Add a third line of text that fades in after the subtitle",
];

const KEY_STORAGE = "remotion-vibe-code:openrouter-key";
const MODEL_STORAGE = "remotion-vibe-code:agent-model";
const KEY_URL = `${BASE_PATH}${AGENT_PROXY_PATH}/key`;

const storeKeyOnServer = async (key: string) => {
  const response = await fetch(KEY_URL, {
    method: "PUT",
    body: JSON.stringify({ key }),
  });
  if (!response.ok) {
    throw new Error(`Could not store the key (HTTP ${response.status}).`);
  }
};

const AgentPanel: React.FC<{
  readonly tools: readonly AgentTool[];
  readonly project: string | null;
}> = ({ tools, project }) => {
  const [modelId, setModelId] = useState(() => {
    const stored = localStorage.getItem(MODEL_STORAGE);
    return agentModels.some(({ id }) => id === stored) && stored
      ? stored
      : DEFAULT_AGENT_MODEL;
  });
  const [key, setKey] = useState("");
  const [session, setSession] = useState<AgentSession | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [view, setView] = useState<AgentView>({ items: [], busy: false });
  const [prompt, setPrompt] = useState("");
  const [error, setError] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const stickToEnd = useRef(true);

  const sessionRef = useRef(session);
  sessionRef.current = session;
  const connect = async (apiKey: string | null) => {
    setConnecting(true);
    try {
      setSession(
        await openAgentSession({
          apiKey,
          modelId,
          tools,
          onView: setView,
          conversationName: `remotion-vibe-code-agent:${project ?? ""}`,
        }),
      );
    } finally {
      setConnecting(false);
    }
  };

  const connectRef = useRef(connect);
  connectRef.current = connect;
  useEffect(() => {
    const restore = async () => {
      const stored = localStorage.getItem(KEY_STORAGE);
      if (!AGENT_USES_PROXY) {
        if (stored) {
          await connectRef.current(stored);
        }

        return;
      }

      if (stored) {
        await storeKeyOnServer(stored);
        localStorage.removeItem(KEY_STORAGE);
      }

      const response = await fetch(KEY_URL);
      if (((await response.json()) as { stored: boolean }).stored) {
        await connectRef.current(null);
      }
    };

    restore().catch((err: unknown) => {
      setError(err instanceof Error ? err.message : String(err));
    });

    return () => {
      sessionRef.current?.close().catch(() => undefined);
    };
  }, []);

  useEffect(() => {
    const element = scrollRef.current;
    if (element && stickToEnd.current) {
      element.scrollTop = element.scrollHeight;
    }
  }, [view]);

  const run = (action: () => Promise<void>) => {
    setError(null);
    action().catch((err: unknown) => {
      setError(err instanceof Error ? err.message : String(err));
    });
  };

  const send = (text: string) => {
    const trimmed = text.trim();
    if (!session || view.busy || trimmed === "") {
      return;
    }

    stickToEnd.current = true;
    setPrompt("");
    run(() => session.send(trimmed));
  };

  const last = view.items.at(-1);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="border-border flex h-9 shrink-0 items-center gap-1.5 border-b pr-1.5 pl-3">
        <span className="text-xs font-medium">Agent</span>
        <div className="flex-1" />
        <Select
          value={modelId}
          onValueChange={(id) => {
            setModelId(id);
            localStorage.setItem(MODEL_STORAGE, id);
            if (session) {
              run(() => session.setModel(id));
            }
          }}
        >
          <SelectTrigger
            size="sm"
            aria-label="Model"
            className="hover:bg-accent h-6 max-w-[170px] border-transparent bg-transparent px-1.5 text-[11px]"
          >
            <SelectValue placeholder="No model" />
          </SelectTrigger>
          <SelectContent align="end" className="max-h-80">
            {agentModels.map((model) => (
              <SelectItem key={model.id} value={model.id}>
                {model.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {session ? (
          <>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label="New conversation"
                  disabled={view.items.length === 0 || connecting}
                  onClick={() => {
                    setView({ items: [], busy: false });
                    run(async () => {
                      await session.forget();
                      const stored = AGENT_USES_PROXY
                        ? null
                        : localStorage.getItem(KEY_STORAGE);
                      if (AGENT_USES_PROXY || stored) {
                        await connect(stored);
                      } else {
                        setSession(null);
                      }
                    });
                  }}
                >
                  <SquarePenIcon />
                </Button>
              </TooltipTrigger>
              <TooltipContent>New conversation</TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label="End conversation and forget the key"
                  onClick={() => {
                    run(async () => {
                      if (AGENT_USES_PROXY) {
                        const response = await fetch(KEY_URL, {
                          method: "DELETE",
                        });
                        if (!response.ok) {
                          throw new Error(
                            `Could not forget the key (HTTP ${response.status}).`,
                          );
                        }
                      }

                      localStorage.removeItem(KEY_STORAGE);
                      setSession(null);
                      setView({ items: [], busy: false });
                      await session.forget();
                    });
                  }}
                >
                  <LogOutIcon />
                </Button>
              </TooltipTrigger>
              <TooltipContent>
                End conversation and forget the key
              </TooltipContent>
            </Tooltip>
          </>
        ) : null}
      </div>
      {session ? (
        <>
          <div
            ref={scrollRef}
            aria-label="Conversation"
            className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto p-3"
            onScroll={(event) => {
              const element = event.currentTarget;
              stickToEnd.current =
                element.scrollHeight -
                  element.scrollTop -
                  element.clientHeight <
                24;
            }}
          >
            {view.items.length === 0 ? (
              <div className="flex flex-1 flex-col justify-end gap-2">
                <p className="text-muted-foreground text-xs/5 text-pretty">
                  The agent sees your selection and edits the files of this
                  project.
                </p>
                <ul role="list" className="flex flex-col">
                  {SUGGESTIONS.map((suggestion) => (
                    <li key={suggestion}>
                      <button
                        type="button"
                        className="text-muted-foreground hover:text-foreground w-full cursor-pointer py-1 text-left text-xs/5"
                        onClick={() => send(suggestion)}
                      >
                        {suggestion}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            {view.items.map((item) =>
              item.kind === "user" ? (
                <div
                  key={item.id}
                  data-role="user"
                  className="bg-accent max-w-[88%] self-end rounded-md px-2.5 py-1.5 text-xs/5 break-words whitespace-pre-wrap"
                >
                  {item.text}
                </div>
              ) : item.kind === "assistant" ? (
                <div
                  key={item.id}
                  data-role="assistant"
                  className="text-xs/5 break-words whitespace-pre-wrap"
                >
                  {item.text}
                </div>
              ) : item.kind === "tool" ? (
                <div
                  key={item.id}
                  data-role="tool"
                  data-status={item.status}
                  className="flex shrink-0 items-center gap-2 text-[11px]"
                >
                  {item.status === "running" ? (
                    <Spinner className="text-muted-foreground size-3 shrink-0" />
                  ) : item.status === "done" ? (
                    <CheckIcon
                      aria-label="Done"
                      className="text-success size-3 shrink-0"
                    />
                  ) : (
                    <XIcon
                      aria-label="Failed"
                      className="text-destructive-foreground size-3 shrink-0"
                    />
                  )}
                  <span className="shrink-0 font-mono">{item.name}</span>
                  <span className="text-muted-foreground truncate">
                    {item.summary}
                  </span>
                </div>
              ) : (
                <p
                  key={item.id}
                  data-role="notice"
                  className={cn(
                    "text-[11px] break-words whitespace-pre-wrap",
                    item.text === "Stopped."
                      ? "text-muted-foreground"
                      : "text-destructive-foreground",
                  )}
                >
                  {item.text}
                </p>
              ),
            )}
            {view.busy && last?.kind !== "assistant" ? (
              <div
                role="status"
                className="text-muted-foreground flex items-center gap-2 text-[11px]"
              >
                <Spinner className="size-3 shrink-0" />
                {last?.kind === "tool" && last.status === "running"
                  ? "Working…"
                  : "Thinking…"}
              </div>
            ) : null}
          </div>
          {error === null ? null : (
            <p
              role="alert"
              className="text-destructive-foreground px-3 pb-2 text-[11px] break-words"
            >
              {error}
            </p>
          )}
          <form
            className="border-border shrink-0 border-t p-2"
            onSubmit={(event) => {
              event.preventDefault();
              send(prompt);
            }}
          >
            <div className="bg-input border-border focus-within:border-ring focus-within:ring-ring/50 flex items-end gap-1.5 rounded-md border p-1.5 focus-within:ring-[3px]">
              <textarea
                name="message"
                aria-label="Message to the agent"
                placeholder="Ask for a change…"
                rows={2}
                value={prompt}
                onChange={(event) => setPrompt(event.target.value)}
                onKeyDown={(event) => {
                  if (
                    event.key === "Enter" &&
                    !event.shiftKey &&
                    !event.nativeEvent.isComposing
                  ) {
                    event.preventDefault();
                    send(prompt);
                  }
                }}
                className="placeholder:text-muted-foreground-dim max-h-40 min-h-9 min-w-0 flex-1 resize-none bg-transparent px-1 text-xs/5 outline-none"
              />
              {view.busy ? (
                <Button
                  type="button"
                  size="icon-xs"
                  variant="secondary"
                  aria-label="Stop"
                  onClick={() => run(() => session.stop())}
                >
                  <SquareIcon className="size-3 fill-current" />
                </Button>
              ) : (
                <Button
                  type="submit"
                  size="icon-xs"
                  aria-label="Send"
                  disabled={prompt.trim() === ""}
                >
                  <ArrowUpIcon />
                </Button>
              )}
            </div>
          </form>
        </>
      ) : (
        <form
          className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-3"
          onSubmit={(event) => {
            event.preventDefault();
            const apiKey = key.trim();
            if (apiKey === "" || connecting) {
              return;
            }

            run(async () => {
              if (AGENT_USES_PROXY) {
                await storeKeyOnServer(apiKey);
                await connect(null);
              } else {
                await connect(apiKey);
                localStorage.setItem(KEY_STORAGE, apiKey);
              }

              setKey("");
            });
          }}
        >
          <label htmlFor="agent-api-key" className="text-xs font-medium">
            OpenRouter API key
          </label>
          <Input
            id="agent-api-key"
            name="api-key"
            type="password"
            autoComplete="off"
            value={key}
            onChange={(event) => setKey(event.target.value)}
          />
          <p className="text-muted-foreground text-xs/5 text-pretty">
            {AGENT_USES_PROXY
              ? "The agent runs in this tab. The server of this editor keeps the key in a cookie that scripts cannot read and adds it to the requests to OpenRouter, billed to your account. The conversation is stored in this browser only."
              : "The agent runs in this tab and sends requests straight to OpenRouter, billed to your account. The key and the conversation are stored in this browser only."}
          </p>
          <Button
            type="submit"
            size="sm"
            className="self-start"
            loading={connecting}
            disabled={key.trim() === "" || modelId === ""}
          >
            Connect
          </Button>
          {error === null ? null : (
            <p
              role="alert"
              className="text-destructive-foreground text-[11px] break-words"
            >
              {error}
            </p>
          )}
        </form>
      )}
    </div>
  );
};

export default AgentPanel;
