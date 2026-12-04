"use client";

import { useEffect, useMemo, useRef } from "react";
import { createAgentTools, type AgentToolContext } from "./tools";

type WebMcpDocument = Document & {
  modelContext?: {
    registerTool?: (
      tool: {
        name: string;
        title: string;
        description: string;
        inputSchema: Record<string, unknown>;
        annotations: { readOnlyHint: boolean };
        execute: (input: Record<string, unknown>) => Promise<unknown>;
      },
      options: { signal: AbortSignal },
    ) => Promise<void> | void;
  };
};

/**
 * Makes the agent tools of the editor reachable through WebMCP for an agent
 * inside the browser. Returns the tools, for an agent that runs in the page
 * itself.
 */
export const useAgentTools = (context: AgentToolContext) => {
  const contextRef = useRef(context);
  contextRef.current = context;
  const tools = useMemo(() => createAgentTools(() => contextRef.current), []);

  useEffect(() => {
    const { modelContext } = document as WebMcpDocument;
    if (!modelContext?.registerTool) {
      return;
    }

    const controller = new AbortController();
    for (const {
      name,
      title,
      description,
      inputSchema,
      readOnly,
      execute,
    } of tools) {
      Promise.resolve(
        modelContext.registerTool(
          {
            name,
            title,
            description,
            inputSchema,
            annotations: { readOnlyHint: readOnly },
            execute,
          },
          { signal: controller.signal },
        ),
      ).catch(() => undefined);
    }

    return () => controller.abort();
  }, [tools]);

  return tools;
};
