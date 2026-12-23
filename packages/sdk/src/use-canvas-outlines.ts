import {useEffect, useLayoutEffect, useMemo, useRef} from 'react';
import type {RuntimeValueStore} from 'remotion';
import type {SequenceNodePathInfo} from './get-timeline-sequence-sort-key';
import type {EditorHoverController} from './hover';
import {useEditorHover} from './hover';
import type {
	CanvasOutline,
	CanvasOutlineCrop,
	CanvasOutlineTarget,
} from './outline-geometry';
import type {
	CanvasOutlineOrderTarget,
	CanvasOutlineSequenceParent,
} from './outline-order';
import {orderCanvasOutlinesForRendering} from './outline-order';
import {
	getCanvasActiveOutlineTargets,
	getCanvasOutlineLayoutTargets,
	getCanvasVisibleOutlineTargets,
	getEditorSelectedSequenceKeys,
	getEditorSequenceKeysContainingSelection,
	type CanvasOutlineLayoutTarget,
	type CanvasSelectableOutline,
} from './outline-targets';
import type {EditorSelectionItem} from './selection';
import {timelineSequenceNodePathToKey} from './timeline-sequence-node-path-to-key';
import {useCanvasOutlineMeasurements} from './use-canvas-outline-measurements';
import {useEditorRuntimeValueSnapshots} from './use-runtime-value-snapshots';

export type CanvasOutlineRenderTarget = Omit<
	CanvasOutlineTarget,
	'includeOutsideContainer'
> &
	CanvasOutlineOrderTarget & {
		readonly nodePathInfo: SequenceNodePathInfo;
		readonly showSelectedOutline: boolean;
	};

/** The measured outlines of `useCanvasOutlines()`. */
export type CanvasOutlines<Target extends CanvasOutlineLayoutTarget> = {
	/** Back to front: draw them in this order, so the last one is on top. */
	readonly outlines: readonly CanvasOutline[];
	readonly outlinesByKey: ReadonlyMap<string, CanvasOutline>;
	/** The layers that were measured, also those without an outline. */
	readonly targets: readonly Target[];
	readonly targetsByKey: ReadonlyMap<string, Target>;
	readonly hoveredNodePathKey: string | null;
};

/** What `getTargets()` of `useCanvasOutlines()` is called with. */
export type CanvasOutlineTargetsOptions = {
	readonly targets: readonly CanvasOutlineLayoutTarget[];
	/** By `sequence.controls.runtimeValues`, for the layers of `runtimeValueLayers`. */
	readonly runtimeValuesByStore: ReadonlyMap<
		RuntimeValueStore,
		Readonly<Record<string, unknown>>
	>;
	readonly frame: number;
};

