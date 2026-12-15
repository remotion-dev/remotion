"use client";

import { FolderPlusIcon, PlusIcon } from "lucide-react";
import React, { useState } from "react";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "../../components/ui/tabs";
import { FileList } from "../code-editor/file-list";
import {
  RegistrationTree,
  type CreatingRegistration,
} from "../compositions/registration-tree";
import { useEditor } from "./editor-context";
import { ToolbarButton } from "./top-bar";

type Creating = CreatingRegistration | { type: "file" };

export const SidebarPanel: React.FC = () => {
  const { state, dispatch } = useEditor();
  const [creating, setCreating] = useState<Creating | null>(null);
  const compositionsTab = state.layout.sidebarTab === "compositions";

  return (
    <Tabs
      value={state.layout.sidebarTab}
      onValueChange={(value) =>
        dispatch({
          type: "set-layout",
          patch: { sidebarTab: value as "compositions" | "files" },
        })
      }
      className="flex min-h-0 flex-1 flex-col"
    >
      <TabsList>
        <TabsTrigger value="compositions">Compositions</TabsTrigger>
        <TabsTrigger value="files">Files</TabsTrigger>
        <div className="flex-1" />
        {compositionsTab ? (
          <ToolbarButton
            size="icon-xs"
            label="New folder"
            onClick={() => setCreating({ type: "folder", parentName: null })}
            className="mb-1"
          >
            <FolderPlusIcon />
          </ToolbarButton>
        ) : null}
        <ToolbarButton
          size="icon-xs"
          label={compositionsTab ? "New composition" : "New file"}
          onClick={() =>
            setCreating(
              compositionsTab
                ? { type: "composition", parentName: null }
                : { type: "file" },
            )
          }
          className="mb-1"
        >
          <PlusIcon />
        </ToolbarButton>
      </TabsList>
      <TabsContent
        value="compositions"
        className="min-h-0 overflow-y-auto py-1"
      >
        <RegistrationTree
          creating={
            creating !== null && creating.type !== "file" ? creating : null
          }
          setCreating={setCreating}
        />
      </TabsContent>
      <TabsContent value="files" className="min-h-0 overflow-y-auto py-1">
        <FileList
          creating={creating?.type === "file"}
          onCreatingDone={() => setCreating(null)}
        />
      </TabsContent>
    </Tabs>
  );
};
