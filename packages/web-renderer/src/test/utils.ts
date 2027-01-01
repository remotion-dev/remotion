import type {ComponentType} from 'react';
import {expect, onTestFinished} from 'vitest';
import {page} from 'vitest/browser';
import {renderStillOnWeb} from '../render-still-on-web';
import {withResolvers} from '../with-resolvers';
import type {NativeFixture} from './native-reference';

export const renderOpaquePixels = async (
	composition: NativeFixture,
	frame: number,
	maxRgbDelta: number,
) => {
	const still = await renderStillOnWeb({
		composition,
		frame,
		inputProps: {},
		licenseKey: 'free-license',
		allowHtmlInCanvas: false,
	});
	const canvas = await still.canvas();
	const {width, height} = canvas;
	expect(width).toBe(composition.width);
	expect(height).toBe(composition.height);
	const {data} = canvas.getContext('2d')!.getImageData(0, 0, width, height);
	const read = (x: number, y: number) => {
		const offset = (y * width + x) * 4;
		expect(data[offset + 3], `${composition.id} alpha at (${x}, ${y})`).toBe(
			255,
		);
		return [data[offset], data[offset + 1], data[offset + 2]];
	};

	const check = (x: number, y: number, rgb: readonly number[]) => {
		const actual = read(x, y);
		const label = `${composition.id} frame ${frame} at (${x}, ${y})`;
		for (const [channel, expected] of rgb.entries()) {
			expect(
				Math.abs(actual[channel] - expected),
				`${label} expected ${rgb}, got ${actual}`,
			).toBeLessThanOrEqual(maxRgbDelta);
		}
	};

	return {read, check};
};

export const testImage = async ({
	blob,
	testId,
	threshold = 0.15,
	allowedMismatchedPixelRatio = 0.001,
}: {
	blob: Blob;
	testId: string;
	threshold?: number;
	allowedMismatchedPixelRatio?: number;
}) => {
	const img = document.createElement('img');
	const url = URL.createObjectURL(blob);
	img.src = url;
	img.dataset.testid = testId;
	document.body.appendChild(img);

	onTestFinished(() => {
		document.body.removeChild(img);
		URL.revokeObjectURL(url);
	});

	const {promise, resolve, reject} = withResolvers<void>();
	img.onload = () => {
		resolve();
	};

	img.onerror = () => {
		reject(new Error('Image failed to load'));
	};

	await promise;

	await expect(page.getByTestId(testId)).toMatchScreenshot(testId, {
		comparatorOptions: {
			threshold,
			allowedMismatchedPixelRatio,
		},
	});
};

export const testCompositionsWithThreshold = async ({
	cases,
	columns,
	threshold,
	testId,
	scale,
}: {
	cases: {
		composition: {
			component: ComponentType;
			id: string;
			width: number;
			height: number;
			fps: number;
			durationInFrames: number;
		};
		frame: number;
	}[];
	columns: number;
	threshold: number | null;
	testId: string;
	scale: number | null;
}) => {
	const renderScale = scale ?? 1;
	const width = Math.max(...cases.map(({composition}) => composition.width));
	const maxHeight = Math.max(
		...cases.map(({composition}) => composition.height),
	);
	const cellWidth = Math.ceil(width * renderScale);
	const rowHeights = Array.from(
		{length: Math.ceil(cases.length / columns)},
		(_, row) =>
			Math.max(
				...cases
					.slice(row * columns, (row + 1) * columns)
					.map(({composition}) => Math.ceil(composition.height * renderScale)),
			),
	);
	await page.viewport(Math.max(1280, width), Math.max(720, maxHeight));
	const sheet = new OffscreenCanvas(
		cellWidth * columns,
		rowHeights.reduce((sum, height) => sum + height, 0),
	);
	try {
		const context = sheet.getContext('2d')!;
		// Separate renders keep SVG stylesheets and resource IDs from affecting other cases.
		for (const [index, {composition, frame}] of cases.entries()) {
			const still = await renderStillOnWeb({
				composition,
				frame,
				inputProps: {},
				licenseKey: 'free-license',
				allowHtmlInCanvas: false,
				scale: renderScale,
			});
			const canvas = await still.canvas();
			try {
				context.drawImage(
					canvas,
					(index % columns) * cellWidth,
					rowHeights
						.slice(0, Math.floor(index / columns))
						.reduce((sum, height) => sum + height, 0),
				);
			} finally {
				canvas.width = 0;
				canvas.height = 0;
			}
		}

		await page.viewport(
			Math.max(1280, sheet.width),
			Math.max(720, sheet.height),
		);
		await testImage({
			blob: await sheet.convertToBlob({type: 'image/png'}),
			testId,
			threshold: threshold ?? undefined,
			allowedMismatchedPixelRatio: 0,
		});
	} finally {
		sheet.width = 0;
		sheet.height = 0;
	}
};

export const testCompositions = (
	options: Omit<
		Parameters<typeof testCompositionsWithThreshold>[0],
		'threshold'
	>,
) => testCompositionsWithThreshold({...options, threshold: null});
