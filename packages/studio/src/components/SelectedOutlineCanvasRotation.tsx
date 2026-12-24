import {EditorInternals} from '@remotion/sdk';
import React, {useContext} from 'react';
import {Internals} from 'remotion';
import {TRANSPARENT} from '../helpers/colors';
import {startEscapeCancelableSession} from '../helpers/escape-cancelable-pointer-session';
import {isMac} from '../helpers/is-mac';
import {EditorSnappingContext} from '../state/editor-snapping';
import {createCanvasDragPreview} from './canvas-drag-preview';
import {canvasRotationCursor} from './canvas-rotation-cursor';
import {
	forceSpecificCursor,
	stopForcingSpecificCursor,
} from './ForceSpecificCursor';
import {showNotification} from './Notifications/NotificationCenter';
import type {
	SelectedOutlineKeyframedDragChange,
	SelectedOutlineStaticDragChange,
} from './selected-outline-drag';
import type {SelectedOutline} from './selected-outline-geometry';
import {
	getRotationCursor,
	getSelectedOutlineRotationPivot,
} from './selected-outline-measurement';
import {getSelectedOutlineRotationActionLabel} from './selected-outline-move';
import type {
	SelectedOutlineLayoutTarget,
	SelectedOutlineTarget,
} from './selected-outline-types';
import {svgPointToClientPoint} from './svg-point-to-client-point';
import {commitPendingInspectorFields} from './Timeline/focus-inspector-field';
import {getCurrentFrame} from './Timeline/imperative-state';
import {saveSequencePropsWithResult} from './Timeline/save-sequence-prop';

const {startSelectedOutlineRotationSurfaceDrag} = EditorInternals;
const canvas2DRotationCursor = getRotationCursor(0);

