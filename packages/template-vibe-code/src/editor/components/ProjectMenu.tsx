"use client";

import {
  ChevronDownIcon,
  FolderIcon,
  PlusIcon,
  Trash2Icon,
} from "lucide-react";
import React, { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import type { ProjectLibrary } from "@/hosts/types";

/** Shows the open project and opens, creates and deletes the others. */
export const ProjectMenu: React.FC<{
  readonly projects: ProjectLibrary;
}> = ({ projects }) => {
  const [names, setNames] = useState<string[]>([projects.current]);
  const [dialog, setDialog] = useState<"new" | "delete" | null>(null);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const trimmed = name.trim();
  // A name is a folder in the storage and a part of the link to the project.
  const nameError = !/^[\p{L}\p{N}_-][\p{L}\p{N} ._-]{0,63}$/u.test(trimmed)
    ? "Use up to 64 letters, digits, spaces, dots, dashes and underscores."
    : names.includes(trimmed)
      ? "A project with this name exists."
      : null;

  return (
    <>
      <DropdownMenu
        onOpenChange={(open) => {
          if (open) {
            projects
              .list()
              .then(setNames)
              .catch(() => undefined);
          }
        }}
      >
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="sm"
            aria-label="Project"
            className="max-w-[200px] font-medium"
          >
            <FolderIcon className="text-muted-foreground" />
            <span className="truncate">{projects.current}</span>
            <ChevronDownIcon className="text-muted-foreground" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="min-w-[220px]">
          <DropdownMenuLabel>Projects in this browser</DropdownMenuLabel>
          {names.map((project) => (
            <DropdownMenuCheckboxItem
              key={project}
              checked={project === projects.current}
              onSelect={() => {
                if (project !== projects.current) {
                  projects.open(project);
                }
              }}
            >
              <span className="truncate">{project}</span>
            </DropdownMenuCheckboxItem>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onSelect={() => {
              setName("");
              setDialog("new");
            }}
          >
            <PlusIcon />
            New project…
          </DropdownMenuItem>
          <DropdownMenuItem
            variant="destructive"
            onSelect={() => {
              setError(null);
              setDialog("delete");
            }}
          >
            <Trash2Icon />
            Delete “{projects.current}”…
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Dialog
        open={dialog === "new"}
        onOpenChange={(open) => setDialog(open ? "new" : null)}
      >
        <DialogContent className="sm:max-w-sm">
          <form
            className="flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              if (nameError === null) {
                projects.open(trimmed);
              }
            }}
          >
            <DialogHeader>
              <DialogTitle>New project</DialogTitle>
              <DialogDescription>
                It starts with the starter video and is kept in the storage of
                this browser.
              </DialogDescription>
            </DialogHeader>
            <Input
              autoFocus
              aria-label="Project name"
              placeholder="Project name"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
            {trimmed === "" || nameError === null ? null : (
              <p role="alert" className="text-destructive-foreground text-xs">
                {nameError}
              </p>
            )}
            <DialogFooter>
              <Button variant="outline" onClick={() => setDialog(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={nameError !== null}>
                Create
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <Dialog
        open={dialog === "delete"}
        onOpenChange={(open) => setDialog(open ? "delete" : null)}
      >
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Delete “{projects.current}”?</DialogTitle>
            <DialogDescription>
              The files of the project are removed from the storage of this
              browser. This cannot be undone.
            </DialogDescription>
          </DialogHeader>
          {error === null ? null : (
            <p role="alert" className="text-destructive-foreground text-xs">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialog(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              loading={deleting}
              onClick={() => {
                setDeleting(true);
                projects.delete(projects.current).catch((err: unknown) => {
                  setDeleting(false);
                  setError(err instanceof Error ? err.message : String(err));
                });
              }}
            >
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
};
