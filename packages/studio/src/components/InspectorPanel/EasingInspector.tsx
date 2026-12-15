import {getEditorKeyframes} from '@remotion/sdk';
import React, {useCallback, useContext, useMemo} from 'react';
import type {DragOverrideValue} from 'remotion';
import {Internals, useVideoConfig} from 'remotion';
import {StudioServerConnectionCtx} from '../../helpers/client-id';
import {
	projectEffectSequence,
	projectEffectPropStatuses,
} from '../../helpers/optimistic-effect-projection';
import {
	getEffectFieldsToShow,
	getFieldsToShow,
} from '../../helpers/timeline-layout';
import {getTimelineSelectionRevision} from '../../helpers/timeline-selection-revision';
import {useRuntimeValues} from '../../helpers/use-runtime-values';
import {Plus} from '../../icons/plus';
import {renderFrame} from '../../state/render-frame';
import {showNotification} from '../Notifications/NotificationCenter';
import {callAddKeyframes} from '../Timeline/call-add-keyframe';
import {EasingEditor} from '../Timeline/EasingEditorModal';
import {
	getKeyframeSourceFrame,
	getKeyframeLocalFrame,
	getKeyframeDisplayOffset,
} from '../Timeline/get-timeline-keyframes';
import {getKeyframeRanges} from '../Timeline/sequence-keyframe-timing';
import {
	getTimelineSelectionFromNodePathInfo,
	getTimelineSelectionKey,
	useTimelineSelection,
} from '../Timeline/TimelineSelection';
import {
	getSelectedEasingUpdate,
	type EasingSelection,
} from '../Timeline/update-selected-easing';
import {
	InspectorQuickActionsSection,
	InspectorBackAction,
	InspectorQuickAction,
	InspectorMessage,
} from './common';
import {getEasingSelectionFromCurrentKeyframes} from './easing-inspector-selection';
import {KeyframeEasingNavigator} from './KeyframeEasingNavigator';
import {KeyframeSettings} from './KeyframeSettings';
import {SelectedInspectorBody} from './SelectedInspectorBody';
import {SequenceInspectorSections} from './SequenceInspectorHeader';
import {useTrackForSelection} from './use-track-for-selection';

type EasingInspectorDetails = {
	readonly defaultValue: unknown;
	readonly dragOverrideValue: DragOverrideValue | undefined;
	readonly fieldLabel: string;
};

const addKeyframeIcon: React.CSSProperties = {
	display: 'block',
	height: 18,
	width: 18,
};