/** Measure and order a host's outline targets without subscribing to playback. */
const useMeasuredCanvasOutlines = <Target extends CanvasOutlineRenderTarget>({
	contentRoot,
	targets,
	sequences,
	hoverController,
	freezeOrder,
	clearStaleCanvasHover,
}: {
	readonly contentRoot: HTMLElement;
	readonly targets: readonly Target[];
	readonly sequences: readonly CanvasOutlineSequenceParent[];
	readonly hoverController: EditorHoverController;
	readonly freezeOrder: boolean;
	readonly clearStaleCanvasHover: boolean;
}) => {
	const hover = useEditorHover(hoverController);
	const hoveredNodePathKey = hover?.nodePathKey ?? null;
	const hoveredTimelineNodePathKey =
		hover?.source === 'timeline' ? hoveredNodePathKey : null;
	const measurementTargets = useMemo(
		() =>
			targets.map((target) => ({
				crop: target.crop,
				includeOutsideContainer:
					target.showSelectedOutline ||
					timelineSequenceNodePathToKey(
						target.nodePathInfo.sequenceSubscriptionKey,
					) === hoveredTimelineNodePathKey,
				key: target.key,
				ref: target.ref,
			})),
		[hoveredTimelineNodePathKey, targets],
	);
	const outlines = useCanvasOutlineMeasurements({
		contentRoot,
		targets: measurementTargets,
	});
	const targetsByKey = useMemo(
		() => new Map(targets.map((target) => [target.key, target])),
		[targets],
	);
	const previousOrderInputsRef = useRef<{
		readonly sequences: readonly CanvasOutlineSequenceParent[];
		readonly targets: readonly (CanvasOutlineOrderTarget & {
			readonly key: string;
		})[];
		readonly targetsByKey: ReadonlyMap<string, CanvasOutlineOrderTarget>;
	} | null>(null);
	const orderInputs = useMemo(() => {
		const previous = previousOrderInputsRef.current;
		if (
			previous !== null &&
			previous.sequences.length === sequences.length &&
			previous.sequences.every(
				(sequence, index) =>
					sequence.id === sequences[index].id &&
					sequence.parent === sequences[index].parent,
			) &&
			previous.targets.length === targets.length &&
			previous.targets.every((target, index) => {
				const next = targets[index];
				return (
					target.key === next.key &&
					target.selected === next.selected &&
					target.containsSelection === next.containsSelection &&
					target.sequence.id === next.sequence.id &&
					target.sequence.parent === next.sequence.parent &&
					target.sequence.controls?.componentIdentity ===
						(next.sequence.controls?.componentIdentity ?? null)
				);
			})
		) {
			return previous;
		}

		// Playback refreshes targets and their editing callbacks even when stacking
		// is unchanged. Snapshot only the metadata used by the pairwise sort, while
		// returning the live targetsByKey above to the renderer.
		const orderTargets = targets.map((target) => ({
			key: target.key,
			selected: target.selected,
			containsSelection: target.containsSelection,
			sequence: {
				id: target.sequence.id,
				parent: target.sequence.parent,
				controls: {
					componentIdentity:
						target.sequence.controls?.componentIdentity ?? null,
				},
			},
		}));
		return {
			sequences: sequences.map(({id, parent}) => ({id, parent})),
			targets: orderTargets,
			targetsByKey: new Map(orderTargets.map((target) => [target.key, target])),
		};
	}, [sequences, targets]);
	useLayoutEffect(() => {
		previousOrderInputsRef.current = orderInputs;
	}, [orderInputs]);

	// Moving a captured polygon in the DOM can cancel the host's pointer session.
	const renderingOrderRef = useRef<readonly string[]>([]);
	// Cache stacking order alongside normalized geometry. Renderers apply zoom,
	// so zooming and panning do not invalidate this memo or repeat the pairwise
	// overlap checks.
	const outlinesForRendering = useMemo(() => {
		if (!freezeOrder || renderingOrderRef.current.length === 0) {
			const ordered = orderCanvasOutlinesForRendering({
				outlines,
				sequences: orderInputs.sequences,
				targetsByKey: orderInputs.targetsByKey,
			});
			renderingOrderRef.current = ordered.map((outline) => outline.key);
			return ordered;
		}

		const currentOutlinesByKey = new Map(
			outlines.map((outline) => [outline.key, outline]),
		);
		const frozenKeys = new Set(renderingOrderRef.current);
		renderingOrderRef.current = [
			...renderingOrderRef.current,
			...outlines
				.filter((outline) => !frozenKeys.has(outline.key))
				.map((outline) => outline.key),
		];
		return renderingOrderRef.current.flatMap((key) => {
			const outline = currentOutlinesByKey.get(key);
			return outline === undefined ? [] : [outline];
		});
	}, [freezeOrder, orderInputs, outlines]);
	const outlinesByKey = useMemo(
		() => new Map(outlines.map((outline) => [outline.key, outline])),
		[outlines],
	);

	useEffect(() => {
		if (
			!clearStaleCanvasHover ||
			hover?.source !== 'canvas' ||
			(targetsByKey.has(hover.key) && outlinesByKey.has(hover.key))
		) {
			return;
		}

		hoverController.setHoveredSequence((current) =>
			current?.source === 'canvas' && current.key === hover.key
				? null
				: current,
		);
	}, [
		clearStaleCanvasHover,
		hover,
		hoverController,
		outlinesByKey,
		targetsByKey,
	]);

	return {
		outlinesForRendering,
		outlinesByKey,
		targetsByKey,
		hoveredNodePathKey,
	};
};

/** Picks, measures and orders the outlines of the layers that are active at the current frame. */
export const useCanvasOutlines = <
	Target extends CanvasOutlineLayoutTarget & {
		readonly crop: CanvasOutlineCrop;
	} = CanvasOutlineLayoutTarget & {readonly crop: CanvasOutlineCrop},
