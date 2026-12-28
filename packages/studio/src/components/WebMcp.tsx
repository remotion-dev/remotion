import {
	findEditorLayers,
	getCanvasSelectableOutlines,
	getEditorMarkers,
} from '@remotion/sdk';
import {isValidPackageName} from '@remotion/studio-shared';
import {
	useContext,
	useEffect,
	useMemo,
	useRef,
	type FC,
	type MutableRefObject,
} from 'react';
import {flushSync} from 'react-dom';
import {Internals, staticFile} from 'remotion';
import {installPackages} from '../api/install-package';
import {pause} from '../api/pause';
import {play} from '../api/play';
import {restartStudio} from '../api/restart-studio';
import {seek} from '../api/seek';
import {shutDownStudio} from '../api/shut-down-studio';
import {getCurrentError} from '../error-overlay/current-error';
import {canUseEffectOperations} from '../helpers/browser-studio-operations';
import {useTimelineCalculator} from '../helpers/calculate-timeline';
import {createFolderTree} from '../helpers/create-folder-tree';
import {
	formatContextForAgents,
	getRelativeFileLocation,
} from '../helpers/format-file-location';
import {getPreviewFileType} from '../helpers/get-preview-file-type';
import {
	clampTimelineZoom,
	getTimelineMinZoom,
	getTimelineZoom,
	normalizedToTimelineZoom,
	timelineZoomToNormalized,
} from '../helpers/get-timeline-max-zoom';
import type {EditorLayer} from '../helpers/get-timeline-sequence-sort-key';
import {isStudioInteractivityEnabled} from '../helpers/interactivity-enabled';
import {
	applyOptimisticCompositionOperations,
	getActiveOptimisticCompositionOperations,
} from '../helpers/optimistic-composition-operations';
import {
	getProjectedEffectPropStatuses,
	projectEffectSequence,
} from '../helpers/optimistic-effect-projection';
import {getRenderOutputPlaybackTarget} from '../helpers/render-output-playback';
import {getStudioExperimentalNewLayout} from '../helpers/studio-runtime-config';
import {AudioLevelsContext} from '../state/audio-levels';
import {EditorShowGuidesContext, type Guide} from '../state/editor-guides';
import {useTimelineInOutFramePosition} from '../state/in-out';
import {loadLoopOption, loopSetterRef, persistLoopOption} from '../state/loop';
import {persistMuteOption} from '../state/mute';
import {commonPlaybackRates, persistPlaybackRate} from '../state/playbackrate';
import {TimelineZoomCtx} from '../state/timeline-zoom';
import {
	getBufferingEvents,
	useRevealBufferingHandle,
} from './buffering-diagnostics';
import {deleteNodes} from './delete-nodes-api';
import {useCommitGuide} from './EditorGuides/use-commit-guide';
import {useRemoveGuide} from './EditorGuides/use-remove-guide';
import {useUpdateGuidePosition} from './EditorGuides/use-update-guide-position';
import {useSelectComposition} from './InitialCompositionLoader';
import {useTrackForSelection} from './InspectorPanel/use-track-for-selection';
import {
	isOptionalPackageInstalled,
	markOptionalPackageInstalled,
} from './OptionalPackageModal';
import {
	getDefaultOutputBaseName,
	validatePublicOutputName,
} from './public-output-name';
import {
	isClientRenderJob,
	RenderQueueActionsContext,
	RenderQueueContext,
} from './RenderQueue/context';
import {useRenderJobRetry} from './RenderQueue/render-retry';
import {measureOutlineTargets} from './selected-outline-measurement';
import {SplitterImperativeContext} from './Splitter/SplitterImperativeContext';
import {getPendingTimelineTimingEdits} from './Timeline/commit-timeline-timing-edit';
import {deleteEffectsFromSource} from './Timeline/delete-effects-from-source';
import {
	duplicateSequencesFromSource,
	getPendingSequenceDuplications,
	isSequenceDuplicationPending,
} from './Timeline/duplicate-selected-timeline-item';
import {
	getKeyframeContextName,
	getSelectionCallbackRange,
} from './Timeline/get-keyframe-context-name';
import {getCurrentFrame} from './Timeline/imperative-state';
import {parseKeyframeFieldFromNodePath} from './Timeline/parse-keyframe-field-from-node-path';
import {getMarkerId, getOptimisticMarkers} from './Timeline/pending-markers';
import {
	getPendingSequenceSplits,
	isSequenceSplitPending,
} from './Timeline/pending-sequence-splits';
import {shouldShowTrackInTimeline} from './Timeline/should-show-track-in-timeline';
import {scrollableRef} from './Timeline/timeline-refs';
import {
	getTimelineSelectionFromNodePathInfo,
	getTimelineSelectionKey,
	useCurrentTimelineSelectionStateAsRef,
	useTimelineSelection,
} from './Timeline/TimelineSelection';
import {getOriginalLocationFromStack} from './Timeline/TimelineStack/get-stack';
import {useAddMarker} from './Timeline/use-add-marker';
import {useCompactSeries} from './Timeline/use-compact-series';
import {useSequenceSourceLocation} from './Timeline/use-sequence-source-location';
import {
	getDefaultCaptionOutputName,
	validateCaptionOutputName,
} from './Transcription/caption-output-name';
import {WHISPER_WEBGPU_PACKAGE} from './Transcription/whisper-webgpu-capability';
import {useOpenSettings} from './use-open-settings';
import {useStaticFiles} from './use-static-files';
import {VIDEO_MATTING_PACKAGE} from './VideoMatting/video-matting-capability';

type WebMcpTool = {
	readonly name: string;
	readonly title: string;
	readonly description: string;
	readonly inputSchema: Record<string, unknown>;
	readonly annotations: {readonly readOnlyHint: boolean};
	readonly execute: (input: Record<string, unknown>) => Promise<unknown>;
};

type WebMcpModelContext = {
	registerTool: (
		tool: WebMcpTool,
		options: {readonly signal: AbortSignal},
	) => Promise<void>;
};

type WebMcpCompositionTreeItem =
	| {
			readonly type: 'composition';
			readonly compositionName: string;
	  }
	| {
			readonly type: 'folder';
			readonly folderName: string;
			readonly children: WebMcpCompositionTreeItem[];
	  };

type WebMcpSequence = {
	readonly sequenceId: string;
	readonly name: string | null;
	readonly type: EditorLayer['sequence']['type'];
	readonly parentSequenceId: string | null;
	readonly depth: number;
	readonly startFrame: number;
	readonly endFrame: number;
	readonly durationInFrames: number;
	readonly stack: string | null;
	readonly selectable: boolean;
};

const serializeSequence = (track: EditorLayer): WebMcpSequence => {
	return {
		sequenceId: track.sequence.id,
		name:
			track.sequence.displayName ||
			track.sequence.controls?.componentName ||
			null,
		type: track.sequence.type,
		parentSequenceId: track.sequence.parent,
		depth: track.depth,
		startFrame: track.sequence.from,
		endFrame: track.sequence.from + track.sequence.duration - 1,
		durationInFrames: track.sequence.duration,
		stack: track.sequence.getStack(),
		selectable: track.nodePathInfo !== null,
	};
};

const serializeCompositionTree = (
	items: ReturnType<typeof createFolderTree>,
): WebMcpCompositionTreeItem[] => {
	return items.map((item): WebMcpCompositionTreeItem => {
		if (item.type === 'composition') {
			return {
				type: 'composition',
				compositionName: item.composition.id,
			};
		}

		return {
			type: 'folder',
			folderName: item.folderName,
			children: serializeCompositionTree(item.items),
		};
	});
};

const MAX_CANVAS_HTML_LENGTH = 100_000;

const missingOptionalPackageResult = (packageName: string) => ({
	error: `This requires ${packageName}. Call install_package with packageName set to ${packageName}, then retry.`,
	installPackage: {
		packageName,
		tool: 'install_package',
	},
	success: false,
});

const resolveAssetPath = ({
	assetPath,
	currentContent,
	staticFiles,
}: {
	readonly assetPath: unknown;
	readonly currentContent: {
		readonly asset?: string;
		readonly type: string;
	} | null;
	readonly staticFiles: readonly {readonly name: string}[];
}) => {
	const resolvedAssetPath =
		assetPath === undefined
			? currentContent?.type === 'asset'
				? (currentContent.asset ?? null)
				: null
			: assetPath;
	if (typeof resolvedAssetPath !== 'string' || resolvedAssetPath.length === 0) {
		throw new Error(
			'assetPath must be a non-empty public-folder path, or an asset must be selected in Studio.',
		);
	}

	if (!staticFiles.some((file) => file.name === resolvedAssetPath)) {
		throw new Error(`Asset ${resolvedAssetPath} was not found in public/.`);
	}

	return resolvedAssetPath;
};

const WebMcpSelectionSync: FC<{
	readonly getCurrentSelectionRef: MutableRefObject<() => string | null>;
	readonly selectedSequenceRef: MutableRefObject<WebMcpSequence | null>;
}> = ({getCurrentSelectionRef, selectedSequenceRef}) => {
	const {selectedItems} = useTimelineSelection();
	const selectedItem = selectedItems.length === 1 ? selectedItems[0] : null;
	const sourceTrack = useTrackForSelection(selectedItem);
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
	const {location, stack} = useSequenceSourceLocation(
		track?.sequence ?? null,
		track?.nodePathInfo?.sequenceSubscriptionKey ?? null,
	);
	const currentStack = track?.sequence.getStack() ?? null;
	const currentResolvedLocation = stack === currentStack ? location : null;
	const propStatuses = useContext(Internals.VisualModePropStatusesRefContext);
	getCurrentSelectionRef.current = () => {
		if (
			selectedItems.length !== 1 ||
			selectedItem === null ||
			selectedItem.type === 'guide' ||
			track === null
		) {
			return null;
		}

		let name: string | null;
		if (selectedItem.type === 'sequence' || selectedItem.type === 'marker') {
			name =
				track.sequence.displayName ||
				track.sequence.controls?.componentName ||
				null;
		} else if (selectedItem.type === 'sequence-prop') {
			name = `Property "${selectedItem.key}"`;
		} else if (selectedItem.type === 'sequence-all-effects') {
			name = 'Effects';
		} else if (selectedItem.type === 'sequence-effect') {
			const {effects} = track.sequence;
			const effect = effects[selectedItem.i];
			name = effect ? `Effect "${effect.label}"` : null;
		} else if (selectedItem.type === 'sequence-effect-prop') {
			name = `Effect property "${selectedItem.key}"`;
		} else {
			name = getKeyframeContextName(selectedItem, track, propStatuses.current);
		}

		return formatContextForAgents({
			location: currentResolvedLocation,
			name,
			root: window.remotion_cwd,
		});
	};

	selectedSequenceRef.current =
		track === null || selectedItem?.type === 'marker'
			? null
			: serializeSequence(track);

	return null;
};

