import type {
	ComponentType,
	CSSProperties,
	LazyExoticComponent,
	RefObject,
} from 'react';
import {
	forwardRef,
	useImperativeHandle,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from 'react';
import type {PreferredEffectBackend} from 'remotion';
import type {
	AnyZodObject,
	CompProps,
	LogLevel,
	PlayableMediaTag,
	PlaybackRateContextValue,
	SetTimelineContextValue,
	TimelineContextValue,
} from 'remotion';
import {Internals} from 'remotion';
import {ThumbnailEmitterContext} from './emitter-context.js';
import {ThumbnailEmitter} from './event-emitter.js';
import type {ThumbnailMethods} from './player-methods.js';
import type {ErrorFallback, RenderLoading} from './PlayerUI.js';
import {PLAYER_COMP_ID, SharedPlayerContexts} from './SharedPlayerContext.js';
import ThumbnailUI from './ThumbnailUI.js';
import {usePlayerStyles} from './use-player-styles.js';
import type {PropsIfHasProps} from './utils/props-if-has-props.js';

export type ThumbnailProps<
	Schema extends AnyZodObject,
	Props extends Record<string, unknown>,
> = PropsIfHasProps<Schema, Props> &
	CompProps<Props> & {
		readonly frameToDisplay: number;
		readonly style?: CSSProperties;
		readonly durationInFrames: number;
		readonly compositionWidth: number;
		readonly compositionHeight: number;
		readonly fps: number;
		readonly overflowVisible?: boolean;
		readonly errorFallback?: ErrorFallback;
		readonly renderLoading?: RenderLoading;
		readonly className?: string;
		readonly overrideInternalClassName?: string;
		readonly preferredEffectBackend?: PreferredEffectBackend;
		readonly logLevel?: LogLevel;
		readonly noSuspense?: boolean;
	};

export type ThumbnailPropsWithoutZod<Props extends Record<string, unknown>> =
	ThumbnailProps<AnyZodObject, Props>;

const ThumbnailFn = <
	Schema extends AnyZodObject,
	Props extends Record<string, unknown>,
>(
	{
		frameToDisplay,
		style,
		inputProps,
		compositionHeight,
		compositionWidth,
		durationInFrames,
		fps,
		className,
		errorFallback = () => '⚠️',
		renderLoading,
		overflowVisible = false,
		overrideInternalClassName,
		logLevel = 'info',
		preferredEffectBackend = 'auto',
		noSuspense,
		...componentProps
	}: ThumbnailProps<Schema, Props>,
	ref: RefObject<ThumbnailMethods>,
) => {
	if (typeof window !== 'undefined') {
		// eslint-disable-next-line react-hooks/rules-of-hooks
		useLayoutEffect(() => {
			window.remotion_isPlayer = true;
		}, []);
	}

	usePlayerStyles(overrideInternalClassName ?? null, logLevel);

	const rootRef = useRef<ThumbnailMethods>(null);
	const audioAndVideoTags = useRef<PlayableMediaTag[]>([]);
	const bufferingStore = useMemo(
		() => Internals.createRuntimeValueStore({buffering: false}),
		[],
	);

	const timelineState: TimelineContextValue = useMemo(() => {
		const value: TimelineContextValue = {
			isPlaying: () => false,
			isInsideFreeze: false,
			frame: {
				[PLAYER_COMP_ID]: frameToDisplay,
			},
			audioAndVideoTags,
		};

		return value;
	}, [frameToDisplay]);

	const playbackRateContext: PlaybackRateContextValue = useMemo(() => {
		return {
			playbackRate: 1,
			setPlaybackRate: () => {
				throw new Error('thumbnail');
			},
		};
	}, []);
	const frameRef = useRef(timelineState.frame);
	frameRef.current = timelineState.frame;
	const setTimelineContext: SetTimelineContextValue = useMemo(() => {
		return {
			setFrameWithoutSeek: () => undefined,
			seek: null,
			setPlaying: () => undefined,
			setBuffering: (buffering) => {
				if (bufferingStore.store.getSnapshot().buffering !== buffering) {
					bufferingStore.setSnapshot({buffering});
				}
			},
			subscribePlaying: () => () => undefined,
			subscribeBuffering: bufferingStore.store.subscribe,
			isPlaying: () => false,
			isBuffering: () => bufferingStore.store.getSnapshot().buffering,
			frameRef,
			audioAndVideoTags,
		};
	}, [bufferingStore]);

	useImperativeHandle(ref, () => rootRef.current as ThumbnailMethods, []);

	const {
		component: resolvedComponent,
		renderingOwner,
		isReplacingComponent,
	} = Internals.useLazyComponentWithOwner({
		compProps: componentProps,
		componentName: 'Thumbnail',
		noSuspense: Boolean(noSuspense),
	});
	const Component = resolvedComponent as LazyExoticComponent<
		ComponentType<unknown>
	>;

	const [emitter] = useState(() => new ThumbnailEmitter());

	const passedInputProps = useMemo(() => {
		return inputProps ?? {};
	}, [inputProps]);

	return (
		<Internals.IsPlayerContextProvider>
			<Internals.SetTimelineContext.Provider value={setTimelineContext}>
				<SharedPlayerContexts
					timelineContext={timelineState}
					playbackRateContext={playbackRateContext}
					preservePitch={false}
					component={Component}
					compositionHeight={compositionHeight}
					compositionWidth={compositionWidth}
					durationInFrames={durationInFrames}
					fps={fps}
					numberOfSharedAudioTags={0}
					initiallyMuted
					logLevel={logLevel}
					audioLatencyHint="playback"
					preferredEffectBackend={preferredEffectBackend}
					sampleRate={48000}
					inputProps={passedInputProps}
					audioEnabled={false}
					audioContextMode="suspend-when-idle"
				>
					<ThumbnailEmitterContext.Provider value={emitter}>
						<ThumbnailUI
							ref={rootRef}
							className={className}
							errorFallback={errorFallback}
							renderingOwner={renderingOwner}
							isReplacingComponent={isReplacingComponent}
							inputProps={passedInputProps}
							renderLoading={renderLoading}
							style={style}
							overflowVisible={overflowVisible}
							overrideInternalClassName={overrideInternalClassName}
							noSuspense={Boolean(noSuspense)}
						/>
					</ThumbnailEmitterContext.Provider>
				</SharedPlayerContexts>
			</Internals.SetTimelineContext.Provider>
		</Internals.IsPlayerContextProvider>
	);
};

const forward = forwardRef as <T, P = {}>(
	render: (props: P, ref: React.RefObject<T>) => React.ReactElement | null,
) => (props: P & React.RefAttributes<T>) => React.ReactElement | null;

/*
 * @description A component which can be rendered in a regular React App (for example: for example: Next.JS, Vite.js, Create React App) to display a single frame of a video.
 * @see [Documentation](https://www.remotion.dev/docs/player/thumbnail)
 */

export const Thumbnail = forward(ThumbnailFn);
