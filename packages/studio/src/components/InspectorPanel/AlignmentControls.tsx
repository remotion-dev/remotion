import {getCanvasLayerMove, getCanvasLayerMoveChanges} from '@remotion/sdk';
import React, {useCallback, useContext, useMemo} from 'react';
import {Internals, type CanUpdateSequencePropStatus} from 'remotion';
import {StudioServerConnectionCtx} from '../../helpers/client-id';
import type {EditorLayer} from '../../helpers/get-timeline-sequence-sort-key';
import {isStudioInteractivityEnabled} from '../../helpers/interactivity-enabled';
import {AlignBottomIcon} from '../../icons/align-bottom';
import {AlignCenterHorizontalIcon} from '../../icons/align-center-horizontal';
import {AlignCenterVerticalIcon} from '../../icons/align-center-vertical';
import {AlignLeftIcon} from '../../icons/align-left';
import {AlignRightIcon} from '../../icons/align-right';
import {AlignTopIcon} from '../../icons/align-top';
import {ActionTooltip} from '../ActionTooltip';
import {createCanvasDragPreview} from '../canvas-drag-preview';
import {InlineAction} from '../InlineAction';
import {showNotification} from '../Notifications/NotificationCenter';
import {saveSelectedOutlineMove} from '../selected-outline-move';
import {translateFieldKey} from '../selected-outline-types';
import {
	getCurrentDimensions,
	getCurrentFrame,
} from '../Timeline/imperative-state';
import {
	computeAlignmentDelta,
	type AlignmentDirection,
} from './alignment-controls';

const isPropStatusDraggable = (
	propStatus: CanUpdateSequencePropStatus | undefined,
) => {
	return (
		!propStatus ||
		propStatus.status === 'static' ||
		(propStatus.status === 'keyframed' &&
			propStatus.interpolationFunction === 'interpolate')
	);
};

const container: React.CSSProperties = {
	display: 'flex',
	flexDirection: 'row',
	gap: 4,
	alignItems: 'center',
};

const iconStyle: React.CSSProperties = {
	width: 16,
	height: 16,
};

const verticalSpacer: React.CSSProperties = {
	width: 1,
	height: 16,
	margin: '0 8px',
};

const AlignmentButton: React.FC<{
	readonly onClick: () => void;
	readonly 'aria-label': string;
	readonly Icon: React.FC<React.SVGProps<SVGSVGElement>>;
	readonly disabled: boolean;
}> = ({onClick, 'aria-label': ariaLabel, Icon, disabled}) => {
	return (
		<ActionTooltip label={ariaLabel} shortcut={null} delay={800} dismissOnClick>
			<InlineAction
				variant={null}
				aria-label={ariaLabel}
				onClick={onClick}
				renderAction={(color) => <Icon style={iconStyle} color={color} />}
				disabled={disabled}
			/>
		</ActionTooltip>
	);
};