export const SelectedOutlineCanvasRotation: React.FC<{
	readonly getLatestTargetByKey: (
		key: string,
	) => SelectedOutlineTarget | undefined;
	readonly layoutTarget: SelectedOutlineLayoutTarget;
	readonly onDraggingChange: (dragging: boolean) => void;
	readonly outline: SelectedOutline;
	readonly transform3DMode: boolean;
}> = ({
	getLatestTargetByKey,
	layoutTarget,
	onDraggingChange,
	outline,
	transform3DMode,
}) => {
	const dragOverridesRef = useContext(
		Internals.VisualModeDragOverridesRefContext,
	);
	const {setPropStatuses, updateDragOverrides} = useContext(
		Internals.VisualModeSettersContext,
	);
	const propStatusesRef = useContext(
		Internals.VisualModePropStatusesRefContext,
	);
	const {editorSnapping} = useContext(EditorSnappingContext);
	const [commandKeyPressed, setCommandKeyPressed] = React.useState(false);
	const cursor = transform3DMode
		? canvasRotationCursor
		: canvas2DRotationCursor;

	React.useEffect(() => {
		const commandKey = isMac ? 'Meta' : 'Control';
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key === commandKey) {
				setCommandKeyPressed(true);
			}
		};

		const onKeyUp = (event: KeyboardEvent) => {
			if (event.key === commandKey) {
				setCommandKeyPressed(false);
			}
		};

		const onBlur = () => {
			setCommandKeyPressed(false);
		};

		window.addEventListener('keydown', onKeyDown);
		window.addEventListener('keyup', onKeyUp);
		window.addEventListener('blur', onBlur);

		return () => {
			window.removeEventListener('keydown', onKeyDown);
			window.removeEventListener('keyup', onKeyUp);
			window.removeEventListener('blur', onBlur);
		};
	}, []);

	const onPointerDown = React.useCallback(
		(event: React.PointerEvent<SVGPathElement>) => {
			if (event.button !== 0) {
				return;
			}

			const target = getLatestTargetByKey(layoutTarget.key);
			const rotationDrag = target?.rotationDrag ?? null;
			if (rotationDrag === null || !target?.selectedForRotation) {
				return;
			}

			event.preventDefault();
			event.stopPropagation();
			if (commitPendingInspectorFields()) {
				return;
			}

			const svg = event.currentTarget.ownerSVGElement;
			if (svg === null) {
				return;
			}

			const previousSvgCursor = svg.style.cursor;
			const dragCursor = rotationDrag.transform3DMode
				? canvasRotationCursor
				: canvas2DRotationCursor;
			svg.style.cursor = dragCursor;

			const center = svgPointToClientPoint(
				getSelectedOutlineRotationPivot({
					dimensions: outline.dimensions,
					points: outline.uncroppedPoints ?? outline.points,
					transformOriginValue: rotationDrag.transformOriginValue,
				}),
				svg.getBoundingClientRect(),
			);
			const preview = createCanvasDragPreview({
				updateDragOverrides,
				setPropStatuses,
				setPropStatusesBatch: null,
				getPropStatuses: (nodePath) =>
					propStatusesRef.current[
						Internals.makeSequencePropsSubscriptionKey(nodePath)
					],
			});
			let onSessionEnd: (() => void) | null = null;

			const finishDrag = ({
				commit,
				dragStarted,
				changes,
			}: {
				readonly commit: boolean;
				readonly dragStarted: boolean;
				readonly changes: (
					| SelectedOutlineStaticDragChange
					| SelectedOutlineKeyframedDragChange
				)[];
			}) => {
				onSessionEnd?.();
				svg.style.cursor = previousSvgCursor;
				if (dragStarted) {
					stopForcingSpecificCursor();
					onDraggingChange(false);
				}

				if (!commit || changes.length === 0) {
					preview.cancel();
					return;
				}

				const changesToSave: (
					| SelectedOutlineStaticDragChange
					| SelectedOutlineKeyframedDragChange
				)[] = [];
				for (const change of changes) {
					const nodePath = preview.getNodePath(change.nodePath);
					if (nodePath === null) {
						preview.cancel();
						return;
					}

					changesToSave.push({...change, nodePath});
				}

				const staticChanges = changesToSave.filter(
					(change): change is SelectedOutlineStaticDragChange =>
						change.type === 'static',
				);
				const keyframedChanges = changesToSave.filter(
					(change): change is SelectedOutlineKeyframedDragChange =>
						change.type === 'keyframed',
				);

				saveSequencePropsWithResult({
					changes: staticChanges,
					effectChanges: null,
					addedKeyframes: keyframedChanges,
					movedKeyframes: null,
					setPropStatuses: preview.setPropStatuses,
					clientId: rotationDrag.clientId,
					actionLabel: getSelectedOutlineRotationActionLabel(changes.length),
				})
					.then((response) => {
						if (response && !response.canUpdate) {
							throw new Error(
								'The layer could not be updated. Try the edit again.',
							);
						}

						preview.acknowledge(response);
					})
					.catch((error) => {
						preview.fail();
						showNotification(
							`Could not save sequence props: ${
								error instanceof Error ? error.message : String(error)
							}`,
							4000,
						);
					});
			};

			// The polygon gates pointer-down, while the stable overlay keeps the
			// session alive after the pointer leaves the selected item.
			const cancelDrag = startSelectedOutlineRotationSurfaceDrag({
				event,
				captureTarget: svg,
				center,
				dragTargets: [rotationDrag],
				getDragOverrides: dragOverridesRef.current.getDragOverrides,
				timelinePosition: getCurrentFrame(),
				transform3DMode: rotationDrag.transform3DMode,
				snapping: editorSnapping,
				setDragOverrides: preview.setDragOverrides,
				onDragStart: () => {
					forceSpecificCursor(dragCursor);
					onDraggingChange(true);
				},
				onDragEnd: finishDrag,
			});
			startEscapeCancelableSession((onEnd) => {
				onSessionEnd = onEnd;
				return cancelDrag;
			});
		},
		[
			editorSnapping,
			dragOverridesRef,
			getLatestTargetByKey,
			layoutTarget.key,
			onDraggingChange,
			outline.dimensions,
			outline.points,
			outline.uncroppedPoints,
			updateDragOverrides,
			propStatusesRef,
			setPropStatuses,
		],
	);
	return (
		<polygon
			points={outline.points.map((point) => `${point.x},${point.y}`).join(' ')}
			fill={TRANSPARENT}
			pointerEvents={commandKeyPressed ? 'none' : 'all'}
			cursor={commandKeyPressed ? 'default' : cursor}
			onPointerDown={onPointerDown}
			data-remotion-studio-canvas-rotation
		/>
	);
};
