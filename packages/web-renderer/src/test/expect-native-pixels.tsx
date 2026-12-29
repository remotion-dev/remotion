import {AbsoluteFill, Freeze} from 'remotion';
import {expect} from 'vitest';
import {renderStillOnWeb} from '../render-still-on-web';
import {
	captureNativeReference,
	compareNativePixels,
	matchesWithRgbRounding,
	type NativeFixture,
} from './native-reference';

type NativeCase = {composition: NativeFixture; frame: number};
export type NativeGrid = {
	cases: NativeCase[];
	columns: number;
};

// Trim blank margins in a grid cell without moving transform origins or
// changing the containing block used for positioning and text wrapping.
export const cropNativeFixture = (
	fixture: NativeFixture,
	{
		left,
		top,
		width,
		height,
	}: {left: number; top: number; width: number; height: number},
): NativeFixture => ({
	...fixture,
	width,
	height,
	component: () => (
		<div
			style={{
				position: 'absolute',
				left: -left,
				top: -top,
				width: fixture.width,
				height: fixture.height,
			}}
		>
			<fixture.component />
		</div>
	),
});

export const cropGridCell = (
	fixture: NativeFixture,
	{left, width, height}: {left: number; width: number; height: number},
): NativeFixture => cropNativeFixture(fixture, {left, top: 0, width, height});

// Viewport-dependent layout and document-wide selectors need their own capture.
export const makeNativeGrid = (
	{cases, columns}: NativeGrid,
	backgroundColor: 'white' | 'transparent',
) => {
	if (cases.length === 0 || !Number.isInteger(columns) || columns < 1) {
		throw new Error('A screenshot grid needs at least one case and one column');
	}

	const {fps} = cases[0].composition;
	for (const {composition, frame} of cases) {
		if (composition.fps !== fps) {
			throw new Error('All scenes in a grid must share a frame rate');
		}

		if (frame < 0 || frame >= composition.durationInFrames) {
			throw new Error(`Frame ${frame} is out of range for ${composition.id}`);
		}
	}

	const width = Math.max(...cases.map(({composition}) => composition.width));
	const height = Math.max(...cases.map(({composition}) => composition.height));
	return {
		id: 'native-grid',
		cases,
		columns,
		cellWidth: width,
		cellHeight: height,
		fps,
		// useCurrentFrame() clamps even frozen frames to the composition duration.
		durationInFrames: Math.max(
			...cases.map(({composition}) => composition.durationInFrames),
		),
		width: columns * width,
		height: Math.ceil(cases.length / columns) * height,
		component: () => (
			<AbsoluteFill style={{backgroundColor}}>
				{cases.map(({composition: fixture, frame}, index) => (
					<div
						key={fixture.id + '-' + frame}
						style={{
							position: 'absolute',
							left: (index % columns) * width,
							top: Math.floor(index / columns) * height,
							width: fixture.width,
							height: fixture.height,
							overflow: 'hidden',
							isolation: 'isolate',
						}}
					>
						<Freeze frame={frame}>
							<fixture.component />
						</Freeze>
					</div>
				))}
			</AbsoluteFill>
		),
	};
};

// Report the fixture and frame even when several scenes share one screenshot.
export const expectExactPixels = async (
	composition: NativeFixture | ReturnType<typeof makeNativeGrid>,
	reference: Blob,
	actual: Blob,
) => {
	const {mismatchedPixels, evidence, firstMismatch, width, height} =
		await compareNativePixels(reference, actual);
	let message = evidence;
	if (firstMismatch && 'cases' in composition) {
		const {cases, columns} = composition;
		const rows = Math.ceil(cases.length / columns);
		const row = Math.floor((firstMismatch.y * rows) / height);
		const column = Math.floor((firstMismatch.x * columns) / width);
		const cell = cases[row * columns + column];
		const label = cell
			? `${cell.composition.id} frame ${cell.frame}`
			: 'grid background';
		message = `${label} at (${firstMismatch.x}, ${firstMismatch.y}) — ${evidence}`;
	}

	expect(mismatchedPixels, message ?? composition.id).toBe(0);
};

type NativeOptions = NativeGrid | (NativeCase & {scale: number});

export const expectNativePixelsWithRounding = async (
	options: NativeOptions & {maxRgbDelta: 0 | 1 | 2},
) => {
	const {composition, frame, scale} =
		'cases' in options
			? {composition: makeNativeGrid(options, 'white'), frame: 0, scale: 1}
			: options;
	const {width, height, component: Content} = composition;
	const reference = await captureNativeReference(
		scale === 1
			? composition
			: {
					...composition,
					width: width * scale,
					height: height * scale,
					component: () => (
						<div
							style={{
								position: 'absolute',
								width,
								height,
								transform: `scale(${scale})`,
								transformOrigin: 'top left',
							}}
						>
							<Content />
						</div>
					),
				},
		frame,
		{omitBackground: false},
	);
	const actual = await renderStillOnWeb({
		composition,
		frame,
		scale,
		inputProps: {},
		licenseKey: 'free-license',
		allowHtmlInCanvas: false,
	});
	const png = await actual.blob({format: 'png'});
	if (
		options.maxRgbDelta !== 0 &&
		(await matchesWithRgbRounding(reference, png, options.maxRgbDelta))
	) {
		return;
	}

	await expectExactPixels(composition, reference, png);
};

export const expectNativePixels = (options: NativeOptions) =>
	expectNativePixelsWithRounding({...options, maxRgbDelta: 0});
