import React, {
	useContext,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from 'react';
import {
	Freeze,
	Internals,
	Interactive,
	Sequence,
	useDelayRender,
	useRemotionEnvironment,
	useVideoConfig,
	type EffectsProp,
	type InteractiveBaseProps,
	type InteractiveCropProps,
	type InteractivePremountProps,
	type InteractiveTransformProps,
	type SequenceControls,
	type InteractivitySchema,
} from 'remotion';
import {getGifDurationInSeconds} from './get-gif-duration-in-seconds';
import {GifForDevelopment} from './GifForDevelopment';
import {GifForRendering} from './GifForRendering';
import type {GifLoopBehavior, RemotionGifProps} from './props';
import {getGifCacheKey} from './request-init';
import {resolveGifSource} from './resolve-gif-source';

const {useMemoizedEffectDefinitions, useMemoizedEffects} = Internals;

export type GifProps = Omit<InteractiveBaseProps, 'loopBehavior'> &
	InteractiveCropProps &
	InteractivePremountProps &
	InteractiveTransformProps &
	Omit<RemotionGifProps, 'loopBehavior'> & {
		readonly loopBehavior?:
			| GifLoopBehavior
			| InteractiveBaseProps['loopBehavior'];
		readonly effects?: EffectsProp;
	};

/*
 * @description Displays a GIF that synchronizes with Remotions useCurrentFrame().
 * @see [Documentation](https://remotion.dev/docs/gif)
 */
export const gifSchema: InteractivitySchema = {
	...Internals.baseSchema,
	loop: {
		type: 'boolean',
		default: false,
		description: 'Loop',
		keyframable: false,
	},
	...Internals.transformSchema,
	...Interactive.backgroundSchema,
	...Interactive.borderSchema,
	...Interactive.borderRadiusSchema,
	...Interactive.cropSchema,
} as const satisfies InteractivitySchema;

type GifInnerProps = GifProps & {
	readonly controls?: SequenceControls | undefined;
	readonly motionBlur: ReturnType<typeof Internals.useMotionBlurCanvas>;
};

const GifInner = ({
	src,
	width,
	height,
	onLoad,
	onError,
	fit,
	playbackRate,
	loopBehavior: behavior = 'loop',
	id,
	delayRenderTimeoutInMilliseconds,
	requestInit,
	durationInFrames,
	from,
	premountFor,
	postmountFor,
	styleWhilePremounted,
	styleWhilePostmounted,
	style,
	cropLeft,
	cropRight,
	cropTop,
	cropBottom,
	controls,
	motionBlur,
	effects = [],
	effectsOutputSize,
	...sequenceProps
}: GifInnerProps) => {
	const env = useRemotionEnvironment();
	const isCallbackBehavior = behavior === 'repeat' || behavior === 'extend';
	const loopBehavior = isCallbackBehavior ? 'loop' : behavior;
	const isMedia = useMemo(
		() => ({
			type: 'image' as const,
			src: resolveGifSource(src),
			animated: {
				loopBehavior:
					loopBehavior === 'unmount-after-finish'
						? ('clear-after-finish' as const)
						: loopBehavior,
				requestInit: requestInit ?? null,
			},
		}),
		[src, loopBehavior, requestInit],
	);
	const frame = Internals.useAbsoluteTimelinePosition();
	const previous = useRef<{
		src: string;
		frame: number;
		loopBehavior: GifLoopBehavior;
	} | null>(null);
	useLayoutEffect(() => {
		const last = previous.current;
		if (
			last !== null &&
			last.src === isMedia.src &&
			last.frame !== frame &&
			last.loopBehavior !== loopBehavior
		) {
			throw new Error(
				`The \`loopBehavior\` prop of <Gif> must not change over time, but it changed from ${last.loopBehavior} to ${loopBehavior} between frame ${last.frame} and frame ${frame}.`,
			);
		}

		previous.current = {src: isMedia.src, frame, loopBehavior};
	}, [frame, isMedia.src, loopBehavior]);
	const {
		effectivePostmountFor,
		effectivePremountFor,
		freezeFrame,
		isPremountingOrPostmounting,
		postmountingActive,
		premountingActive,
		premountingStyle,
	} = Internals.usePremounting({
		from: from ?? 0,
		durationInFrames: Internals.resolveSequenceDuration({
			durationInFrames,
			playbackRate,
			loop: sequenceProps.loop,
		}),
		premountFor: premountFor ?? null,
		postmountFor: postmountFor ?? null,
		style: style ?? null,
		styleWhilePremounted: styleWhilePremounted ?? null,
		styleWhilePostmounted: styleWhilePostmounted ?? null,
		hideWhilePremounted: 'display-none',
	});
	const croppedStyle = Internals.useCropStyle({
		cropLeft,
		cropRight,
		cropTop,
		cropBottom,
		style: premountingStyle,
		componentName: '<Gif />',
	});

	const memoizedEffectDefinitions = useMemoizedEffectDefinitions(effects);
	const memoizedEffects = useMemoizedEffects({
		effects,
		overrideId: controls?.overrideId ?? null,
		runtimeValues: controls?.runtimeValues ?? null,
		videoConfigValues: controls?.videoConfigValues ?? null,
	});

	const gifProps: RemotionGifProps & {
		readonly effects: typeof memoizedEffects;
		readonly onCanvasUpdated: ((canvas: HTMLCanvasElement) => void) | null;
	} = {
		src,
		width,
		height,
		onLoad,
		onError,
		fit,
		loopBehavior,
		id,
		delayRenderTimeoutInMilliseconds,
		requestInit,
		style: croppedStyle ?? undefined,
		effects: memoizedEffects,
		effectsOutputSize,
		onCanvasUpdated: motionBlur.onCanvasUpdated,
	};

	const inner = !motionBlur.primary ? (
		<canvas
			ref={motionBlur.canvasRef}
			width={width}
			height={height}
			style={{width, height, ...croppedStyle}}
		/>
	) : env.isRendering ? (
		<GifForRendering {...gifProps} ref={motionBlur.canvasRef} />
	) : (
		<GifForDevelopment {...gifProps} ref={motionBlur.canvasRef} />
	);

	return (
		<Freeze frame={freezeFrame} active={isPremountingOrPostmounting}>
			<Sequence
				layout="none"
				from={from ?? 0}
				playbackRate={playbackRate}
				loopBehavior={isCallbackBehavior ? behavior : 'repeat'}
				durationInFrames={durationInFrames}
				name="<Gif>"
				documentationLink="https://www.remotion.dev/docs/gif/gif"
				controls={controls}
				_remotionInternalEffects={memoizedEffectDefinitions}
				_remotionInternalPremountDisplay={effectivePremountFor || null}
				_remotionInternalPostmountDisplay={effectivePostmountFor || null}
				_remotionInternalIsPremounting={premountingActive}
				_remotionInternalIsPostmounting={postmountingActive}
				_remotionInternalIsMedia={isMedia}
				{...sequenceProps}
			>
				{inner}
			</Sequence>
		</Freeze>
	);
};

const GifWithIntrinsicDuration = (props: GifInnerProps) => {
	const {fps} = useVideoConfig();
	const {delayRender, continueRender, cancelRender} = useDelayRender();
	const {src, requestInit, trimBefore} = props;
	const onErrorRef = useRef(props.onError);
	onErrorRef.current = props.onError;
	const requestInitRef = useRef(requestInit);
	requestInitRef.current = requestInit;
	const [duration, setDuration] = useState<{
		durationInFrames: number;
		handle: number;
	} | null>(null);
	const [failedHandle, setFailedHandle] = useState<number | null>(null);
	const {delayRenderTimeoutInMilliseconds} = props;

	useLayoutEffect(() => {
		const handle = delayRender(`Finding duration of <Gif src="${src}" />`, {
			timeoutInMilliseconds: delayRenderTimeoutInMilliseconds,
		});
		let cancelled = false;
		getGifDurationInSeconds(src, {requestInit: requestInitRef.current})
			.then((durationInSeconds) => {
				if (!cancelled) {
					setDuration({
						durationInFrames:
							Math.ceil(durationInSeconds * fps) - (trimBefore ?? 0),
						handle,
					});
				}
			})
			.catch((error) => {
				if (cancelled) {
					return;
				}

				if (onErrorRef.current) {
					onErrorRef.current(error);
					setFailedHandle(handle);
				} else {
					cancelRender(error);
				}
			});

		return () => {
			cancelled = true;
			continueRender(handle);
		};
	}, [
		cancelRender,
		continueRender,
		delayRender,
		delayRenderTimeoutInMilliseconds,
		fps,
		src,
		trimBefore,
	]);

	useLayoutEffect(() => {
		if (duration !== null) {
			continueRender(duration.handle);
		}

		if (failedHandle !== null) {
			continueRender(failedHandle);
		}
	}, [continueRender, duration, failedHandle]);

	if (duration === null || failedHandle !== null) {
		return null;
	}

	return <GifInner {...props} durationInFrames={duration.durationInFrames} />;
};

const GifComponent: React.ForwardRefRenderFunction<
	HTMLCanvasElement,
	GifProps & {readonly controls?: SequenceControls | undefined}
> = (props, ref) => {
	const videoEnabled = Internals.useVideoEnabled();
	const parentSequence = useContext(Internals.SequenceContext);
	const sourceStack = props.controls
		? Internals.getStackForControls(props.controls)
		: null;
	const sourceKey = useMemo(
		() =>
			JSON.stringify([
				'gif',
				getGifCacheKey({
					resolvedSrc: resolveGifSource(props.src),
					requestInit: props.requestInit,
				}),
				sourceStack,
				parentSequence?.absoluteFrom,
				parentSequence?.playbackRate,
				props.from,
				props.trimBefore,
				props.durationInFrames,
				props.playbackRate,
				props.loop,
				props.loopBehavior,
				props.freeze,
			]),
		[
			sourceStack,
			parentSequence?.absoluteFrom,
			parentSequence?.playbackRate,
			props.src,
			props.requestInit,
			props.from,
			props.trimBefore,
			props.durationInFrames,
			props.playbackRate,
			props.loop,
			props.loopBehavior,
			props.freeze,
		],
	);
	const motionBlur = Internals.useMotionBlurCanvas({
		sourceKey,
		contentKey: getGifCacheKey({
			resolvedSrc: resolveGifSource(props.src),
			requestInit: props.requestInit,
		}),
		forwardedRef: ref,
		onVideoFrame: null,
	});
	if (!videoEnabled) {
		return null;
	}

	if (!motionBlur.primary) {
		return (
			<GifInner
				{...props}
				motionBlur={motionBlur}
				loop={false}
				durationInFrames={props.loop ? undefined : props.durationInFrames}
			/>
		);
	}

	if (props.loop && props.durationInFrames === undefined) {
		const resolvedSrc = resolveGifSource(props.src);
		const cacheKey = getGifCacheKey({
			resolvedSrc,
			requestInit: props.requestInit,
		});
		return (
			<GifWithIntrinsicDuration
				{...props}
				key={`${cacheKey}-${props.trimBefore ?? 0}`}
				motionBlur={motionBlur}
			/>
		);
	}

	return <GifInner {...props} motionBlur={motionBlur} />;
};

export const Gif = Interactive.withSchema({
	Component: React.forwardRef(GifComponent),
	componentName: '<Gif>',
	componentIdentity: 'dev.remotion.gif.Gif',
	schema: gifSchema,
	supportsEffects: true,
});

Gif.displayName = 'Gif';
