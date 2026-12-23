import {useEffect, useLayoutEffect, useMemo, useRef} from 'react';
import {Internals, type RuntimeValueStore} from 'remotion';
import type {SequenceNodePathInfo} from './get-timeline-sequence-sort-key';
import type {EditorHoverController} from './hover';
import {useEditorHover} from './hover';
import type {CanvasOutlineTarget} from './outline-geometry';
import type {
	CanvasOutlineOrderTarget,
	CanvasOutlineSequenceParent,
} from './outline-order';
import {orderCanvasOutlinesForRendering} from './outline-order';
import {
	getCanvasActiveOutlineTargets,
	getCanvasVisibleOutlineTargets,
	type CanvasSelectableOutline,
} from './outline-targets';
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

/** Measure and order a host's outline targets without subscribing to playback. */
export const useCanvasOutlines = <Target extends CanvasOutlineRenderTarget>({
	contentRoot,
	targets,
	sequences,
	hoverController,
	freezeOrder,
}: {
	readonly contentRoot: HTMLElement;
	readonly targets: readonly Target[];
	readonly sequences: readonly CanvasOutlineSequenceParent[];
	readonly hoverController: EditorHoverController;
	readonly freezeOrder: boolean;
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
	}, [hover, hoverController, outlinesByKey, targetsByKey]);

	return {
		outlines,
		outlinesForRendering,
		outlinesByKey,
		targetsByKey,
		hoveredNodePathKey,
	};
};

/** Picks, measures and orders the outlines of the layers that are active at the current frame. */
export const useActiveCanvasOutlines = <
	Target extends CanvasOutlineRenderTarget,
>({
	contentRoot,
	selectableOutlines,
	sequences,
	selectedSequenceKeys,
	sequenceKeysContainingSelection,
	hoveredTimelineNodePathKey,
	measureAll,
	runtimeValueLayers,
	getTargets,
	hoverController,
	freezeOrder,
}: {
	readonly contentRoot: HTMLElement;
	readonly selectableOutlines: readonly CanvasSelectableOutline[];
	readonly sequences: readonly CanvasOutlineSequenceParent[];
	readonly selectedSequenceKeys: ReadonlySet<string>;
	readonly sequenceKeysContainingSelection: ReadonlySet<string>;
	readonly hoveredTimelineNodePathKey: string | null;
	readonly measureAll: boolean;
	/** Which active layers' runtime values are read for the targets. */
	readonly runtimeValueLayers: 'active' | 'selected';
	readonly getTargets: (options: {
		readonly selectableOutlines: readonly CanvasSelectableOutline[];
		readonly runtimeValuesByStore: ReadonlyMap<
			RuntimeValueStore,
			Readonly<Record<string, unknown>>
		>;
		readonly timelinePosition: number;
	}) => readonly Target[];
	readonly hoverController: EditorHoverController;
	readonly freezeOrder: boolean;
}) => {
	const timelinePosition = Internals.Timeline.useTimelinePosition();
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
					timelinePosition,
				}),
				selectedSequenceKeys,
				sequenceKeysContainingSelection,
				hoveredNodePathKey: hoveredTimelineNodePathKey,
				measureAll,
			}),
		[
			activeOutlineCandidates,
			hoveredTimelineNodePathKey,
			measureAll,
			selectedSequenceKeys,
			sequenceKeysContainingSelection,
			timelinePosition,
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
				selectableOutlines: selectableOutlinesForLayout,
				runtimeValuesByStore: outlineRuntimeValuesByStore,
				timelinePosition,
			}),
		[
			getTargets,
			outlineRuntimeValuesByStore,
			selectableOutlinesForLayout,
			timelinePosition,
		],
	);

	const outlines = useCanvasOutlines({
		contentRoot,
		targets,
		sequences,
		hoverController,
		freezeOrder,
	});

	return {targets, ...outlines};
};
