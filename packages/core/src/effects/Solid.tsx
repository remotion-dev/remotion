import React, {
	forwardRef,
	useCallback,
	useEffect,
	useImperativeHandle,
	useMemo,
	useRef,
	useState,
} from 'react';
import type {SequenceControls} from '../CompositionManager.js';
import {addSequenceStackTraces} from '../enable-sequence-stack-traces.js';
import {Freeze} from '../freeze.js';
import {
	getCanvasPropsFromSequenceProps,
	type CanvasDomProps,
} from '../get-canvas-props-from-sequence-props.js';
import type {
	InteractiveBaseProps,
	InteractivePremountProps,
	InteractiveCropProps,
} from '../Interactive.js';
import {
	backgroundSchema,
	baseSchema,
	borderRadiusSchema,
	borderSchema,
	cropSchema,
	transformSchema,
	type InteractivitySchema,
} from '../interactivity-schema.js';
import {resolveSequenceDuration} from '../resolve-sequence-duration.js';
import type {RuntimeValueStore} from '../runtime-value-store.js';
import {SequenceContent} from '../sequence-activity-context.js';
import {Sequence} from '../Sequence.js';
import {useCropStyle} from '../use-crop-style.js';
import {useDelayRender, useReportRenderError} from '../use-delay-render.js';
import {useVideoEnabled} from '../use-media-enabled.js';
import {usePremounting} from '../use-premounting.js';
import {useReleaseCanvas} from '../use-release-canvas.js';
import type {VideoConfigValues} from '../video-config.js';
import {withInteractivitySchema} from '../with-interactivity-schema.js';
import type {EffectsProp, EffectsOutputSize} from './effect-types.js';
import {runEffectChain} from './run-effect-chain.js';
import {useEffectChainState} from './use-effect-chain-state.js';
import {
	useMemoizedEffectDefinitions,
	useMemoizedEffects,
} from './use-memoized-effects.js';

type MandatoryProps = {
	readonly width: number;
	readonly height: number;
};

type OptionalProps = {
	readonly color: string | undefined;
	readonly effects: EffectsProp;
	readonly effectsOutputSize: EffectsOutputSize | null;
	readonly className: string | undefined;
	readonly style: React.CSSProperties | undefined;
	readonly pixelDensity: number | undefined;
};

const resolveSolidPixelDensity = (pixelDensity: number | undefined): number => {
	if (pixelDensity === undefined) {
		return 1;
	}

	if (
		typeof pixelDensity !== 'number' ||
		!Number.isFinite(pixelDensity) ||
		pixelDensity <= 0
	) {
		throw new Error(
			`<Solid>: \`pixelDensity\` must be a positive finite number. Received: ${String(pixelDensity)}.`,
		);
	}

	return pixelDensity;
};

type InnerSolidProps = MandatoryProps &
	OptionalProps & {
		overrideId: string | null;
	};
export type SolidProps = MandatoryProps &
	Partial<OptionalProps> &
	InteractiveCropProps &
	CanvasDomProps;

export const solidSchema = {
	...baseSchema,
	color: {
		type: 'color',
		default: 'transparent',
		description: 'Color',
	},
	width: {
		type: 'number',
		min: 1,
		step: 1,
		default: 1920,
		description: 'Width',
		hiddenFromList: false,
	},
	height: {
		type: 'number',
		min: 1,
		step: 1,
		default: 1080,
		description: 'Height',
		hiddenFromList: false,
	},
	pixelDensity: {
		type: 'number',
		min: 1,
		max: 3,
		step: 0.1,
		default: 1,
		description: 'Pixel density',
		hiddenFromList: false,
	},
	...transformSchema,
	...backgroundSchema,
	...borderSchema,
	...borderRadiusSchema,
	...cropSchema,
} as const satisfies InteractivitySchema;

const SolidInner: React.FC<
	InnerSolidProps & {
		readonly overrideId: string | null;
		readonly runtimeValues: RuntimeValueStore | null;
		readonly canvasProps: CanvasDomProps;
		readonly reference: React.Ref<HTMLCanvasElement>;
		readonly videoConfigValues: VideoConfigValues | null;
	}
