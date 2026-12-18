"use client";

import { getEditorSelectionItemKey, useEditorSelection } from "@remotion/sdk";
import React, { useMemo } from "react";
import { Button } from "../../components/ui/button";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "../../components/ui/tabs";
import { getSelectedNodes } from "../shortcuts/use-editor-shortcuts";
import {
  getSelectedEasings,
  getSelectedKeyframes,
} from "../timeline/keyframes";
import { getLayerLabel } from "../layers/layers";
import { useEditor } from "../editor/editor-context";
import { fallbackSelectionController } from "../layers/fallback-selection";
import { CompositionInspector } from "./composition-inspector";
import { EasingInspector } from "./easing-inspector";
import { KeyframeInspector } from "./keyframe-inspector";
import { LayerInspector } from "./layer-inspector";
import { RendersPanel } from "../render/renders-panel";

const SelectionInspector: React.FC = () => {
  const { host, layers, actions } = useEditor();
  const selection = useEditorSelection(
    host?.controller.selection ?? fallbackSelectionController,
  );
  const selectedLayers = useMemo(() => {
    // A selected effect shows the inspector of its layer.
    const keys = new Set(
      selection.selectedItems.map((item) =>
        getEditorSelectionItemKey(
          item.type === "sequence-effect"
            ? { type: "sequence", nodePathInfo: item.nodePathInfo }
            : item,
        ),
      ),
    );
    return layers.filter((layer) =>
      keys.has(getEditorSelectionItemKey(layer.selectionItem)),
    );
  }, [layers, selection.selectedItems]);
  const selectedEasings = getSelectedEasings(selection.selectedItems);
  const selectedKeyframes = getSelectedKeyframes(selection.selectedItems);

  if (selectedKeyframes.length > 0) {
    return (
      <KeyframeInspector
        key={selectedKeyframes.map(getEditorSelectionItemKey).join("\n")}
        items={selectedKeyframes}
        easingCount={selectedEasings.length}
      />
    );
  }

  if (selectedEasings.length > 0) {
    return (
      <EasingInspector
        key={selectedEasings.map(getEditorSelectionItemKey).join("\n")}
        items={selectedEasings}
      />
    );
  }

  if (selectedLayers.length === 0) {
    return <CompositionInspector />;
  }

  if (selectedLayers.length === 1) {
    return (
      <LayerInspector
        key={getEditorSelectionItemKey(selectedLayers[0].selectionItem)}
        layer={selectedLayers[0]}
      />
    );
  }

  const splitNodes = getSelectedNodes(host, layers, "canSplit");
  const duplicableNodes = getSelectedNodes(host, layers, "canDuplicate");
  const deletableNodes = getSelectedNodes(host, layers, "canDelete");
  return (
    <div className="flex flex-col gap-3 p-3">
      <div className="text-sm font-medium">
        {selectedLayers.length} layers selected
      </div>
      <ul className="text-muted-foreground flex flex-col gap-1 text-xs">
        {selectedLayers.map((layer) => (
          <li key={layer.track.sequence.id} className="truncate">
            · {getLayerLabel(layer)}
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-1.5">
        <Button
          size="xs"
          variant="secondary"
          disabled={duplicableNodes.length === 0}
          onClick={() => void actions.duplicateNodes(duplicableNodes)}
        >
          Duplicate
        </Button>
        <Button
          size="xs"
          variant="secondary"
          disabled={splitNodes.length === 0}
          onClick={() => void actions.splitLayersAtPlayhead(selectedLayers)}
        >
          Split at playhead
        </Button>
        <Button
          size="xs"
          variant="destructive"
          disabled={deletableNodes.length === 0}
          onClick={() => void actions.deleteNodes(deletableNodes)}
        >
          Delete
        </Button>
        <Button size="xs" variant="ghost" onClick={actions.clearSelection}>
          Clear selection
        </Button>
      </div>
    </div>
  );
};

export const InspectorPanel: React.FC = () => {
  const { state, dispatch } = useEditor();
  const rendering = state.renders.filter(
    (job) => job.status === "rendering",
  ).length;

  return (
    <Tabs
      value={state.layout.inspectorTab}
      onValueChange={(value) =>
        dispatch({
          type: "set-layout",
          patch: { inspectorTab: value as "inspector" | "renders" },
        })
      }
      className="flex min-h-0 flex-1 flex-col"
    >
      <TabsList>
        <TabsTrigger value="inspector">Inspector</TabsTrigger>
        <TabsTrigger value="renders">
          Renders
          {state.renders.length > 0 ? (
            <span className="bg-muted text-muted-foreground rounded-full px-1.5 text-[10px]">
              {rendering > 0 ? `${rendering} active` : state.renders.length}
            </span>
          ) : null}
        </TabsTrigger>
      </TabsList>
      <TabsContent value="inspector" className="min-h-0 overflow-y-auto">
        <SelectionInspector />
      </TabsContent>
      <TabsContent value="renders" className="min-h-0 overflow-y-auto">
        <RendersPanel />
      </TabsContent>
    </Tabs>
  );
};
