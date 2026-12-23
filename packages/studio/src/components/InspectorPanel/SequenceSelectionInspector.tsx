import {getEditorSequenceSplit} from '@remotion/sdk';
import React, {useCallback, useContext, useMemo} from 'react';
import {Internals} from 'remotion';
import {getBrowserStudioOperations} from '../../helpers/browser-studio-operations';
import {StudioServerConnectionCtx} from '../../helpers/client-id';
import type {EditorLayer} from '../../helpers/get-timeline-sequence-sort-key';
import {isStudioInteractivityEnabled} from '../../helpers/interactivity-enabled';
import {
	getMediaDurationInFrames,
	useMediaMetadata,
} from '../../helpers/use-media-metadata';
import {AudioIcon} from '../../icons/audio';
import {BackgroundRemovalIcon} from '../../icons/background-removal';
import {DuplicateIcon} from '../../icons/duplicate';
import {SnowflakeIcon} from '../../icons/snowflake';
import {SplitIcon} from '../../icons/split';
import {TranscriptionIcon} from '../../icons/transcription';
import {TrashIcon} from '../../icons/trash';
import {SetSelectedModalContext} from '../../state/modals';
import {useConfirmationDialog} from '../ConfirmationDialog';
import {
	hasSequenceControls,
	InspectorSequenceSection,
} from '../InspectorSequenceSection';
import {inlineCodeSnippet} from '../Menu/styles';
import {showNotification} from '../Notifications/NotificationCenter';
import {getMediaFileName} from '../public-output-name';
import {splitVideoFromAudio} from '../split-video-from-audio-api';
import {
	duplicateSequencesFromSource,
	useIsDuplicatingSequence,
} from '../Timeline/duplicate-selected-timeline-item';
import {
	getCurrentDimensions,
	getCurrentFps,
} from '../Timeline/imperative-state';
import {useIsSplittingSequence} from '../Timeline/pending-sequence-splits';
import {
	canSplitTimelineSequences,
	sequenceSplitReasonTexts,
	splitTimelineSequenceFromSource,
} from '../Timeline/split-selected-timeline-item';
import type {TimelineSelection} from '../Timeline/TimelineSelection';
import {useDeleteTimelineItems} from '../Timeline/use-delete-timeline-items';
import {useResolvedStack} from '../Timeline/use-resolved-stack';
import {getSequenceFreezeFrameMenuItem} from '../Timeline/use-sequence-freeze-frame-menu-item';
import {AlignmentControls} from './AlignmentControls';
import {CollapsibleInspectorSection} from './CollapsibleInspectorSection';
import {
	InspectorMessage,
	InspectorQuickAction,
	InspectorQuickActionsSection,
	largeInspectorActionIconContainerStyle,
	largeInspectorActionIconStyle,
} from './common';
import {useConnectedCompositions} from './ConnectedCompositionsSection';
import type {SequenceSectionSelection} from './inspector-selection';
import {PrerenderedVideoActions} from './PrerenderedVideoActions';
import {SelectedInspectorBody} from './SelectedInspectorBody';
import {
	SequenceInspectorSections,
	useSequenceInspectorSourceLocation,
} from './SequenceInspectorHeader';
import {SequencePrecomposeAction} from './SequencePrecomposeAction';
import {SequencePrerenderAction} from './SequencePrerenderAction';
import {SequenceUnwrapAction} from './SequenceUnwrapAction';
import {SequenceWrapAction} from './SequenceWrapAction';
import {useTrackForSelection} from './use-track-for-selection';

