"use client";

import type { EditorSelectionItem } from "@remotion/sdk";
import { CopyIcon } from "lucide-react";
import React from "react";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from "../../components/ui/context-menu";
import { useEditor } from "../editor/editor-context";

/** Copies the value of a prop from the context menu of `children`. */
export const CopyMenu: React.FC<{
  readonly props: readonly { label: string; item: EditorSelectionItem }[];
  readonly children: React.ReactNode;
}> = ({ props, children }) => {
  const { actions } = useEditor();

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild disabled={props.length === 0}>
        {children}
      </ContextMenuTrigger>
      <ContextMenuContent onCloseAutoFocus={(event) => event.preventDefault()}>
        {props.map(({ label, item }) => (
          <ContextMenuItem
            key={label}
            onSelect={() => void actions.copyItems([item])}
          >
            <CopyIcon /> Copy {label}
          </ContextMenuItem>
        ))}
      </ContextMenuContent>
    </ContextMenu>
  );
};