> = ({
	color,
	width,
	height,
	effects = [],
	effectsOutputSize = null,
	className,
	style,
	pixelDensity,
	overrideId,
	runtimeValues,
	videoConfigValues,
	reference,
	canvasProps,
}) => {
	const {delayRender, continueRender, cancelRender} = useDelayRender();
	const reportRenderError = useReportRenderError();

	const resolvedPixelDensity = resolveSolidPixelDensity(pixelDensity);
	const canvasWidth = Math.ceil(width * resolvedPixelDensity);
	const canvasHeight = Math.ceil(height * resolvedPixelDensity);

	const [outputCanvas, setOutputCanvas] = useState<HTMLCanvasElement | null>(
		null,
	);

	const memoizedEffects = useMemoizedEffects({
		effects,
		overrideId: overrideId ?? null,
		runtimeValues,
		videoConfigValues,
	});

	const sourceCanvas = useMemo(() => {
		if (typeof document === 'undefined') {
			return null;
		}

		const canvas = document.createElement('canvas');
		canvas.width = 1;
		canvas.height = 1;
		return canvas;
	}, []);

	const chainState = useEffectChainState(effectsOutputSize);
	useReleaseCanvas(outputCanvas);

	const canvasRef = useCallback(
		(canvas: HTMLCanvasElement | null) => {
			setOutputCanvas(canvas);

			if (typeof reference === 'function') {
				reference(canvas);
			} else if (reference) {
				reference.current = canvas;
			}
		},
		[reference],
	);

	// Fill source and run effect chain on every frame / color change.
	useEffect(() => {
		if (!outputCanvas || !sourceCanvas) {
			return;
		}

		const handle = delayRender('Solid effect chain');

		if (!chainState) {
			continueRender(handle);
			return () => {
				continueRender(handle);
			};
		}

		let cancelled = false;
		try {
			const ctx = sourceCanvas.getContext('2d', {colorSpace: 'srgb'});
			if (!ctx) {
				throw new Error('Failed to acquire 2D context for <Solid> source');
			}

			ctx.clearRect(0, 0, 1, 1);
			if (color !== undefined) {
				ctx.fillStyle = color;
				ctx.fillRect(0, 0, 1, 1);
			}

			runEffectChain({
				state: chainState.get(canvasWidth, canvasHeight)!,
				source: sourceCanvas,
				effects: memoizedEffects,
				output: outputCanvas,
				width: canvasWidth,
				height: canvasHeight,
			})
				.then((completed) => {
					if (completed && !cancelled) {
						continueRender(handle);
					}
				})
				.catch((err) => {
					if (!cancelled) reportRenderError(err);
				});
		} catch (error) {
			// A synchronous setup failure happens before React can register cleanup.
			continueRender(handle);
			cancelRender(error);
		}

		return () => {
			cancelled = true;
			continueRender(handle);
		};
	}, [
		color,
		outputCanvas,
		sourceCanvas,
		chainState,
		canvasWidth,
		canvasHeight,
		delayRender,
		continueRender,
		cancelRender,
		reportRenderError,
		memoizedEffects,
	]);

	const canvasStyle = useMemo(() => {
		return {
			width,
			height,
			...(style ?? {}),
		};
	}, [height, style, width]);

	return (
		<canvas
			{...canvasProps}
			ref={canvasRef}
			width={canvasWidth}
			height={canvasHeight}
			className={className}
			style={canvasStyle}
		/>
	);
};

const SolidOuter = forwardRef<
	HTMLCanvasElement,
	SolidProps & {
		readonly controls: SequenceControls | undefined;
	} & InteractiveBaseProps &
		InteractivePremountProps
>(
	(
		{
			effects = [],
			effectsOutputSize = null,
			controls,
			color,
			height,
			width,
			className,
			durationInFrames,
			style,
			name,
			from,
			premountFor,
			postmountFor,
			styleWhilePremounted,
			styleWhilePostmounted,
			trimBefore,
			playbackRate,
			loop,
			loopBehavior,
			freeze,
			hidden,
			showInTimeline,
			pixelDensity,
			cropLeft,
			cropRight,
			cropTop,
			cropBottom,
			...props
		},
		ref,
	) => {
		const memoizedEffectDefinitions = useMemoizedEffectDefinitions(effects);

		const actualRef = useRef<HTMLCanvasElement | null>(null);
		const videoEnabled = useVideoEnabled();
		// No canvas is mounted during audio-only frames; it remounts afterwards.
		useImperativeHandle(ref, () => {
			return (videoEnabled ? actualRef.current : null) as HTMLCanvasElement;
		}, [videoEnabled]);
		const {
			effectivePremountFor,
			effectivePostmountFor,
			freezeFrame,
			isPremountingOrPostmounting,
			premountingActive,
			postmountingActive,
			premountingStyle,
		} = usePremounting({
			from: from ?? 0,
			durationInFrames: resolveSequenceDuration({
				durationInFrames,
				playbackRate,
				loop,
			}),
			premountFor: premountFor ?? null,
			postmountFor: postmountFor ?? null,
			style: style ?? null,
			styleWhilePremounted: styleWhilePremounted ?? null,
			styleWhilePostmounted: styleWhilePostmounted ?? null,
			hideWhilePremounted: 'opacity',
		});
		const croppedStyle = useCropStyle({
			cropLeft,
			cropRight,
			cropTop,
			cropBottom,
			style: premountingStyle,
			componentName: '<Solid />',
		});

		if (!videoEnabled) {
			return null;
		}

		return (
			<Freeze
				frame={freezeFrame}
				active={isPremountingOrPostmounting}
				_remotionInternalIsPremounting={premountingActive}
			>
				<Sequence
					layout="none"
					from={from}
					trimBefore={trimBefore}
					playbackRate={playbackRate}
					loop={loop}
					loopBehavior={loopBehavior}
					freeze={freeze}
					hidden={hidden}
					showInTimeline={showInTimeline}
					controls={controls}
					_remotionInternalEffects={memoizedEffectDefinitions}
					durationInFrames={durationInFrames}
					name={name ?? '<Solid>'}
					documentationLink="https://www.remotion.dev/docs/solid"
					{...props}
					_remotionInternalPremountDisplay={effectivePremountFor || null}
					_remotionInternalPostmountDisplay={effectivePostmountFor || null}
					_remotionInternalIsPremounting={premountingActive}
					_remotionInternalIsPostmounting={postmountingActive}
				>
					<SequenceContent>
						<SolidInner
							canvasProps={getCanvasPropsFromSequenceProps(props)}
							reference={actualRef}
							videoConfigValues={controls?.videoConfigValues ?? null}
							overrideId={controls?.overrideId ?? null}
							runtimeValues={controls?.runtimeValues ?? null}
							color={color}
							height={height}
							width={width}
							className={className}
							style={croppedStyle ?? undefined}
							effects={effects}
							effectsOutputSize={effectsOutputSize}
							pixelDensity={pixelDensity}
						/>
					</SequenceContent>
				</Sequence>
			</Freeze>
		);
	},
);

export const Solid = withInteractivitySchema({
	Component: SolidOuter,
	componentName: '<Solid>',
	componentIdentity: 'dev.remotion.remotion.Solid',
	schema: solidSchema,
	supportsEffects: true,
});

Solid.displayName = 'Solid';

addSequenceStackTraces(Solid);