export const EasingInspector: React.FC<{
	readonly selection: EasingSelection;
}> = ({selection}) => {
	const sourceTrack = useTrackForSelection(selection);
	const nodePath = sourceTrack?.nodePathInfo?.sequenceSubscriptionKey ?? null;
	const optimisticEffects = Internals.useOptimisticEffects(nodePath);
	const track = useMemo(
		() =>
			sourceTrack === null || nodePath === null
				? sourceTrack
				: {
						...sourceTrack,
						sequence: projectEffectSequence(
							sourceTrack.sequence,
							nodePath,
							optimisticEffects?.items ?? null,
						),
					},
		[sourceTrack, nodePath, optimisticEffects],
	);
	const runtimeValues = useRuntimeValues(track?.sequence.controls ?? null);
	const videoConfig = useVideoConfig();
	const timelinePosition = Internals.Timeline.useTimelinePosition();
	const {propStatuses: sourcePropStatuses} = useContext(
		Internals.VisualModePropStatusesContext,
	);
	const propStatuses =
		nodePath === null
			? sourcePropStatuses
			: projectEffectPropStatuses(sourcePropStatuses, nodePath);
	const {getDragOverrides, getEffectDragOverrides} = useContext(
		Internals.VisualModeDragOverridesContext,
	);
	const setters = useContext(Internals.VisualModeSettersContext);
	const {getSnapshot} = useContext(
		Internals.VisualModePropStatusesSubscriptionContext,
	);
	const {previewServerState} = useContext(StudioServerConnectionCtx);
	const {selectItems} = useTimelineSelection();
	const parentSelection = useMemo(
		() => getTimelineSelectionFromNodePathInfo(selection.nodePathInfo),
		[selection.nodePathInfo],
	);

	const easingUpdate = useMemo(
		() =>
			getSelectedEasingUpdate({
				selection,
				tracks: track ? [track] : [],
				propStatuses,
			}),
		[propStatuses, selection, track],
	);
	const initialEasing = easingUpdate?.currentEasing ?? null;
	const easingDetails = useMemo<EasingInspectorDetails | null>(() => {
		if (easingUpdate === null || track === null) {
			return null;
		}

		if (easingUpdate.type === 'sequence') {
			const sequenceDragOverrideValue = (getDragOverrides(
				easingUpdate.nodePath,
			) ?? {})[easingUpdate.fieldKey];
			if (!track.sequence.controls) {
				return {
					defaultValue: undefined,
					dragOverrideValue: sequenceDragOverrideValue,
					fieldLabel: easingUpdate.fieldKey,
				};
			}

			const sequenceFields = getFieldsToShow({
				schema: track.sequence.controls.schema,
				currentRuntimeValueDotNotation: runtimeValues,
				getDragOverrides,
				propStatuses,
				nodePath: easingUpdate.nodePath,
			});
			const sequenceField =
				sequenceFields?.find(
					(candidate) => candidate.key === easingUpdate.fieldKey,
				) ?? null;

			return {
				defaultValue: sequenceField?.fieldSchema.default,
				dragOverrideValue: sequenceDragOverrideValue,
				fieldLabel:
					sequenceField?.description ??
					sequenceField?.key ??
					easingUpdate.fieldKey,
			};
		}

		const effectDragOverrideValue = getEffectDragOverrides(
			easingUpdate.nodePath,
			easingUpdate.effectIndex,
		)[easingUpdate.fieldKey];
		const effect = track.sequence.effects[easingUpdate.effectIndex];
		if (!effect) {
			return {
				defaultValue: undefined,
				dragOverrideValue: effectDragOverrideValue,
				fieldLabel: easingUpdate.fieldKey,
			};
		}

		const effectFields = getEffectFieldsToShow({
			effect,
			effectIndex: easingUpdate.effectIndex,
			nodePath: easingUpdate.nodePath,
			propStatuses,
			getEffectDragOverrides,
		});
		const effectField =
			effectFields.find(
				(candidate) => candidate.key === easingUpdate.fieldKey,
			) ?? null;

		return {
			defaultValue: effectField?.fieldSchema.default,
			dragOverrideValue: effectDragOverrideValue,
			fieldLabel:
				effectField?.description ?? effectField?.key ?? easingUpdate.fieldKey,
		};
	}, [
		easingUpdate,
		getDragOverrides,
		getEffectDragOverrides,
		propStatuses,
		runtimeValues,
		track,
	]);
	const fieldLabel = easingDetails?.fieldLabel ?? null;

	const currentEasingSelection = useMemo(() => {
		if (easingUpdate === null || track === null) {
			return null;
		}

		if (getKeyframeRanges(easingUpdate.propStatus)) return selection;
		return getEasingSelectionFromCurrentKeyframes({
			keyframeDisplayOffset: track.keyframeDisplayOffset,
			keyframePlaybackRate: track.keyframePlaybackRate,
			nodePathInfo: selection.nodePathInfo,
			propStatus: easingUpdate.propStatus,
			segmentIndex: easingUpdate.segmentIndex,
		});
	}, [easingUpdate, selection, track]);
	const easingKeyframeDisplayOffset =
		easingUpdate === null || track === null
			? 0
			: getKeyframeDisplayOffset({
					propStatus: easingUpdate.propStatus,
					keyframeDisplayOffset: track.keyframeDisplayOffset,
					keyframePlaybackRate: track.keyframePlaybackRate,
				});

	const state = useMemo(() => {
		if (initialEasing === null || currentEasingSelection === null) {
			return null;
		}

		return {
			initialEasing,
			selections: [currentEasingSelection],
		};
	}, [currentEasingSelection, initialEasing]);

	const onSelectParent = useCallback<
		React.MouseEventHandler<HTMLButtonElement>
	>(
		(event) => {
			event.stopPropagation();
			if (parentSelection === null) {
				return;
			}

			selectItems([parentSelection], {reveal: true});
		},
		[parentSelection, selectItems],
	);

	const canAddKeyframeAtPlayhead =
		currentEasingSelection !== null &&
		timelinePosition > currentEasingSelection.fromFrame &&
		timelinePosition < currentEasingSelection.toFrame;
	const addKeyframeTime = renderFrame(timelinePosition, videoConfig.fps);
	const addKeyframeDisabled = previewServerState.type !== 'connected';
	const onAddKeyframeAtPlayhead = useCallback<
		React.MouseEventHandler<HTMLButtonElement>
	>(
		(event) => {
			event.stopPropagation();
			if (
				!canAddKeyframeAtPlayhead ||
				easingUpdate === null ||
				easingDetails === null ||
				track === null ||
				previewServerState.type !== 'connected'
			) {
				return;
			}

			const sourceFrame = getKeyframeSourceFrame({
				displayFrame: timelinePosition,
				propStatus: easingUpdate.propStatus,
				keyframeDisplayOffset: easingKeyframeDisplayOffset,
				keyframePlaybackRate: track.keyframePlaybackRate,
			});
			if (!Number.isFinite(sourceFrame)) return;
			const value = Internals.getEffectiveVisualModeValue({
				propStatus: easingUpdate.propStatus,
				dragOverrideValue: easingDetails.dragOverrideValue,
				defaultValue: easingDetails.defaultValue,
				frame: getKeyframeLocalFrame(sourceFrame, easingUpdate.propStatus),
				shouldResortToDefaultValueIfUndefined: true,
			});
			const keyframeSelection = {
				type: 'keyframe' as const,
				nodePathInfo: selection.nodePathInfo,
				frame: timelinePosition,
			};

			const change = {
				fileName: easingUpdate.fileName,
				nodePath: easingUpdate.nodePath,
				fieldKey: easingUpdate.fieldKey,
				sourceFrame,
				value,
				schema: easingUpdate.schema,
			};
			const save = callAddKeyframes({
				sequenceKeyframes: easingUpdate.type === 'sequence' ? [change] : [],
				effectKeyframes:
					easingUpdate.type === 'effect'
						? [{...change, effectIndex: easingUpdate.effectIndex}]
						: [],
				setters,
				getSnapshot,
				clientId: previewServerState.clientId,
			});
			selectItems([keyframeSelection], {reveal: true});
			const revision = getTimelineSelectionRevision();
			save.catch((error) => {
				if (getTimelineSelectionRevision() === revision) {
					selectItems([selection]);
				}

				showNotification(
					`Could not add keyframe: ${error instanceof Error ? error.message : String(error)}`,
					4000,
				);
			});
		},
		[
			canAddKeyframeAtPlayhead,
			easingDetails,
			easingUpdate,
			previewServerState,
			selectItems,
			selection,
			setters,
			getSnapshot,
			timelinePosition,
			track,
			easingKeyframeDisplayOffset,
		],
	);

	const renderHeader = useCallback(
		() => (
			<>
				<InspectorBackAction
					disabled={parentSelection === null}
					onClick={onSelectParent}
					aria-label="Back to property"
				>
					{fieldLabel}
				</InspectorBackAction>
				{easingUpdate === null || track === null ? null : (
					<KeyframeEasingNavigator
						currentSelection={currentEasingSelection ?? selection}
						includeEasings
						keyframes={getEditorKeyframes({
							track,
							propStatus: easingUpdate.propStatus,
						})}
						nodePathInfo={selection.nodePathInfo}
					/>
				)}
			</>
		),
		[
			currentEasingSelection,
			easingUpdate,
			fieldLabel,
			onSelectParent,
			parentSelection,
			selection,
			track,
		],
	);

	if (
		state === null ||
		track === null ||
		currentEasingSelection === null ||
		easingUpdate === null
	) {
		return <InspectorMessage>Easing unavailable</InspectorMessage>;
	}

	return (
		<SelectedInspectorBody>
			<SequenceInspectorSections track={track} selection={null} />
			<EasingEditor
				key={getTimelineSelectionKey(currentEasingSelection)}
				state={state}
				easingUpdate={easingUpdate}
				renderHeader={renderHeader}
			/>
			<KeyframeSettings update={easingUpdate} />
			{canAddKeyframeAtPlayhead ? (
				<InspectorQuickActionsSection>
					<InspectorQuickAction
						disabled={addKeyframeDisabled}
						onClick={onAddKeyframeAtPlayhead}
						renderIcon={(color) => (
							<Plus color={color} style={addKeyframeIcon} />
						)}
					>
						{`Add keyframe at ${addKeyframeTime}`}
					</InspectorQuickAction>
				</InspectorQuickActionsSection>
			) : null}
		</SelectedInspectorBody>
	);
};
