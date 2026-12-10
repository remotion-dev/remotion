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

const ManualFrameRenderer = ({onRendered}: ThreeCanvasFrameRendererProps) => {
	const {advance} = useThree();
	const frame = useCurrentFrame();

	useEffect(() => {
		advance(performance.now());
		onRendered();
	}, [frame, advance, onRendered]);

	return null;
};

export const createThreeCanvasContent = ({
	FrameRenderer,
	advanceOnCreated,
	gl,
}: {
	readonly FrameRenderer: React.ComponentType<ThreeCanvasFrameRendererProps>;
	readonly advanceOnCreated: boolean;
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
		const {isRendering} = useRemotionEnvironment();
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

		const actualStyle = {
			width,
			height,
			...style,
		};

		const remotion_onCreated: typeof onCreated = useCallback(
			(state: RootState) => {
				if (isRendering && videoEnabled && advanceOnCreated) {
					state.advance(performance.now());
				}

				created.current = true;
				if (createdHold.current !== null) {
					continueRender(createdHold.current);
					createdHold.current = null;
				}

				onCreated?.(state);
			},
			[onCreated, continueRender, isRendering, videoEnabled],
		);

		useLayoutEffect(() => {
			if (!isRendering || !videoEnabled || frame === 0) {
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
					gl={gl ?? canvasGl}
					style={actualStyle}
					{...rest}
					resize={{offsetSize: true, ...resize}}
					frameloop={isRendering ? 'never' : (frameloop ?? 'always')}
					onCreated={remotion_onCreated}
				>
					<Scale width={width} height={height} />
					<Internals.RemotionContextProvider contexts={contexts}>
						{isRendering && videoEnabled ? (
							<FrameRenderer onRendered={handleRendered} />
						) : null}
						{children}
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
		advanceOnCreated: true,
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
