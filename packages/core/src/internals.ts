import {createContext, createRef} from 'react';
import {getAbsoluteSrc} from './absolute-src.js';
import {AbsoluteFillElement} from './AbsoluteFillElement.js';
import {getAnimatedImageDurationInSeconds} from './animated-image/get-duration-in-seconds.js';
import {AudioForPreview} from './audio/AudioForPreview.js';
import {getAudioSyncAnchorTolerance} from './audio/get-audio-sync-anchor-tolerance.js';
import type {ScheduleAudioNodeResult} from './audio/shared-audio-tags.js';
import {
	SharedAudioContext,
	SharedAudioContextProvider,
	SharedAudioTagsContext,
	SharedAudioTagsContextProvider,
	type ScheduleAudioNodeOptions,
} from './audio/shared-audio-tags.js';
import type {RemotionAudioContextState} from './audio/use-audio-context.js';
import {
	useFrameForVolumeProp,
	useLoopCallbackOffset,
	useMediaStartsAt,
} from './audio/use-audio-frame.js';
import {useMediaAudioState} from './audio/use-media-audio-state.js';
import {BufferingContextReact, BufferingProvider} from './buffering.js';
import {calculateMediaDuration} from './calculate-media-duration.js';
import {canPremountInHtmlInCanvas} from './can-premount-in-html-in-canvas.js';
import {
	CanUseRemotionHooks,
	CanUseRemotionHooksProvider,
} from './CanUseRemotionHooks.js';
import {
	CommittedMetadataInternals,
	CommittedMetadataProvider,
	withCommittedMetadata,
} from './committed-metadata.js';
import {
	getSingleChildComponent,
	setComponentIdentityResolver,
} from './component-identity.js';
import {CompositionRenderErrorContext} from './composition-render-error-context.js';
import {type CompProps} from './Composition.js';
import type {
	JsxComponentIdentity,
	TCompMetadata,
	TComposition,
	TRenderAsset,
	TSequence,
} from './CompositionManager.js';
import {compositionsRef} from './CompositionManager.js';
import type {CompositionManagerContext} from './CompositionManagerContext.js';
import {
	CompositionManager,
	CompositionManagerRefContext,
	CompositionSetters,
} from './CompositionManagerContext.js';
import {CompositionManagerProvider} from './CompositionManagerProvider.js';
import {CompositionRegistryProvider} from './CompositionRegistryProvider.js';
import {createElementSourceProxy} from './create-element-source-proxy.js';
import * as CSSUtils from './default-css.js';
import {OBJECTFIT_CONTAIN_CLASS_NAME} from './default-css.js';
import {DefaultPremountContext} from './DefaultPremountContext.js';
import {
	disposeDelayRenderScope,
	getDelayRenderSuspendedTime,
	suspendDelayRenderTimeout,
} from './delay-render.js';
import {disposeMediabunnyInput} from './dispose-mediabunny-input.js';
import {
	EditorPropsContext,
	EditorPropsProvider,
	timeValueRef,
} from './EditorProps.js';
import {captureEffectPreviewSnapshot} from './effects/capture-effect-preview-snapshot.js';
import {createCurveSampler} from './effects/create-curve-sampler.js';
import {
	createEffect,
	createEffectImplementation,
} from './effects/create-effect.js';
import {effectCanvasGeometries} from './effects/effect-canvas-geometries.js';
import {EffectPreviewContext} from './effects/effect-preview.js';
import {subscribeToEffectSource} from './effects/effect-source-observer.js';
import {getGpuDevice} from './effects/gpu-device.js';
import {
	PreferredEffectBackendContext,
	validatePreferredEffectBackend,
} from './effects/preferred-effect-backend.js';
import {
	cleanupEffectChainState,
	createEffectChainState,
	getEffectChainLink,
	runEffectChain,
} from './effects/run-effect-chain.js';
import {useEffectChainState} from './effects/use-effect-chain-state.js';
import {
	getEffectPropStatusesCtx,
	getPropStatusesCtx,
	useMemoizedEffectDefinitions,
	useMemoizedEffects,
} from './effects/use-memoized-effects.js';
import {
	createWebGL2ContextError,
	createWebGLContextError,
} from './effects/webgl2-context-error.js';
import {
	addSequenceStackTraces,
	getComponentsToAddStacksTo,
	getStackForControls,
	makeOriginalSourceStack,
	parseOriginalSourceStack,
	REMOTION_INTERNAL_STACK_PROP,
	type OriginalSourceLocation,
} from './enable-sequence-stack-traces.js';
import {
	evaluateSourceNumericValue,
	evaluateSourcePropStatuses,
	evaluateSourcePropStatusesWithCallbacks,
} from './evaluate-source-expressions.js';
import {findPropsToDelete} from './find-props-to-delete.js';
import {
	flattenActiveSchema,
	getFlatSchemaWithAllKeys,
} from './flatten-schema.js';
import {useIsInsideNonPremountFreeze} from './freeze.js';
import {getAssetDisplayName} from './get-asset-file-name.js';
import {
	getEffectiveVisualModeValue,
	resolveDragOverrideValue,
} from './get-effective-visual-mode-value.js';
import {
	getPreviewDomElement,
	REMOTION_STUDIO_CONTAINER_ELEMENT,
} from './get-preview-dom-element.js';
import {getRemotionEnvironment} from './get-remotion-environment.js';
import {useHtmlInCanvasUnsupportedMessage} from './HtmlInCanvas.js';
import {HtmlInCanvasAncestorContext} from './HtmlInCanvasAncestorContext.js';
import {HtmlInCanvasFallback} from './HtmlInCanvasFallback.js';
import {
	getInputPropsOverride,
	setInputPropsOverride,
} from './input-props-override.js';
import type {SerializedJSONWithCustomFields} from './input-props-serialization.js';
import {
	baseSchema,
	durationInFramesField,
	freezeField,
	fromField,
	hiddenField,
	premountSchema,
	sequenceCropSchema,
	sequencePremountSchema,
	sequenceSchema,
	sequenceTimingSchema,
	sequenceStyleSchema,
	sequenceVisualStyleSchema,
	textSchema,
	transformSchema,
	trimAfterField,
	type ArrayFieldSchema,
	type ArrayItemFieldSchema,
	type AssetFieldSchema,
	type InteractivitySchema,
	type InteractivitySchemaField,
	type VisibleFieldSchema,
} from './interactivity-schema.js';
import {
	easingToFn,
	interpolateKeyframedStatus,
	prepareNumericKeyframedStatus,
	setInterpolatePaths,
} from './interpolate-keyframed-status.js';
import {IsPlayerContextProvider, useIsPlayer} from './is-player.js';
import type {LoggingContextValue} from './log-level-context.js';
import {LogLevelContext, useLogLevel} from './log-level-context.js';
import {Log} from './log.js';
import {DEFAULT_MARKER_COLOR} from './Marker.js';
import {MaxMediaCacheSizeContext} from './max-video-cache-size.js';
import {
	getMediabunnyInputResourceKey,
	globalMediaResourceManager,
	makeMediaResourceManager,
	MEDIABUNNY_DURATION_VALUE_KEY,
} from './media-resource-manager.js';
import {MotionBlurContext} from './motion-blur-context.js';
import {OptimisticEffects, useOptimisticEffects} from './optimistic-effects.js';
import {
	OptimisticSequenceDeletion,
	usePendingSequenceDeletions,
} from './optimistic-sequence-deletion.js';
import {
	bufferingDiagnostics,
	playbackDiagnostics,
	registerMediabunnySink,
} from './playback-diagnostics.js';
import {playbackLogging} from './playback-logging.js';
import {PlaybackPitchContext} from './playback-pitch-context';
import {
	createFrameMapping,
	getPlaybackPosition,
	getPlaybackRateAtFrame,
	getPlaybackDuration,
	getPlaybackState,
	getPlaybackSegments,
} from './playback-rate.js';
import {portalNode, setPortalNodeCurrentScale} from './portal-node.js';
import {PrefetchProvider} from './prefetch-state.js';
import {usePreload} from './prefetch.js';
import {PremountContext} from './PremountContext.js';
import {
	REACT_REFRESH_FINISHED_EVENT,
	REACT_REFRESH_STARTED_EVENT,
} from './react-refresh-event.js';
import {getRoot, waitForRoot} from './register-root.js';
import type {RemotionEnvironment} from './remotion-environment-context.js';
import {RemotionEnvironmentContext} from './remotion-environment-context.js';
import {RemotionRootContexts} from './RemotionRoot.js';
import {
	makeRenderResourceManager,
	RenderResourceManagerContext,
} from './render-resource-manager.js';
import {
	RenderAssetManager,
	RenderAssetManagerProvider,
} from './RenderAssetManager.js';
import {resolveSequenceDuration} from './resolve-sequence-duration.js';
import {
	resolveVideoConfig,
	resolveVideoConfigOrCatch,
	resolveVideoConfigWithMetadataOrCatch,
} from './resolve-video-config.js';
import {
	ResolveCompositionContext,
	resolveCompositionsRef,
	useResolvedVideoConfig,
} from './ResolveCompositionConfig.js';
import {createRuntimeValueStore} from './runtime-value-store.js';
import {
	DEFAULT_SEQUENCE_ACTIVITY_LIMIT,
	SequenceActivitySettingsContext,
	SequenceContent,
} from './sequence-activity-context.js';
import {resolveSequenceCrop} from './sequence-crop.js';
import type {
	OverrideIdToNodePaths,
	OverrideToNodePathGetters,
	OverrideToNodeSetters,
} from './sequence-node-path.js';
import {
	OverrideIdsToNodePathsGettersContext,
	OverrideIdsToNodePathsSettersContext,
} from './sequence-node-path.js';
import {
	SequenceOutlineContext,
	SequenceOutlineInternals,
} from './sequence-outline.js';
import type {ResolvedStackLocation} from './sequence-stack-traces.js';
import {SequenceStackTracesUpdateContext} from './sequence-stack-traces.js';
import {SequenceWithoutSchema} from './Sequence.js';
import {SequenceContext} from './SequenceContext.js';
import type {
	CannotUpdateSequenceReason,
	EffectsSource,
} from './SequenceManager.js';
import {
	DisableSequenceRegistrationProvider,
	makeSequencePropsSubscriptionKey,
	SequenceManagerProvider,
	SequenceManagerRefContext,
	SequenceRegistrationContext,
	SequenceRegistryContext,
	useActiveFromDragOverrideKeys,
	useDragOverridesForNodePath,
	useSequenceManagerSequences,
	VisualModeBatchSettersContext,
	VisualModeDragOverridesContext,
	VisualModeDragOverridesRefContext,
	VisualModePropStatusesContext,
	VisualModePropStatusesRefContext,
	VisualModePropStatusesSubscriptionContext,
	VisualModeSettersContext,
	type CanUpdateEffectPropsResponse,
	type CanUpdateEffectPropsResponseFalse,
	type CanUpdateEffectPropsResponseTrue,
	type CanUpdateSequencePropsResponse,
	type CanUpdateSequencePropsResponseFalse,
	type CanUpdateSequencePropsResponseTrue,
	type SequenceNodePath,
	type SequencePropsStatusRemapping,
	type SequencePropsSubscriptionKey,
	type VideoConfigValues,
} from './SequenceManager.js';
import {setupEnvVariables} from './setup-env-variables.js';
import * as TimelinePosition from './timeline-position-state.js';
import {
	persistCurrentFrame,
	usePlaybackRate,
	useTimelineContext,
	useTimelineSetFrameWithoutSeek,
} from './timeline-position-state.js';
import {TimelineTrackContext} from './timeline-track-context.js';
import {
	AbsoluteTimeContext,
	PlaybackRateContext,
	SetTimelineContext,
	TimelineContext,
	type PlaybackRateContextValue,
	type SetTimelineContextValue,
	type TimelineContextValue,
} from './TimelineContext.js';
import {TrackWithoutSchema} from './Track.js';
import {truthy} from './truthy.js';
import {useBuffering} from './use-buffering.js';
import {useCropStyle} from './use-crop-style.js';
import {
	calculateScale,
	CurrentScaleContext,
	PreviewSizeContext,
} from './use-current-scale.js';
import {
	CancelRenderContext,
	DelayRenderContextType,
	useReportRenderError,
} from './use-delay-render.js';
import {
	useLazyComponent,
	useLazyComponentWithOwner,
} from './use-lazy-component.js';
import {useAudioEnabled, useVideoEnabled} from './use-media-enabled.js';
import {
	useBasicMediaInTimeline,
	useMediaInTimelineRegistration as useMediaInTimeline,
} from './use-media-in-timeline.js';
import {useMotionBlurCanvas} from './use-motion-blur-canvas.js';
import {PixelDensityContext} from './use-pixel-density.js';
import {usePlaying} from './use-playing.js';
import {usePremounting} from './use-premounting.js';
import {useReleaseCanvas} from './use-release-canvas.js';
import type {
	CanUpdateSequencePropStatusEasing,
	CanUpdateSequencePropStatusFalse,
	CanUpdateSequencePropStatusKeyframed,
	CanUpdateSequencePropStatusStatic,
	DragOverrideValue,
	GetDragOverrides,
	GetEffectDragOverrides,
	GetEffectPropStatuses,
	GetPropStatuses,
	VideoConfigNumericExpression,
} from './use-schema.js';
import {
	computeEffectiveSchemaValuesDotNotation,
	getStaticDragOverrideValue,
	makeKeyframedDragOverride,
	makeStaticDragOverride,
	type CanUpdateSequencePropStatus,
	type DragOverrides,
	type EffectDragOverrides,
	type PropStatuses,
} from './use-schema.js';
import {useSyncExternalStore} from './use-sync-external-store.js';
import {useTimelineSeek} from './use-timeline-seek.js';
import {useUnsafeVideoConfig} from './use-unsafe-video-config.js';
import {useVideo, VideoProvider} from './use-video.js';
import {validateMediaProps} from './validate-media-props.js';
import {
	resolveTrimProps,
	validateMediaTrimProps,
} from './validate-start-from-props.js';
import {validateRenderAsset} from './validation/validate-artifact.js';
import {
	invalidCompositionErrorMessage,
	isCompositionIdValid,
} from './validation/validate-composition-id.js';
import {
	invalidFolderNameErrorMessage,
	isFolderNameValid,
} from './validation/validate-folder-name.js';
import {DurationsContextProvider} from './video/duration-state.js';
import {useEmitVideoFrame} from './video/emit-video-frame.js';
import {InnerOffthreadVideo} from './video/OffthreadVideo.js';
import {isIosSafari} from './video/video-fragment.js';
import {VideoForPreview} from './video/VideoForPreview.js';
import type {
	MediaVolumeContextValue,
	SetMediaVolumeContextValue,
} from './volume-position-state.js';
import {
	MediaVolumeContext,
	SetMediaVolumeContext,
	useMediaVolumeState,
	usePlayerMutedState,
} from './volume-position-state.js';
import {evaluateVolume} from './volume-prop.js';
import {warnAboutTooHighVolume} from './volume-safeguard.js';
import type {WatchRemotionStaticFilesPayload} from './watch-static-file.js';
import {WATCH_REMOTION_STATIC_FILES} from './watch-static-file.js';
import {
	DisableInteractivityProvider,
	EnableInteractivityProvider,
} from './with-interactivity-schema.js';
import {
	RemotionContextProvider,
	useRemotionContexts,
} from './wrap-remotion-context.js';
export type {EffectChainState} from './effects/run-effect-chain.js';