>({
	contentRoot,
	selectableOutlines,
	sequences,
	frame,
	selectedItems,
	hoverController,
	measureAll,
	freezeOrder,
	clearStaleCanvasHover,
	runtimeValueLayers,
	getTargets,
}: {
	/** Outlines are measured in the CSS pixels of this element. */
	readonly contentRoot: HTMLElement;
	readonly selectableOutlines: readonly CanvasSelectableOutline[];
	/** Every sequence with its parent, for the stacking order. */
	readonly sequences: readonly CanvasOutlineSequenceParent[];
	readonly frame: number;
	readonly selectedItems: readonly EditorSelectionItem[];
	readonly hoverController: EditorHoverController;
	/** Measure every layer at the frame, not only selected and hovered ones. */
	readonly measureAll: boolean;
	/** Keep the stacking order, for example while a layer is dragged. */
	readonly freezeOrder: boolean;
	/** Clear a hover with the source `'canvas'` once its layer has no outline here. Only for the application that sets canvas hovers. */
	readonly clearStaleCanvasHover: boolean;
	/** Which active layers' runtime values are read for the targets. */
	readonly runtimeValueLayers: 'active' | 'selected';
	/** Adds the crop to each layer, and any field that the application needs. */
	readonly getTargets: (
		options: CanvasOutlineTargetsOptions,
	) => readonly Target[];
}): CanvasOutlines<Target> => {
	const hover = useEditorHover(hoverController);
	const hoveredTimelineNodePathKey =
		hover?.source === 'timeline' ? hover.nodePathKey : null;
	const selectedSequenceKeys = useMemo(
		() => getEditorSelectedSequenceKeys(selectedItems),
		[selectedItems],
	);
	const sequenceKeysContainingSelection = useMemo(
		() => getEditorSequenceKeysContainingSelection(selectedItems),
		[selectedItems],
	);
	const activeOutlineCandidates = useMemo(
		() =>
			getCanvasActiveOutlineTargets({
				targets: selectableOutlines,
				selectedSequenceKeys,
				sequenceKeysContainingSelection,
				hoveredNodePathKey: hoveredTimelineNodePathKey,
				measureAll,
			}),
		[
			hoveredTimelineNodePathKey,
			measureAll,
			selectableOutlines,
			selectedSequenceKeys,
			sequenceKeysContainingSelection,
		],
	);
	const selectableOutlinesForLayout = useMemo(
		() =>
			// A selected instance outside the current frame must not activate its
			// visible siblings. Recheck only the cached active sources after visibility.
			getCanvasActiveOutlineTargets({
				targets: getCanvasVisibleOutlineTargets({
					targets: activeOutlineCandidates,
					timelinePosition: frame,
				}),
				selectedSequenceKeys,
				sequenceKeysContainingSelection,
				hoveredNodePathKey: hoveredTimelineNodePathKey,
				measureAll,
			}),
		[
			activeOutlineCandidates,
			frame,
			hoveredTimelineNodePathKey,
			measureAll,
			selectedSequenceKeys,
			sequenceKeysContainingSelection,
		],
	);
	const outlineRuntimeControls = useMemo(() => {
		// Keep subscriptions stable while the playhead moves in and out of a layer.
		return activeOutlineCandidates.flatMap(({key, sequence}) => {
			if (
				runtimeValueLayers === 'selected' &&
				!selectedSequenceKeys.has(key) &&
				!sequenceKeysContainingSelection.has(key)
			) {
				return [];
			}

			return sequence.controls ? [sequence.controls] : [];
		});
	}, [
		activeOutlineCandidates,
		runtimeValueLayers,
		selectedSequenceKeys,
		sequenceKeysContainingSelection,
	]);
	const outlineRuntimeSnapshots = useEditorRuntimeValueSnapshots(
		outlineRuntimeControls,
	);
	const outlineRuntimeValuesByStore = useMemo(
		() =>
			new Map(
				outlineRuntimeControls.map((controls, index) => [
					controls.runtimeValues,
					outlineRuntimeSnapshots[index],
				]),
			),
		[outlineRuntimeControls, outlineRuntimeSnapshots],
	);

	const targets = useMemo(
		() =>
			getTargets({
				targets: getCanvasOutlineLayoutTargets({
					selectableOutlines: selectableOutlinesForLayout,
					selectedSequenceKeys,
					sequenceKeysContainingSelection,
					targetKey: null,
				}),
				runtimeValuesByStore: outlineRuntimeValuesByStore,
				frame,
			}),
		[
			frame,
			getTargets,
			outlineRuntimeValuesByStore,
			selectableOutlinesForLayout,
			selectedSequenceKeys,
			sequenceKeysContainingSelection,
		],
	);

	const {
		outlinesForRendering,
		outlinesByKey,
		targetsByKey,
		hoveredNodePathKey,
	} = useMeasuredCanvasOutlines({
		contentRoot,
		targets,
		sequences,
		hoverController,
		freezeOrder,
		clearStaleCanvasHover,
	});

	return {
		outlines: outlinesForRendering,
		outlinesByKey,
		targets,
		targetsByKey,
		hoveredNodePathKey,
	};
};