export const WebMcp: FC = () => {
	const {getSplitters, setSplitterPosition} = useContext(
		SplitterImperativeContext,
	);
	const {
		visible: audioLevelsVisible,
		setVisible: setAudioLevelsVisible,
		levels: audioLevels,
	} = useContext(AudioLevelsContext);
	const audioLevelsVisibleRef = useRef(audioLevelsVisible);
	audioLevelsVisibleRef.current = audioLevelsVisible;
	const calculateTimeline = useTimelineCalculator();
	const compactSeries = useCompactSeries();
	const revealBufferingHandle = useRevealBufferingHandle();
	const compactSeriesRef = useRef(compactSeries);
	compactSeriesRef.current = compactSeries;
	const {addCaptionJob, addVideoMattingJob, captionJobs, cancelClientJob} =
		useContext(RenderQueueContext);
	const captionJobsRef = useRef(captionJobs);
	captionJobsRef.current = captionJobs;
	const renderQueueActions = useContext(RenderQueueActionsContext);
	const renderJobRetry = useRenderJobRetry();
	const staticFiles = useStaticFiles();
	const timelineSelectionRef = useCurrentTimelineSelectionStateAsRef();
	const commitGuide = useCommitGuide();
	const removeGuide = useRemoveGuide();
	const updateGuidePosition = useUpdateGuidePosition();
	const {addMarker} = useAddMarker();
	const addMarkerRef = useRef(addMarker);
	addMarkerRef.current = addMarker;
	const getCurrentSelectionRef = useRef<() => string | null>(() => null);
	const selectedSequenceRef = useRef<WebMcpSequence | null>(null);
	const {canvasContent, compositions, folders} = useContext(
		Internals.CompositionManager,
	);
	const video = Internals.useVideo();
	const playbackRange = useTimelineInOutFramePosition();
	const playbackRangeRef = useRef({
		id: video?.id ?? null,
		range: playbackRange,
	});
	playbackRangeRef.current = {id: video?.id ?? null, range: playbackRange};
	const compositionManagerRef = useContext(
		Internals.CompositionManagerRefContext,
	);
	const {playbackRate: currentPlaybackRate, setPlaybackRate} =
		Internals.usePlaybackRate();
	const {isPlaying} = Internals.Timeline.useTimelineContext();
	const {mediaVolume, playerMuted} = useContext(Internals.MediaVolumeContext);
	const {setPlayerMuted, setMediaVolume} = useContext(
		Internals.SetMediaVolumeContext,
	);
	const {setZoom: setTimelineZoom, zoom: timelineZoomMap} =
		useContext(TimelineZoomCtx);
	const selectComposition = useSelectComposition();
	const openSettings = useOpenSettings();
	const {editorShowGuides, guidesListRef, setEditorShowGuides} = useContext(
		EditorShowGuidesContext,
	);
	const sequencesRef = useContext(Internals.SequenceManagerRefContext);
	const propStatusesRef = useContext(
		Internals.VisualModePropStatusesRefContext,
	);
	const {overrideIdToNodePathMappings} = useContext(
		Internals.OverrideIdsToNodePathsGettersContext,
	);
	const currentCompositionDefinition = useMemo(() => {
		if (canvasContent?.type !== 'composition') {
			return null;
		}

		return (
			compositions.find(
				(composition) => composition.id === canvasContent.compositionId,
			) ?? null
		);
	}, [canvasContent, compositions]);
	const currentContent = useMemo(() => {
		if (canvasContent?.type === 'output-blob') {
			return {
				type: canvasContent.type,
				displayName: canvasContent.displayName,
				width: canvasContent.width,
				height: canvasContent.height,
				sizeInBytes: canvasContent.sizeInBytes,
			};
		}

		return canvasContent;
	}, [canvasContent]);
	const currentContentRef = useRef(currentContent);
	currentContentRef.current = currentContent;
	const staticFilesRef = useRef(staticFiles);
	staticFilesRef.current = staticFiles;
	const currentComposition = currentCompositionDefinition?.id ?? null;
	const currentCompositionRef = useRef(currentComposition);
	currentCompositionRef.current = currentComposition;
	const currentCompositionDefinitionRef = useRef(currentCompositionDefinition);
	currentCompositionDefinitionRef.current = currentCompositionDefinition;
	const compositionsRef = useRef(compositions);
	compositionsRef.current = compositions;
	const overrideIdToNodePathMappingsRef = useRef(overrideIdToNodePathMappings);
	overrideIdToNodePathMappingsRef.current = overrideIdToNodePathMappings;
	const foldersRef = useRef(folders);
	foldersRef.current = folders;
	const resolvedComposition = video?.id === currentComposition ? video : null;
	const resolvedCompositionRef = useRef(resolvedComposition);
	resolvedCompositionRef.current = resolvedComposition;
	const editorShowGuidesRef = useRef(editorShowGuides);
	editorShowGuidesRef.current = editorShowGuides;
	const mediaVolumeRef = useRef(mediaVolume);
	mediaVolumeRef.current = mediaVolume;
	const playbackRateRef = useRef(currentPlaybackRate);
	playbackRateRef.current = currentPlaybackRate;
	const playerMutedRef = useRef(playerMuted);
	playerMutedRef.current = playerMuted;
	const timelineZoomRef = useRef(timelineZoomMap);
	timelineZoomRef.current = timelineZoomMap;

	useEffect(() => {
		const {modelContext} = document as Document & {
			readonly modelContext?: WebMcpModelContext;
		};
		if (typeof modelContext?.registerTool !== 'function') {
			return;
		}

		const controller = new AbortController();
		const getCurrentPlaybackTarget = () => {
			const {canvasContent: content, currentAssetMetadata} =
				compositionManagerRef.current;
			if (content?.type === 'output' || content?.type === 'output-blob') {
				const output = getRenderOutputPlaybackTarget(content);
				if (output === null) return null;
				const state = output.getState();
				return {
					type: 'output' as const,
					id: output.id,
					durationInFrames: state.durationInFrames,
					fps: state.fps,
					state,
					output,
				};
			}

			const composition = resolvedCompositionRef.current;
			if (
				content?.type === 'composition' &&
				composition?.id === content.compositionId
			) {
				return {
					type: 'timeline' as const,
					id: composition.id,
					durationInFrames: composition.durationInFrames,
					fps: composition.fps,
				};
			}

			if (
				content?.type === 'asset' &&
				currentAssetMetadata?.asset === content.asset
			) {
				return {
					type: 'timeline' as const,
					id: `asset:${content.asset}`,
					durationInFrames: currentAssetMetadata.durationInFrames,
					fps: currentAssetMetadata.fps,
				};
			}

			return null;
		};

		const requireCurrentPlaybackTarget = () => {
			const target = getCurrentPlaybackTarget();
			if (target === null) {
				const content = compositionManagerRef.current.canvasContent;
				throw new Error(
					content?.type === 'output' || content?.type === 'output-blob'
						? 'The current render output does not have a ready audio or video preview.'
						: content?.type === 'asset'
							? 'The current asset does not have a ready audio or video preview.'
							: 'No composition or ready audio/video preview is currently selected.',
				);
			}

			return target;
		};

		const getCurrentTimeline = () => {
			const composition = resolvedCompositionRef.current;
			if (composition === null) {
				return [];
			}

			return calculateTimeline({
				sequences: sequencesRef.current,
				overrideIdsToNodePaths: overrideIdToNodePathMappingsRef.current,
				compositions: compositionsRef.current,
				showConnectedCompositionChildren: compactSeriesRef.current,
			})
				.tracks.filter((timelineTrack) =>
					shouldShowTrackInTimeline(
						timelineTrack,
						composition.durationInFrames,
					),
				)
				.map((track) =>
					track.nodePathInfo === null
						? track
						: {
								...track,
								sequence: projectEffectSequence(
									track.sequence,
									track.nodePathInfo.sequenceSubscriptionKey,
									null,
								),
							},
				);
		};

		const getCurrentMarkers = () => {
			const compositionId = currentCompositionRef.current;
			if (compositionId === null) {
				return [];
			}

			const selectedKeys = new Set(
				timelineSelectionRef.current.selectedItems.map(getTimelineSelectionKey),
			);
			const mounted =
				resolvedCompositionRef.current === null
					? []
					: getEditorMarkers(
							calculateTimeline({
								sequences: sequencesRef.current,
								overrideIdsToNodePaths: overrideIdToNodePathMappingsRef.current,
								compositions: compositionsRef.current,
								showConnectedCompositionChildren: compactSeriesRef.current,
							}).tracks,
						);
			const deletions = Internals.OptimisticSequenceDeletion.getSnapshot();
			return getOptimisticMarkers(compositionId, mounted).flatMap(
				({track, ...marker}) => {
					const nodePathInfo = track?.nodePathInfo ?? null;
					if (
						Internals.OptimisticSequenceDeletion.isDeleted(
							nodePathInfo?.sequenceSubscriptionKey ?? null,
							deletions,
						)
					) {
						return [];
					}

					return [
						{
							nodePathInfo,
							marker: {
								...marker,
								stack: track?.sequence.getStack() ?? null,
								selectable: nodePathInfo !== null,
								selected:
									nodePathInfo !== null &&
									selectedKeys.has(
										getTimelineSelectionKey({type: 'marker', nodePathInfo}),
									),
							},
						},
					];
				},
			);
		};

		const removeMarkers = async (
			markers: ReturnType<typeof getCurrentMarkers>,
		) => {
			const nodePathInfos = new Map(
				markers.flatMap(({nodePathInfo}) =>
					nodePathInfo === null
						? []
						: [
								[
									getTimelineSelectionKey({type: 'marker', nodePathInfo}),
									nodePathInfo,
								] as const,
							],
				),
			);
			if (nodePathInfos.size === 0) {
				return [];
			}

			const result = await deleteNodes({
				nodes: [...nodePathInfos.values()].map(({sequenceSubscriptionKey}) => ({
					fileName: sequenceSubscriptionKey.absolutePath,
					nodePath: sequenceSubscriptionKey.nodePath,
				})),
			});
			if (!result.success) {
				throw new Error(result.reason);
			}

			const {selectedItems, selectItems} = timelineSelectionRef.current;
			const remainingItems = selectedItems.filter(
				(item) => !nodePathInfos.has(getTimelineSelectionKey(item)),
			);
			if (remainingItems.length !== selectedItems.length) {
				selectItems(remainingItems);
			}

			return markers.flatMap(({marker, nodePathInfo}) =>
				nodePathInfo === null ? [] : [marker.markerId],
			);
		};

		Promise.all([
			modelContext.registerTool(
				{
					name: 'install_package',
					title: 'Install Studio package',
					description:
						'Install an npm package into the current Remotion project. Remotion packages are pinned to the current Remotion version, and known auxiliary packages are pinned to their recommended version.',
					inputSchema: {
						type: 'object',
						properties: {
							packageName: {
								type: 'string',
								description: 'The npm package name to install.',
							},
							version: {
								type: 'string',
								description:
									'An optional exact semantic version. Omit it to use the recommended version.',
							},
						},
						required: ['packageName'],
						additionalProperties: false,
					},
					annotations: {readOnlyHint: false},
					execute: async ({packageName, version}) => {
						if (
							typeof packageName !== 'string' ||
							!isValidPackageName(packageName)
						) {
							throw new Error('packageName must be a valid npm package name.');
						}

						if (
							version !== undefined &&
							(typeof version !== 'string' ||
								!/^[0-9]+\.[0-9]+\.[0-9]+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/.test(
									version,
								))
						) {
							throw new Error('version must be an exact semantic version.');
						}

						await installPackages([
							{
								name: packageName,
								version: typeof version === 'string' ? version : null,
							},
						]);
						markOptionalPackageInstalled(packageName);
						return {installed: true, packageName};
					},
				},
				{signal: controller.signal},
			),
			modelContext.registerTool(
				{
					name: 'transcribe_asset',
					title: 'Transcribe Studio asset',
					description:
						'Queue transcription of an audio or video asset from the public folder into Remotion Caption[] JSON. A successful response acknowledges queuing. Read get_transcription_jobs for progress and the outcome. If assetPath is omitted, the asset currently open in Studio is used.',
					inputSchema: {
						type: 'object',
						properties: {
							assetPath: {
								type: 'string',
								description:
									'Optional path relative to public/. Defaults to the asset currently open in Studio.',
							},
							outputPath: {
								type: 'string',
								description:
									'Optional Caption[] JSON path relative to public/. Defaults to <asset>-captions.json.',
							},
							model: {
								type: 'string',
								default: 'small.en',
								description: 'Whisper model. Defaults to small.en.',
							},
							language: {
								type: 'string',
								default: 'en',
								description:
									'Spoken language code for multilingual models. Defaults to en.',
							},
							task: {
								type: 'string',
								enum: ['transcribe', 'translate'],
								default: 'transcribe',
							},
							chunkLengthInSeconds: {
								type: 'number',
								minimum: 1,
								maximum: 30,
								default: 30,
							},
							strideLengthInSeconds: {
								type: 'number',
								minimum: 0,
								default: 5,
							},
							forceFullSequences: {type: 'boolean', default: false},
							doSample: {type: 'boolean', default: false},
							temperature: {type: 'number', exclusiveMinimum: 0, default: 1},
							topK: {type: 'integer', minimum: 0, default: 50},
							repetitionPenalty: {
								type: 'number',
								exclusiveMinimum: 0,
								default: 1,
							},
							noRepeatNgramSize: {type: 'integer', minimum: 0, default: 0},
						},
						additionalProperties: false,
					},
					annotations: {readOnlyHint: false},
					execute: async (input) => {
						if (!isOptionalPackageInstalled(WHISPER_WEBGPU_PACKAGE)) {
							return missingOptionalPackageResult(WHISPER_WEBGPU_PACKAGE);
						}

						const assetPath = resolveAssetPath({
							assetPath: input.assetPath,
							currentContent: currentContentRef.current,
							staticFiles: staticFilesRef.current,
						});
						const fileType = getPreviewFileType(assetPath);
						if (fileType !== 'audio' && fileType !== 'video') {
							throw new Error(
								'The transcription asset must be audio or video.',
							);
						}

						const whisper = await import('@remotion/whisper-webgpu');
						const modelName = input.model ?? 'small.en';
						if (typeof modelName !== 'string') {
							throw new Error('model must be a string.');
						}

						const model = whisper
							.getAvailableModels()
							.find((candidate) => candidate.name === modelName);
						if (!model) {
							throw new Error(`Unknown Whisper model: ${modelName}.`);
						}

						const task = input.task ?? 'transcribe';
						if (task !== 'transcribe' && task !== 'translate') {
							throw new Error('task must be transcribe or translate.');
						}

						if (task === 'translate' && !model.supportsTranslation) {
							throw new Error(`${model.name} does not support translation.`);
						}

						const language = input.language ?? 'en';
						if (typeof language !== 'string' || language.length === 0) {
							throw new Error('language must be a non-empty string.');
						}

						const chunkLengthInSeconds = input.chunkLengthInSeconds ?? 30;
						const strideLengthInSeconds = input.strideLengthInSeconds ?? 5;
						const temperature = input.temperature ?? 1;
						const topK = input.topK ?? 50;
						const repetitionPenalty = input.repetitionPenalty ?? 1;
						const noRepeatNgramSize = input.noRepeatNgramSize ?? 0;
						if (
							typeof chunkLengthInSeconds !== 'number' ||
							!Number.isFinite(chunkLengthInSeconds) ||
							chunkLengthInSeconds < 1 ||
							chunkLengthInSeconds > 30
						) {
							throw new Error('chunkLengthInSeconds must be between 1 and 30.');
						}

						if (
							typeof strideLengthInSeconds !== 'number' ||
							!Number.isFinite(strideLengthInSeconds) ||
							strideLengthInSeconds < 0 ||
							strideLengthInSeconds * 2 >= chunkLengthInSeconds
						) {
							throw new Error(
								'strideLengthInSeconds must be non-negative and less than half of chunkLengthInSeconds.',
							);
						}

						if (
							typeof temperature !== 'number' ||
							!Number.isFinite(temperature) ||
							temperature <= 0 ||
							typeof repetitionPenalty !== 'number' ||
							!Number.isFinite(repetitionPenalty) ||
							repetitionPenalty <= 0 ||
							typeof topK !== 'number' ||
							!Number.isInteger(topK) ||
							topK < 0 ||
							typeof noRepeatNgramSize !== 'number' ||
							!Number.isInteger(noRepeatNgramSize) ||
							noRepeatNgramSize < 0
						) {
							throw new Error('Invalid transcription decoding settings.');
						}

						const forceFullSequences = input.forceFullSequences ?? false;
						const doSample = input.doSample ?? false;
						if (
							typeof forceFullSequences !== 'boolean' ||
							typeof doSample !== 'boolean'
						) {
							throw new Error(
								'forceFullSequences and doSample must be booleans.',
							);
						}

						const src = staticFile(assetPath);
						const displayName = assetPath.split('/').at(-1) ?? assetPath;
						const outputPath =
							input.outputPath ?? getDefaultCaptionOutputName(src, displayName);
						if (typeof outputPath !== 'string') {
							throw new Error('outputPath must be a string.');
						}

						const outputError = validateCaptionOutputName(outputPath);
						if (outputError !== null) {
							throw new Error(outputError);
						}

						const jobId = addCaptionJob({
							captionStyle: null,
							audioStreamIndex: null,
							chunkLengthInSeconds,
							displayName,
							doSample,
							forceFullSequences,
							language: model.multilingual ? language : null,
							model: model.name,
							noRepeatNgramSize,
							outName: outputPath,
							target: null,
							repetitionPenalty,
							requestInit: null,
							src,
							strideLengthInSeconds,
							task,
							temperature,
							topK,
						});
						return {jobId, outputPath, success: true};
					},
				},
				{signal: controller.signal},
			),
			modelContext.registerTool(
				{
					name: 'get_transcription_jobs',
					title: 'Get Studio transcription jobs',
					description:
						'Read the transcription jobs in this Studio tab, including their source, output destination, status, progress, errors, caption count and cancellation availability. Includes jobs started in the UI or by transcribe_asset. Available in all Studio modes. A reload clears the tab-local queue.',
					inputSchema: {
						type: 'object',
						properties: {},
						additionalProperties: false,
					},
					annotations: {readOnlyHint: true},
					execute: () =>
						Promise.resolve({
							jobs: captionJobsRef.current.map((job) => ({
								id: job.id,
								displayName: job.displayName,
								src: job.src,
								output:
									job.target === null
										? {type: 'file', path: job.outName}
										: {type: 'composition', fileName: job.target.fileName},
								status: job.status,
								canCancel: job.status === 'running',
								progress:
									job.status === 'running' || job.status === 'saving'
										? job.progress.value
										: job.status === 'done'
											? 1
											: job.status === 'idle'
												? 0
												: null,
								progressMessage:
									job.status === 'running' || job.status === 'saving'
										? job.progress.message
										: null,
								captionCount: job.status === 'done' ? job.captionCount : null,
								error:
									job.status === 'failed'
										? {
												message: job.error.message,
												stack: job.error.stack ?? null,
											}
										: null,
							})),
						}),
				},
				{signal: controller.signal},
			),
			modelContext.registerTool(
				{
					name: 'cancel_transcription_job',
					title: 'Cancel Studio transcription job',
					description:
						'Request cancellation of a running transcription using the same action as Studio. Read jobId and canCancel from get_transcription_jobs. Available in all Studio modes for jobs running in this tab. A requested result acknowledges the cancellation request. Read get_transcription_jobs for the terminal outcome.',
					inputSchema: {
						type: 'object',
						properties: {
							jobId: {
								type: 'string',
								minLength: 1,
								description:
									'The transcription job id returned by get_transcription_jobs.',
							},
						},
						required: ['jobId'],
						additionalProperties: false,
					},
					annotations: {readOnlyHint: false},
					execute: ({jobId}) => {
						if (typeof jobId !== 'string' || jobId.length === 0) {
							throw new Error('jobId must be a non-empty string.');
						}

						const job = captionJobsRef.current.find(
							(item) => item.id === jobId,
						);
						if (!job) {
							return Promise.resolve({jobId, status: 'not-found'});
						}

						if (job.status !== 'running') {
							return Promise.resolve({jobId, status: 'not-cancellable'});
						}

						cancelClientJob(job.id);
						return Promise.resolve({jobId, status: 'requested'});
					},
				},
				{signal: controller.signal},
			),
			modelContext.registerTool(
				{
					name: 'remove_video_background',
					title: 'Remove video background',
					description:
						'Remove the background from a video asset in the public folder and add the work to the Jobs queue. If assetPath is omitted, the asset currently open in Studio is used.',
					inputSchema: {
						type: 'object',
						properties: {
							assetPath: {
								type: 'string',
								description:
									'Optional path relative to public/. Defaults to the asset currently open in Studio.',
							},
							outputPath: {
								type: 'string',
								description:
									'Optional transparent video output path relative to public/.',
							},
							model: {
								type: 'string',
								default: 'ben2-base',
							},
							audio: {
								type: 'string',
								enum: ['keep', 'none'],
								default: 'keep',
							},
							videoBitrate: {
								oneOf: [
									{
										type: 'string',
										enum: ['very-low', 'low', 'medium', 'high', 'very-high'],
									},
									{type: 'integer', minimum: 1},
								],
								default: 'very-high',
							},
						},
						additionalProperties: false,
					},
					annotations: {readOnlyHint: false},
					execute: async (input) => {
						if (!isOptionalPackageInstalled(VIDEO_MATTING_PACKAGE)) {
							return missingOptionalPackageResult(VIDEO_MATTING_PACKAGE);
						}

						const assetPath = resolveAssetPath({
							assetPath: input.assetPath,
							currentContent: currentContentRef.current,
							staticFiles: staticFilesRef.current,
						});
						if (getPreviewFileType(assetPath) !== 'video') {
							throw new Error('The input asset must be a video.');
						}

						const videoMatting = await import('@remotion/video-matting');
						const modelName = input.model ?? 'ben2-base';
						if (typeof modelName !== 'string') {
							throw new Error('model must be a string.');
						}

						const model = videoMatting
							.getAvailableModels()
							.find((candidate) => candidate.name === modelName)?.name;
						if (!model) {
							throw new Error(`Unknown video matting model: ${modelName}.`);
						}

						const audio = input.audio ?? 'keep';
						if (audio !== 'keep' && audio !== 'none') {
							throw new Error('audio must be keep or none.');
						}

						const videoBitrate = input.videoBitrate ?? 'very-high';
						if (
							(typeof videoBitrate !== 'number' ||
								!Number.isInteger(videoBitrate) ||
								videoBitrate <= 0) &&
							videoBitrate !== 'very-low' &&
							videoBitrate !== 'low' &&
							videoBitrate !== 'medium' &&
							videoBitrate !== 'high' &&
							videoBitrate !== 'very-high'
						) {
							throw new Error('videoBitrate is invalid.');
						}

						const src = staticFile(assetPath);
						const displayName = assetPath.split('/').at(-1) ?? assetPath;
						const baseName = getDefaultOutputBaseName(
							src,
							displayName,
							'video',
						);
						const outputPath =
							input.outputPath ?? `${baseName}-no-background.webm`;
						if (typeof outputPath !== 'string') {
							throw new Error('Output path must be a string.');
						}

						const outputError = validatePublicOutputName({
							extension: '.webm',
							outName: outputPath,
						});
						if (outputError !== null) {
							throw new Error(outputError);
						}

						const jobId = addVideoMattingJob({
							audio,
							displayName,
							outName: outputPath,
							model,
							src,
							target: null,
							videoBitrate,
						});
						return {
							outputPath,
							jobId,
							success: true,
						};
					},
				},
				{signal: controller.signal},
			),
			modelContext.registerTool(
				{
					name: 'restart_studio',
					title: 'Restart Studio',
					description:
						'Restart the Studio server. The browser temporarily disconnects and reconnects when Studio is ready. Only available in a writable Studio with a server backend.',
					inputSchema: {
						type: 'object',
						properties: {},
						additionalProperties: false,
					},
					annotations: {readOnlyHint: false},
					execute: () => restartStudio(),
				},
				{signal: controller.signal},
			),
			modelContext.registerTool(
				{
					name: 'shut_down_studio',
					title: 'Shut down Studio',
					description:
						'Gracefully shut down the Studio server. The browser disconnects. Start Studio again from the terminal to reconnect. Only available in a writable Studio with a server backend.',
					inputSchema: {
						type: 'object',
						properties: {},
						additionalProperties: false,
					},
					annotations: {readOnlyHint: false},
					execute: () => shutDownStudio(),
				},
				{signal: controller.signal},
			),
			modelContext.registerTool(
				{
					name: 'get_render_jobs',
					title: 'Get Studio render jobs',
					description:
						'Read the server and browser render jobs currently shown in Studio, including progress, cancellation availability, pending cancellation, and whether the saved render settings can be reopened. Excludes transcription and background removal jobs. Reading jobs is available in all Studio modes.',
					inputSchema: {
						type: 'object',
						properties: {},
						additionalProperties: false,
					},
					annotations: {readOnlyHint: true},
					execute: () => {
						return Promise.resolve({
							jobs: renderQueueActions.getJobs().map((job) => {
								const retryState = renderJobRetry.getRetryState(job.id);
								return {
									id: job.id,
									type: job.type,
									compositionId: job.compositionId,
									outputName: job.outName,
									status: job.status,
									cancelling: renderQueueActions.isCancelling(job.id),
									canCancel: renderQueueActions.canCancelJob(job.id),
									canRetry: retryState.canRetry,
									retryUnavailableReason: retryState.reason,
									progress:
										job.status === 'done'
											? 1
											: job.status === 'idle'
												? 0
												: job.status === 'running'
													? isClientRenderJob(job)
														? job.progress.progress
														: job.progress.value
													: null,
									error: job.status === 'failed' ? job.error.message : null,
								};
							}),
						});
					},
				},
				{signal: controller.signal},
			),
			modelContext.registerTool(
				{
					name: 'open_render_job_settings',
					title: 'Open Studio render job settings',
					description:
						'Open the same prefilled render dialog as Studio Retry for a completed, failed, or cancelled render job, without starting a render. Uses the job’s saved settings, or preserves unsaved edits if this job’s dialog is already open. The returned outputName identifies the saved job. Read canRetry and retryUnavailableReason from get_render_jobs first. Server settings require a connected interactive Studio; browser render settings can reopen locally in all modes when the original settings and composition are available.',
					inputSchema: {
						type: 'object',
						properties: {
							jobId: {
								type: 'string',
								minLength: 1,
								description: 'The render job id returned by get_render_jobs.',
							},
						},
						required: ['jobId'],
						additionalProperties: false,
					},
					annotations: {readOnlyHint: false},
					execute: ({jobId}) => {
						if (typeof jobId !== 'string' || jobId.length === 0) {
							throw new Error('jobId must be a non-empty string.');
						}

						return Promise.resolve({
							jobId,
							...renderJobRetry.openRenderJobSettings(jobId),
						});
					},
				},
				{signal: controller.signal},
			),
			modelContext.registerTool(
				{
					name: 'cancel_render_job',
					title: 'Cancel Studio render job',
					description:
						'Request cancellation of a render job using the same action as Studio. Get the jobId from get_render_jobs. Server jobs require a connected Studio server; queued or running browser render jobs can be cancelled locally in every Studio mode. A requested result acknowledges the cancellation request, not a terminal outcome; read get_render_jobs until the job finishes.',
					inputSchema: {
						type: 'object',
						properties: {
							jobId: {
								type: 'string',
								minLength: 1,
								description: 'The render job id returned by get_render_jobs.',
							},
						},
						required: ['jobId'],
						additionalProperties: false,
					},
					annotations: {readOnlyHint: false},
					execute: async ({jobId}) => {
						if (typeof jobId !== 'string' || jobId.length === 0) {
							throw new Error('jobId must be a non-empty string.');
						}

						const result = await renderQueueActions.cancelJob(jobId);
						return {jobId, ...result};
					},
				},
				{signal: controller.signal},
			),
			modelContext.registerTool(
				{
					name: 'get_current_error',
					title: 'Get current Studio error',
					description:
						'Read the error currently shown in the Remotion Studio error overlay. Returns null when the overlay is not visible and includes symbolicated stack frames when symbolication succeeds.',
					inputSchema: {
						type: 'object',
						properties: {},
						additionalProperties: false,
					},
					annotations: {readOnlyHint: true},
					execute: async () => {
						const currentError = getCurrentError();
						if (currentError === null) {
							return null;
						}

						let symbolicatedStackFrames = null;
						try {
							const record = await currentError.symbolication;
							symbolicatedStackFrames = record?.stackFrames ?? null;
						} catch {
							// Fall back to the original stack if symbolication fails.
						}

						return {
							name: currentError.error.name,
							message: currentError.error.message,
							stack: currentError.error.stack ?? null,
							symbolicatedStackFrames,
						};
					},
				},
				{signal: controller.signal},
			),
			modelContext.registerTool(
				{
					name: 'get_compositions',
					title: 'Get Studio compositions',
					description:
						'Read the mounted Remotion Studio compositions as the nested folder tree shown in the sidebar.',
					inputSchema: {
						type: 'object',
						properties: {},
						additionalProperties: false,
					},
					annotations: {readOnlyHint: true},
					execute: () => {
						const snapshot = {
							compositions: compositionsRef.current,
							folders: foldersRef.current,
						};
						const tree = applyOptimisticCompositionOperations({
							items: createFolderTree(
								snapshot.compositions,
								snapshot.folders,
								{},
							),
							operations: getActiveOptimisticCompositionOperations(snapshot),
							foldersExpanded: {},
						});
						return Promise.resolve({
							compositions: serializeCompositionTree(tree),
						});
					},
				},
				{signal: controller.signal},
			),
			modelContext.registerTool(
				{
					name: 'select_composition',
					title: 'Select Studio composition',
					description:
						'Open a registered composition in Remotion Studio by ID and acknowledge after the selection has committed. Preview metadata may still be loading.',
					inputSchema: {
						type: 'object',
						properties: {
							compositionName: {
								type: 'string',
								description: 'The ID of the composition to open.',
							},
						},
						required: ['compositionName'],
						additionalProperties: false,
					},
					annotations: {readOnlyHint: false},
					execute: ({compositionName}) => {
						if (typeof compositionName !== 'string') {
							throw new Error('compositionName must be a string.');
						}

						const composition = compositionsRef.current.find(
							(candidate) => candidate.id === compositionName,
						);
						if (!composition) {
							throw new Error(`Composition ${compositionName} not found.`);
						}

						flushSync(() => selectComposition(composition, true));
						return Promise.resolve({
							currentContent: {
								type: 'composition',
								compositionId: composition.id,
							},
						});
					},
				},
				{signal: controller.signal},
			),
			getStudioExperimentalNewLayout()
				? modelContext.registerTool(
						{
							name: 'open_settings',
							title: 'Open Studio Settings',
							description:
								'Open the Settings canvas tab or focus it if it is already open.',
							inputSchema: {
								type: 'object',
								properties: {},
								additionalProperties: false,
							},
							annotations: {readOnlyHint: false},
							execute: () => {
								flushSync(() => openSettings(null, null));
								return Promise.resolve({
									currentContent: currentContentRef.current,
								});
							},
						},
						{signal: controller.signal},
					)
				: null,
			modelContext.registerTool(
				{
					name: 'get_sequences',
					title: 'Get Studio sequences',
					description:
						'Read the mounted sequences in the current Remotion Studio timeline, including their IDs, hierarchy, timing, effects, source stack, selection availability, and pending timing edits, duplication, splitting, or effect edits. Pending operations include source nodes that are temporarily unmounted during refresh.',
					inputSchema: {
						type: 'object',
						properties: {},
						additionalProperties: false,
					},
					annotations: {readOnlyHint: true},
					execute: () => {
						const compositionId = currentCompositionRef.current;
						const pendingEffectEdits =
							Internals.OptimisticEffects.getSnapshot().flatMap((entry) =>
								entry.operations
									.filter(
										(operation) =>
											operation.status === 'queued' ||
											operation.status === 'acknowledged',
									)
									.map((operation) => ({
										absolutePath: entry.nodePath.absolutePath,
										nodePath: entry.nodePath.nodePath,
										operationId: operation.id,
										type: operation.action.type,
										status: operation.status,
										effectIds:
											operation.action.type === 'delete' ||
											operation.action.type === 'duplicate' ||
											operation.action.type === 'reorder'
												? operation.action.ids
												: operation.action.type === 'restore'
													? operation.action.items.map((item) => item.id)
													: operation.addedIds,
									})),
							);
						const pendingEffectDeletions =
							Internals.OptimisticEffects.getSnapshot().flatMap((entry) =>
								entry.operations.flatMap((operation) =>
									operation.action.type !== 'delete' ||
									(operation.status !== 'queued' &&
										operation.status !== 'acknowledged')
										? []
										: [
												{
													absolutePath: entry.nodePath.absolutePath,
													nodePath: entry.nodePath.nodePath,
													effectIndices: operation.action.ids.flatMap((id) => {
														const index = entry.compiledItems.findIndex(
															(item) => item.id === id,
														);
														return index === -1 ? [] : [index];
													}),
												},
											],
								),
							);
						const canDeleteEffects =
							timelineSelectionRef.current.canSelect &&
							canUseEffectOperations();
						return Promise.resolve({
							currentContent: currentContentRef.current,
							pendingTimingEdits: getPendingTimelineTimingEdits(),
							pendingDuplications: getPendingSequenceDuplications(),
							pendingSplits: getPendingSequenceSplits().map(
								({absolutePath, nodePath, splitFrame}) => ({
									absolutePath,
									nodePath,
									sourceFrame: splitFrame,
								}),
							),
							pendingEffectEdits,
							pendingEffectDeletions,
							sequences:
								compositionId === null
									? []
									: getCurrentTimeline().map((track) => {
											const nodePath =
												track.nodePathInfo?.sequenceSubscriptionKey ?? null;
											return {
												...serializeSequence(track),
												splitting:
													track.nodePathInfo !== null &&
													isSequenceSplitPending(track.nodePathInfo),
												duplicating:
													track.nodePathInfo !== null &&
													isSequenceDuplicationPending(track.nodePathInfo),
												effects: track.sequence.effects.map(
													(effect, effectIndex) => {
														const status = nodePath
															? getProjectedEffectPropStatuses({
																	propStatuses: propStatusesRef.current,
																	nodePath,
																	effectIndex,
																})
															: null;
														return {
															effectIndex,
															effectId: nodePath
																? (Internals.OptimisticEffects.getItems(
																		nodePath,
																		null,
																	)[effectIndex]?.id ?? null)
																: null,
															type: effect.type,
															label: effect.label,
															canDelete:
																canDeleteEffects &&
																status?.type === 'can-update-effect',
															deleting: false,
														};
													},
												),
											};
										}),
						});
					},
				},
				{signal: controller.signal},
			),
			modelContext.registerTool(
				{
					name: 'delete_effect',
					title: 'Delete Studio effect',
					description:
						'Delete an effect from a sequence using the same action as the Studio interface. Read the current effectIndex from get_sequences before deleting. This edits the source and affects every runtime instance of that source node. Success means the deletion was saved; the preview may still be refreshing.',
					inputSchema: {
						type: 'object',
						properties: {
							sequenceId: {
								type: 'string',
								minLength: 1,
								description: 'The sequence ID returned by get_sequences.',
							},
							effectIndex: {
								type: 'integer',
								minimum: 0,
								description:
									'The current zero-based effect index returned by get_sequences.',
							},
						},
						required: ['sequenceId', 'effectIndex'],
						additionalProperties: false,
					},
					annotations: {readOnlyHint: false},
					execute: async ({sequenceId, effectIndex}) => {
						if (typeof sequenceId !== 'string' || sequenceId.length === 0) {
							throw new Error('sequenceId must be a non-empty string.');
						}

						if (
							typeof effectIndex !== 'number' ||
							!Number.isInteger(effectIndex) ||
							effectIndex < 0
						) {
							throw new Error('effectIndex must be a non-negative integer.');
						}

						if (currentCompositionRef.current === null) {
							throw new Error('No composition is currently selected.');
						}

						if (
							!timelineSelectionRef.current.canSelect ||
							!canUseEffectOperations()
						) {
							throw new Error('Studio effect editing is unavailable.');
						}

						const track = getCurrentTimeline().find(
							(candidate) => candidate.sequence.id === sequenceId,
						);
						if (!track) {
							throw new Error(
								`Sequence ${sequenceId} not found in the current composition.`,
							);
						}

						const {nodePathInfo} = track;
						if (nodePathInfo === null) {
							throw new Error(
								`The source for sequence ${sequenceId} is unavailable.`,
							);
						}

						const nodePath = nodePathInfo.sequenceSubscriptionKey;

						if (!track.sequence.effects[effectIndex]) {
							throw new Error(
								`Effect ${effectIndex} not found on sequence ${sequenceId}.`,
							);
						}

						const status = getProjectedEffectPropStatuses({
							propStatuses: propStatusesRef.current,
							nodePath,
							effectIndex,
						});
						if (status.type !== 'can-update-effect') {
							throw new Error('The effect source is unavailable for deletion.');
						}

						const result = await deleteEffectsFromSource(
							[{type: 'sequence-effect', nodePathInfo, i: effectIndex}],
							() =>
								track.sequence.effects.map((_, i) => ({
									canDelete:
										getProjectedEffectPropStatuses({
											propStatuses: propStatusesRef.current,
											nodePath,
											effectIndex: i,
										}).type === 'can-update-effect',
								})),
							timelineSelectionRef,
						);
						return {sequenceId, effectIndex, ...result};
					},
				},
				{signal: controller.signal},
			),
			modelContext.registerTool(
				{
					name: 'duplicate_sequence',
					title: 'Duplicate Studio sequence',
					description:
						'Duplicate the source JSX node for a mounted sequence using the same action as the Studio inspector. Requires source editing to be available. Success means the source copy was saved; new sequence IDs appear in get_sequences after the preview refreshes.',
					inputSchema: {
						type: 'object',
						properties: {
							sequenceId: {
								type: 'string',
								minLength: 1,
								description: 'The sequence ID returned by get_sequences.',
							},
							confirmProgrammaticDuplication: {
								type: 'boolean',
								description:
									'When one source node produces multiple runtime instances, copying that source node creates a copy for every instance. Set true to confirm this behavior; false cancels duplication of programmatically repeated nodes. Single-instance nodes do not require confirmation.',
							},
						},
						required: ['sequenceId', 'confirmProgrammaticDuplication'],
						additionalProperties: false,
					},
					annotations: {readOnlyHint: false},
					execute: async ({sequenceId, confirmProgrammaticDuplication}) => {
						if (typeof sequenceId !== 'string' || sequenceId.length === 0) {
							throw new Error('sequenceId must be a non-empty string.');
						}

						if (typeof confirmProgrammaticDuplication !== 'boolean') {
							throw new Error(
								'confirmProgrammaticDuplication must be a boolean.',
							);
						}

						if (currentCompositionRef.current === null) {
							throw new Error('No composition is currently selected.');
						}

						if (
							!timelineSelectionRef.current.canSelect ||
							!isStudioInteractivityEnabled()
						) {
							throw new Error('Studio source editing is unavailable.');
						}

						const track = getCurrentTimeline().find(
							(candidate) => candidate.sequence.id === sequenceId,
						);
						if (!track) {
							throw new Error(
								`Sequence ${sequenceId} not found in the current composition.`,
							);
						}

						if (track.sequence.timelineTrack?.role === 'transition') {
							throw new Error('Transitions cannot be duplicated.');
						}

						if (track.nodePathInfo === null) {
							throw new Error(
								`The source for sequence ${sequenceId} is unavailable.`,
							);
						}

						const result = await duplicateSequencesFromSource(
							[track.nodePathInfo],
							() => Promise.resolve(confirmProgrammaticDuplication),
						);
						return {sequenceId, ...result};
					},
				},
				{signal: controller.signal},
			),
			modelContext.registerTool(
				{
					name: 'select_sequence',
					title: 'Select Studio sequence',
					description:
						'Select and reveal a sequence in the current Remotion Studio timeline by the sequence ID returned by get_sequences.',
					inputSchema: {
						type: 'object',
						properties: {
							sequenceId: {
								type: 'string',
								minLength: 1,
								description: 'The sequence ID returned by get_sequences.',
							},
						},
						required: ['sequenceId'],
						additionalProperties: false,
					},
					annotations: {readOnlyHint: false},
					execute: ({sequenceId}) => {
						if (typeof sequenceId !== 'string' || sequenceId.length === 0) {
							throw new Error('sequenceId must be a non-empty string.');
						}

						const compositionId = currentCompositionRef.current;
						if (compositionId === null) {
							throw new Error('No composition is currently selected.');
						}

						if (!timelineSelectionRef.current.canSelect) {
							throw new Error('Studio sequence selection is unavailable.');
						}

						const timelineTrack = getCurrentTimeline().find(
							(candidate) => candidate.sequence.id === sequenceId,
						);
						if (!timelineTrack) {
							throw new Error(
								`Sequence ${sequenceId} not found in the current composition.`,
							);
						}

						const selection = getTimelineSelectionFromNodePathInfo(
							timelineTrack.nodePathInfo,
						);
						if (selection === null) {
							throw new Error(`Sequence ${sequenceId} cannot be selected.`);
						}

						timelineSelectionRef.current.selectItems([selection], {
							reveal: true,
						});
						return Promise.resolve({
							currentContent: currentContentRef.current,
							selectedSequence: serializeSequence(timelineTrack),
						});
					},
				},
				{signal: controller.signal},
			),
			modelContext.registerTool(
				{
					name: 'get_composition',
					title: 'Get Studio composition',
					description:
						'Read the ID, source stack, duration, dimensions, frame rate, and current frame of the composition open in Remotion Studio. All fields are null when the canvas is not showing a composition.',
					inputSchema: {
						type: 'object',
						properties: {},
						additionalProperties: false,
					},
					annotations: {readOnlyHint: true},
					execute: () => {
						const composition = currentCompositionDefinitionRef.current;
						if (composition === null) {
							return Promise.resolve({
								compositionName: null,
								stack: null,
								durationInFrames: null,
								height: null,
								width: null,
								fps: null,
								currentFrame: null,
							});
						}

						const metadata = resolvedCompositionRef.current;
						return Promise.resolve({
							compositionName: composition.id,
							stack: composition.stack,
							durationInFrames:
								metadata?.durationInFrames ??
								composition.durationInFrames ??
								null,
							height: metadata?.height ?? composition.height ?? null,
							width: metadata?.width ?? composition.width ?? null,
							fps: metadata?.fps ?? composition.fps ?? null,
							currentFrame: metadata === null ? null : getCurrentFrame(),
						});
					},
				},
				{signal: controller.signal},
			),
			modelContext.registerTool(
				{
					name: 'get_canvas_html',
					title: 'Get Studio canvas HTML',
					description:
						'Read the HTML of the rendered composition at the current frame. The result is limited to the composition canvas and does not include the Studio interface. Canvas and WebGL pixels are not included.',
					inputSchema: {
						type: 'object',
						properties: {},
						additionalProperties: false,
					},
					annotations: {readOnlyHint: true},
					execute: () => {
						if (resolvedCompositionRef.current === null) {
							return Promise.resolve({
								currentContent: currentContentRef.current,
								currentFrame: null,
								html: null,
								htmlLength: null,
								truncated: false,
							});
						}

						const outerHtml = Internals.portalNode().outerHTML;
						return Promise.resolve({
							currentContent: currentContentRef.current,
							currentFrame: getCurrentFrame(),
							html: outerHtml.slice(0, MAX_CANVAS_HTML_LENGTH),
							htmlLength: outerHtml.length,
							truncated: outerHtml.length > MAX_CANVAS_HTML_LENGTH,
						});
					},
				},
				{signal: controller.signal},
			),
			modelContext.registerTool(
				{
					name: 'get_outlines',
					title: 'Get Studio canvas outlines',
					description:
						'Read the active selectable component outlines in the current Remotion Studio canvas, including sequence identity, source-code location, and geometry in composition pixels.',
					inputSchema: {
						type: 'object',
						properties: {},
						additionalProperties: false,
					},
					annotations: {readOnlyHint: true},
					execute: async () => {
						if (resolvedCompositionRef.current === null) {
							return {
								currentContent: currentContentRef.current,
								currentFrame: null,
								outlines: [],
							};
						}

						const currentFrame = getCurrentFrame();
						const selectableOutlines = getCanvasSelectableOutlines({
							layers: calculateTimeline({
								sequences: sequencesRef.current,
								overrideIdsToNodePaths: overrideIdToNodePathMappingsRef.current,
								compositions: compositionsRef.current,
							}).tracks,
							frame: currentFrame,
							resolveSequenceNodePathInfo: null,
						});
						const portalNode = Internals.portalNode();
						const portalRect = portalNode.getBoundingClientRect();
						if (portalRect.width === 0 || portalRect.height === 0) {
							throw new Error('The Studio canvas is not ready to be measured.');
						}

						const measuredOutlines = measureOutlineTargets(
							portalNode,
							selectableOutlines.map((outline) => {
								if (outline.sequence.refForOutline === null) {
									throw new Error('Expected an outline ref.');
								}

								return {
									key: outline.key,
									ref: outline.sequence.refForOutline,
									crop: {left: 0, right: 0, top: 0, bottom: 0},
									includeOutsideContainer: true,
								};
							}),
						);
						const measurementsByKey = new Map(
							measuredOutlines.map((outline) => [outline.key, outline]),
						);
						const contextByStack = new Map<
							string,
							Promise<Awaited<ReturnType<typeof getOriginalLocationFromStack>>>
						>();
						const outlines = await Promise.all(
							selectableOutlines.map(async (outline) => {
								const measurement = measurementsByKey.get(outline.key);
								if (!measurement) {
									return null;
								}

								const outlineStack = outline.sequence.getStack();
								let location = null;
								if (outlineStack !== null) {
									let promise = contextByStack.get(outlineStack);
									if (!promise) {
										promise = getOriginalLocationFromStack(outlineStack).catch(
											() => null,
										);
										contextByStack.set(outlineStack, promise);
									}

									location = await promise;
								}

								const name =
									outline.sequence.displayName ||
									outline.sequence.controls?.componentName ||
									null;
								const {points} = measurement;
								const xValues = points.map((point) => point.x);
								const yValues = points.map((point) => point.y);
								const left = Math.min(...xValues);
								const top = Math.min(...yValues);
								const right = Math.max(...xValues);
								const bottom = Math.max(...yValues);

								return {
									sequenceId: outline.sequence.id,
									parentSequenceId: outline.sequence.parent,
									name,
									location: getRelativeFileLocation({
										location,
										root: window.remotion_cwd,
									}),
									geometry: {
										points,
										boundingBox: {
											x: left,
											y: top,
											width: right - left,
											height: bottom - top,
										},
									},
								};
							}),
						);

						return {
							currentContent: currentContentRef.current,
							currentFrame,
							outlines: outlines.filter(
								(outline): outline is NonNullable<typeof outline> =>
									outline !== null,
							),
						};
					},
				},
				{signal: controller.signal},
			),
			modelContext.registerTool(
				{
					name: 'get_diagnostics',
					title: 'Get Studio diagnostics',
					description:
						'Read cumulative audio iterator and buffering handle creation counts, the number of internal buffering states triggered, and the number of currently open Mediabunny sinks. Available in every Studio mode, even when the diagnostics window is hidden.',
					inputSchema: {
						type: 'object',
						properties: {},
						additionalProperties: false,
					},
					annotations: {readOnlyHint: true},
					execute: () => Promise.resolve({...Internals.playbackDiagnostics}),
				},
				{signal: controller.signal},
			),
			modelContext.registerTool(
				{
					name: 'reset_buffering_handles_created',
					title: 'Reset buffering handle count',
					description:
						'Reset the buffering handles created counter to zero without changing active buffering handles or other diagnostics counters. Available in every Studio mode, even when the diagnostics window is hidden.',
					inputSchema: {
						type: 'object',
						properties: {},
						additionalProperties: false,
					},
					annotations: {readOnlyHint: false},
					execute: () => {
						Internals.playbackDiagnostics.bufferingHandlesCreated = 0;
						return Promise.resolve({...Internals.playbackDiagnostics});
					},
				},
				{signal: controller.signal},
			),
			modelContext.registerTool(
				{
					name: 'set_buffering_tracing',
					title: 'Set buffering tracing',
					description:
						'Enable or disable detailed buffering tracing requested through WebMCP. The Diagnostics panel also enables tracing while visible. Enable before reproducing a stall to capture future handles, their owning layers, and creation stacks. Available in every Studio mode.',
					inputSchema: {
						type: 'object',
						properties: {enabled: {type: 'boolean'}},
						required: ['enabled'],
						additionalProperties: false,
					},
					annotations: {readOnlyHint: false},
					execute: ({enabled}) => {
						if (typeof enabled !== 'boolean') {
							throw new Error('enabled must be a boolean.');
						}

						Internals.bufferingDiagnostics.setEnabled('webmcp', enabled);
						return getBufferingEvents({limit: 20, afterId: null});
					},
				},
				{signal: controller.signal},
			),
			modelContext.registerTool(
				{
					name: 'get_buffering_events',
					title: 'Get buffering events',
					description:
						'Read recorded buffering episodes, contributing handles, owning layers, source locations, and creation stacks. Requires tracing enabled before reproduction through the Diagnostics panel or set_buffering_tracing. Returns up to 100 events, newest last. Available in every Studio mode.',
					inputSchema: {
						type: 'object',
						properties: {
							limit: {type: 'integer', minimum: 1, maximum: 100, default: 20},
							afterId: {
								type: 'integer',
								minimum: 0,
								description:
									'Only return events with a greater ID. Omit to include updates to existing events.',
							},
						},
						additionalProperties: false,
					},
					annotations: {readOnlyHint: true},
					execute: ({limit = 20, afterId = null}) => {
						if (
							typeof limit !== 'number' ||
							!Number.isInteger(limit) ||
							limit < 1 ||
							limit > 100
						) {
							throw new Error('limit must be an integer between 1 and 100.');
						}

						if (
							afterId !== null &&
							(typeof afterId !== 'number' ||
								!Number.isInteger(afterId) ||
								afterId < 0)
						) {
							throw new Error('afterId must be a non-negative integer.');
						}

						return getBufferingEvents({limit, afterId});
					},
				},
				{signal: controller.signal},
			),
			modelContext.registerTool(
				{
					name: 'clear_buffering_events',
					title: 'Clear completed buffering events',
					description:
						'Clear completed buffering episodes and the dropped-event count, preserving active episodes and all diagnostics counters. Available in every Studio mode.',
					inputSchema: {
						type: 'object',
						properties: {},
						additionalProperties: false,
					},
					annotations: {readOnlyHint: false},
					execute: () => {
						Internals.bufferingDiagnostics.clear();
						return getBufferingEvents({limit: 20, afterId: null});
					},
				},
				{signal: controller.signal},
			),
			modelContext.registerTool(
				{
					name: 'reveal_buffering_handle',
					title: 'Reveal buffering handle',
					description:
						'Pause playback, select the recorded composition, seek to the start of its buffering episode, and reveal the handle’s owning layer in the timeline and Inspector. Uses event and handle IDs from get_buffering_events. Available wherever composition timeline selection is available, including detached, deployed, and remotion.new. Errors if the recorded composition or layer can no longer be found.',
					inputSchema: {
						type: 'object',
						properties: {
							eventId: {type: 'integer', minimum: 1},
							handleId: {type: 'integer', minimum: 1},
						},
						required: ['eventId', 'handleId'],
						additionalProperties: false,
					},
					annotations: {readOnlyHint: false},
					execute: ({eventId, handleId}) => {
						if (
							typeof eventId !== 'number' ||
							!Number.isInteger(eventId) ||
							eventId < 1 ||
							typeof handleId !== 'number' ||
							!Number.isInteger(handleId) ||
							handleId < 1
						) {
							throw new Error(
								'eventId and handleId must be positive integers.',
							);
						}

						return revealBufferingHandle(eventId, handleId);
					},
				},
				{signal: controller.signal},
			),
			modelContext.registerTool(
				{
					name: 'get_audio_levels',
					title: 'Get Studio audio levels',
					description:
						'Read whether the Audio Levels panel is visible and the current left and right sample peaks in dBFS. Levels are null while the panel is hidden or audio is unavailable.',
					inputSchema: {
						type: 'object',
						properties: {},
						additionalProperties: false,
					},
					annotations: {readOnlyHint: true},
					execute: () =>
						Promise.resolve({
							visible: audioLevelsVisibleRef.current,
							levels: audioLevels.current,
						}),
				},
				{signal: controller.signal},
			),
			modelContext.registerTool(
				{
					name: 'set_audio_levels_visible',
					title: 'Set Studio audio levels visibility',
					description:
						'Show or hide the Audio Levels panel to the right of the timeline. Saves the preference in this browser and works in every Studio mode.',
					inputSchema: {
						type: 'object',
						properties: {
							visible: {
								type: 'boolean',
								description:
									'Whether the Audio Levels panel should be visible.',
							},
						},
						required: ['visible'],
						additionalProperties: false,
					},
					annotations: {readOnlyHint: false},
					execute: ({visible}) => {
						if (typeof visible !== 'boolean') {
							throw new Error('visible must be a boolean.');
						}

						audioLevelsVisibleRef.current = visible;
						setAudioLevelsVisible(() => visible);

						return Promise.resolve({visible});
					},
				},
				{signal: controller.signal},
			),
			modelContext.registerTool(
				{
					name: 'get_splitters',
					title: 'Get Studio panel dividers',
					description:
						'Read the mounted, visible Studio panel dividers, their orientation, first-pane size and effective bounds in CSS pixels, and pointer-drag state. Available in every Studio mode.',
					inputSchema: {
						type: 'object',
						properties: {},
						additionalProperties: false,
					},
					annotations: {readOnlyHint: true},
					execute: () => Promise.resolve({splitters: getSplitters()}),
				},
				{signal: controller.signal},
			),
			modelContext.registerTool(
				{
					name: 'set_splitter_position',
					title: 'Resize Studio panel',
					description:
						'Set the first-pane size of a Studio panel divider in CSS pixels from the start of its container. Horizontal dividers control height and vertical dividers control width. Clamps to current bounds, saves the preference in this browser, and returns the effective divider state. Calls for unavailable or actively dragged dividers return an error. Available in every Studio mode.',
					inputSchema: {
						type: 'object',
						properties: {
							id: {
								type: 'string',
								description: 'A divider ID returned by get_splitters.',
							},
							positionInPixels: {
								type: 'number',
								description:
									'The requested first-pane size in CSS pixels from the start of its container.',
							},
						},
						required: ['id', 'positionInPixels'],
						additionalProperties: false,
					},
					annotations: {readOnlyHint: false},
					execute: ({id, positionInPixels}) => {
						if (typeof id !== 'string' || id.trim().length === 0) {
							throw new Error('id must be a non-empty string.');
						}

						if (
							typeof positionInPixels !== 'number' ||
							!Number.isFinite(positionInPixels)
						) {
							throw new Error('positionInPixels must be a finite number.');
						}

						return Promise.resolve(setSplitterPosition(id, positionInPixels));
					},
				},
				{signal: controller.signal},
			),
			modelContext.registerTool(
				{
					name: 'get_playback_state',
					title: 'Get Studio playback state',
					description:
						'Read the current frame, frame rate, duration, marked in/out points, playing state, audio state, playback rate, looping state, and normalized timeline zoom for the composition or ready audio/video asset or render-output preview. Marked points are inclusive, with null for an unset boundary. All playback fields are null for unsupported or unready content. Render outputs return null for inFrame, outFrame and timelineZoom, and expose playbackStartFrame for returning to their last playback start with pause and seek_to_frame.',
					inputSchema: {
						type: 'object',
						properties: {},
						additionalProperties: false,
					},
					annotations: {readOnlyHint: true},
					execute: () => {
						const target = getCurrentPlaybackTarget();
						if (target === null) {
							return Promise.resolve({
								currentContent: currentContentRef.current,
								currentFrame: null,
								playbackStartFrame: null,
								fps: null,
								durationInFrames: null,
								inFrame: null,
								outFrame: null,
								playing: null,
								muted: null,
								volume: null,
								playbackRate: null,
								looping: null,
								timelineZoom: null,
							});
						}

						if (target.type === 'output') {
							const {state} = target;
							return Promise.resolve({
								currentContent: currentContentRef.current,
								currentFrame: state.frame,
								playbackStartFrame: state.playbackStartFrame,
								fps: state.fps,
								durationInFrames: state.durationInFrames,
								inFrame: null,
								outFrame: null,
								playing: state.playing,
								muted: state.muted,
								volume: state.volume,
								playbackRate: state.playbackRate,
								looping: state.loop,
								timelineZoom: null,
							});
						}

						const {durationInFrames} = target;
						const range =
							playbackRangeRef.current.id === target.id
								? playbackRangeRef.current.range
								: null;
						const timelineViewportWidth =
							scrollableRef.current?.clientWidth ?? 0;
						const minZoom = getTimelineMinZoom({
							durationInFrames,
							timelineViewportWidth,
						});
						const timelineZoom = getTimelineZoom({
							durationInFrames,
							timelineViewportWidth,
							zoom: timelineZoomRef.current[target.id] ?? null,
						});

						return Promise.resolve({
							currentContent: currentContentRef.current,
							currentFrame: getCurrentFrame(),
							playbackStartFrame: null,
							fps: target.fps,
							durationInFrames: target.durationInFrames,
							inFrame: range?.inFrame ?? null,
							outFrame: range?.outFrame ?? null,
							playing: durationInFrames > 1 && isPlaying(),
							muted: playerMutedRef.current,
							volume: mediaVolumeRef.current,
							playbackRate: playbackRateRef.current,
							looping: loadLoopOption(),
							timelineZoom: timelineZoomToNormalized({
								zoom: timelineZoom,
								minZoom,
							}),
						});
					},
				},
				{signal: controller.signal},
			),
			modelContext.registerTool(
				{
					name: 'get_selection',
					title: 'Get Studio selection',
					description:
						'Read the current frame of the selected composition, asset, or render output and all selected timeline items. A single supported item also includes its source-code context from "Copy context for agents". The frame is 0 when there is no ready playhead.',
					inputSchema: {
						type: 'object',
						properties: {},
						additionalProperties: false,
					},
					annotations: {readOnlyHint: true},
					execute: () => {
						const target = getCurrentPlaybackTarget();
						const {selectedItems} = timelineSelectionRef.current;
						const selectedTracks = findEditorLayers({
							layers: selectedItems.some((item) => item.type !== 'guide')
								? calculateTimeline({
										sequences: sequencesRef.current,
										overrideIdsToNodePaths:
											overrideIdToNodePathMappingsRef.current,
									}).tracks
								: [],
							nodePathInfos: selectedItems.map((item) =>
								item.type === 'guide' ? null : item.nodePathInfo,
							),
						});
						return Promise.resolve({
							currentFrame:
								target?.type === 'timeline'
									? getCurrentFrame()
									: (target?.state.frame ?? 0),
							currentSelection: getCurrentSelectionRef.current(),
							currentContent: currentContentRef.current,
							selectionType:
								selectedItems.length === 1 ? selectedItems[0].type : null,
							selectedSequence: selectedSequenceRef.current,
							selectedItems: selectedItems.map((item, index) => {
								if (item.type === 'guide') {
									return {type: item.type, guideId: item.guideId};
								}

								const track = selectedTracks[index];
								const sequenceId = track?.sequence.id ?? null;
								switch (item.type) {
									case 'sequence':
									case 'sequence-all-effects':
										return {type: item.type, sequenceId};
									case 'marker':
										return {
											type: item.type,
											markerId:
												sequenceId === null ? null : getMarkerId(sequenceId),
										};
									case 'sequence-prop':
										return {type: item.type, sequenceId, fieldKey: item.key};
									case 'sequence-effect':
										return {type: item.type, sequenceId, effectIndex: item.i};
									case 'sequence-effect-prop':
										return {
											type: item.type,
											sequenceId,
											effectIndex: item.i,
											fieldKey: item.key,
										};
									default: {
										const field = parseKeyframeFieldFromNodePath(
											item.nodePathInfo.auxiliaryKeys,
										);
										const range = track
											? getSelectionCallbackRange(
													item,
													track,
													field,
													propStatusesRef.current,
												)
											: null;
										const fieldKey = field?.fieldKey ?? null;
										const effectIndex =
											field?.type === 'effect' ? field.effectIndex : null;
										return item.type === 'keyframe'
											? {
													type: item.type,
													sequenceId,
													fieldKey,
													effectIndex,
													frame: item.frame,
													callbackFrame: range?.from ?? null,
												}
											: {
													type: item.type,
													sequenceId,
													fieldKey,
													effectIndex,
													fromFrame: item.fromFrame,
													toFrame: item.toFrame,
													fromCallbackFrame: range?.from ?? null,
													toCallbackFrame: range?.to ?? null,
													segmentIndex: item.segmentIndex,
												};
									}
								}
							}),
						});
					},
				},
				{signal: controller.signal},
			),
			modelContext.registerTool(
				{
					name: 'get_guides',
					title: 'Get Studio guides',
					description:
						'Read the guides for the current Remotion Studio composition. Vertical guide positions are x-coordinates from the left edge and horizontal guide positions are y-coordinates from the top edge, in composition pixels.',
					inputSchema: {
						type: 'object',
						properties: {},
						additionalProperties: false,
					},
					annotations: {readOnlyHint: true},
					execute: () => {
						const compositionId = currentCompositionRef.current;
						const guidesAreVisible = editorShowGuidesRef.current;

						return Promise.resolve({
							currentContent: currentContentRef.current,
							guidesVisible: guidesAreVisible,
							guides:
								compositionId === null
									? []
									: guidesListRef.current
											.filter((guide) => guide.compositionId === compositionId)
											.map((guide) => ({
												id: guide.id,
												orientation: guide.orientation,
												position: guide.position,
												visible: guidesAreVisible && guide.show,
												selected:
													timelineSelectionRef.current.selectedItems.some(
														(item) =>
															item.type === 'guide' &&
															item.guideId === guide.id,
													),
											})),
						});
					},
				},
				{signal: controller.signal},
			),
			modelContext.registerTool(
				{
					name: 'select_guide',
					title: 'Select Studio guide',
					description:
						'Select one guide from the current composition and show all vertical and horizontal guides in the inspector. Replaces the selection; null clears it. Available wherever Studio selection is enabled.',
					inputSchema: {
						type: 'object',
						properties: {
							guideId: {type: ['string', 'null'], minLength: 1},
						},
						required: ['guideId'],
						additionalProperties: false,
					},
					annotations: {readOnlyHint: false},
					execute: ({guideId}) => {
						if (
							guideId !== null &&
							(typeof guideId !== 'string' || guideId.length === 0)
						) {
							throw new Error('guideId must be a non-empty string or null.');
						}

						const compositionId = currentCompositionRef.current;
						if (compositionId === null) {
							throw new Error('No composition is currently selected.');
						}

						if (!timelineSelectionRef.current.canSelect) {
							throw new Error('Studio guide selection is unavailable.');
						}

						if (
							guideId !== null &&
							!guidesListRef.current.some(
								(guide) =>
									guide.id === guideId &&
									guide.compositionId === compositionId &&
									guide.show,
							)
						) {
							throw new Error('Guide not found in the current composition.');
						}

						timelineSelectionRef.current.selectItems(
							guideId === null ? [] : [{type: 'guide', guideId}],
						);
						return Promise.resolve({
							currentContent: currentContentRef.current,
							selectedGuideId: guideId,
						});
					},
				},
				{signal: controller.signal},
			),
			modelContext.registerTool(
				{
					name: 'set_guides_visible',
					title: 'Set Studio guides visibility',
					description:
						'Show or hide all guides for the current Remotion Studio composition.',
					inputSchema: {
						type: 'object',
						properties: {
							visible: {
								type: 'boolean',
								description: 'Whether guides should be visible.',
							},
						},
						required: ['visible'],
						additionalProperties: false,
					},
					annotations: {readOnlyHint: false},
					execute: ({visible}) => {
						if (typeof visible !== 'boolean') {
							throw new Error('visible must be a boolean.');
						}

						const compositionId = currentCompositionRef.current;
						if (compositionId === null) {
							throw new Error('No composition is currently selected.');
						}

						editorShowGuidesRef.current = visible;
						setEditorShowGuides(() => visible);
						return Promise.resolve({
							currentContent: currentContentRef.current,
							guidesVisible: visible,
						});
					},
				},
				{signal: controller.signal},
			),
			modelContext.registerTool(
				{
					name: 'add_guide',
					title: 'Add Studio guide',
					description:
						'Add a guide to the current Remotion Studio composition. A vertical guide position is an x-coordinate from the left edge and a horizontal guide position is a y-coordinate from the top edge, in composition pixels.',
					inputSchema: {
						type: 'object',
						properties: {
							orientation: {
								type: 'string',
								enum: ['horizontal', 'vertical'],
								description: 'The orientation of the guide.',
							},
							position: {
								type: 'number',
								description:
									'The guide position in composition pixels. Vertical guides use an x-coordinate and horizontal guides use a y-coordinate.',
							},
						},
						required: ['orientation', 'position'],
						additionalProperties: false,
					},
					annotations: {readOnlyHint: false},
					execute: ({orientation, position}) => {
						if (orientation !== 'horizontal' && orientation !== 'vertical') {
							throw new Error(
								'orientation must be either "horizontal" or "vertical".',
							);
						}

						if (typeof position !== 'number' || !Number.isFinite(position)) {
							throw new Error('position must be a finite number.');
						}

						const compositionId = currentCompositionRef.current;
						if (compositionId === null) {
							throw new Error('No composition is currently selected.');
						}

						const guide: Guide = {
							id: crypto.randomUUID(),
							orientation,
							position,
							show: true,
							compositionId,
						};
						commitGuide({guideId: guide.id, guide, select: false});
						editorShowGuidesRef.current = true;
						setEditorShowGuides(() => true);

						return Promise.resolve({
							currentContent: currentContentRef.current,
							guide: {
								id: guide.id,
								orientation: guide.orientation,
								position: guide.position,
								visible: true,
							},
						});
					},
				},
				{signal: controller.signal},
			),
			modelContext.registerTool(
				{
					name: 'update_guide',
					title: 'Move Studio guide',
					description:
						'Move an existing guide in the current composition using the same position update as the Inspector. Position is rounded to whole composition pixels and may be negative. Available in every Studio mode.',
					inputSchema: {
						type: 'object',
						properties: {
							guideId: {type: 'string', minLength: 1},
							position: {
								type: 'number',
								description:
									'The guide position in composition pixels. Vertical guides use an x-coordinate and horizontal guides use a y-coordinate.',
							},
						},
						required: ['guideId', 'position'],
						additionalProperties: false,
					},
					annotations: {readOnlyHint: false},
					execute: ({guideId, position}) => {
						if (typeof guideId !== 'string' || guideId.length === 0) {
							throw new Error('guideId must be a non-empty string.');
						}

						if (typeof position !== 'number' || !Number.isFinite(position)) {
							throw new Error('position must be a finite number.');
						}

						const compositionId = currentCompositionRef.current;
						if (compositionId === null) {
							throw new Error('No composition is currently selected.');
						}

						const guide = guidesListRef.current.find(
							(candidate) =>
								candidate.id === guideId &&
								candidate.compositionId === compositionId,
						);
						if (!guide) {
							throw new Error(
								`Guide ${guideId} not found in the current composition.`,
							);
						}

						flushSync(() => {
							updateGuidePosition({guideId, position, persist: true});
						});
						return Promise.resolve({
							currentContent: currentContentRef.current,
							guide: {
								id: guideId,
								orientation: guide.orientation,
								position: Math.round(position),
								visible: editorShowGuidesRef.current,
							},
						});
					},
				},
				{signal: controller.signal},
			),
			modelContext.registerTool(
				{
					name: 'remove_guide',
					title: 'Remove Studio guide',
					description:
						'Remove a guide from the current Remotion Studio composition by its guide ID.',
					inputSchema: {
						type: 'object',
						properties: {
							guideId: {
								type: 'string',
								minLength: 1,
								description:
									'The guide ID returned by get_guides or add_guide.',
							},
						},
						required: ['guideId'],
						additionalProperties: false,
					},
					annotations: {readOnlyHint: false},
					execute: ({guideId}) => {
						if (typeof guideId !== 'string' || guideId.length === 0) {
							throw new Error('guideId must be a non-empty string.');
						}

						const compositionId = currentCompositionRef.current;
						if (compositionId === null) {
							throw new Error('No composition is currently selected.');
						}

						const guideExists = guidesListRef.current.some(
							(guide) =>
								guide.id === guideId && guide.compositionId === compositionId,
						);
						if (!guideExists) {
							throw new Error(
								`Guide ${guideId} not found in the current composition.`,
							);
						}

						removeGuide(guideId);

						return Promise.resolve({
							currentContent: currentContentRef.current,
							guideId,
							removed: true,
						});
					},
				},
				{signal: controller.signal},
			),
			modelContext.registerTool(
				{
					name: 'get_markers',
					title: 'Get Studio markers',
					description:
						'Read the current composition’s markers in frame order. The list reflects additions and removals immediately and includes markers outside the composition duration.',
					inputSchema: {
						type: 'object',
						properties: {},
						additionalProperties: false,
					},
					annotations: {readOnlyHint: true},
					execute: () => {
						return Promise.resolve({
							currentContent: currentContentRef.current,
							markers: getCurrentMarkers().map(({marker}) => marker),
						});
					},
				},
				{signal: controller.signal},
			),
			modelContext.registerTool(
				{
					name: 'select_marker',
					title: 'Select Studio marker',
					description:
						'Select one marker from the current composition and show it in the inspector. Replaces the selection; null clears it. Does not move the playhead. Available wherever Studio selection is enabled.',
					inputSchema: {
						type: 'object',
						properties: {
							markerId: {
								type: ['string', 'null'],
								minLength: 1,
								description: 'The marker ID returned by get_markers.',
							},
						},
						required: ['markerId'],
						additionalProperties: false,
					},
					annotations: {readOnlyHint: false},
					execute: ({markerId}) => {
						if (
							markerId !== null &&
							(typeof markerId !== 'string' || markerId.length === 0)
						) {
							throw new Error('markerId must be a non-empty string or null.');
						}

						if (currentCompositionRef.current === null) {
							throw new Error('No composition is currently selected.');
						}

						if (!timelineSelectionRef.current.canSelect) {
							throw new Error('Studio marker selection is unavailable.');
						}

						const nodePathInfo =
							markerId === null
								? null
								: (getCurrentMarkers().find(
										({marker}) => marker.markerId === markerId,
									)?.nodePathInfo ?? null);
						if (markerId !== null && nodePathInfo === null) {
							throw new Error(
								`Marker ${markerId} not found in the current composition, or its source is unavailable.`,
							);
						}

						timelineSelectionRef.current.selectItems(
							nodePathInfo === null ? [] : [{type: 'marker', nodePathInfo}],
						);
						return Promise.resolve({
							currentContent: currentContentRef.current,
							selectedMarkerId: markerId,
						});
					},
				},
				{signal: controller.signal},
			),
			modelContext.registerTool(
				{
					name: 'add_marker',
					title: 'Add Studio marker',
					description:
						'Add a <Marker> to the current composition using the Studio action. get_markers shows the new marker immediately. Success means the marker was saved to source.',
					inputSchema: {
						type: 'object',
						properties: {
							from: {
								type: ['integer', 'null'],
								minimum: 0,
								description:
									'The zero-based composition frame to mark. null uses the current frame.',
							},
							durationInFrames: {
								type: 'integer',
								minimum: 1,
								default: 1,
								description:
									'The number of frames to mark, including the start frame.',
							},
							name: {
								type: ['string', 'null'],
								description:
									'The marker name in the inspector. null adds an unnamed marker.',
							},
							children: {
								type: ['string', 'null'],
								description: 'The note shown in the marker tooltip.',
							},
							color: {
								type: ['string', 'null'],
								description:
									'A CSS color for the marker. null uses the default color.',
							},
						},
						required: ['from', 'name', 'color'],
						additionalProperties: false,
					},
					annotations: {readOnlyHint: false},
					execute: async ({
						from,
						durationInFrames = 1,
						name,
						children = null,
						color,
					}) => {
						if (
							from !== null &&
							(typeof from !== 'number' || !Number.isInteger(from) || from < 0)
						) {
							throw new Error('from must be a non-negative integer or null.');
						}

						if (
							typeof durationInFrames !== 'number' ||
							!Number.isInteger(durationInFrames) ||
							durationInFrames < 1
						) {
							throw new Error('durationInFrames must be a positive integer.');
						}

						if (name !== null && typeof name !== 'string') {
							throw new Error('name must be a string or null.');
						}

						if (children !== null && typeof children !== 'string') {
							throw new Error('children must be a string or null.');
						}

						if (
							color !== null &&
							(typeof color !== 'string' || color.length === 0)
						) {
							throw new Error('color must be a non-empty string or null.');
						}

						const composition = resolvedCompositionRef.current;
						if (composition === null) {
							throw new Error('No composition is currently selected.');
						}

						const marker = {
							from: from ?? getCurrentFrame(),
							durationInFrames,
							name: name || null,
							children: children || null,
							color,
						};
						if (marker.from >= composition.durationInFrames) {
							throw new Error(
								`from must be less than the composition duration of ${composition.durationInFrames} frames.`,
							);
						}

						const result = await addMarkerRef.current({
							...marker,
							rulerPreviewId: null,
						});
						if (!result.success) {
							throw new Error(result.reason);
						}

						return {
							currentContent: currentContentRef.current,
							marker: {
								...marker,
								color: color ?? Internals.DEFAULT_MARKER_COLOR,
							},
						};
					},
				},
				{signal: controller.signal},
			),
			modelContext.registerTool(
				{
					name: 'remove_marker',
					title: 'Remove Studio marker',
					description:
						'Delete the <Marker> element of a marker from the source using the same action as the Studio interface. Requires source editing to be available. A marker element that is rendered multiple times, for example in a loop, is removed with all of its instances. Success means the deletion was saved.',
					inputSchema: {
						type: 'object',
						properties: {
							markerId: {
								type: 'string',
								minLength: 1,
								description: 'The marker ID returned by get_markers.',
							},
						},
						required: ['markerId'],
						additionalProperties: false,
					},
					annotations: {readOnlyHint: false},
					execute: async ({markerId}) => {
						if (typeof markerId !== 'string' || markerId.length === 0) {
							throw new Error('markerId must be a non-empty string.');
						}

						if (currentCompositionRef.current === null) {
							throw new Error('No composition is currently selected.');
						}

						if (
							!timelineSelectionRef.current.canSelect ||
							!isStudioInteractivityEnabled()
						) {
							throw new Error('Studio source editing is unavailable.');
						}

						const markers = getCurrentMarkers();
						const target = markers.find(
							({marker}) => marker.markerId === markerId,
						);
						if (!target) {
							throw new Error(
								`Marker ${markerId} not found in the current composition.`,
							);
						}

						const {nodePathInfo} = target;
						if (nodePathInfo === null) {
							throw new Error(
								`The source for marker ${markerId} is unavailable.`,
							);
						}

						const key = getTimelineSelectionKey({type: 'marker', nodePathInfo});
						return {
							currentContent: currentContentRef.current,
							removedMarkerIds: await removeMarkers(
								markers.filter(
									(candidate) =>
										candidate.nodePathInfo !== null &&
										getTimelineSelectionKey({
											type: 'marker',
											nodePathInfo: candidate.nodePathInfo,
										}) === key,
								),
							),
						};
					},
				},
				{signal: controller.signal},
			),
			modelContext.registerTool(
				{
					name: 'clear_markers',
					title: 'Clear Studio markers',
					description:
						'Delete every <Marker> element mounted in the current Remotion Studio composition from the source in one undoable edit. Requires source editing to be available. Success means the deletions were saved.',
					inputSchema: {
						type: 'object',
						properties: {},
						additionalProperties: false,
					},
					annotations: {readOnlyHint: false},
					execute: async () => {
						if (currentCompositionRef.current === null) {
							throw new Error('No composition is currently selected.');
						}

						if (
							!timelineSelectionRef.current.canSelect ||
							!isStudioInteractivityEnabled()
						) {
							throw new Error('Studio source editing is unavailable.');
						}

						return {
							currentContent: currentContentRef.current,
							removedMarkerIds: await removeMarkers(getCurrentMarkers()),
						};
					},
				},
				{signal: controller.signal},
			),
			modelContext.registerTool(
				{
					name: 'play',
					title: 'Play Studio preview',
					description:
						'Start playing the current Remotion Studio composition or ready audio/video asset or render-output preview from the current frame.',
					inputSchema: {
						type: 'object',
						properties: {},
						additionalProperties: false,
					},
					annotations: {readOnlyHint: false},
					execute: async () => {
						const target = requireCurrentPlaybackTarget();
						const {durationInFrames} = target;

						if (target.type === 'timeline' && durationInFrames <= 1) {
							throw new Error(
								'The current preview has only one frame and cannot play.',
							);
						}

						if (target.type === 'output') {
							await target.output.play();
							if (
								getRenderOutputPlaybackTarget(
									compositionManagerRef.current.canvasContent,
								) !== target.output
							) {
								target.output.pause();
								throw new Error(
									'The rendered output preview changed while playback was starting.',
								);
							}

							return {
								currentContent: currentContentRef.current,
								playing: target.output.getState().playing,
							};
						}

						if (Internals.timeValueRef.current === null) {
							throw new Error('Studio playback controls are not ready.');
						}

						play();
						return Promise.resolve({
							currentContent: currentContentRef.current,
							playing: true,
						});
					},
				},
				{signal: controller.signal},
			),
			modelContext.registerTool(
				{
					name: 'pause',
					title: 'Pause Studio preview',
					description:
						'Pause the current Remotion Studio composition or ready audio/video asset or render-output preview at the current frame.',
					inputSchema: {
						type: 'object',
						properties: {},
						additionalProperties: false,
					},
					annotations: {readOnlyHint: false},
					execute: () => {
						const target = requireCurrentPlaybackTarget();
						if (target.type === 'output') {
							target.output.pause();
						} else if (target.durationInFrames > 1) {
							if (Internals.timeValueRef.current === null) {
								throw new Error('Studio playback controls are not ready.');
							}

							pause();
						}

						return Promise.resolve({
							currentContent: currentContentRef.current,
							playing: false,
						});
					},
				},
				{signal: controller.signal},
			),
			modelContext.registerTool(
				{
					name: 'mute',
					title: 'Mute Studio preview',
					description:
						'Mute audio playback for the current Remotion Studio composition or ready audio/video asset or render-output preview.',
					inputSchema: {
						type: 'object',
						properties: {},
						additionalProperties: false,
					},
					annotations: {readOnlyHint: false},
					execute: () => {
						const target = requireCurrentPlaybackTarget();

						if (target.type === 'output') target.output.setMuted(true);
						else {
							setPlayerMuted(true);
							persistMuteOption(true);
						}

						return Promise.resolve({
							currentContent: currentContentRef.current,
							muted: true,
						});
					},
				},
				{signal: controller.signal},
			),
			modelContext.registerTool(
				{
					name: 'unmute',
					title: 'Unmute Studio preview',
					description:
						'Unmute audio playback for the current Remotion Studio composition or ready audio/video asset or render-output preview.',
					inputSchema: {
						type: 'object',
						properties: {},
						additionalProperties: false,
					},
					annotations: {readOnlyHint: false},
					execute: () => {
						const target = requireCurrentPlaybackTarget();

						if (target.type === 'output') target.output.setMuted(false);
						else {
							setPlayerMuted(false);
							persistMuteOption(false);
						}

						return Promise.resolve({
							currentContent: currentContentRef.current,
							muted: false,
						});
					},
				},
				{signal: controller.signal},
			),
			modelContext.registerTool(
				{
					name: 'set_volume',
					title: 'Set Studio preview volume',
					description:
						'Set playback volume from 0 to 1 for the current composition or ready audio/video preview in any Studio mode. Render-output volume is local to the mounted output. This does not change source audio settings or the muted state.',
					inputSchema: {
						type: 'object',
						properties: {
							volume: {
								type: 'number',
								minimum: 0,
								maximum: 1,
								description:
									'Playback volume from 0 (silent) to 1 (full volume).',
							},
						},
						required: ['volume'],
						additionalProperties: false,
					},
					annotations: {readOnlyHint: false},
					execute: ({volume}) => {
						if (
							typeof volume !== 'number' ||
							!Number.isFinite(volume) ||
							volume < 0 ||
							volume > 1
						) {
							throw new Error(
								'volume must be a finite number between 0 and 1.',
							);
						}

						const target = requireCurrentPlaybackTarget();
						if (target.type === 'output') target.output.setVolume(volume);
						else {
							mediaVolumeRef.current = volume;
							setMediaVolume(volume);
						}

						return Promise.resolve({
							currentContent: currentContentRef.current,
							volume,
						});
					},
				},
				{signal: controller.signal},
			),
			modelContext.registerTool(
				{
					name: 'set_timeline_zoom',
					title: 'Set Studio timeline zoom',
					description:
						'Set the timeline zoom for the current Remotion Studio composition or ready audio/video asset preview. Use 0 for fully zoomed out and 1 for the maximum zoom supported by the preview duration.',
					inputSchema: {
						type: 'object',
						properties: {
							zoom: {
								type: 'number',
								minimum: 0,
								maximum: 1,
								description:
									'The normalized timeline zoom, from 0 (fully zoomed out) to 1 (maximum zoom).',
							},
						},
						required: ['zoom'],
						additionalProperties: false,
					},
					annotations: {readOnlyHint: false},
					execute: ({zoom}) => {
						if (
							typeof zoom !== 'number' ||
							!Number.isFinite(zoom) ||
							zoom < 0 ||
							zoom > 1
						) {
							throw new Error('zoom must be a finite number between 0 and 1.');
						}

						const target = requireCurrentPlaybackTarget();
						if (target.type === 'output') {
							throw new Error(
								'Render-output previews do not have timeline zoom.',
							);
						}

						const {id, durationInFrames} = target;
						if (durationInFrames <= 1) {
							throw new Error(
								'The current preview has only one frame and has no timeline zoom.',
							);
						}

						const timelineViewportWidth =
							scrollableRef.current?.clientWidth ?? 0;
						const minZoom = getTimelineMinZoom({
							durationInFrames,
							timelineViewportWidth,
						});
						const timelineZoom = clampTimelineZoom({
							zoom: normalizedToTimelineZoom({
								normalized: zoom,
								minZoom,
							}),
							durationInFrames,
							timelineViewportWidth,
						});
						setTimelineZoom(id, () => timelineZoom, {
							anchorFrame: null,
							anchorContentX: null,
							anchorViewportX: null,
						});

						return Promise.resolve({
							currentContent: currentContentRef.current,
							timelineZoom: timelineZoomToNormalized({
								zoom: timelineZoom,
								minZoom,
							}),
						});
					},
				},
				{signal: controller.signal},
			),
			modelContext.registerTool(
				{
					name: 'set_looping',
					title: 'Set Studio looping',
					description:
						'Enable or disable looping for the current Remotion Studio composition or ready audio/video preview. Render-output looping is local to the mounted output; composition and asset looping updates the Loop control and saved playback preference.',
					inputSchema: {
						type: 'object',
						properties: {
							looping: {
								type: 'boolean',
								description: 'Whether playback should loop at the end.',
							},
						},
						required: ['looping'],
						additionalProperties: false,
					},
					annotations: {readOnlyHint: false},
					execute: ({looping}) => {
						if (typeof looping !== 'boolean') {
							throw new Error('looping must be a boolean.');
						}

						const target = requireCurrentPlaybackTarget();
						const {durationInFrames} = target;
						if (target.type === 'timeline' && durationInFrames <= 1) {
							throw new Error(
								'The current preview has only one frame and cannot loop.',
							);
						}

						if (target.type === 'output') {
							target.output.setLoop(looping);
							return Promise.resolve({
								currentContent: currentContentRef.current,
								looping,
							});
						}

						if (loopSetterRef.current === null) {
							throw new Error('Studio playback controls are not ready.');
						}

						loopSetterRef.current(() => {
							persistLoopOption(looping);
							return looping;
						});
						return Promise.resolve({
							currentContent: currentContentRef.current,
							looping,
						});
					},
				},
				{signal: controller.signal},
			),
			modelContext.registerTool(
				{
					name: 'set_playback_rate',
					title: 'Set Studio playback rate',
					description:
						'Set the playback rate for the current Remotion Studio composition or ready audio/video preview. Negative values play backwards in compositions and assets; rendered outputs only support positive rates and keep their own rate.',
					inputSchema: {
						type: 'object',
						properties: {
							playbackRate: {
								type: 'number',
								enum: commonPlaybackRates,
								description:
									'The playback multiplier. Negative values play backwards.',
							},
						},
						required: ['playbackRate'],
						additionalProperties: false,
					},
					annotations: {readOnlyHint: false},
					execute: ({playbackRate}) => {
						if (
							typeof playbackRate !== 'number' ||
							!commonPlaybackRates.includes(playbackRate)
						) {
							throw new Error(
								`playbackRate must be one of: ${commonPlaybackRates.join(', ')}.`,
							);
						}

						const target = requireCurrentPlaybackTarget();
						if (target.type === 'output') {
							if (playbackRate < 0)
								throw new Error(
									'Render-output previews do not support reverse playback.',
								);
							target.output.setPlaybackRate(playbackRate);
							return Promise.resolve({
								currentContent: currentContentRef.current,
								playbackRate: target.output.getState().playbackRate,
							});
						}

						setPlaybackRate(() => playbackRate);
						persistPlaybackRate(playbackRate);
						return Promise.resolve({
							currentContent: currentContentRef.current,
							playbackRate,
						});
					},
				},
				{signal: controller.signal},
			),
			modelContext.registerTool(
				{
					name: 'seek_to_frame',
					title: 'Seek Studio timeline',
					description:
						'Seek the current Remotion Studio composition or ready audio/video asset or render-output preview to a frame. Frames past the end are clamped to the final frame. The timeline updates before the tool returns, but media may still be loading. Read get_playback_state for the preview frame rate and duration.',
					inputSchema: {
						type: 'object',
						properties: {
							frame: {
								type: 'integer',
								minimum: 0,
								description: 'The zero-based frame to seek to.',
							},
						},
						required: ['frame'],
						additionalProperties: false,
					},
					annotations: {readOnlyHint: false},
					execute: ({frame}) => {
						if (typeof frame !== 'number' || !Number.isInteger(frame)) {
							throw new Error('frame must be an integer.');
						}

						const target = requireCurrentPlaybackTarget();
						const {durationInFrames} = target;
						if (
							target.type !== 'output' &&
							durationInFrames > 1 &&
							Internals.timeValueRef.current === null
						) {
							throw new Error('Studio playback controls are not ready.');
						}

						const currentFrame = Math.min(
							Math.max(0, frame),
							durationInFrames - 1,
						);
						if (target.type === 'output') {
							target.output.seekToFrame(currentFrame);
						} else {
							flushSync(() => seek(currentFrame));
						}

						return Promise.resolve({
							currentFrame,
							currentContent: currentContentRef.current,
						});
					},
				},
				{signal: controller.signal},
			),
		]).catch(() => undefined);

		return () => {
			controller.abort();
		};
	}, [
		addCaptionJob,
		audioLevels,
		setAudioLevelsVisible,
		addVideoMattingJob,
		cancelClientJob,
		calculateTimeline,
		compositionManagerRef,
		getSplitters,
		guidesListRef,
		isPlaying,
		openSettings,
		propStatusesRef,
		removeGuide,
		renderQueueActions,
		renderJobRetry,
		revealBufferingHandle,
		selectComposition,
		sequencesRef,
		setEditorShowGuides,
		commitGuide,
		setMediaVolume,
		setPlaybackRate,
		setPlayerMuted,
		setSplitterPosition,
		setTimelineZoom,
		timelineSelectionRef,
		updateGuidePosition,
	]);

	return (
		<WebMcpSelectionSync
			getCurrentSelectionRef={getCurrentSelectionRef}
			selectedSequenceRef={selectedSequenceRef}
		/>
	);
};
