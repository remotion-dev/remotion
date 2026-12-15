import './_check-rsc.js';
import './asset-types.js';
import {Clipper} from './Clipper.js';
import type {Codec} from './codec.js';
import {Composition} from './Composition.js';
import type {
	AnyCompMetadata,
	AnyComposition,
	AudioOrVideoAsset,
	JsxComponentIdentity,
	LoopDisplay,
	SequenceControls,
	SequenceRegistrationControls,
	TRenderAsset,
} from './CompositionManager.js';
import type {DelayRenderScope} from './delay-render.js';
import type {PreferredEffectBackend} from './effects/effect-types.js';
import {
	addSequenceStackTraces,
	setSequenceComponent,
} from './enable-sequence-stack-traces.js';
import {Folder, type TFolder} from './Folder.js';
import type {StaticFile} from './get-static-files.js';
import type {
	ArrayFieldSchema,
	ArrayItemFieldSchema,
	AssetFieldSchema,
	CaptionsFieldSchema,
	InteractivitySchema,
	InteractivitySchemaField,
} from './interactivity-schema.js';
import {useIsPlayer} from './is-player.js';
import type {LogLevel} from './log.js';
import {checkMultipleRemotionVersions} from './multiple-versions-warning.js';
import {Null} from './Null.js';
import type {ProResProfile} from './prores-profile.js';
import type {PixelFormat, VideoImageFormat} from './render-types.js';
import type {
	RuntimeValueSnapshot,
	RuntimeValueStore,
} from './runtime-value-store.js';
import {Sequence} from './Sequence.js';
import type {UseBufferState} from './use-buffer-state';
import type {VideoConfig} from './video-config.js';

export type VideoConfigWithSerializedProps = Omit<
	VideoConfig,
	'defaultProps' | 'props'
> & {
	serializedDefaultPropsWithCustomSchema: string;
	serializedResolvedPropsWithCustomSchema: string;
};

type RenderMediaSources = {
	cache: {
		flushMountedSources: () => void;
		takeMountedSources: () => {mounted: string[]; released: string[]} | null;
		setSourceMountedByRenderTabs: (src: string, mounted: boolean) => void;
	} | null;
	claimSource: (src: string) => void;
	onFrameReady: () => void;
};

declare global {
	interface Window {
		remotion_renderReady: boolean;
		remotion_delayRenderTimeouts: {
			[key: string]: {
				label: string | null;
				timeout: number | Timer;
				startTime: number;
			};
		};
		remotion_delayRenderHandles: number[];
		remotion_cancelledError: string | undefined;
		remotion_cancelledErrorObject: Error | undefined;
		remotion_getCompositionNames: () => string[];
		// Fallback list of seen composition IDs, populated as early as possible by <Composition>
		remotion_seenCompositionIds: string[];
		getStaticCompositions: () => Promise<VideoConfigWithSerializedProps[]>;
		remotion_calculateComposition: (
			compId: string,
		) => Promise<VideoConfigWithSerializedProps>;
		remotion_setBundleMode: (bundleMode: BundleState) => void;
		remotion_staticBase: string;
		remotion_outputsBase: string | null;
		remotion_staticFiles: StaticFile[];
		remotion_publicPath: string;
		remotion_publicFolderExists: string | null;
		remotion_editorName: string | null;
		remotion_numberOfAudioTags: number;
		remotion_audioLatencyHint: AudioContextLatencyCategory | undefined;
		remotion_logLevel: LogLevel | undefined;
		remotion_projectName: string;
		remotion_cwd: string;
		remotion_fileSystemPlatform: string | null;
		remotion_supportsNativeFilePicker: boolean;
		remotion_studioServerCommand: string;
		remotion_setFrame: (
			frame: number,
			composition: string,
			attempt: number,
		) => void;
		remotion_attempt: number;
		remotion_initialFrame: number;
		remotion_proxyPort: number;
		remotion_audioEnabled: boolean;
		remotion_videoEnabled: boolean;
		remotion_setMediaEnabled: (
			videoEnabled: boolean,
			audioEnabled: boolean,
		) => void;
		remotion_puppeteerTimeout: number;
		remotion_broadcastChannel: BroadcastChannel | undefined;
		remotion_renderMediaSources: RenderMediaSources | undefined;
		remotion_inputProps: string;
		remotion_envVariables: string;
		remotion_isMainTab: boolean;
		remotion_mediaCacheSizeInBytes: number | null;
		remotion_preferredEffectBackend: PreferredEffectBackend;
		remotion_disableWebGpuEffects: boolean;
		remotion_sampleRate: number | null;
		// [first, last] is the requested range including AAC padding.
		// [from, to) is the audio required to shift pitch at those boundaries.
		remotion_pitchedAudioRange: {
			first: number;
			last: number;
			from: number;
			to: number;
		} | null;
		remotion_previewSampleRate: number | null;
		remotion_initialMemoryAvailable: number | null;
		remotion_collectAssets: () => TRenderAsset[];
		remotion_isPlayer: boolean;
		remotion_isStudio: boolean;
		remotion_isReadOnlyStudio: boolean;
		remotion_enableSequenceStackTraces: (() => void) | null;
		remotion_isBuilding: undefined | (() => void);
		remotion_finishedBuilding: undefined | (() => void);
		siteVersion: '12';
		remotion_version: string;
		remotion_imported: string | boolean;
	}
}

