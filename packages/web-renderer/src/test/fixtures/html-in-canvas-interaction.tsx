import {useCallback, useState} from 'react';
import {HtmlInCanvas, type HtmlInCanvasOnPaint} from 'remotion';

type Props = {
	readonly onEvent: ((event: 'enter' | 'click') => void) | null;
	readonly onPainted: ((canvas: OffscreenCanvas) => void) | null;
};

const Component: React.FC<Props> = ({onEvent, onPainted}) => {
	const [clicked, setClicked] = useState(false);
	const onPaint: HtmlInCanvasOnPaint = useCallback(
		({canvas, elementImage}) => {
			const ctx = canvas.getContext('2d')!;
			ctx.reset();
			ctx.translate(24, 12);
			ctx.scale(0.75, 0.75);
			ctx.drawElementImage(elementImage, 0, 0);
			onPainted?.(canvas);
		},
		[onPainted],
	);
	return (
		<HtmlInCanvas width={160} height={96} pixelDensity={1} onPaint={onPaint}>
			<button
				type="button"
				aria-label="Canvas interaction"
				onPointerEnter={() => onEvent?.('enter')}
				onClick={() => {
					onEvent?.('click');
					setClicked(true);
				}}
				style={{
					position: 'absolute',
					left: 20,
					top: 20,
					width: 80,
					height: 40,
					padding: 0,
					border: 0,
					background: clicked ? 'lime' : 'blue',
				}}
			/>
		</HtmlInCanvas>
	);
};

export const htmlInCanvasInteraction = {
	component: Component,
	id: 'html-in-canvas-interaction',
	width: 160,
	height: 96,
	fps: 30,
	durationInFrames: 1,
	defaultProps: {onEvent: null, onPainted: null},
} as const;

const FlowComponent: React.FC<
	Props & {
		readonly flex: boolean | null;
		readonly grid: boolean | null;
		readonly style: React.CSSProperties | null;
		readonly onHost: React.Ref<HTMLCanvasElement>;
	}
> = ({onEvent, onPainted, onHost, flex, grid, style}) => {
	const [clicked, setClicked] = useState(false);
	const onPaint: HtmlInCanvasOnPaint = useCallback(
		({canvas, elementImage}) => {
			const ctx = canvas.getContext('2d')!;
			ctx.reset();
			ctx.fillStyle = 'white';
			ctx.fillRect(0, 0, canvas.width, canvas.height);
			ctx.drawElementImage(elementImage, 0, 0);
			onPainted?.(canvas);
		},
		[onPainted],
	);
	return (
		<div
			style={{
				position: 'relative',
				width: 300,
				height: 300,
				display: grid ? 'grid' : flex ? 'flex' : 'block',
				gridTemplate: grid ? '300px / 300px' : undefined,
			}}
		>
			{grid ? null : <div style={{width: 100, height: 100}} />}
			<HtmlInCanvas
				ref={onHost}
				width={160}
				height={96}
				pixelDensity={1}
				style={{position: 'relative', top: 10, ...style}}
				onPaint={onPaint}
			>
				<button
					type="button"
					aria-label="Flow canvas interaction"
					onPointerEnter={() => onEvent?.('enter')}
					onClick={() => {
						onEvent?.('click');
						setClicked(true);
					}}
					style={{
						position: 'absolute',
						left: style?.borderRadius ? 0 : 20,
						top: style?.borderRadius ? 0 : 20,
						width: 80,
						height: style?.borderRadius ? 60 : 40,
						padding: 0,
						border: 0,
						background: clicked ? 'lime' : 'blue',
					}}
				/>
			</HtmlInCanvas>
		</div>
	);
};

export const htmlInCanvasFlowInteraction = {
	component: FlowComponent,
	id: 'html-in-canvas-flow-interaction',
	width: 300,
	height: 300,
	fps: 30,
	durationInFrames: 1,
	defaultProps: {
		flex: null,
		grid: null,
		style: null,
		onHost: null,
		onEvent: null,
		onPainted: null,
	},
} as const;