const SplitSequenceQuickAction: React.FC<{
	readonly selection: Extract<TimelineSelection, {type: 'sequence'}>;
	readonly track: EditorLayer;
}> = ({selection, track}) => {
	const timelinePosition = Internals.Timeline.useTimelinePosition();
	const isSplitting = useIsSplittingSequence(selection.nodePathInfo);
	const {propStatuses} = useContext(Internals.VisualModePropStatusesContext);
	const sequencePropStatuses = useMemo(
		() =>
			Internals.getPropStatusesCtx(
				propStatuses,
				selection.nodePathInfo.sequenceSubscriptionKey,
			),
		[propStatuses, selection],
	);
	const split = useMemo(
		() =>
			getEditorSequenceSplit({
				track: {...track, nodePathInfo: selection.nodePathInfo},
				propStatuses: sequencePropStatuses ?? null,
				frame: timelinePosition,
			}),
		[selection, sequencePropStatuses, timelinePosition, track],
	);
	const canSplit =
		!isSplitting &&
		canSplitTimelineSequences() &&
		sequencePropStatuses !== undefined &&
		split.canSplit;
	const onSplit = useCallback(() => {
		if (!canSplit || !split.canSplit) {
			return;
		}

		splitTimelineSequenceFromSource({
			nodePathInfo: selection.nodePathInfo,
			expectedDuration: timelinePosition - track.sequence.from,
			splitFrame: split.sourceFrame,
		}).catch(() => undefined);
	}, [canSplit, selection, split, timelinePosition, track]);
	const disabledReason = isSplitting
		? 'Splitting…'
		: !canSplitTimelineSequences()
			? 'Studio source editing is unavailable'
			: sequencePropStatuses === undefined
				? 'Waiting for sequence prop status'
				: split.canSplit
					? undefined
					: sequenceSplitReasonTexts[split.reason];

	return (
		<InspectorQuickAction
			disabled={!canSplit}
			iconContainerStyle={largeInspectorActionIconContainerStyle}
			onClick={onSplit}
			aria-label={disabledReason}
			renderIcon={(color) => (
				<SplitIcon style={largeInspectorActionIconStyle} color={color} />
			)}
		>
			{isSplitting ? 'Splitting…' : 'Split'}
		</InspectorQuickAction>
	);
};

