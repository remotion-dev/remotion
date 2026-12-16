"use client";

import { diffSourceFiles } from "../features/project/source-files";
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Button } from "../components/ui/button";
import { Spinner } from "../components/ui/spinner";
import {
  createProjectDocument,
  type ProjectDocument,
} from "../features/project/project-document";
import { Editor } from "../features/editor/editor";
import type { ProjectFiles } from "../features/project/project-files";
import {
  DEFAULT_BROWSER_PROJECT,
  type EditorHost,
  getHostFromQuery,
} from "../features/project/hosts";
import {
  deleteBrowserStorageProject,
  listBrowserStorageProjects,
} from "../features/project/hosts/io-opfs";
import type { ProjectLibrary } from "../features/project/hosts/types";

const AgentPanel = React.lazy(() => import("../features/agent/agent-panel"));

declare global {
  interface Window {
    remotionSdkStarterHost?: {
      load: () => Promise<ProjectFiles>;
      applyOutsideFiles: (files: ProjectFiles) => Promise<void>;
      received: { path: string; revision: number | null }[];
    };
  }
}

export const ProjectEditor: React.FC<{
  readonly initialState: ProjectFiles;
  readonly entryPoint: string;
  readonly search: string | null;
  readonly previewOrigin: string | null;
}> = ({ initialState, entryPoint, search, previewOrigin }) => {
  const [choice, setChoice] = useState(() =>
    search === null ? null : getHostFromQuery(search, initialState),
  );
  const [session, setSession] = useState<{
    host: EditorHost;
    document: ProjectDocument;
  } | null>(() =>
    choice?.type === "ready"
      ? {
          host: choice.host,
          document: createProjectDocument(choice.host, initialState),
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
        initialState,
      );
      setChoice(fromAddressBar);
      if (fromAddressBar.type === "ready") {
        setSession({
          host: fromAddressBar.host,
          document: createProjectDocument(fromAddressBar.host, initialState),
        });
      }

      return;
    }

    if (choice?.type === "browser" && !autoOpened.current) {
      autoOpened.current = true;
      openProject();
    }
  }, [choice, initialState, openProject]);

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
    window.remotionSdkStarterHost = {
      load: async () => ({ ...(await host.load()) }),
      applyOutsideFiles,
      received,
    };
    return () => {
      unsubscribe();
      delete window.remotionSdkStarterHost;
    };
  }, [session]);

  if (session) {
    return (
      <Editor
        document={session.document}
        writeOutside={session.host.writeOutside}
        entryPoint={entryPoint}
        previewOrigin={previewOrigin}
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
