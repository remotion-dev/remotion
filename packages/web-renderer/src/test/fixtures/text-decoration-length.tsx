import type {CSSProperties} from 'react';
import {AbsoluteFill, useCurrentFrame} from 'remotion';

const cases: {
	id: string;
	fontSize: number;
	value: string;
	pixels: number;
	line: CSSProperties['textDecorationLine'];
	inheritance: 'none' | 'value' | 'origin';
}[] = [
	{
		id: 'percent',
		fontSize: 24,
		value: '12.5%',
		pixels: 3,
		line: 'underline',
		inheritance: 'none',
	},
	{
		id: 'larger-font',
		fontSize: 48,
		value: '12.5%',
		pixels: 6,
		line: 'overline',
		inheritance: 'none',
	},
	{
		id: 'fractional-percent',
		fontSize: 80,
		value: '2.5%',
		pixels: 2,
		line: 'line-through',
		inheritance: 'none',
	},
	{
		id: 'calc',
		fontSize: 24,
		value: 'calc(12.5% + 1px)',
		pixels: 4,
		line: 'underline',
		inheritance: 'none',
	},
	{
		id: 'min',
		fontSize: 48,
		value: 'min(12.5%, 5px)',
		pixels: 5,
		line: 'overline',
		inheritance: 'none',
	},
	{
		id: 'max',
		fontSize: 24,
		value: 'max(12.5%, 5px)',
		pixels: 5,
		line: 'line-through',
		inheritance: 'none',
	},
	{
		id: 'clamp',
		fontSize: 48,
		value: 'clamp(2px, 12.5%, 5px)',
		pixels: 5,
		line: 'underline',
		inheritance: 'none',
	},
	{
		id: 'inherited-value',
		fontSize: 48,
		value: '12.5%',
		pixels: 6,
		line: 'overline',
		inheritance: 'value',
	},
	{
		id: 'ancestor-origin',
		fontSize: 48,
		value: '12.5%',
		pixels: 3,
		line: 'underline',
		inheritance: 'origin',
	},
	{
		id: 'tiny-percent',
		fontSize: 24,
		value: '0.25%',
		pixels: 0.06,
		line: 'underline',
		inheritance: 'none',
	},
	{
		id: 'zero-calc',
		fontSize: 24,
		value: 'calc(12.5% - 3px)',
		pixels: 0,
		line: 'overline',
		inheritance: 'none',
	},
	{
		id: 'nested-calc',
		fontSize: 24,
		value: 'calc(25% + min(1px, 10%))',
		pixels: 7,
		line: 'underline',
		inheritance: 'none',
	},
	{
		id: 'em-calc',
		fontSize: 24,
		value: 'calc(12.5% + 0.125em)',
		pixels: 6,
		line: 'line-through',
		inheritance: 'none',
	},
	{
		id: 'round-math',
		fontSize: 24,
		value: 'round(up, 10%, 1px)',
		pixels: 3,
		line: 'underline',
		inheritance: 'none',
	},
];

const Case = ({
	entry,
	absolute,
	frameOverride,
}: {
	readonly entry: (typeof cases)[number];
	readonly absolute: boolean;
	readonly frameOverride: number | null;
}) => {
	const currentFrame = useCurrentFrame();
	const frame = frameOverride ?? currentFrame;
	return (
		<div
			style={{
				position: 'absolute',
				left: 14,
				top: 16,
				fontFamily: 'Arial, sans-serif',
				fontSize: entry.inheritance === 'none' ? entry.fontSize : 24,
				lineHeight: 1.4,
				color: '#123456',
				textDecorationColor: '#d02040',
				textDecorationLine: entry.inheritance === 'value' ? 'none' : entry.line,
				textDecorationThickness: absolute ? `${entry.pixels}px` : entry.value,
				transform: `scale(${frame ? 1.125 : 1})`,
				transformOrigin: '0 0',
			}}
		>
			<span
				style={{
					fontSize: entry.fontSize,
					textDecorationLine:
						entry.inheritance === 'value' ? entry.line : undefined,
					textDecorationColor: '#d02040',
					textDecorationThickness:
						entry.inheritance === 'value' ? 'inherit' : undefined,
				}}
			>
				Ag
			</span>
		</div>
	);
};