const SequenceSourceQuickActions: React.FC<{
	readonly selection: Extract<TimelineSelection, {type: 'sequence'}>;
	readonly track: EditorLayer;
	readonly validatedLocation: {
		readonly source: string;
		readonly line: number;
	};
}> = ({selection, track, validatedLocation}) => {
	const timelinePosition = Internals.Timeline.useTimelinePosition();
	const {previewServerState} = useContext(StudioServerConnectionCtx);
	const {setSelectedModal} = useContext(SetSelectedModalContext);
	const {propStatuses} = useContext(Internals.VisualModePropStatusesContext);
	const {setPropStatuses} = useContext(Internals.VisualModeSettersContext);
	const confirm = useConfirmationDialog();
	const deleteTimelineItems = useDeleteTimelineItems();
	const propStatusesForOverride = useMemo(
		() =>
			Internals.getPropStatusesCtx(
				propStatuses,
				selection.nodePathInfo.sequenceSubscriptionKey,
			),
		[propStatuses, selection.nodePathInfo.sequenceSubscriptionKey],
	);
	const freezeFrameMenuItem = getSequenceFreezeFrameMenuItem({
		clientId:
			previewServerState.type === 'connected' && isStudioInteractivityEnabled()
				? previewServerState.clientId
				: null,
		nodePath: selection.nodePathInfo.sequenceSubscriptionKey,
		propStatusesForOverride,
		sequence: track.sequence,
		sequenceFrameOffset: track.sequenceFrameOffset,
		setPropStatuses,
		timelinePosition,
		validatedSource: validatedLocation.source,
	});
	const sourceActionsDisabled =
		previewServerState.type !== 'connected' || !isStudioInteractivityEnabled();
	const isTransition = track.sequence.timelineTrack?.role === 'transition';
	const connectedCompositions = useConnectedCompositions({track});
	const isDuplicating = useIsDuplicatingSequence(selection.nodePathInfo);
	const duplicateDisabled =
		sourceActionsDisabled || isTransition || isDuplicating;
	const mediaSequence =
		track.sequence.type === 'video' || track.sequence.type === 'audio'
			? track.sequence
			: null;
	const mediaMetadata = useMediaMetadata(mediaSequence?.src ?? null);
	const {compositions, canvasContent} = useContext(
		Internals.CompositionManager,
	);
	const compositionId =
		canvasContent?.type === 'composition' ? canvasContent.compositionId : null;
	const composition = compositions.find((item) => item.id === compositionId);
	const compositionLocation = useResolvedStack(composition?.stack ?? null);
	const transcriptionDisabledReason = sourceActionsDisabled
		? 'Studio is read-only'
		: selection.nodePathInfo.numberOfSequencesWithThisNodePath > 1
			? 'Programmatically duplicated media cannot be transcribed from source'
			: undefined;
	const videoMattingDisabledReason = sourceActionsDisabled
		? 'Studio is read-only'
		: selection.nodePathInfo.numberOfSequencesWithThisNodePath > 1
			? 'Programmatically duplicated videos cannot have their background removed from source'
			: undefined;
	const onGenerateCaptions = useCallback(() => {
		if (transcriptionDisabledReason !== undefined || mediaSequence === null) {
			return;
		}

		const nodePath = selection.nodePathInfo.sequenceSubscriptionKey;
		const compositionFile =
			compositionLocation?.source ??
			(compositionId
				? getBrowserStudioOperations()?.getCompositionFile(compositionId)
				: null);
		const fps = getCurrentFps();
		setSelectedModal({
			type: 'transcribe',
			captionStyle: null,
			src: mediaSequence.src,
			displayName: getMediaFileName(
				mediaSequence.src,
				mediaSequence.displayName,
			),
			audioStreamIndex: null,
			requestInit: null,
			target: {
				fileName: nodePath.absolutePath,
				nodePath,
				durationInFrames: Number.isFinite(mediaSequence.duration)
					? mediaSequence.duration
					: null,
				composition:
					compositionFile &&
					mediaMetadata &&
					Number.isFinite(mediaMetadata.duration) &&
					mediaMetadata.duration > 0
						? {
								fileName: compositionFile,
								existingCompositionIds: compositions.map(({id}) => id),
								metadata: {
									...getCurrentDimensions(),
									fps,
									durationInFrames: getMediaDurationInFrames(
										mediaMetadata.duration,
										fps,
									),
								},
							}
						: null,
			},
		});
	}, [
		selection.nodePathInfo,
		setSelectedModal,
		mediaSequence,
		mediaMetadata,
		compositionLocation,
		compositionId,
		compositions,
		transcriptionDisabledReason,
	]);
	const onRemoveBackground = useCallback(() => {
		if (
			videoMattingDisabledReason !== undefined ||
			track.sequence.type !== 'video'
		) {
			return;
		}

		const nodePath = selection.nodePathInfo.sequenceSubscriptionKey;
		setSelectedModal({
			type: 'video-matting',
			src: track.sequence.src,
			displayName: getMediaFileName(
				track.sequence.src,
				track.sequence.displayName,
			),
			target: {
				fileName: nodePath.absolutePath,
				nodePath,
			},
		});
	}, [
		selection.nodePathInfo,
		setSelectedModal,
		track.sequence,
		videoMattingDisabledReason,
	]);
	const onDuplicate = useCallback(() => {
		if (duplicateDisabled) {
			return;
		}

		duplicateSequencesFromSource([selection.nodePathInfo], confirm).catch(
			() => undefined,
		);
	}, [confirm, duplicateDisabled, selection.nodePathInfo]);
	const onDelete = useCallback(() => {
		if (sourceActionsDisabled) {
			return;
		}

		deleteTimelineItems([selection]);
	}, [deleteTimelineItems, selection, sourceActionsDisabled]);
	const splitVideoFromAudioDisabledReason = sourceActionsDisabled
		? 'Studio is read-only'
		: mediaMetadata?.hasAudioTrack !== true
			? mediaMetadata?.hasAudioTrack === false
				? 'This video has no audio track'
				: 'Waiting for audio track metadata'
			: selection.nodePathInfo.numberOfSequencesWithThisNodePath > 1
				? 'Programmatically duplicated sequences cannot be split from source'
				: undefined;
	const onSplitVideoFromAudio = useCallback(() => {
		if (splitVideoFromAudioDisabledReason !== undefined) {
			return;
		}

		const nodePath = selection.nodePathInfo.sequenceSubscriptionKey;
		splitVideoFromAudio({
			fileName: nodePath.absolutePath,
			nodePath: nodePath.nodePath,
		})
			.then((result) => {
				if (!result.success) {
					showNotification(result.reason, 4000);
				}
			})
			.catch((err) => {
				showNotification((err as Error).message, 4000);
			});
	}, [selection.nodePathInfo, splitVideoFromAudioDisabledReason]);

	// Pad the larger SVG glyphs so they have similar visible bounds at 22px.
	return (
		<>
			{freezeFrameMenuItem?.type === 'item' ? (
				<InspectorQuickAction
					disabled={Boolean(freezeFrameMenuItem.disabled)}
					iconContainerStyle={largeInspectorActionIconContainerStyle}
					onClick={() =>
						freezeFrameMenuItem.onClick(freezeFrameMenuItem.id, null)
					}
					renderIcon={(color) => (
						<SnowflakeIcon
							style={largeInspectorActionIconStyle}
							color={color}
						/>
					)}
				>
					{freezeFrameMenuItem.label}
				</InspectorQuickAction>
			) : null}
			{track.sequence.type === 'video' ? (
				<PrerenderedVideoActions
					nodePathInfo={selection.nodePathInfo}
					src={track.sequence.src}
					sourceActionsDisabled={sourceActionsDisabled}
				/>
			) : null}
			{track.sequence.type === 'video' ? (
				<InspectorQuickAction
					disabled={videoMattingDisabledReason !== undefined}
					iconContainerStyle={largeInspectorActionIconContainerStyle}
					onClick={onRemoveBackground}
					aria-label={videoMattingDisabledReason}
					renderIcon={(color) => (
						<BackgroundRemovalIcon
							style={largeInspectorActionIconStyle}
							color={color}
							viewBox="-32 -32 704 704"
						/>
					)}
				>
					Remove background
				</InspectorQuickAction>
			) : null}
			{track.sequence.type === 'video' ? (
				<InspectorQuickAction
					disabled={splitVideoFromAudioDisabledReason !== undefined}
					iconContainerStyle={largeInspectorActionIconContainerStyle}
					onClick={onSplitVideoFromAudio}
					aria-label={splitVideoFromAudioDisabledReason}
					renderIcon={(color) => (
						<AudioIcon
							style={largeInspectorActionIconStyle}
							color={color}
							viewBox="-96 -64 704 640"
							preserveAspectRatio="none"
						/>
					)}
				>
					Separate audio
				</InspectorQuickAction>
			) : null}
			{mediaSequence !== null && mediaMetadata?.hasAudioTrack !== false ? (
				<InspectorQuickAction
					disabled={transcriptionDisabledReason !== undefined}
					iconContainerStyle={largeInspectorActionIconContainerStyle}
					onClick={onGenerateCaptions}
					aria-label={transcriptionDisabledReason}
					renderIcon={(color) => (
						<TranscriptionIcon
							style={largeInspectorActionIconStyle}
							color={color}
							viewBox="-96 -16 704 544"
						/>
					)}
				>
					Generate captions
				</InspectorQuickAction>
			) : null}
			<InspectorQuickAction
				disabled={duplicateDisabled}
				iconContainerStyle={largeInspectorActionIconContainerStyle}
				onClick={onDuplicate}
				renderIcon={(color) => (
					<DuplicateIcon
						style={largeInspectorActionIconStyle}
						color={color}
						viewBox="-32 -32 704 704"
					/>
				)}
			>
				{isDuplicating ? 'Duplicating...' : 'Duplicate'}
			</InspectorQuickAction>
			<SequenceWrapAction
				nodePathInfo={selection.nodePathInfo}
				track={track}
				sourceActionsDisabled={sourceActionsDisabled}
				sourceLocation={validatedLocation}
			/>
			<SequenceUnwrapAction
				sequence={track.sequence}
				sourceLocation={validatedLocation}
				nodePathInfo={selection.nodePathInfo}
				sourceActionsDisabled={sourceActionsDisabled || isTransition}
			/>
			<SequencePrecomposeAction
				targets={[
					{
						nodePathInfo: selection.nodePathInfo,
						displayName: track.sequence.displayName,
						line: validatedLocation.line,
						singleChildComponent: track.sequence.singleChildComponent,
						isTransition,
					},
				]}
				sourceActionsDisabled={sourceActionsDisabled}
			/>
			{connectedCompositions.length > 0 ? (
				<SequencePrerenderAction
					nodePathInfo={selection.nodePathInfo}
					sequence={track.sequence}
					connectedComposition={connectedCompositions[0]}
					sourceActionsDisabled={sourceActionsDisabled || isTransition}
				/>
			) : null}
			<InspectorQuickAction
				disabled={sourceActionsDisabled}
				iconContainerStyle={largeInspectorActionIconContainerStyle}
				onClick={onDelete}
				renderIcon={(color) => (
					<TrashIcon
						style={largeInspectorActionIconStyle}
						color={color}
						viewBox="-120 -96 688 688"
					/>
				)}
			>
				Delete
			</InspectorQuickAction>
		</>
	);
};

