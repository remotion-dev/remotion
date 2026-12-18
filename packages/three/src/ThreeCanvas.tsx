import type {RootState} from '@react-three/fiber';
import {Canvas, useThree} from '@react-three/fiber';
import React, {
	useCallback,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from 'react';
import {
	Interactive,
	Internals,
	type InteractiveBaseProps,
	type InteractivePremountProps,
	useCurrentFrame,
	useDelayRender,
	useRemotionEnvironment,
} from 'remotion';
import {SuspenseLoader} from './SuspenseLoader';
import {validateDimension} from './validate';

export type ThreeCanvasProps = Omit<
	React.ComponentProps<typeof Canvas>,
	keyof InteractiveBaseProps
> &
	InteractiveBaseProps &
	InteractivePremountProps & {
		readonly width: number;
		readonly height: number;
		readonly children: React.ReactNode;
	};

export type ThreeCanvasFrameRendererProps = {
	readonly children: React.ReactNode;
	readonly onSceneCreated: ((state: RootState) => void) | null;
	readonly onRendered: () => void;
};

type CanvasProps = Omit<
	ThreeCanvasProps,
	keyof InteractiveBaseProps | keyof InteractivePremountProps | 'ref'
>;

const Scale = ({
	width,
	height,
}: {
	readonly width: number;
	readonly height: number;
}) => {
	const {set, setSize: threeSetSize} = useThree();
	const [setSize] = useState(() => threeSetSize);
	useLayoutEffect(() => {
		setSize(width, height);
		set({setSize: () => null});
		return () => set({setSize});
	}, [setSize, width, height, set]);
	return null;
};

const ManualFrameRenderer = ({
	children,
	onSceneCreated,
	onRendered,
}: ThreeCanvasFrameRendererProps) => {
	const {advance, get, set} = useThree();
	const frame = useCurrentFrame();
	const {delayRender, continueRender, cancelRender} = useDelayRender();
	const notified = useRef(false);
	const [initialized, setInitialized] = useState(false);
	const pending = useRef<number | null>(null);
	const drawing = useRef(false);
	const awaitingFrameEffect = useRef(true);

	const draw = useCallback(() => {
		const handle = pending.current;
		pending.current = null;
		drawing.current = true;
		try {
			advance(performance.now());
		} catch (error) {
			cancelRender(error);
		} finally {
			drawing.current = false;
			if (handle !== null) {
				continueRender(handle);
			}
		}
	}, [advance, cancelRender, continueRender]);

	useLayoutEffect(() => {
		awaitingFrameEffect.current = true;
	}, [frame]);

	useLayoutEffect(() => {
		const originalInvalidate = get().invalidate;
		let mounted = true;
		const invalidate = () => {
			if (!mounted || drawing.current || pending.current !== null) {
				return;
			}

			const handle = delayRender('Waiting for an invalidated Three.js scene');
			pending.current = handle;
			queueMicrotask(() => {
				if (pending.current === handle && !awaitingFrameEffect.current) {
					draw();
				}
			});
		};

		set({invalidate});
		setInitialized(true);

		return () => {
			mounted = false;
			set({invalidate: originalInvalidate});
			if (pending.current !== null) {
				continueRender(pending.current);
				pending.current = null;
			}
		};
	}, [continueRender, delayRender, draw, get, set]);

	useLayoutEffect(() => {
		if (initialized && !notified.current) {
			notified.current = true;
			onSceneCreated?.(get());
		}
	}, [get, initialized, onSceneCreated]);

	useEffect(() => {
		if (!initialized) {
			return;
		}

		awaitingFrameEffect.current = false;
		draw();
		onRendered();
	}, [frame, draw, initialized, onRendered]);

	// Children can capture invalidate in their first render.
	return initialized ? children : null;
};

export const createThreeCanvasContent = ({
	FrameRenderer,
	gl,
}: {
	readonly FrameRenderer: React.ComponentType<ThreeCanvasFrameRendererProps>;
	readonly gl: NonNullable<ThreeCanvasProps['gl']> | null;
}) =>
	React.forwardRef<HTMLCanvasElement, CanvasProps>((props, ref) => {
		const {
			children,
			width,
			height,
			style,
			resize,
			frameloop,
			onCreated,
			gl: canvasGl,
			...rest
		} = props;
		const {isRendering, isClientSideRendering} = useRemotionEnvironment();
		const {delayRender, continueRender} = useDelayRender();
		const contexts = Internals.useRemotionContexts();
		const videoEnabled = Internals.useVideoEnabled();
		const frame = useCurrentFrame();

		// Taken at commit and released on unmount, so a canvas that unmounts before it is
		// created, or a render React discards, does not leave the hold open.
		const createdHold = useRef<number | null>(null);
		const created = useRef(false);
		useLayoutEffect(() => {
			if (created.current) {
				return;
			}

			createdHold.current = delayRender(
				'Waiting for <ThreeCanvas/> to be created',
			);
			return () => {
				if (createdHold.current !== null) {
					continueRender(createdHold.current);
					createdHold.current = null;
				}
			};
		}, [delayRender, continueRender]);
		const frameDelayHandle = useRef<number | null>(null);

		validateDimension(width, 'width', 'of the <ThreeCanvas /> component');
		validateDimension(height, 'height', 'of the <ThreeCanvas /> component');

		// A sibling can delay capture past presentation, when WebGL is free
		// to clear the drawing buffer. Leave custom renderers and factories
		// in control of their own context.
		const renderer = React.useMemo(() => {
			const options = gl ?? canvasGl;
			if (
				!isClientSideRendering ||
				typeof options === 'function' ||
				(options && 'render' in options)
			) {
				return options;
			}

			if (
				options &&
				'preserveDrawingBuffer' in options &&
				options.preserveDrawingBuffer !== undefined
			) {
				return options;
			}

			return {...options, preserveDrawingBuffer: true};
		}, [canvasGl, isClientSideRendering]);

		const actualStyle = {
			width,
			height,
			...style,
		};

		const deferOnCreated =
			isRendering && videoEnabled && FrameRenderer === ManualFrameRenderer;

		const remotion_onCreated: typeof onCreated = useCallback(
			(state: RootState) => {
				created.current = true;
				if (createdHold.current !== null) {
					continueRender(createdHold.current);
					createdHold.current = null;
				}

				if (!deferOnCreated) {
					onCreated?.(state);
				}
			},
			[deferOnCreated, onCreated, continueRender],
		);

		// The frame must not be captured before R3F has committed it
		useLayoutEffect(() => {
			if (!isRendering || !videoEnabled) {
				return;
			}

			frameDelayHandle.current = delayRender(
				`Waiting for R3F to render frame ${frame}`,
			);

			return () => {
				if (frameDelayHandle.current !== null) {
					continueRender(frameDelayHandle.current);
				}
			};
		}, [frame, isRendering, videoEnabled, delayRender, continueRender]);

		const handleRendered = useCallback(() => {
			if (frameDelayHandle.current !== null) {
				continueRender(frameDelayHandle.current);
				frameDelayHandle.current = null;
			}
		}, [continueRender]);

		return (
			<SuspenseLoader>
				<Canvas
					ref={ref}
					gl={renderer}
					style={actualStyle}
					{...rest}
					resize={{offsetSize: true, ...resize}}
					frameloop={isRendering ? 'never' : (frameloop ?? 'always')}
					onCreated={remotion_onCreated}
				>
					<Scale width={width} height={height} />
					<Internals.RemotionContextProvider contexts={contexts}>
						{isRendering && videoEnabled ? (
							<FrameRenderer
								onRendered={handleRendered}
								onSceneCreated={deferOnCreated ? (onCreated ?? null) : null}
							>
								{children}
							</FrameRenderer>
						) : (
							children
						)}
					</Internals.RemotionContextProvider>
				</Canvas>
			</SuspenseLoader>
		);
	});

/*
 * @description A wrapper for React Three Fiber's <Canvas /> which synchronizes with Remotion's useCurrentFrame().
 * @see [Documentation](https://www.remotion.dev/docs/three-canvas)
 */
export const ThreeCanvas = Interactive.create({
	Component: createThreeCanvasContent({
		FrameRenderer: ManualFrameRenderer,
		gl: null,
	}),
	componentName: '<ThreeCanvas>',
	componentIdentity: 'dev.remotion.three.ThreeCanvas',
	documentationLink: 'https://www.remotion.dev/docs/three-canvas',
}) as React.ForwardRefExoticComponent<
	React.PropsWithoutRef<ThreeCanvasProps> &
		React.RefAttributes<HTMLCanvasElement>
>;

ThreeCanvas.displayName = 'ThreeCanvas';