// needs to be in core package so gets deduplicated in studio
const compositionSelectorRef = createRef<{
	expandComposition: (compName: string) => void;
	selectComposition: (compName: string) => void;
	toggleFolder: (folderName: string, parentName: string | null) => void;
}>();

// Mark them as Internals so use don't assume this is public
// API and are less likely to use it
export const Internals = {
	MotionBlurContext,
	useMotionBlurCanvas,
	useReleaseCanvas,
	disposeDelayRenderScope,
	getDelayRenderSuspendedTime,
	suspendDelayRenderTimeout,
	bufferingDiagnostics,
	playbackDiagnostics,
	registerMediabunnySink,
	HtmlInCanvasFallback,
	canPremountInHtmlInCanvas,
	useHtmlInCanvasUnsupportedMessage,
	OptimisticEffects,
	useOptimisticEffects,
	OptimisticSequenceDeletion,
	usePendingSequenceDeletions,
	createElementSourceProxy,
	CommittedMetadataProvider,
	withCommittedMetadata,
	DefaultPremountContext,
	evaluateSourceNumericValue,
	evaluateSourcePropStatuses,
	evaluateSourcePropStatusesWithCallbacks,
	AbsoluteFillElement,
	MaxMediaCacheSizeContext,
	disposeMediabunnyInput,
	getMediabunnyInputResourceKey,
	globalMediaResourceManager,
	makeMediaResourceManager,
	MEDIABUNNY_DURATION_VALUE_KEY,
	makeRenderResourceManager,
	RenderResourceManagerContext,
	createRuntimeValueStore,
	useUnsafeVideoConfig,
	useFrameForVolumeProp,
	useLoopCallbackOffset,
	useTimelinePosition: TimelinePosition.useTimelinePosition,
	useAbsoluteTimelinePosition: TimelinePosition.useAbsoluteTimelinePosition,
	useIsInsideFreeze: TimelinePosition.useIsInsideFreeze,
	useIsInsideNonPremountFreeze,
	useMediaAudioState,
	useEmitVideoFrame,
	createFrameMapping,
	getPlaybackPosition,
	getPlaybackRateAtFrame,
	getPlaybackDuration,
	getPlaybackState,
	getPlaybackSegments,
	evaluateVolume,
	getAbsoluteSrc,
	getAnimatedImageDurationInSeconds,
	getAssetDisplayName,
	Timeline: TimelinePosition,
	validateMediaTrimProps,
	validateMediaProps,
	resolveTrimProps,
	VideoForPreview,
	CompositionManager,
	CompositionManagerRefContext,
	CompositionSetters,
	VisualModePropStatusesContext,
	VisualModePropStatusesRefContext,
	VisualModePropStatusesSubscriptionContext,
	VisualModeBatchSettersContext,
	VisualModeDragOverridesContext,
	VisualModeDragOverridesRefContext,
	VisualModeSettersContext,
	SequenceManagerProvider,
	SequenceManagerRefContext,
	SequenceRegistryContext,
	useActiveFromDragOverrideKeys,
	useDragOverridesForNodePath,
	useSequenceManagerSequences,
	SequenceRegistrationContext,
	DisableSequenceRegistrationProvider,
	CommittedMetadataInternals,
	SequenceOutlineInternals,
	SequenceOutlineContext,
	SequenceStackTracesUpdateContext,
	baseSchema,
	sequenceSchema,
	sequenceTimingSchema,
	SequenceContent,
	DEFAULT_SEQUENCE_ACTIVITY_LIMIT,
	DEFAULT_MARKER_COLOR,
	SequenceActivitySettingsContext,
	SequenceWithoutSchema,
	sequenceStyleSchema,
	sequenceVisualStyleSchema,
	sequencePremountSchema,
	sequenceCropSchema,
	textSchema,
	transformSchema,
	premountSchema,
	flattenActiveSchema,
	getFlatSchemaWithAllKeys,
	RemotionRootContexts,
	CompositionManagerProvider,
	CompositionRegistryProvider,
	useVideo,
	VideoProvider,
	getRoot,
	useMediaVolumeState,
	usePlayerMutedState,
	useMediaInTimeline,
	useLazyComponent,
	useLazyComponentWithOwner,
	truthy,
	SequenceContext,
	TimelineTrackContext,
	TrackWithoutSchema,
	PremountContext,
	usePremounting,
	resolveSequenceDuration,
	useRemotionContexts,
	RemotionContextProvider,
	CSSUtils,
	setupEnvVariables,
	MediaVolumeContext,
	SetMediaVolumeContext,
	getRemotionEnvironment,
	SharedAudioContext,
	SharedAudioContextProvider,
	SharedAudioTagsContext,
	SharedAudioTagsContextProvider,
	getAudioSyncAnchorTolerance,
	invalidCompositionErrorMessage,
	invalidFolderNameErrorMessage,
	calculateMediaDuration,
	isCompositionIdValid,
	isFolderNameValid,
	getPreviewDomElement,
	compositionsRef,
	portalNode,
	setPortalNodeCurrentScale,
	waitForRoot,
	SetTimelineContext,
	CanUseRemotionHooksProvider,
	CanUseRemotionHooks,
	DisableInteractivityProvider,
	EnableInteractivityProvider,
	PrefetchProvider,
	DurationsContextProvider,
	IsPlayerContextProvider,
	useIsPlayer,
	EditorPropsProvider,
	EditorPropsContext,
	usePreload,
	resolveVideoConfig,
	resolveVideoConfigOrCatch,
	resolveVideoConfigWithMetadataOrCatch,
	ResolveCompositionContext,
	useResolvedVideoConfig,
	resolveCompositionsRef,
	REMOTION_STUDIO_CONTAINER_ELEMENT,
	RenderAssetManager,
	persistCurrentFrame,
	usePlaybackRate,
	useTimelineContext,
	useTimelineSetFrameWithoutSeek,
	isIosSafari,
	WATCH_REMOTION_STATIC_FILES,
	REACT_REFRESH_STARTED_EVENT,
	REACT_REFRESH_FINISHED_EVENT,
	addSequenceStackTraces,
	useMediaStartsAt,
	BufferingProvider,
	BufferingContextReact,
	getComponentsToAddStacksTo,
	getSingleChildComponent,
	getStackForControls,
	makeOriginalSourceStack,
	parseOriginalSourceStack,
	REMOTION_INTERNAL_STACK_PROP,
	setComponentIdentityResolver,
	CurrentScaleContext,
	PixelDensityContext,
	PreviewSizeContext,
	calculateScale,
	validateRenderAsset,
	Log,
	LogLevelContext,
	useLogLevel,
	playbackLogging,
	timeValueRef,
	compositionSelectorRef,
	RemotionEnvironmentContext,
	warnAboutTooHighVolume,
	AudioForPreview,
	OBJECTFIT_CONTAIN_CLASS_NAME,
	HtmlInCanvasAncestorContext,
	CanvasTransitionContext: createContext(false),
	// Even proportional resizing can change object-fit rounding at half pixels.
	videoCanvasFrameSizes: new WeakMap<
		HTMLCanvasElement,
		{width: number; height: number}
	>(),
	InnerOffthreadVideo,
	useBasicMediaInTimeline,
	getInputPropsOverride,
	setInputPropsOverride,
	useVideoEnabled,
	useAudioEnabled,
	useBuffering,
	TimelinePosition,
	useTimelineSeek,
	DelayRenderContextType,
	CancelRenderContext,
	useReportRenderError,
	TimelineContext,
	usePlaying,
	PlaybackPitchContext,
	PlaybackRateContext,
	AbsoluteTimeContext,
	RenderAssetManagerProvider,
	getEffectiveVisualModeValue,
	CompositionRenderErrorContext,
	useEffectChainState,
	createEffectChainState,
	cleanupEffectChainState,
	runEffectChain,
	getEffectChainLink,
	useMemoizedEffects,
	getGpuDevice,
	subscribeToEffectSource,
	useMemoizedEffectDefinitions,
	PreferredEffectBackendContext,
	validatePreferredEffectBackend,
	createEffect,
	EffectPreviewContext,
	effectCanvasGeometries,
	captureEffectPreviewSnapshot,
	createEffectImplementation,
	createCurveSampler,
	createWebGLContextError,
	createWebGL2ContextError,
	computeEffectiveSchemaValuesDotNotation,
	easingToFn,
	interpolateKeyframedStatus,
	prepareNumericKeyframedStatus,
	setInterpolatePaths,
	makeStaticDragOverride,
	makeKeyframedDragOverride,
	resolveDragOverrideValue,
	getStaticDragOverrideValue,
	OverrideIdsToNodePathsGettersContext,
	OverrideIdsToNodePathsSettersContext,
	findPropsToDelete,
	makeSequencePropsSubscriptionKey,
	getPropStatusesCtx,
	getEffectPropStatusesCtx,
	hiddenField,
	durationInFramesField,
	freezeField,
	fromField,
	trimAfterField,
	resolveSequenceCrop,
	useCropStyle,
} as const;

