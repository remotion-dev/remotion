"use client";

import { FileCode2Icon, FileIcon } from "lucide-react";
import React, { useState } from "react";
import { InlineInput } from "../../components/inline-input";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "../../components/ui/context-menu";
import { PROJECT_DIR } from "../project/project-paths";
import { cn } from "../../lib/utils";
import { getFileName, sortFilePaths } from "../project/project-files";
import { useEditor } from "../editor/editor-context";

const FileRow: React.FC<{
  readonly filePath: string;
  readonly active: boolean;
}> = ({ filePath, active }) => {
  const { actions, entryPoint } = useEditor();
  const [renaming, setRenaming] = useState(false);
  const isEntry = filePath === entryPoint;

  if (renaming) {
    return (
      <InlineInput
        placeholder="File path"
        initialValue={filePath}
        onSubmit={(next) => {
          setRenaming(false);
          if (next !== filePath) {
            actions.renameFile(filePath, next);
          }
        }}
        onCancel={() => setRenaming(false)}
      />
    );
  }

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <button
          type="button"
          aria-pressed={active}
          onClick={() => actions.openFile(filePath)}
          onDoubleClick={() => {
            if (!isEntry) {
              setRenaming(true);
            }
          }}
          className={cn(
            "flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs outline-none",
            active
              ? "bg-selection-dim/60 text-foreground"
              : "text-muted-foreground hover:bg-accent/60 hover:text-foreground",
          )}
        >
          {/\.(tsx|jsx|ts|js)$/.test(filePath) ? (
            <FileCode2Icon className="size-3.5 shrink-0 opacity-70" />
          ) : (
            <FileIcon className="size-3.5 shrink-0 opacity-70" />
          )}
          <span className="min-w-0 flex-1 truncate">
            {getFileName(filePath)}
          </span>
          <span className="text-muted-foreground-dim shrink-0 truncate text-[10px]">
            {filePath.split("/").slice(0, -1).join("/")}
          </span>
        </button>
      </ContextMenuTrigger>
      <ContextMenuContent>
        <ContextMenuItem disabled={isEntry} onSelect={() => setRenaming(true)}>
          Rename
        </ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem
          variant="destructive"
          disabled={isEntry}
          onSelect={() => actions.deleteFile(filePath)}
        >
          Delete
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
};

export const FileList: React.FC<{
  readonly creating: boolean;
  readonly onCreatingDone: () => void;
}> = ({ creating, onCreatingDone }) => {
  const { state, actions } = useEditor();

  return (
    <>
      {creating ? (
        <InlineInput
          placeholder={`${PROJECT_DIR}/new-component.tsx`}
          initialValue={`${PROJECT_DIR}/`}
          onSubmit={(filePath) => {
            onCreatingDone();
            actions.createFile(filePath);
          }}
          onCancel={onCreatingDone}
        />
      ) : null}
      {sortFilePaths(Object.keys(state.files)).map((filePath) => (
        <FileRow
          key={filePath}
          filePath={filePath}
          active={state.activeFile === filePath}
        />
      ))}
    </>
  );
};