export const textDecorationLengths = cases.map((entry) => {
	const makeFixture = (absolute: boolean) => {
		const Component = () => (
			<AbsoluteFill style={{backgroundColor: 'white'}}>
				<Case entry={entry} absolute={absolute} frameOverride={null} />
			</AbsoluteFill>
		);

		return {
			id: `decoration-length-${entry.id}${absolute ? '-px' : ''}`,
			component: Component,
			width: 176,
			height: 168,
			fps: 30,
			durationInFrames: 2,
		} as const;
	};

	return {
		id: entry.id,
		fixture: makeFixture(false),
		reference: makeFixture(true),
	};
});

// Stack the two frames in one column for smaller samples. Give the
// 80px sample a second column so it doesn't set the height of both rows.
const cellHeight = 96;
const frames = [0, 1];
const columnWidth = (size: number) => 20 + Math.ceil(size * 1.5);
const rowWidth = cases.reduce(
	(sum, entry) => sum + columnWidth(entry.fontSize),
	0,
);
export const textDecorationLengthGridCells = frames.flatMap((frame, row) => {
	let left = 0;
	let extraLeft = rowWidth;
	return cases.map((entry) => {
		const width = columnWidth(entry.fontSize);
		const tall = entry.fontSize > 48;
		const secondColumn = tall && row === 1;
		const cell = {
			id: `frame ${frame}, ${entry.id}`,
			left: secondColumn ? extraLeft : left,
			top: tall ? 0 : row * cellHeight,
			width,
			height: tall ? 136 : cellHeight,
		};
		if (secondColumn) extraLeft += width;
		left += width;
		return cell;
	});
});
const gridWidth = Math.max(
	...textDecorationLengthGridCells.map((c) => c.left + c.width),
);

const makeGrid = (absolute: boolean) => {
	const Component = () => (
		<AbsoluteFill style={{backgroundColor: 'white'}}>
			{frames.flatMap((frame, frameIndex) =>
				cases.map((entry, index) => {
					const cell =
						textDecorationLengthGridCells[frameIndex * cases.length + index];
					return (
						<div
							key={`${frame}-${entry.id}`}
							style={{
								position: 'absolute',
								left: cell.left,
								top: cell.top,
								width: cell.width,
								height: cell.height,
							}}
						>
							<Case entry={entry} absolute={absolute} frameOverride={frame} />
						</div>
					);
				}),
			)}
		</AbsoluteFill>
	);

	return {
		id: `decoration-length-grid${absolute ? '-px' : ''}`,
		component: Component,
		width: gridWidth,
		height: frames.length * cellHeight,
		fps: 30,
		durationInFrames: 1,
	} as const;
};

export const textDecorationLengthGrid = {
	fixture: makeGrid(false),
	reference: makeGrid(true),
};

const UnderlineOffsets = () => {
	const visible = useCurrentFrame() === 0;
	return (
		<AbsoluteFill
			style={{
				background: 'white',
				color: visible ? 'black' : 'transparent',
			}}
		>
			{[
				['0px', '2px'],
				['8px', '2px'],
				['25%', '2px', 'solid', '48px'],
				['calc(25% - 2px)', '2px'],
				['-3.5px', '2px'],
				['0.5px', '2px'],
				['auto', 'auto'],
				['auto', '1px'],
				['auto', '1.5px'],
				['auto', '3px'],
				['8px', '2px', 'double'],
				['2px', '2px', 'shadow'],
				['auto', 'auto', 'double', '36px'],
				['auto', '5px', 'double'],
			].map(([offset, thickness, variant, fontSize], i) => (
				<span
					key={[offset, thickness, variant].join('-')}
					style={{
						position: 'absolute',
						top: Math.floor(i / 2) * 64,
						left: (i % 2) * 240 + 12,
						fontFamily: 'Arial',
						fontSize: fontSize ?? 32,
						lineHeight: '64px',
						textDecoration:
							variant === 'double'
								? 'underline double red'
								: 'underline solid red',
						textShadow:
							visible && variant === 'shadow' ? '0 8px 0 blue' : undefined,
						textDecorationThickness: thickness,
						textDecorationSkipInk: 'none',
						textUnderlineOffset: offset,
					}}
				>
					{offset === 'auto' ? 'Hello world' : 'HELLO'}
				</span>
			))}
		</AbsoluteFill>
	);
};

export const underlineOffsets = {
	id: 'underline-offsets',
	width: 480,
	height: 448,
	durationInFrames: 2,
	fps: 30,
	component: UnderlineOffsets,
} as const;
