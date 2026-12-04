"use client";

import { diffSourceFiles } from "@/document/source-files";
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import {
  createProjectDocument,
  type ProjectDocument,
} from "@/document/project-document";
import { Editor } from "@/editor/Editor";
import type { ProjectFiles } from "@/editor/model/project";
import {
  DEFAULT_BROWSER_PROJECT,
  type EditorHost,
  getHostFromQuery,
} from "@/hosts";
import {
  deleteBrowserStorageProject,
  listBrowserStorageProjects,
} from "@/hosts/io-opfs";
import type { ProjectLibrary } from "@/hosts/types";

// Loaded when the panel is opened first, with the agent harness and the client
// of the model provider.
const AgentPanel = React.lazy(() => import("@/agent/AgentPanel"));

declare global {
  interface Window {
    /** Development only: the store behind the editor. */
    remotionVibeCodeHost?: {
      load: () => Promise<ProjectFiles>;
      /** Changes the files in the store like another program would. */
      applyOutsideFiles: (files: ProjectFiles) => Promise<void>;
      /** Every change that the store reported, in the order it arrived. */
      received: { path: string; revision: number | null }[];
    };
  }
}

/**
 * The editor on the host that the query string `search` asks for, see
 * `getHostFromQuery()`. `null` reads the query string from the address bar,
 * for a page that was rendered before it was known. A new project starts
 * with `initialFiles`.
 */
export const ProjectEditor: React.FC<{
  readonly initialFiles: ProjectFiles;
  readonly entryPoint: string;
  readonly search: string | null;
}> = ({ initialFiles, entryPoint, search }) => {
  const [choice, setChoice] = useState(() =>
    search === null ? null : getHostFromQuery(search, initialFiles),
  );
  const [session, setSession] = useState<{
    host: EditorHost;
    document: ProjectDocument;
  } | null>(() =>
    choice?.type === "ready"
      ? {
          host: choice.host,
          document: createProjectDocument(choice.host, initialFiles),
        }
      : null,
  );
  const [openError, setOpenError] = useState<string | null>(null);

  const openProject = useCallback(async () => {
    if (choice?.type !== "browser") {
      return;
    }

    setOpenError(null);
    try {
      const opened = await choice.open();
      const files = await opened.load();
      if (files[entryPoint] === undefined) {
        throw new Error(
          `The project “${choice.project}” has no ${entryPoint}.`,
        );
      }

      setSession({
        host: opened,
        document: createProjectDocument(opened, files),
      });
    } catch (error) {
      setOpenError(error instanceof Error ? error.message : String(error));
    }
  }, [choice, entryPoint]);

  // Refs, because React mounts the effects twice in development.
  const resolved = useRef(search !== null);
  const autoOpened = useRef(false);
  useEffect(() => {
    if (!resolved.current) {
      resolved.current = true;
      const fromAddressBar = getHostFromQuery(
        window.location.search,
        initialFiles,
      );
      setChoice(fromAddressBar);
      if (fromAddressBar.type === "ready") {
        setSession({
          host: fromAddressBar.host,
          document: createProjectDocument(fromAddressBar.host, initialFiles),
        });
      }

      return;
    }

    if (choice?.type === "browser" && !autoOpened.current) {
      autoOpened.current = true;
      openProject();
    }
  }, [choice, initialFiles, openProject]);

  const project = choice?.type === "browser" ? choice.project : null;
  const projects = useMemo((): ProjectLibrary | null => {
    if (project === null) {
      return null;
    }

    const open = (name: string) => {
      const params = new URLSearchParams(window.location.search);
      params.set("project", name);
      window.location.search = params.toString();
    };

    return {
      current: project,
      list: listBrowserStorageProjects,
      open,
      delete: async (name) => {
        await deleteBrowserStorageProject(name);
        if (name === project) {
          open(
            (await listBrowserStorageProjects())[0] ?? DEFAULT_BROWSER_PROJECT,
          );
        }
      },
    };
  }, [project]);

  useEffect(() => {
    if (process.env.NODE_ENV !== "development" || !session) {
      return;
    }

    const { host } = session;

    const applyOutsideFiles = async (files: ProjectFiles) => {
      host
        .writeOutside(diffSourceFiles(await host.load(), files))
        .catch(() => undefined);
    };

    const received: { path: string; revision: number | null }[] = [];
    const unsubscribe = host.subscribe((changes) => {
      received.push(
        ...changes.map(({ path, revision }) => ({ path, revision })),
      );
    });
    window.remotionVibeCodeHost = {
      load: async () => ({ ...(await host.load()) }),
      applyOutsideFiles,
      received,
    };
    return () => {
      unsubscribe();
      delete window.remotionVibeCodeHost;
    };
  }, [session]);

  if (session) {
    return (
      <Editor
        document={session.document}
        writeOutside={session.host.writeOutside}
        entryPoint={entryPoint}
        projects={projects}
        agentPanel={AgentPanel}
      />
    );
  }

  return (
    <main className="flex h-screen flex-col items-center justify-center gap-4 p-6 text-center">
      {openError === null ? <Spinner /> : null}
      {openError === null ? null : (
        <p role="alert" className="text-destructive-foreground text-sm">
          {openError}
        </p>
      )}
      {openError === null || project === null ? null : (
        <>
          <p className="text-muted-foreground max-w-md text-sm">
            The project could not be opened in the storage of this browser.
            Without it, edits are lost when the page is closed.
          </p>
          <Button asChild variant="outline">
            <a href="?host=memory">Continue without saving</a>
          </Button>
        </>
      )}
    </main>
  );
};