// Keep this available to other Remotion packages without adding it to the
// public type of Internals.
Object.assign(Internals, {useSyncExternalStore});

export type {
	ArrayFieldSchema,
	ArrayItemFieldSchema,
	AssetFieldSchema,
	CannotUpdateSequenceReason,
	EffectsSource,
	CanUpdateEffectPropsResponse,
	CanUpdateEffectPropsResponseFalse,
	CanUpdateEffectPropsResponseTrue,
	CanUpdateSequencePropsResponse,
	CanUpdateSequencePropsResponseFalse,
	CanUpdateSequencePropsResponseTrue,
	CanUpdateSequencePropStatus,
	CanUpdateSequencePropStatusEasing,
	CanUpdateSequencePropStatusFalse,
	CanUpdateSequencePropStatusKeyframed,
	CanUpdateSequencePropStatusStatic,
	CompositionManagerContext,
	CompProps,
	DragOverrides,
	DragOverrideValue,
	EffectDragOverrides,
	GetDragOverrides,
	GetEffectDragOverrides,
	GetEffectPropStatuses,
	GetPropStatuses,
	InteractivitySchema,
	InteractivitySchemaField,
	JsxComponentIdentity,
	LoggingContextValue,
	MediaVolumeContextValue,
	OriginalSourceLocation,
	OverrideIdsToNodePathsGettersContext,
	OverrideIdsToNodePathsSettersContext,
	OverrideIdToNodePaths,
	OverrideToNodePathGetters,
	OverrideToNodeSetters,
	PlaybackRateContextValue,
	PropStatuses,
	RemotionAudioContextState,
	RemotionEnvironment,
	ResolvedStackLocation,
	ScheduleAudioNodeOptions,
	ScheduleAudioNodeResult,
	SequenceNodePath,
	SequencePropsStatusRemapping,
	SequencePropsSubscriptionKey,
	SerializedJSONWithCustomFields,
	SetMediaVolumeContextValue,
	SetTimelineContextValue,
	TCompMetadata,
	TComposition,
	TimelineContextValue,
	TRenderAsset,
	TSequence,
	VideoConfigNumericExpression,
	VideoConfigValues,
	VisibleFieldSchema,
	WatchRemotionStaticFilesPayload,
};

export type {
	CanUpdateSequencePropSource,
	SourceNumericValue,
	VideoConfigNumericBinding,
} from './use-schema.js';