export type BundleCompositionState = {
	type: 'composition';
	compositionName: string;
	serializedResolvedPropsWithSchema: string;
	compositionHeight: number;
	compositionDurationInFrames: number;
	compositionWidth: number;
	compositionFps: number;
	compositionDefaultCodec: Codec;
	compositionDefaultOutName: string | null;
	compositionDefaultVideoImageFormat: VideoImageFormat | null;
	compositionDefaultPixelFormat: PixelFormat | null;
	compositionDefaultProResProfile: ProResProfile | null;
	compositionDefaultSampleRate: number | null;
};

export type BundleIndexState = {
	type: 'index';
};

export type BundleEvaluationState = {
	type: 'evaluation';
};

export type BundleState =
	| BundleIndexState
	| BundleEvaluationState
	| BundleCompositionState;

checkMultipleRemotionVersions();
export * from './AbsoluteFill.js';
export * from './animated-image/index.js';
export type {AudioContextMode} from './audio/audio-context-mode.js';
export {
	createEffect,
	createEffectImplementation,
	type PreferredEffectBackend,
	type EffectImplementation,
	type MultiBackendEffectDefinition,
	type Backend,
	type EffectApplyParams,
	type EffectContentRect,
	type EffectDefinition,
	type EffectDefinitionAndStack,
	type EffectDescriptor,
	type EffectFactory,
	type EffectsProp,
	type EffectsOutputSize,
} from './effects/index.js';
/**
 * @description Renders a solid-color rectangle on a `<canvas>`.
 * @see [Documentation](https://www.remotion.dev/docs/solid)
 */
export type {AnyZodObject} from './any-zod-type.js';
export {Artifact} from './Artifact.js';
export {Audio, Html5Audio, type RemotionAudioProps} from './audio/index.js';
export type {LoopVolumeCurveBehavior} from './audio/use-audio-frame.js';
export {cancelRender} from './cancel-render.js';
export {Solid} from './effects/Solid.js';
export type {SolidProps} from './effects/Solid.js';
export {
	HTML_IN_CANVAS_UNSUPPORTED_MESSAGE,
	getHtmlInCanvasUnsupportedMessage,
	HtmlInCanvas,
	isHtmlInCanvasSupported,
	type HtmlInCanvasOnInit,
	type HtmlInCanvasOnInitCleanup,
	type HtmlInCanvasOnPaint,
	type HtmlInCanvasPixelDensity,
} from './HtmlInCanvas.js';
export type {
	HtmlInCanvasOnPaintParams,
	HtmlInCanvasProps,
} from './HtmlInCanvas.js';
/**
 * @description Renders a static image to a `<canvas>` and applies Remotion effects.
 * @see [Documentation](https://www.remotion.dev/docs/canvasimage)
 */
