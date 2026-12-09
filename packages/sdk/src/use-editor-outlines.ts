import {useEffect, useLayoutEffect, useMemo, useRef} from 'react';
import type {SequenceNodePathInfo} from './get-timeline-sequence-sort-key';
import type {EditorHoverController} from './hover';
import {useEditorHover} from './hover';
import type {EditorOutlineTarget} from './outline-geometry';
import type {
	EditorOutlineOrderTarget,
	EditorOutlineSequenceParent,
} from './outline-order';
import {orderEditorOutlinesForRendering} from './outline-order';
import {timelineSequenceNodePathToKey} from './timeline-sequence-node-path-to-key';
import {useEditorOutlineMeasurements} from './use-editor-outline-measurements';

export type EditorOutlineRenderTarget = Omit<
	EditorOutlineTarget,
	'includeOutsideContainer'
> &
	EditorOutlineOrderTarget & {
		readonly nodePathInfo: SequenceNodePathInfo;
		readonly showSelectedOutline: boolean;
	};

/** Measure and order a host's outline targets without subscribing to playback. */
export const useEditorOutlines = <Target extends EditorOutlineRenderTarget>({
	contentRoot,
	targets,
	sequences,
	hoverController,
	freezeOrder,
}: {
	readonly contentRoot: HTMLElement;
	readonly targets: readonly Target[];
	readonly sequences: readonly EditorOutlineSequenceParent[];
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
	const outlines = useEditorOutlineMeasurements({
		contentRoot,
		targets: measurementTargets,
	});
	const targetsByKey = useMemo(
		() => new Map(targets.map((target) => [target.key, target])),
		[targets],
	);
	const previousOrderInputsRef = useRef<{
		readonly sequences: readonly EditorOutlineSequenceParent[];
		readonly targets: readonly (EditorOutlineOrderTarget & {
			readonly key: string;
		})[];
		readonly targetsByKey: ReadonlyMap<string, EditorOutlineOrderTarget>;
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
			const ordered = orderEditorOutlinesForRendering({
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
