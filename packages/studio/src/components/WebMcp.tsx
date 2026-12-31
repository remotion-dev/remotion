import {PlayerInternals} from '@remotion/player';
import {
	EditorInternals,
	findEditorLayers,
	getCanvasSelectableOutlines,
	getEditorMarkers,
} from '@remotion/sdk';
import {isValidPackageName} from '@remotion/studio-shared';
import {
	createContext,
	useContext,
	useLayoutEffect,
	useState,
	useEffect,
	useMemo,
	useRef,
	type FC,
	type MutableRefObject,
} from 'react';
import {flushSync} from 'react-dom';
import {Internals, staticFile} from 'remotion';
import {installPackages} from '../api/install-package';
import {restartStudio} from '../api/restart-studio';
import {shutDownStudio} from '../api/shut-down-studio';
import {getCurrentErrors} from '../error-overlay/current-error';
import {canUseEffectOperations} from '../helpers/browser-studio-operations';
import {useTimelineCalculator} from '../helpers/calculate-timeline';
import {createFolderTree} from '../helpers/create-folder-tree';
import {getStaticAsset} from '../helpers/detect-asset';
import {
	formatContextForAgents,
	getRelativeFileLocation,
} from '../helpers/format-file-location';
import {getAssetPreviewType} from '../helpers/get-preview-file-type';
import {
	clampTimelineZoom,
	getTimelineMinZoom,
	getTimelineZoom,
	normalizedToTimelineZoom,
	timelineZoomToNormalized,
} from '../helpers/get-timeline-max-zoom';
import type {EditorLayer} from '../helpers/get-timeline-sequence-sort-key';
import {isStudioInteractivityEnabled} from '../helpers/interactivity-enabled';
import {isSpecialTab} from '../helpers/is-special-tab';
import {
	applyOptimisticCompositionOperations,
	getActiveOptimisticCompositionOperations,
} from '../helpers/optimistic-composition-operations';
import {
	getProjectedEffectPropStatuses,
	projectEffectSequence,
} from '../helpers/optimistic-effect-projection';
import {
	useResponsiveSidebarStatus,
	useSetInspectorVisible,
} from '../helpers/use-responsive-sidebar-status';
import {AudioLevelsContext} from '../state/audio-levels';
import {EditorShowGuidesContext, type Guide} from '../state/editor-guides';
import {EditorPanelContext, EditorPanelsContext} from '../state/editor-panels';
import {useTimelineInOutFramePosition} from '../state/in-out';
import {persistLoopOption} from '../state/loop';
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
import {useSettings} from './SettingsContext';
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
import {getMarkerCommentState} from './Timeline/marker-comment-state';
import {parseKeyframeFieldFromNodePath} from './Timeline/parse-keyframe-field-from-node-path';
import {getMarkerId, getOptimisticMarkers} from './Timeline/pending-markers';
import {
	getPendingSequenceSplits,
	isSequenceSplitPending,
} from './Timeline/pending-sequence-splits';
import {getLayerKeyframeTiming} from './Timeline/sequence-keyframe-timing';
import {shouldShowTrackInTimeline} from './Timeline/should-show-track-in-timeline';
import {useTimelineRefs} from './Timeline/timeline-refs';
import {
	getTimelineSelectionIndex,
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
import {useUpdateStatus} from './UpdateStatusContext';
import {useStaticFiles} from './use-static-files';
import {VIDEO_MATTING_PACKAGE} from './VideoMatting/video-matting-capability';
import {
	getWebMcpTools,
	requireAssetPath,
	serializeContent,
	type WebMcpModelContext,
	type ScopedTool,
} from './webmcp-workspace';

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
		} else if (
			selectedItem.type === 'sequence-prop' ||
			selectedItem.type === 'marker-prop'
		) {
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
			name = getKeyframeContextName(
				selectedItem,
				getLayerKeyframeTiming(track.sequence),
				propStatuses.current,
			);
		}

		return formatContextForAgents({
			location: currentResolvedLocation,
			name,
			root: window.remotion_cwd,
		});
	};

	selectedSequenceRef.current =
		track === null ||
		(selectedItem && EditorInternals.isMarkerSelection(selectedItem))
			? null
			: serializeSequence(track);

	return null;
};