const SequenceExpandedInspector: React.FC<{
	readonly track: EditorLayer;
	readonly readOnlyStudio: boolean;
	readonly selection:
		| SequenceSectionSelection
		| Extract<TimelineSelection, {type: 'marker'}>;
}> = ({track, readOnlyStudio, selection}) => {
	const {previewServerState} = useContext(StudioServerConnectionCtx);
	const deleteTimelineItems = useDeleteTimelineItems();
	const sourceLocation = useSequenceInspectorSourceLocation(track);
	const {validatedLocation} = sourceLocation;
	const sequenceSelection = useMemo((): Extract<
		TimelineSelection,
		{type: 'sequence'}
	> | null => {
		if (!track.nodePathInfo) {
			return null;
		}

		return {
			type: 'sequence',
			nodePathInfo: track.nodePathInfo,
		};
	}, [track.nodePathInfo]);

	if (
		previewServerState.type !== 'connected' &&
		!window.remotion_isReadOnlyStudio
	) {
		return <InspectorMessage>Studio server disconnected</InspectorMessage>;
	}

	if (
		!track.nodePathInfo ||
		sequenceSelection === null ||
		!hasSequenceControls(track.sequence)
	) {
		return <InspectorMessage>Sequence inspector unavailable</InspectorMessage>;
	}

	const {nodePathInfo} = track;
	const isMarker = Boolean(track.sequence.marker);

	return (
		<SelectedInspectorBody>
			<SequenceInspectorSections
				track={track}
				selection={selection.type === 'marker' ? null : selection}
			/>
			{readOnlyStudio ? (
				<InspectorMessage>
					This Studio is read-only. To edit, run{' '}
					<code style={inlineCodeSnippet}>remotion studio</code>.
				</InspectorMessage>
			) : null}
			{validatedLocation ? (
				<>
					<InspectorSequenceSection
						sequence={track.sequence}
						readOnlyStudio={readOnlyStudio}
						validatedLocation={validatedLocation}
						nodePathInfo={track.nodePathInfo}
						keyframeDisplayOffset={track.keyframeDisplayOffset}
						keyframePlaybackRate={track.keyframePlaybackRate}
						sequenceFrameOffset={track.sequenceFrameOffset}
						renderTransformControls={() => <AlignmentControls track={track} />}
					/>
					<CollapsibleInspectorSection
						bodyPaddingBottom={8}
						collapsible
						label="Actions"
						sectionId={isMarker ? 'marker-actions' : 'sequence-actions'}
					>
						<InspectorQuickActionsSection>
							{isMarker ? (
								<InspectorQuickAction
									disabled={
										previewServerState.type !== 'connected' ||
										!isStudioInteractivityEnabled()
									}
									iconContainerStyle={largeInspectorActionIconContainerStyle}
									onClick={() =>
										deleteTimelineItems([{type: 'marker', nodePathInfo}])
									}
									renderIcon={(color) => (
										<TrashIcon
											style={largeInspectorActionIconStyle}
											color={color}
											viewBox="-120 -96 688 688"
										/>
									)}
								>
									Delete
								</InspectorQuickAction>
							) : (
								<>
									<SplitSequenceQuickAction
										selection={sequenceSelection}
										track={track}
									/>
									<SequenceSourceQuickActions
										selection={sequenceSelection}
										track={track}
										validatedLocation={validatedLocation}
									/>
								</>
							)}
						</InspectorQuickActionsSection>
					</CollapsibleInspectorSection>
				</>
			) : isMarker ? (
				<InspectorMessage>Source controls unavailable</InspectorMessage>
			) : (
				<>
					<InspectorMessage>Source controls unavailable</InspectorMessage>
					<CollapsibleInspectorSection
						bodyPaddingBottom={8}
						collapsible
						label="Actions"
						sectionId="sequence-actions"
					>
						<InspectorQuickActionsSection>
							<SequencePrecomposeAction
								targets={[
									{
										nodePathInfo: sequenceSelection.nodePathInfo,
										displayName: track.sequence.displayName,
										line: null,
										singleChildComponent: track.sequence.singleChildComponent,
										isTransition:
											track.sequence.timelineTrack?.role === 'transition',
									},
								]}
								sourceActionsDisabled={
									previewServerState.type !== 'connected' ||
									readOnlyStudio ||
									!isStudioInteractivityEnabled()
								}
							/>
						</InspectorQuickActionsSection>
					</CollapsibleInspectorSection>
				</>
			)}
		</SelectedInspectorBody>
	);
};

export const SequenceSelectionInspector: React.FC<{
	readonly selection:
		| SequenceSectionSelection
		| Extract<TimelineSelection, {type: 'marker'}>;
	readonly readOnlyStudio: boolean;
}> = ({selection, readOnlyStudio}) => {
	const track = useTrackForSelection(selection);

	if (!track) {
		return <InspectorMessage>Sequence inspector unavailable</InspectorMessage>;
	}

	return (
		<SequenceExpandedInspector
			track={track}
			readOnlyStudio={readOnlyStudio}
			selection={selection}
		/>
	);
};
