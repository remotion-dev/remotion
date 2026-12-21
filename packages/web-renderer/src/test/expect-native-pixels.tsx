import {AbsoluteFill, Freeze} from 'remotion';
import {expect, onTestFinished} from 'vitest';
import {page} from 'vitest/browser';
import {renderStillOnWeb} from '../render-still-on-web';
import {
	captureNativeReference,
	compareNativePixels,
	type NativeFixture,
} from './native-reference';

type NativeCase = {composition: NativeFixture; frame: number};
export type NativeGrid = {
	cases: NativeCase[];
	columns: number;
};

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
	const {mismatchedPixels, evidence, firstMismatch} = await compareNativePixels(
		reference,
		actual,
	);
	let message = evidence;
	if (firstMismatch && 'cases' in composition) {
		const row = Math.floor(firstMismatch.y / composition.cellHeight);
		const column = Math.floor(firstMismatch.x / composition.cellWidth);
		const cell = composition.cases[row * composition.columns + column];
		const label = cell
			? `${cell.composition.id} frame ${cell.frame}`
			: 'grid background';
		message = `${label} at (${firstMismatch.x}, ${firstMismatch.y}) — ${evidence}`;
	}

	expect(mismatchedPixels, message ?? composition.id).toBe(0);
};

export const expectNativePixels = async (
	options: NativeGrid | (NativeCase & {scale: number}),
) => {
	const {composition, frame, scale} =
		'cases' in options
			? {composition: makeNativeGrid(options, 'white'), frame: 0, scale: 1}
			: options;
	const {width, height, component: Content} = composition;
	const {innerWidth, innerHeight} = window;
	// Chrome can rasterize glyphs differently outside the viewport.
	if (width * scale > innerWidth || height * scale > innerHeight) {
		onTestFinished(() => page.viewport(innerWidth, innerHeight));
		await page.viewport(width * scale, height * scale);
	}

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
	await expectExactPixels(
		composition,
		reference,
		await actual.blob({format: 'png'}),
	);
};

// Pack only opaque references. Keep the actual exports independent so each
// render still exercises its own frame, viewport, and resource lifetime.
export const captureOpaqueCells = async (
	cases: NativeCase[],
	columns: number,
) => {
	const grid = makeNativeGrid({cases, columns}, 'white');
	const {width, height} = cases[0].composition;
	if (
		cases.some(({composition: c}) => c.width !== width || c.height !== height)
	)
		throw new Error('Reference cells must share dimensions');
	const {innerWidth, innerHeight} = window;
	const resize = grid.width > innerWidth || grid.height > innerHeight;
	let image: ImageBitmap | undefined;
	try {
		if (resize)
			await page.viewport(
				Math.max(innerWidth, grid.width),
				Math.max(innerHeight, grid.height),
			);
		image = await createImageBitmap(
			await captureNativeReference(grid, 0, {omitBackground: false}),
		);
		const canvas = new OffscreenCanvas(width, height);
		const ctx = canvas.getContext('2d')!;
		const cells: Blob[] = [];
		for (let i = 0; i < cases.length; i++) {
			ctx.drawImage(
				image,
				-(i % columns) * width,
				-Math.floor(i / columns) * height,
			);
			cells.push(await canvas.convertToBlob());
		}

		return cells;
	} finally {
		image?.close();
		if (resize) await page.viewport(innerWidth, innerHeight);
	}
};