const useWebMcpPanelState = () => {
	const {scrollableRef, loopRef} = useTimelineRefs();
	const {getCurrentFrame, isPlaying, play, pause, seek} =
		PlayerInternals.usePlayerMethods();
	const tabId = useContext(EditorPanelContext)?.selected?.tabId ?? null;
	const inspector = useResponsiveSidebarStatus('right');
	const setInspectorVisible = useSetInspectorVisible();

	const {getSplitters, setSplitterPosition} = useContext(
		SplitterImperativeContext,
	);
	const {
		visible: audioLevelsVisible,
		setVisible: setAudioLevelsVisible,
		levels: audioLevels,
	} = useContext(AudioLevelsContext);
	const calculateTimeline = useTimelineCalculator();
	const compactSeries = useCompactSeries();
	const revealBufferingHandle = useRevealBufferingHandle();
	const {addCaptionJob, addVideoMattingJob, captionJobs, cancelClientJob} =
		useContext(RenderQueueContext);
	const renderQueueActions = useContext(RenderQueueActionsContext);
	const renderJobRetry = useRenderJobRetry();
	const staticFiles = useStaticFiles();
	const {studioRuntimeConfig} = useSettings();
	const {updateNotification} = useUpdateStatus();
	const timelineSelectionRef = useCurrentTimelineSelectionStateAsRef();
	const commitGuide = useCommitGuide();
	const removeGuide = useRemoveGuide();
	const updateGuidePosition = useUpdateGuidePosition();
	const {addMarker} = useAddMarker();
	const getCurrentSelectionRef = useRef<() => string | null>(() => null);
	const selectedSequenceRef = useRef<WebMcpSequence | null>(null);
	const {canvasContent, compositions, folders, currentAssetMetadata} =
		useContext(Internals.CompositionManager);
	const video = Internals.useVideo();
	const playbackRange = useTimelineInOutFramePosition();
	const {playbackRate: currentPlaybackRate, setPlaybackRate} =
		Internals.usePlaybackRate();
	const {mediaVolume, playerMuted} = useContext(Internals.MediaVolumeContext);
	const {setPlayerMuted, setMediaVolume} = useContext(
		Internals.SetMediaVolumeContext,
	);
	const {setZoom: setTimelineZoom, zoom: timelineZoomMap} =
		useContext(TimelineZoomCtx);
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
	const currentContent = canvasContent ? serializeContent(canvasContent) : null;
	const currentComposition = currentCompositionDefinition?.id ?? null;
	const inspectorVisible =
		!isSpecialTab(canvasContent) && inspector === 'expanded';
	const portal = Internals.useCompositionPortal();
	const resolvedComposition = video?.id === currentComposition ? video : null;
	const playbackTarget = resolvedComposition ?? currentAssetMetadata;
	const isPreviewReady = () =>
		playbackTarget !== null &&
		!getCurrentErrors().some((error) => error.tabId === tabId);

	const requireCurrentPlaybackTarget = () => {
		if (playbackTarget === null) {
			const content = canvasContent;
			throw new Error(
				content?.type === 'output' || content?.type === 'output-blob'
					? 'The current render output does not have a ready audio or video preview.'
					: content?.type === 'asset'
						? 'The current asset does not have a ready audio or video preview.'
						: 'No composition or ready audio/video preview is currently selected.',
			);
		}

		return playbackTarget;
	};

	const getCurrentTimeline = () => {
		const composition = resolvedComposition;
		if (composition === null) {
			return [];
		}

		return calculateTimeline({
			sequences: sequencesRef.current,
			overrideIdsToNodePaths: overrideIdToNodePathMappings,
			compositions,
			showConnectedCompositionChildren: compactSeries,
		})
			.tracks.filter((timelineTrack) =>
				shouldShowTrackInTimeline(timelineTrack, composition.durationInFrames),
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
		const compositionId = currentComposition;
		if (compositionId === null) {
			return [];
		}

		const {keys: selectedKeys} = getTimelineSelectionIndex(
			timelineSelectionRef.current.selectedItems,
		);
		const mounted =
			resolvedComposition === null
				? []
				: getEditorMarkers(
						calculateTimeline({
							sequences: sequencesRef.current,
							overrideIdsToNodePaths: overrideIdToNodePathMappings,
							compositions,
							showConnectedCompositionChildren: compactSeries,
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
							...getMarkerCommentState(
								nodePathInfo?.sequenceSubscriptionKey ?? null,
							),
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
		if (markers.some(({marker}) => marker.editing || marker.saving)) {
			throw new Error(
				'A marker comment is being edited or saved. Refresh get_markers and try again when it is ready.',
			);
		}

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

		return markers.flatMap(({marker, nodePathInfo}) =>
			nodePathInfo === null ? [] : [marker.markerId],
		);
	};

	return {
		getSplitters,
		setSplitterPosition,
		audioLevelsVisible,
		setAudioLevelsVisible,
		audioLevels,
		calculateTimeline,
		revealBufferingHandle,
		addCaptionJob,
		addVideoMattingJob,
		captionJobs,
		cancelClientJob,
		renderQueueActions,
		renderJobRetry,
		staticFiles,
		elementLibraries: studioRuntimeConfig?.elementLibraries ?? [],
		updateNotification,
		timelineSelectionRef,
		commitGuide,
		removeGuide,
		updateGuidePosition,
		addMarker,
		getCurrentSelectionRef,
		selectedSequenceRef,
		compositions,
		folders,
		playbackRange,
		currentPlaybackRate,
		setPlaybackRate,
		mediaVolume,
		playerMuted,
		setPlayerMuted,
		setMediaVolume,
		setTimelineZoom,
		timelineZoomMap,
		editorShowGuides,
		guidesListRef,
		setEditorShowGuides,
		sequencesRef,
		propStatusesRef,
		overrideIdToNodePathMappings,
		currentCompositionDefinition,
		currentContent,
		currentComposition,
		portal,
		resolvedComposition,
		playbackTarget,
		isPreviewReady,
		requireCurrentPlaybackTarget,
		getCurrentTimeline,
		getCurrentMarkers,
		removeMarkers,
		scrollableRef,
		loopRef,
		getCurrentFrame,
		isPlaying,
		play,
		pause,
		seek,
		inspectorVisible,
		setInspectorVisible,
		tabId,
	};
};

type WebMcpPanelState = ReturnType<typeof useWebMcpPanelState>;

const PanelStates = createContext<Map<string, WebMcpPanelState> | null>(null);

export const WebMcpProvider: FC<{readonly children: React.ReactNode}> = ({
	children,
}) => {
	const workspace = useContext(EditorPanelsContext);
	const workspaceRef = useRef(workspace);
	const [states] = useState(() => new Map<string, WebMcpPanelState>());
	const {modelContext} = document as Document & {
		readonly modelContext?: WebMcpModelContext;
	};
	const enabled = typeof modelContext?.registerTool === 'function';

	useLayoutEffect(() => {
		workspaceRef.current = workspace;
	}, [workspace]);

	useEffect(() => {
		if (!enabled) {
			return;
		}

		const controller = new AbortController();
		const tools = getWebMcpTools({
			workspace: workspaceRef,
			states,
			tools: studioTools,
		});
		Promise.all(
			tools.map((tool) =>
				modelContext.registerTool(tool, {signal: controller.signal}),
			),
		).catch(() => undefined);

		return () => controller.abort();
	}, [enabled, modelContext, states]);

	return (
		<PanelStates.Provider value={enabled ? states : null}>
			{children}
		</PanelStates.Provider>
	);
};

const PublishWebMcpPanel: FC<{
	readonly states: Map<string, WebMcpPanelState>;
}> = ({states}) => {
	const {instanceId} = useContext(EditorPanelContext)!;
	const state = useWebMcpPanelState();
	useLayoutEffect(() => {
		states.set(instanceId, state);
		return () => {
			states.delete(instanceId);
		};
	}, [instanceId, state, states]);

	return (
		<WebMcpSelectionSync
			getCurrentSelectionRef={state.getCurrentSelectionRef}
			selectedSequenceRef={state.selectedSequenceRef}
		/>
	);
};

export const WebMcpPanel: FC = () => {
	const states = useContext(PanelStates);
	return states ? <PublishWebMcpPanel states={states} /> : null;
};

const studioTools: ScopedTool<WebMcpPanelState>[] = [
	{
		scope: 'studio',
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
			if (typeof packageName !== 'string' || !isValidPackageName(packageName)) {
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
	{
		scope: 'studio',
		name: 'transcribe_asset',
		title: 'Transcribe Studio asset',
		description:
			'Queue transcription of an audio or video asset from the public folder into Remotion Caption[] JSON. A successful response acknowledges queuing. Read get_transcription_jobs for progress and the outcome.',
		inputSchema: {
			type: 'object',
			properties: {
				assetPath: {
					type: 'string',
					description:
						'Exact path relative to public/. Use the assetPath from get_workspace.',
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
			required: ['assetPath'],
			additionalProperties: false,
		},
		annotations: {readOnlyHint: false},
		execute: async (input, {addCaptionJob, staticFiles}) => {
			const assetPath = requireAssetPath(input.assetPath, staticFiles);
			const asset = await getStaticAsset(assetPath);
			const fileType = getAssetPreviewType(assetPath, asset?.assetType ?? null);
			if (fileType !== 'audio' && fileType !== 'video') {
				throw new Error('The transcription asset must be audio or video.');
			}

			if (!isOptionalPackageInstalled(WHISPER_WEBGPU_PACKAGE)) {
				return missingOptionalPackageResult(WHISPER_WEBGPU_PACKAGE);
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
				throw new Error('forceFullSequences and doSample must be booleans.');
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
	{
		scope: 'studio',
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
		execute: (_, {captionJobs}) =>
			Promise.resolve({
				jobs: captionJobs.map((job) => ({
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
	{
		scope: 'studio',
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
		execute: ({jobId}, {captionJobs, cancelClientJob}) => {
			if (typeof jobId !== 'string' || jobId.length === 0) {
				throw new Error('jobId must be a non-empty string.');
			}

			const job = captionJobs.find((item) => item.id === jobId);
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
	{
		scope: 'studio',
		name: 'remove_video_background',
		title: 'Remove video background',
		description:
			'Remove the background from a video asset in the public folder and add the job to the Renders tab.',
		inputSchema: {
			type: 'object',
			properties: {
				assetPath: {
					type: 'string',
					description:
						'Exact path relative to public/. Use the assetPath from get_workspace.',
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
			required: ['assetPath'],
			additionalProperties: false,
		},
		annotations: {readOnlyHint: false},
		execute: async (input, {addVideoMattingJob, staticFiles}) => {
			const assetPath = requireAssetPath(input.assetPath, staticFiles);
			const asset = await getStaticAsset(assetPath);
			if (
				getAssetPreviewType(assetPath, asset?.assetType ?? null) !== 'video'
			) {
				throw new Error('The input asset must be a video.');
			}

			if (!isOptionalPackageInstalled(VIDEO_MATTING_PACKAGE)) {
				return missingOptionalPackageResult(VIDEO_MATTING_PACKAGE);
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
			const baseName = getDefaultOutputBaseName(src, displayName, 'video');
			const outputPath = input.outputPath ?? `${baseName}-no-background.webm`;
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
	{
		scope: 'studio',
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
	{
		scope: 'studio',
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
	{
		scope: 'studio',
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
		execute: (_, {renderQueueActions, renderJobRetry}) => {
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
	{
		scope: 'studio',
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
		execute: ({jobId}, {renderJobRetry}) => {
			if (typeof jobId !== 'string' || jobId.length === 0) {
				throw new Error('jobId must be a non-empty string.');
			}

			return Promise.resolve({
				jobId,
				...renderJobRetry.openRenderJobSettings(jobId),
			});
		},
	},
	{
		scope: 'studio',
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
		execute: async ({jobId}, {renderQueueActions}) => {
			if (typeof jobId !== 'string' || jobId.length === 0) {
				throw new Error('jobId must be a non-empty string.');
			}

			const result = await renderQueueActions.cancelJob(jobId);
			return {jobId, ...result};
		},
	},
	{
		scope: 'studio',
		name: 'get_errors',
		title: 'Get Studio errors',
		description:
			'Read every visible Studio error and its symbolicated stack when available. Panel errors include panelId and tabId. Workspace errors have null IDs.',
		inputSchema: {
			type: 'object',
			properties: {},
			additionalProperties: false,
		},
		annotations: {readOnlyHint: true},
		execute: async () => ({
			errors: await Promise.all(
				getCurrentErrors().map(
					async ({panelId, tabId, error, symbolication}) => ({
						panelId,
						tabId,
						name: error.name,
						message: error.message,
						stack: error.stack ?? null,
						symbolicatedStackFrames:
							(await symbolication.catch(() => null))?.stackFrames ?? null,
					}),
				),
			),
		}),
	},
	{
		scope: 'studio',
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
		execute: (_, {compositions, folders}) => {
			const snapshot = {
				compositions,
				folders,
			};
			const tree = applyOptimisticCompositionOperations({
				items: createFolderTree(snapshot.compositions, snapshot.folders, {}),
				operations: getActiveOptimisticCompositionOperations(snapshot),
				foldersExpanded: {},
			});
			return Promise.resolve({
				compositions: serializeCompositionTree(tree),
			});
		},
	},
	{
		scope: 'studio',
		name: 'get_update_notification',
		title: 'Get Studio update notification',
		description:
			'Read the update indicator on the Settings button. Returns null for the type when no notification is visible.',
		inputSchema: {
			type: 'object',
			properties: {},
			additionalProperties: false,
		},
		annotations: {readOnlyHint: true},
		execute: (_, {updateNotification}) =>
			Promise.resolve({type: updateNotification?.type ?? null}),
	},
	{
		scope: 'studio',
		name: 'hide_update_until_tomorrow',
		title: 'Hide Studio update until tomorrow',
		description:
			'Hide the update indicator until Studio next loads after local midnight. Requires a connected interactive Studio. Updates remain available in Settings.',
		inputSchema: {
			type: 'object',
			properties: {},
			additionalProperties: false,
		},
		annotations: {readOnlyHint: false},
		execute: (_, {updateNotification}) => {
			if (!updateNotification) {
				throw new Error('No update notification is visible.');
			}

			const hiddenUntil = flushSync(updateNotification.hideUntilTomorrow);
			return Promise.resolve({hiddenUntil});
		},
	},
	{
		scope: 'panel',
		name: 'get_sequences',
		title: 'Get Studio sequences',
		description:
			'Read the mounted sequences in the current Remotion Studio timeline, including their IDs, hierarchy, timing, effects, source stack, selection availability, and pending timing edits, duplication, splitting, or effect edits. Project-wide pendingSourceEdits include source nodes that are temporarily unmounted during refresh.',
		inputSchema: {
			type: 'object',
			properties: {},
			additionalProperties: false,
		},
		annotations: {readOnlyHint: true},
		execute: (
			_,
			{
				timelineSelectionRef,
				propStatusesRef,
				currentContent,
				currentComposition,
				getCurrentTimeline,
			},
		) => {
			const compositionId = currentComposition;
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
			const canDeleteEffects =
				timelineSelectionRef.current.canSelect && canUseEffectOperations();
			return Promise.resolve({
				currentContent,
				pendingSourceEdits: {
					timingEdits: getPendingTimelineTimingEdits(),
					duplications: getPendingSequenceDuplications(),
					splits: getPendingSequenceSplits().map(
						({absolutePath, nodePath, splitFrame}) => ({
							absolutePath,
							nodePath,
							sourceFrame: splitFrame,
						}),
					),
					effectEdits: pendingEffectEdits,
				},
				sequences:
					compositionId === null
						? []
						: getCurrentTimeline().map((track) => {
								const nodePath =
									track.nodePathInfo?.sequenceSubscriptionKey ?? null;
								const effectItems =
									nodePath && track.sequence.effects.length > 0
										? Internals.OptimisticEffects.getItems(nodePath, null)
										: null;
								return {
									...serializeSequence(track),
									splitting:
										track.nodePathInfo !== null &&
										isSequenceSplitPending(track.nodePathInfo),
									duplicating:
										track.nodePathInfo !== null &&
										isSequenceDuplicationPending(track.nodePathInfo),
									effects: track.sequence.effects.map((effect, effectIndex) => {
										const effectId = effectItems?.[effectIndex]?.id ?? null;
										const status = nodePath
											? getProjectedEffectPropStatuses({
													propStatuses: propStatusesRef.current,
													nodePath,
													effectIndex,
												})
											: null;
										return {
											effectIndex,
											effectId,
											type: effect.type,
											label: effect.label,
											canDelete:
												effectId !== null &&
												canDeleteEffects &&
												status?.type === 'can-update-effect',
										};
									}),
								};
							}),
			});
		},
	},
	{
		scope: 'source',
		name: 'delete_effect',
		title: 'Delete Studio effect',
		description:
			'Delete an effect from a sequence using the same action as the Studio interface. Use the effectId from get_sequences to identify the effect. This edits the source and affects every runtime instance of that source node. Success means the deletion was saved; the preview may still be refreshing.',
		inputSchema: {
			type: 'object',
			properties: {
				sequenceId: {
					type: 'string',
					minLength: 1,
					description: 'The sequence ID returned by get_sequences.',
				},
				effectId: {
					type: 'string',
					minLength: 1,
					description: 'The effect ID returned by get_sequences.',
				},
			},
			required: ['sequenceId', 'effectId'],
			additionalProperties: false,
		},
		annotations: {readOnlyHint: false},
		execute: async (
			{sequenceId, effectId},
			{
				timelineSelectionRef,
				propStatusesRef,
				currentComposition,
				getCurrentTimeline,
			},
		) => {
			if (typeof sequenceId !== 'string' || sequenceId.length === 0) {
				throw new Error('sequenceId must be a non-empty string.');
			}

			if (typeof effectId !== 'string' || effectId.length === 0) {
				throw new Error('effectId must be a non-empty string.');
			}

			if (currentComposition === null) {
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

			const effectIndex = Internals.OptimisticEffects.getItems(
				nodePath,
				null,
			).findIndex((effect) => effect.id === effectId);
			if (!track.sequence.effects[effectIndex]) {
				throw new Error(
					`Effect ${effectId} not found on sequence ${sequenceId}.`,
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
			return {sequenceId, effectId, ...result};
		},
	},
	{
		scope: 'source',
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
		execute: async (
			{sequenceId, confirmProgrammaticDuplication},
			{timelineSelectionRef, currentComposition, getCurrentTimeline, tabId},
		) => {
			if (typeof sequenceId !== 'string' || sequenceId.length === 0) {
				throw new Error('sequenceId must be a non-empty string.');
			}

			if (typeof confirmProgrammaticDuplication !== 'boolean') {
				throw new Error('confirmProgrammaticDuplication must be a boolean.');
			}

			if (currentComposition === null) {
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
				tabId,
			);
			return {sequenceId, ...result};
		},
	},
	{
		scope: 'panel',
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
		execute: (
			{sequenceId},
			{
				timelineSelectionRef,
				currentContent,
				currentComposition,
				getCurrentTimeline,
			},
		) => {
			if (typeof sequenceId !== 'string' || sequenceId.length === 0) {
				throw new Error('sequenceId must be a non-empty string.');
			}

			const compositionId = currentComposition;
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
				currentContent,
				selectedSequence: serializeSequence(timelineTrack),
			});
		},
	},
	{
		scope: 'panel',
		name: 'get_composition',
		title: 'Get Studio composition',
		description:
			'Read the ID, source stack, duration, dimensions and frame rate of the composition open in Remotion Studio. Metadata is null outside a composition. Use get_playback_state for the playhead.',
		inputSchema: {
			type: 'object',
			properties: {},
			additionalProperties: false,
		},
		annotations: {readOnlyHint: true},
		execute: (_, {currentCompositionDefinition, resolvedComposition}) => {
			const composition = currentCompositionDefinition;
			if (composition === null) {
				return Promise.resolve({
					compositionId: null,
					stack: null,
					durationInFrames: null,
					height: null,
					width: null,
					fps: null,
				});
			}

			const metadata = resolvedComposition;
			return Promise.resolve({
				compositionId: composition.id,
				stack: composition.stack,
				durationInFrames:
					metadata?.durationInFrames ?? composition.durationInFrames ?? null,
				height: metadata?.height ?? composition.height ?? null,
				width: metadata?.width ?? composition.width ?? null,
				fps: metadata?.fps ?? composition.fps ?? null,
			});
		},
	},
	{
		scope: 'panel',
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
		execute: (
			_,
			{currentContent, portal, resolvedComposition, getCurrentFrame},
		) => {
			if (resolvedComposition === null) {
				return Promise.resolve({
					currentContent,
					currentFrame: null,
					html: null,
					htmlLength: null,
					truncated: false,
				});
			}

			const outerHtml = portal.getNode().outerHTML;
			return Promise.resolve({
				currentContent,
				currentFrame: getCurrentFrame(),
				html: outerHtml.slice(0, MAX_CANVAS_HTML_LENGTH),
				htmlLength: outerHtml.length,
				truncated: outerHtml.length > MAX_CANVAS_HTML_LENGTH,
			});
		},
	},
	{
		scope: 'panel',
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
		execute: async (
			_,
			{
				calculateTimeline,
				compositions,
				sequencesRef,
				overrideIdToNodePathMappings,
				currentContent,
				portal,
				resolvedComposition,
				getCurrentFrame,
			},
		) => {
			if (resolvedComposition === null) {
				return {
					currentContent,
					currentFrame: null,
					outlines: [],
				};
			}

			const currentFrame = getCurrentFrame();
			const selectableOutlines = getCanvasSelectableOutlines({
				layers: calculateTimeline({
					sequences: sequencesRef.current,
					overrideIdsToNodePaths: overrideIdToNodePathMappings,
					compositions,
				}).tracks,
				frame: currentFrame,
				resolveSequenceNodePathInfo: null,
			});
			const portalNode = portal.getNode();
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
				currentContent,
				currentFrame,
				outlines: outlines.filter(
					(outline): outline is NonNullable<typeof outline> => outline !== null,
				),
			};
		},
	},
	{
		scope: 'studio',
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
	{
		scope: 'studio',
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
	{
		scope: 'studio',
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
			return getBufferingEvents({limit: 20, afterId: null, panelId: null});
		},
	},
	{
		scope: 'studio',
		name: 'get_buffering_events',
		title: 'Get buffering events',
		description:
			'Read recorded buffering episodes, contributing handles, owning layers, source locations, and creation stacks. Requires tracing enabled before reproduction through the Diagnostics panel or set_buffering_tracing. Returns up to 100 events, newest last. Available in every Studio mode.',
		inputSchema: {
			type: 'object',
			properties: {
				panelId: {
					type: 'string',
					description:
						'Only events recorded by this panel, even if it has closed.',
				},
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
		execute: ({limit = 20, afterId = null, panelId = null}) => {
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

			if (
				panelId !== null &&
				(typeof panelId !== 'string' || panelId.length === 0)
			) {
				throw new Error('panelId must be a non-empty string.');
			}

			return getBufferingEvents({limit, afterId, panelId});
		},
	},
	{
		scope: 'studio',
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
			return getBufferingEvents({limit: 20, afterId: null, panelId: null});
		},
	},
	{
		scope: 'panel',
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
		execute: (_, {audioLevelsVisible, audioLevels}) =>
			Promise.resolve({
				visible: audioLevelsVisible,
				levels: audioLevels.current,
			}),
	},
	{
		scope: 'panel',
		name: 'set_audio_levels_visible',
		title: 'Set Studio audio levels visibility',
		description:
			'Show or hide the Audio Levels panel to the right of the timeline. Saves the preference in this browser and works in every Studio mode.',
		inputSchema: {
			type: 'object',
			properties: {
				visible: {
					type: 'boolean',
					description: 'Whether the Audio Levels panel should be visible.',
				},
			},
			required: ['visible'],
			additionalProperties: false,
		},
		annotations: {readOnlyHint: false},
		execute: ({visible}, {setAudioLevelsVisible}) => {
			if (typeof visible !== 'boolean') {
				throw new Error('visible must be a boolean.');
			}

			flushSync(() => setAudioLevelsVisible(() => visible));

			return Promise.resolve({visible});
		},
	},
	{
		scope: 'panel',
		name: 'set_inspector_visible',
		title: 'Set inspector visibility',
		description:
			'Show or hide the inspector in one panel without changing focus. Read inspectorVisible from get_workspace. Unavailable on Elements, library, Settings and New tabs.',
		inputSchema: {
			type: 'object',
			properties: {
				visible: {
					type: 'boolean',
					description: 'Whether to show the inspector.',
				},
			},
			required: ['visible'],
			additionalProperties: false,
		},
		annotations: {readOnlyHint: false},
		execute: (
			{visible},
			{currentContent, inspectorVisible, setInspectorVisible},
		) => {
			if (typeof visible !== 'boolean') {
				throw new Error('visible must be a boolean.');
			}

			if (
				currentContent?.type === 'elements' ||
				currentContent?.type === 'element-library' ||
				currentContent?.type === 'settings' ||
				currentContent?.type === 'new'
			) {
				const {type} = currentContent;
				throw new Error(
					`The ${type[0].toUpperCase()}${type.slice(1)} tab has no inspector.`,
				);
			}

			if (visible !== inspectorVisible) {
				flushSync(() => setInspectorVisible(visible));
			}

			return Promise.resolve({visible});
		},
	},
	{
		scope: 'studio',
		name: 'get_splitters',
		title: 'Get Studio panel dividers',
		description:
			'List visible dividers, their kind, orientation, position and bounds in CSS pixels, and drag state. Shared dividers have a null panelId. For a panel boundary, the "between" field gives the adjacent panel IDs from left to right. Pass the divider id to set_splitter_position.',
		inputSchema: {
			type: 'object',
			properties: {},
			additionalProperties: false,
		},
		annotations: {readOnlyHint: true},
		execute: (_, {getSplitters}) =>
			Promise.resolve({splitters: getSplitters()}),
	},
	{
		scope: 'studio',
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
		execute: ({id, positionInPixels}, {setSplitterPosition}) => {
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
	{
		scope: 'panel',
		name: 'get_playback_state',
		title: 'Get Studio playback state',
		description:
			'Read previewReady, the playhead, frame rate, duration, marked range, playing state, audio state, playback rate, looping and normalized timeline zoom in one panel. Marked points are inclusive, with null for an unset boundary. Playback values are null for unsupported content or pending metadata. Use get_errors to inspect a failed preview.',
		inputSchema: {
			type: 'object',
			properties: {},
			additionalProperties: false,
		},
		annotations: {readOnlyHint: true},
		execute: (
			_,
			{
				playbackRange,
				currentPlaybackRate,
				mediaVolume,
				playerMuted,
				timelineZoomMap,
				currentContent,
				playbackTarget: target,
				isPreviewReady,
				scrollableRef,
				loopRef,
				getCurrentFrame,
				isPlaying,
			},
		) => {
			if (target === null) {
				return Promise.resolve({
					currentContent,
					currentFrame: null,
					previewReady: false,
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

			const {durationInFrames} = target;
			const range = playbackRange;
			const timelineViewportWidth = scrollableRef.current?.clientWidth ?? 0;
			const minZoom = getTimelineMinZoom({
				durationInFrames,
				timelineViewportWidth,
			});
			const timelineZoom = getTimelineZoom({
				durationInFrames,
				timelineViewportWidth,
				zoom: timelineZoomMap[target.id] ?? null,
			});

			return Promise.resolve({
				currentContent,
				currentFrame: getCurrentFrame(),
				previewReady: isPreviewReady(),
				fps: target.fps,
				durationInFrames: target.durationInFrames,
				inFrame: range?.inFrame ?? null,
				outFrame: range?.outFrame ?? null,
				playing: durationInFrames > 1 && isPlaying(),
				muted: playerMuted,
				volume: mediaVolume,
				playbackRate: currentPlaybackRate,
				looping: loopRef.current?.loop ?? null,
				timelineZoom: timelineZoomToNormalized({
					zoom: timelineZoom,
					minZoom,
				}),
			});
		},
	},
	{
		scope: 'panel',
		name: 'get_selection',
		title: 'Get Studio selection',
		description:
			'Read the current frame of the selected composition, asset, or render output and all selected timeline items. A single supported item also includes its source-code context from "Copy context for agents". The frame is null when there is no ready playhead.',
		inputSchema: {
			type: 'object',
			properties: {},
			additionalProperties: false,
		},
		annotations: {readOnlyHint: true},
		execute: (
			_,
			{
				calculateTimeline,
				timelineSelectionRef,
				getCurrentSelectionRef,
				selectedSequenceRef,
				sequencesRef,
				propStatusesRef,
				overrideIdToNodePathMappings,
				currentContent,
				playbackTarget,
				getCurrentFrame,
			},
		) => {
			const {selectedItems} = timelineSelectionRef.current;
			const selectedTracks = findEditorLayers({
				layers: selectedItems.some((item) => item.type !== 'guide')
					? calculateTimeline({
							sequences: sequencesRef.current,
							overrideIdsToNodePaths: overrideIdToNodePathMappings,
						}).tracks
					: [],
				nodePathInfos: selectedItems.map((item) =>
					item.type === 'guide' ? null : item.nodePathInfo,
				),
			});
			return Promise.resolve({
				currentFrame: playbackTarget === null ? null : getCurrentFrame(),
				currentSelection: getCurrentSelectionRef.current(),
				currentContent,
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
						case 'marker-prop':
							return {
								type: item.type,
								markerId: sequenceId === null ? null : getMarkerId(sequenceId),
								...(item.type === 'marker-prop' ? {fieldKey: item.key} : {}),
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
										getLayerKeyframeTiming(track.sequence),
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
	{
		scope: 'panel',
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
		execute: (
			_,
			{
				timelineSelectionRef,
				editorShowGuides,
				guidesListRef,
				currentContent,
				currentComposition,
			},
		) => {
			const compositionId = currentComposition;
			const guidesAreVisible = editorShowGuides;

			return Promise.resolve({
				currentContent,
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
									selected: timelineSelectionRef.current.selectedItems.some(
										(item) =>
											item.type === 'guide' && item.guideId === guide.id,
									),
								})),
			});
		},
	},
	{
		scope: 'panel',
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
		execute: (
			{guideId},
			{timelineSelectionRef, guidesListRef, currentContent, currentComposition},
		) => {
			if (
				guideId !== null &&
				(typeof guideId !== 'string' || guideId.length === 0)
			) {
				throw new Error('guideId must be a non-empty string or null.');
			}

			const compositionId = currentComposition;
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
				currentContent,
				selectedGuideId: guideId,
			});
		},
	},
	{
		scope: 'studio',
		name: 'set_guides_visible',
		title: 'Set Studio guides visibility',
		description:
			'Show or hide guides throughout Studio. Saves the shared preference in this browser.',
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
		execute: ({visible}, {setEditorShowGuides}) => {
			if (typeof visible !== 'boolean') {
				throw new Error('visible must be a boolean.');
			}

			flushSync(() => setEditorShowGuides(() => visible));
			return Promise.resolve({
				guidesVisible: visible,
			});
		},
	},
	{
		scope: 'panel',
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
		execute: (
			{orientation, position},
			{commitGuide, setEditorShowGuides, currentContent, currentComposition},
		) => {
			if (orientation !== 'horizontal' && orientation !== 'vertical') {
				throw new Error(
					'orientation must be either "horizontal" or "vertical".',
				);
			}

			if (typeof position !== 'number' || !Number.isFinite(position)) {
				throw new Error('position must be a finite number.');
			}

			const compositionId = currentComposition;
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
			flushSync(() => {
				commitGuide({guideId: guide.id, guide, select: false});

				setEditorShowGuides(() => true);
			});

			return Promise.resolve({
				currentContent,
				guide: {
					id: guide.id,
					orientation: guide.orientation,
					position: guide.position,
					visible: true,
				},
			});
		},
	},
	{
		scope: 'panel',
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
		execute: (
			{guideId, position},
			{
				updateGuidePosition,
				editorShowGuides,
				guidesListRef,
				currentContent,
				currentComposition,
			},
		) => {
			if (typeof guideId !== 'string' || guideId.length === 0) {
				throw new Error('guideId must be a non-empty string.');
			}

			if (typeof position !== 'number' || !Number.isFinite(position)) {
				throw new Error('position must be a finite number.');
			}

			const compositionId = currentComposition;
			if (compositionId === null) {
				throw new Error('No composition is currently selected.');
			}

			const guide = guidesListRef.current.find(
				(candidate) =>
					candidate.id === guideId && candidate.compositionId === compositionId,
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
				currentContent,
				guide: {
					id: guideId,
					orientation: guide.orientation,
					position: Math.round(position),
					visible: editorShowGuides,
				},
			});
		},
	},
	{
		scope: 'panel',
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
					description: 'The guide ID returned by get_guides or add_guide.',
				},
			},
			required: ['guideId'],
			additionalProperties: false,
		},
		annotations: {readOnlyHint: false},
		execute: (
			{guideId},
			{removeGuide, guidesListRef, currentContent, currentComposition},
		) => {
			if (typeof guideId !== 'string' || guideId.length === 0) {
				throw new Error('guideId must be a non-empty string.');
			}

			const compositionId = currentComposition;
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

			flushSync(() => removeGuide(guideId));

			return Promise.resolve({
				currentContent,
				guideId,
				removed: true,
			});
		},
	},
	{
		scope: 'panel',
		name: 'get_markers',
		title: 'Get Studio markers',
		description:
			'Read the current composition’s markers in frame order. The list reflects additions and removals immediately and includes markers outside the composition duration. Skip comments while editing or saving is true. Re-read the list before removal because IDs can change after edits.',
		inputSchema: {
			type: 'object',
			properties: {},
			additionalProperties: false,
		},
		annotations: {readOnlyHint: true},
		execute: (_, {currentContent, getCurrentMarkers}) => {
			return Promise.resolve({
				currentContent,
				markers: getCurrentMarkers().map(({marker}) => marker),
			});
		},
	},
	{
		scope: 'panel',
		name: 'select_marker',
		title: 'Select Studio marker',
		description:
			'Select one marker or its editable comment in the composition inspector. A null markerId clears the selection. Does not move the playhead.',
		inputSchema: {
			type: 'object',
			properties: {
				markerId: {
					type: ['string', 'null'],
					minLength: 1,
					description: 'The marker ID returned by get_markers.',
				},
				fieldKey: {
					type: ['string', 'null'],
					enum: ['children', null],
					description:
						'Use children to select the comment text in an editable Studio. Omit or pass null to select the whole marker.',
				},
			},
			required: ['markerId'],
			additionalProperties: false,
		},
		annotations: {readOnlyHint: false},
		execute: (
			{markerId, fieldKey = null},
			{
				timelineSelectionRef,
				currentContent,
				currentComposition,
				getCurrentMarkers,
				propStatusesRef,
			},
		) => {
			if (
				markerId !== null &&
				(typeof markerId !== 'string' || markerId.length === 0)
			) {
				throw new Error('markerId must be a non-empty string or null.');
			}

			if (currentComposition === null) {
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

			if (fieldKey !== null) {
				if (fieldKey !== 'children' || nodePathInfo === null) {
					throw new Error(
						'Selecting a marker comment requires a markerId and fieldKey "children".',
					);
				}

				const status = Internals.getPropStatusesCtx(
					propStatusesRef.current,
					nodePathInfo.sequenceSubscriptionKey,
				);
				if (
					!isStudioInteractivityEnabled() ||
					status?.children?.status !== 'static'
				) {
					throw new Error('This marker comment is not editable in Studio.');
				}

				timelineSelectionRef.current.selectItem({
					type: 'marker-prop',
					key: fieldKey,
					nodePathInfo,
				});
			} else {
				timelineSelectionRef.current.selectItems(
					nodePathInfo === null ? [] : [{type: 'marker', nodePathInfo}],
				);
			}

			return Promise.resolve({
				currentContent,
				selectedMarkerId: markerId,
			});
		},
	},
	{
		scope: 'source',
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
						'The label shown in the composition inspector when there is no comment. Pass null for an unnamed marker.',
				},
				children: {
					type: ['string', 'null'],
					description:
						'The comment shown in the timeline tooltip and the composition inspector.',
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
		execute: async (
			{from, durationInFrames = 1, name, children = null, color},
			{addMarker, currentContent, resolvedComposition, getCurrentFrame},
		) => {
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

			if (color !== null && (typeof color !== 'string' || color.length === 0)) {
				throw new Error('color must be a non-empty string or null.');
			}

			const composition = resolvedComposition;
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

			const result = await addMarker({
				...marker,
				rulerPreviewId: null,
			});
			if (!result.success) {
				throw new Error(result.reason);
			}

			return {
				currentContent,
				marker: {
					...marker,
					color: color ?? Internals.DEFAULT_MARKER_COLOR,
				},
			};
		},
	},
	{
		scope: 'source',
		name: 'remove_marker',
		title: 'Remove Studio marker',
		description:
			'Delete the <Marker> element of a marker from the source using the same action as the Studio interface. Requires source editing to be available. A marker element that is rendered multiple times, for example in a loop, is removed with all of its instances. Rejects removal while a comment is being edited or saved. Success means the deletion was saved.',
		inputSchema: {
			type: 'object',
			properties: {
				compositionId: {
					type: 'string',
					minLength: 1,
					description: 'The expected composition ID from get_workspace.',
				},
				markerId: {
					type: 'string',
					minLength: 1,
					description: 'The marker ID returned by get_markers.',
				},
			},
			required: ['markerId', 'compositionId'],
			additionalProperties: false,
		},
		annotations: {readOnlyHint: false},
		execute: async (
			{markerId, compositionId},
			{
				timelineSelectionRef,
				currentContent,
				currentComposition,
				getCurrentMarkers,
				removeMarkers,
			},
		) => {
			if (typeof markerId !== 'string' || markerId.length === 0) {
				throw new Error('markerId must be a non-empty string.');
			}

			if (
				typeof compositionId !== 'string' ||
				currentComposition !== compositionId
			) {
				throw new Error(
					'compositionId does not match the selected composition. Refresh get_workspace.',
				);
			}

			if (
				!timelineSelectionRef.current.canSelect ||
				!isStudioInteractivityEnabled()
			) {
				throw new Error('Studio source editing is unavailable.');
			}

			const markers = getCurrentMarkers();
			const target = markers.find(({marker}) => marker.markerId === markerId);
			if (!target) {
				throw new Error(
					`Marker ${markerId} not found in the current composition.`,
				);
			}

			const {nodePathInfo} = target;
			if (nodePathInfo === null) {
				throw new Error(`The source for marker ${markerId} is unavailable.`);
			}

			const key = getTimelineSelectionKey({type: 'marker', nodePathInfo});
			return {
				currentContent,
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
	{
		scope: 'source',
		name: 'clear_markers',
		title: 'Clear Studio markers',
		description:
			'Delete every <Marker> element mounted in the current Remotion Studio composition from the source in one undoable edit. Requires source editing to be available. Rejects the whole request if any targeted comment is being edited or saved. Success means the deletions were saved.',
		inputSchema: {
			type: 'object',
			properties: {
				compositionId: {
					type: 'string',
					minLength: 1,
					description: 'The expected composition ID from get_workspace.',
				},
			},
			required: ['compositionId'],
			additionalProperties: false,
		},
		annotations: {readOnlyHint: false},
		execute: async (
			{compositionId},
			{
				timelineSelectionRef,
				currentContent,
				currentComposition,
				getCurrentMarkers,
				removeMarkers,
			},
		) => {
			if (
				typeof compositionId !== 'string' ||
				currentComposition !== compositionId
			) {
				throw new Error(
					'compositionId does not match the selected composition. Refresh get_workspace.',
				);
			}

			if (
				!timelineSelectionRef.current.canSelect ||
				!isStudioInteractivityEnabled()
			) {
				throw new Error('Studio source editing is unavailable.');
			}

			return {
				currentContent,
				removedMarkerIds: await removeMarkers(getCurrentMarkers()),
			};
		},
	},
	{
		scope: 'panel',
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
		execute: (_, {currentContent, requireCurrentPlaybackTarget, play}) => {
			const {durationInFrames} = requireCurrentPlaybackTarget();

			if (durationInFrames <= 1) {
				throw new Error(
					'The current preview has only one frame and cannot play.',
				);
			}

			play();
			return Promise.resolve({
				currentContent,
				playing: true,
			});
		},
	},
	{
		scope: 'panel',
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
		execute: (_, {currentContent, requireCurrentPlaybackTarget, pause}) => {
			const target = requireCurrentPlaybackTarget();
			if (target.durationInFrames > 1) {
				pause();
			}

			return Promise.resolve({
				currentContent,
				playing: false,
			});
		},
	},
	{
		scope: 'panel',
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
		execute: (
			_,
			{setPlayerMuted, currentContent, requireCurrentPlaybackTarget},
		) => {
			requireCurrentPlaybackTarget();
			flushSync(() => setPlayerMuted(true));
			persistMuteOption(true);

			return Promise.resolve({
				currentContent,
				muted: true,
			});
		},
	},
	{
		scope: 'panel',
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
		execute: (
			_,
			{setPlayerMuted, currentContent, requireCurrentPlaybackTarget},
		) => {
			requireCurrentPlaybackTarget();
			flushSync(() => setPlayerMuted(false));
			persistMuteOption(false);

			return Promise.resolve({
				currentContent,
				muted: false,
			});
		},
	},
	{
		scope: 'panel',
		name: 'set_volume',
		title: 'Set Studio preview volume',
		description:
			'Set playback volume from 0 to 1 for the current composition or ready audio/video preview in any Studio mode. The volume applies to this preview. This does not change source audio settings or the muted state.',
		inputSchema: {
			type: 'object',
			properties: {
				volume: {
					type: 'number',
					minimum: 0,
					maximum: 1,
					description: 'Playback volume from 0 (silent) to 1 (full volume).',
				},
			},
			required: ['volume'],
			additionalProperties: false,
		},
		annotations: {readOnlyHint: false},
		execute: (
			{volume},
			{setMediaVolume, currentContent, requireCurrentPlaybackTarget},
		) => {
			if (
				typeof volume !== 'number' ||
				!Number.isFinite(volume) ||
				volume < 0 ||
				volume > 1
			) {
				throw new Error('volume must be a finite number between 0 and 1.');
			}

			requireCurrentPlaybackTarget();

			flushSync(() => setMediaVolume(volume));

			return Promise.resolve({
				currentContent,
				volume,
			});
		},
	},
	{
		scope: 'panel',
		name: 'set_timeline_zoom',
		title: 'Set Studio timeline zoom',
		description:
			'Set the timeline zoom for the current Remotion Studio composition or ready audio/video asset or render-output preview. Use 0 for fully zoomed out and 1 for the maximum zoom supported by the preview duration.',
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
		execute: (
			{zoom},
			{
				setTimelineZoom,
				currentContent,
				requireCurrentPlaybackTarget,
				scrollableRef,
			},
		) => {
			if (
				typeof zoom !== 'number' ||
				!Number.isFinite(zoom) ||
				zoom < 0 ||
				zoom > 1
			) {
				throw new Error('zoom must be a finite number between 0 and 1.');
			}

			const {id, durationInFrames} = requireCurrentPlaybackTarget();
			if (durationInFrames <= 1) {
				throw new Error(
					'The current preview has only one frame and has no timeline zoom.',
				);
			}

			const timelineViewportWidth = scrollableRef.current?.clientWidth ?? 0;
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
				currentContent,
				timelineZoom: timelineZoomToNormalized({
					zoom: timelineZoom,
					minZoom,
				}),
			});
		},
	},
	{
		scope: 'panel',
		name: 'set_looping',
		title: 'Set Studio looping',
		description:
			'Enable or disable looping for the current Remotion Studio composition or ready audio/video preview. This updates the Loop control and saves the preference for subsequent previews.',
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
		execute: (
			{looping},
			{currentContent, requireCurrentPlaybackTarget, loopRef},
		) => {
			if (typeof looping !== 'boolean') {
				throw new Error('looping must be a boolean.');
			}

			const {durationInFrames} = requireCurrentPlaybackTarget();
			if (durationInFrames <= 1) {
				throw new Error(
					'The current preview has only one frame and cannot loop.',
				);
			}

			const control = loopRef.current;
			if (control === null) {
				throw new Error('Studio playback controls are not ready.');
			}

			flushSync(() => control.setLoop(looping));
			persistLoopOption(looping);
			return Promise.resolve({
				currentContent,
				looping,
			});
		},
	},
	{
		scope: 'panel',
		name: 'set_playback_rate',
		title: 'Set Studio playback rate',
		description:
			'Set the playback rate for the current Remotion Studio composition or ready audio/video preview. Negative values play backwards.',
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
		execute: (
			{playbackRate},
			{setPlaybackRate, currentContent, requireCurrentPlaybackTarget},
		) => {
			if (
				typeof playbackRate !== 'number' ||
				!commonPlaybackRates.includes(playbackRate)
			) {
				throw new Error(
					`playbackRate must be one of: ${commonPlaybackRates.join(', ')}.`,
				);
			}

			requireCurrentPlaybackTarget();
			flushSync(() => setPlaybackRate(() => playbackRate));
			persistPlaybackRate(playbackRate);
			return Promise.resolve({
				currentContent,
				playbackRate,
			});
		},
	},
	{
		scope: 'panel',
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
		execute: (
			{frame},
			{currentContent, requireCurrentPlaybackTarget, seek},
		) => {
			if (typeof frame !== 'number' || !Number.isInteger(frame)) {
				throw new Error('frame must be an integer.');
			}

			const {durationInFrames} = requireCurrentPlaybackTarget();

			const currentFrame = Math.min(Math.max(0, frame), durationInFrames - 1);
			flushSync(() => seek(currentFrame));

			return Promise.resolve({
				currentFrame,
				currentContent,
			});
		},
	},
];