export {CanvasImage} from './canvas-image/index.js';
export type {CanvasImageProps} from './canvas-image/index.js';
export type {Codec} from './codec.js';
export {
	type CalculateMetadataFunction,
	Composition,
	type CompositionProps,
	type CompProps,
	type StillProps,
} from './Composition.js';
export type {CanvasContent} from './CompositionManagerContext.js';
export {getInputProps} from './config/input-props.js';
export {continueRender, delayRender} from './delay-render.js';
export type {DownloadBehavior} from './download-behavior.js';
export * from './easing.js';
export * from './Folder.js';
export * from './freeze.js';
export {getRemotionEnvironment} from './get-remotion-environment.js';
export {getStaticFiles, type StaticFile} from './get-static-files.js';
export * from './IFrame.js';
export {Img, type ImgProps} from './Img.js';
export {
	Interactive,
	type InteractiveBaseProps,
	type InteractiveCropProps,
	type InteractivePremountProps,
	type InteractiveProps,
	type InteractiveTransformProps,
} from './Interactive.js';
export * from './internals.js';
export {
	interpolateColors,
	type InterpolateColorsOptions,
} from './interpolate-colors.js';
export type {LogLevel} from './log.js';
export {Loop} from './loop/index.js';
export {Marker, type MarkerProps} from './Marker.js';
export {
	assertValidInterpolateEasingOption,
	assertValidInterpolatePosterizeOption,
	type EasingFunction,
	type ExtrapolateType,
	interpolate,
	type InterpolateOptions,
	type InterpolateOutputOption,
	type InterpolateOutputType,
	random,
	type RandomSeed,
} from './no-react';
export {prefetch, type PrefetchOnProgress} from './prefetch.js';
export {registerRoot} from './register-root.js';
export type {PixelFormat, VideoImageFormat} from './render-types.js';
export {
	type AbsoluteFillLayout,
	type LayoutAndStyle,
	Sequence,
	type SequenceProps,
	type SequencePropsWithoutDuration,
} from './Sequence.js';
export {Series} from './series/index.js';
export * from './spring/index.js';
export {staticFile} from './static-file.js';
export * from './Still.js';
export type {PlayableMediaTag} from './timeline-position-state.js';
export {Track, type TrackProps} from './Track.js';
export {useBufferState} from './use-buffer-state';
export {useCurrentFrame} from './use-current-frame.js';
export {
	type CurrentScaleContextType,
	type PreviewSize,
	type PreviewSizeCtx,
	type Translation,
	useCurrentScale,
} from './use-current-scale';
export {useDelayRender} from './use-delay-render';
export {usePixelDensity} from './use-pixel-density';
export {useRemotionEnvironment} from './use-remotion-environment.js';
export * from './use-video-config.js';
export * from './version.js';
export * from './video-config.js';
export {
	Html5Video,
	OffthreadVideo,
	type OffthreadVideoProps,
	type RemotionMainVideoProps,
	type RemotionOffthreadVideoProps,
	type RemotionVideoProps,
	Video,
} from './video/index.js';
export {MediaPlaybackError} from './video/MediaPlaybackError.js';
export type {OnVideoFrame} from './video/props.js';
export type {PlaybackRate} from './playback-rate.js';
export type {VolumeProp} from './volume-prop.js';
export {watchStaticFile} from './watch-static-file.js';

export const Experimental = {
	/**
	 * @description This is a special component that will cause Remotion to only partially capture the frame of the video.
	 */
	Clipper,
	/**
	 * @description This is a special component, that, when rendered, will skip rendering the frame altogether.
	 */
	Null,
	useIsPlayer,
};

const proxyObj = {};

export const Config = new Proxy(proxyObj, {
	get(_, prop): unknown {
		if (
			prop === 'Bundling' ||
			prop === 'Rendering' ||
			prop === 'Log' ||
			prop === 'Puppeteer' ||
			prop === 'Output'
		) {
			return Config;
		}

		return () => {
			/* eslint-disable no-console */
			console.warn(
				'⚠️  The CLI configuration has been extracted from Remotion Core.',
			);
			console.warn('Update the import from the config file:');
			console.warn();
			console.warn('- Delete:');
			console.warn('import {Config} from "remotion";');
			console.warn('+ Replace:');
			console.warn('import {Config} from "@remotion/cli/config";');
			console.warn();
			console.warn(
				'For more information, see https://www.remotion.dev/docs/4-0-migration.',
			);
			/* eslint-enable no-console */

			process.exit(1);
		};
	},
});

Sequence.displayName = 'Sequence';
addSequenceStackTraces(Sequence);
setSequenceComponent(Sequence);
addSequenceStackTraces(Composition);
addSequenceStackTraces(Folder);

export type _InternalTypes = {
	RenderMediaSources: RenderMediaSources;
	AnyComposition: AnyComposition;
	TFolder: TFolder;
	BundleCompositionState: BundleCompositionState;
	BundleState: BundleState;
	VideoConfigWithSerializedProps: VideoConfigWithSerializedProps;
	AnyCompMetadata: AnyCompMetadata;
	AudioOrVideoAsset: AudioOrVideoAsset;
	TRenderAsset: TRenderAsset;
	ProResProfile: ProResProfile;
};

export type {
	AnyComposition,
	ArrayFieldSchema,
	ArrayItemFieldSchema,
	AssetFieldSchema,
	CaptionsFieldSchema,
	DelayRenderScope,
	InteractivitySchema,
	InteractivitySchemaField,
	JsxComponentIdentity,
	LoopDisplay,
	RuntimeValueSnapshot,
	RuntimeValueStore,
	SequenceControls,
	SequenceRegistrationControls,
	UseBufferState,
};
