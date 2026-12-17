"use client";

import { getEditorKeyframeToggle } from "@remotion/sdk";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import React from "react";
import { cn } from "../../lib/utils";
import { useEditor } from "../editor/editor-context";
import { usePlaybackFrame } from "../playback/use-playback";
import { KeyframeDiamond } from "./keyframe-diamond";
import { getKeyframeSelectionItem, type KeyframedProp } from "./keyframes";

const navButtonClass =
  "hover:text-foreground disabled:hover:text-muted-foreground-dim flex h-5 w-2.5 items-center justify-center disabled:opacity-30";

/** Goes to the previous or next keyframe of a row, and adds or removes one at the playhead. */
export const KeyframeControls: React.FC<{ readonly prop: KeyframedProp }> = ({
  prop,
}) => {
  const { host, actions, playback, composition } = useEditor();
  const frame = usePlaybackFrame(playback);
  const { hasKeyframe, previousFrame, nextFrame, change } =
    getEditorKeyframeToggle({
      nodePathInfo: prop.nodePathInfo,
      effectIndex: prop.effectIndex,
      track: prop.track,
      schema: prop.schema,
      key: prop.key,
      propStatus: prop.propStatus,
      optimisticValue: null,
      frame,
      durationInFrames: composition?.durationInFrames ?? 1,
    });

  return (
    <div className="flex shrink-0 items-center">
      <button
        type="button"
        className={navButtonClass}
        disabled={previousFrame === null}
        aria-label={`Go to previous ${prop.label} keyframe`}
        onClick={() => {
          if (previousFrame !== null) {
            actions.seek(previousFrame);
          }
        }}
      >
        <ChevronLeftIcon className="size-2.5" />
      </button>
      <button
        type="button"
        className={cn(
          "flex size-4 items-center justify-center rounded disabled:opacity-30",
          hasKeyframe ? "text-primary" : "hover:text-foreground",
        )}
        disabled={change === null}
        aria-label={`${hasKeyframe ? "Remove" : "Add"} ${prop.label} keyframe`}
        title={
          hasKeyframe
            ? "Remove the keyframe at the playhead"
            : "Add a keyframe at the playhead"
        }
        onClick={() => {
          if (change === null || !actions.commitKeyframeChanges([change])) {
            return;
          }

          host?.controller.selection.setSelectedItems([
            change.operation.type === "add"
              ? getKeyframeSelectionItem(prop, frame)
              : prop.layer.selectionItem,
          ]);
        }}
      >
        <KeyframeDiamond filled={hasKeyframe} size={9} />
      </button>
      <button
        type="button"
        className={navButtonClass}
        disabled={nextFrame === null}
        aria-label={`Go to next ${prop.label} keyframe`}
        onClick={() => {
          if (nextFrame !== null) {
            actions.seek(nextFrame);
          }
        }}
      >
        <ChevronRightIcon className="size-2.5" />
      </button>
    </div>
  );
};