const AlignmentControlsUnmemoized: React.FC<{
	readonly track: EditorLayer;
}> = ({track}) => {
	const {previewServerState} = useContext(StudioServerConnectionCtx);
	const {propStatuses} = useContext(Internals.VisualModePropStatusesContext);
	const propStatusesRef = useContext(
		Internals.VisualModePropStatusesRefContext,
	);
	const dragOverridesRef = useContext(
		Internals.VisualModeDragOverridesRefContext,
	);
	const {setPropStatuses, updateDragOverrides} = useContext(
		Internals.VisualModeSettersContext,
	);
	const {canvasContent, compositions} = useContext(
		Internals.CompositionManager,
	);
	const currentCompositionMetadata = useMemo(() => {
		if (canvasContent?.type !== 'composition') return null;
		return (
			compositions.find((c) => c.id === canvasContent.compositionId) ?? null
		);
	}, [canvasContent, compositions]);

	const handleAlign = useCallback(
		(direction: AlignmentDirection) => {
			if (
				!isStudioInteractivityEnabled() ||
				previewServerState.type !== 'connected' ||
				!track.nodePathInfo ||
				!track.sequence.controls
			) {
				showNotification('Alignment is unavailable for this sequence.', 1000);
				return;
			}

			const move = getCanvasLayerMove({
				layers: [track],
				frame: getCurrentFrame(),
				getSequencePropStatuses: ({sequenceSubscriptionKey}) =>
					Internals.getPropStatusesCtx(
						propStatusesRef.current,
						sequenceSubscriptionKey,
					) ?? null,
				getOptimisticValues: ({sequenceSubscriptionKey}) =>
					dragOverridesRef.current.getDragOverrides(sequenceSubscriptionKey),
			});
			if (move.layers.length === 0) {
				showNotification(
					move.reasons[0] === 'not-in-pixels'
						? 'Could not resolve the offset of this sequence in pixels.'
						: 'This sequence does not support alignment at the current frame.',
					1000,
				);
				return;
			}

			const ref = track.sequence.refForOutline?.current;
			if (!ref) {
				showNotification(
					'This sequence is not available in the preview for alignment.',
					1000,
				);
				return;
			}

			let elementRect: DOMRect;
			try {
				elementRect = ref.getBoundingClientRect();
			} catch {
				showNotification(
					'Could not measure this sequence for alignment.',
					1000,
				);
				return;
			}

			const {width, height} = getCurrentDimensions();
			if (!width || !height) {
				showNotification(
					'Composition dimensions are unavailable for alignment.',
					1000,
				);
				return;
			}

			const compositionRect = Internals.portalNode().getBoundingClientRect();
			if (compositionRect.width === 0 || compositionRect.height === 0) {
				showNotification(
					'The composition preview is not ready for alignment.',
					1000,
				);
				return;
			}

			const {changes, optimisticValues} = getCanvasLayerMoveChanges({
				move,
				...computeAlignmentDelta({
					direction,
					elementRect,
					compositionRect,
					scaleX: compositionRect.width / width,
					scaleY: compositionRect.height / height,
					start: move.layers[0],
				}),
			});
			if (changes.length === 0) {
				return;
			}

			const actionLabels = {
				left: 'Align left',
				'center-h': 'Align center horizontally',
				right: 'Align right',
				top: 'Align top',
				'center-v': 'Align center vertically',
				bottom: 'Align bottom',
			};

			const preview = createCanvasDragPreview({
				updateDragOverrides,
				setPropStatuses,
				setPropStatusesBatch: null,
				getPropStatuses: (path) =>
					propStatusesRef.current[
						Internals.makeSequencePropsSubscriptionKey(path)
					],
			});
			for (const {nodePathInfo, key, value} of optimisticValues) {
				preview.setDragOverrides(
					nodePathInfo.sequenceSubscriptionKey,
					key,
					value,
				);
			}

			saveSelectedOutlineMove({
				changes,
				preview,
				clientId: previewServerState.clientId,
				actionLabel: actionLabels[direction],
			});
		},
		[
			previewServerState,
			track,
			propStatusesRef,
			dragOverridesRef,
			updateDragOverrides,
			setPropStatuses,
		],
	);

	if (
		!isStudioInteractivityEnabled() ||
		previewServerState.type !== 'connected' ||
		!track.nodePathInfo ||
		!track.sequence.controls ||
		!currentCompositionMetadata
	) {
		return null;
	}

	const {schema} = track.sequence.controls;
	// Enum variants may change eligibility with the frame. Keep the action
	// available in that case and resolve the active schema when clicked.
	const hasSchemaVariants = Object.values(schema).some(
		(field) => field.type === 'enum',
	);
	if (!hasSchemaVariants && schema[translateFieldKey]?.type !== 'translate') {
		return null;
	}

	const renderNodePropStatuses = Internals.getPropStatusesCtx(
		propStatuses,
		track.nodePathInfo.sequenceSubscriptionKey,
	);
	const alignmentDisabled =
		!hasSchemaVariants &&
		!isPropStatusDraggable(renderNodePropStatuses?.[translateFieldKey]);

	return (
		<div style={container}>
			<AlignmentButton
				aria-label="Align left"
				onClick={() => handleAlign('left')}
				Icon={AlignLeftIcon}
				disabled={alignmentDisabled}
			/>
			<AlignmentButton
				aria-label="Align center horizontally"
				onClick={() => handleAlign('center-h')}
				Icon={AlignCenterHorizontalIcon}
				disabled={alignmentDisabled}
			/>
			<AlignmentButton
				aria-label="Align right"
				onClick={() => handleAlign('right')}
				Icon={AlignRightIcon}
				disabled={alignmentDisabled}
			/>
			<div style={verticalSpacer} />
			<AlignmentButton
				aria-label="Align top"
				onClick={() => handleAlign('top')}
				Icon={AlignTopIcon}
				disabled={alignmentDisabled}
			/>
			<AlignmentButton
				aria-label="Align center vertically"
				onClick={() => handleAlign('center-v')}
				Icon={AlignCenterVerticalIcon}
				disabled={alignmentDisabled}
			/>
			<AlignmentButton
				aria-label="Align bottom"
				onClick={() => handleAlign('bottom')}
				Icon={AlignBottomIcon}
				disabled={alignmentDisabled}
			/>
		</div>
	);
};

export const AlignmentControls = React.memo(AlignmentControlsUnmemoized);
