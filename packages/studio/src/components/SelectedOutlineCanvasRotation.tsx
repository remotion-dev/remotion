import {EditorInternals, getCanvasLayerRotationPivot} from '@remotion/sdk';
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
import type {SelectedOutline} from './selected-outline-geometry';
import {getRotationCursor} from './selected-outline-measurement';
import {
	getSelectedOutlineRotationActionLabel,
	saveSelectedOutlineMove,
} from './selected-outline-move';
import type {
	GetSelectedOutlineRotation,
	SelectedOutlineLayoutTarget,
	SelectedOutlineTarget,
} from './selected-outline-types';
import {svgPointToClientPoint} from './svg-point-to-client-point';
import {commitPendingInspectorFields} from './Timeline/focus-inspector-field';

const {startCanvasLayerRotationSurfaceDrag} = EditorInternals;
const canvas2DRotationCursor = getRotationCursor(0);

export const SelectedOutlineCanvasRotation: React.FC<{
	readonly getLatestTargetByKey: (
		key: string,
	) => SelectedOutlineTarget | undefined;
	readonly getOutlineRotation: GetSelectedOutlineRotation;
	readonly layoutTarget: SelectedOutlineLayoutTarget;
	readonly onDraggingChange: (dragging: boolean) => void;
	readonly outline: SelectedOutline;
	readonly transform3DMode: boolean;
}> = ({
	getLatestTargetByKey,
	getOutlineRotation,
	layoutTarget,
	onDraggingChange,
	outline,
	transform3DMode,
}) => {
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

			const pivot = svgPointToClientPoint(
				getCanvasLayerRotationPivot({
					points: outline.uncroppedPoints ?? outline.points,
					dimensions: outline.dimensions,
					transformOrigin: rotationDrag.transformOrigin,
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
			const outlineRotation = getOutlineRotation([layoutTarget.key]);
			if (
				outlineRotation === null ||
				outlineRotation.rotation.layers.length === 0
			) {
				svg.style.cursor = previousSvgCursor;
				preview.cancel();
				return;
			}

			let onSessionEnd: (() => void) | null = null;
			// The polygon gates pointer-down, while the stable overlay keeps the
			// session alive after the pointer leaves the selected item.
			const cancelDrag = startCanvasLayerRotationSurfaceDrag({
				event,
				captureTarget: svg,
				pivot,
				rotation: outlineRotation.rotation,
				snapping: editorSnapping,
				optimisticValues: {
					set: ({nodePathInfo, key, value}) =>
						preview.setDragOverrides(
							nodePathInfo.sequenceSubscriptionKey,
							key,
							value,
						),
					// The preview ends in saveSelectedOutlineMove().
					clear: () => undefined,
				},
				onDragStart: () => {
					forceSpecificCursor(dragCursor);
					onDraggingChange(true);
				},
				onDragEnd: ({changes, dragged}) => {
					onSessionEnd?.();
					svg.style.cursor = previousSvgCursor;
					if (dragged) {
						stopForcingSpecificCursor();
						onDraggingChange(false);
					}

					saveSelectedOutlineMove({
						changes,
						clientId: outlineRotation.clientId,
						preview,
						actionLabel: getSelectedOutlineRotationActionLabel(changes.length),
					});
				},
			});
			startEscapeCancelableSession((onEnd) => {
				onSessionEnd = onEnd;
				return cancelDrag;
			});
		},
		[
			editorSnapping,
			getLatestTargetByKey,
			getOutlineRotation,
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
