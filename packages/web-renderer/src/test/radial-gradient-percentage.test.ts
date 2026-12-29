import {expect, test} from 'vitest';
import {getBackgroundFill} from '../drawing/get-background-fill';
import {makeInternalState} from '../internal-state';
import '../symbol-dispose';

test('getBackgroundFill renders percentage radial-gradient ellipses with off-center positions', async () => {
	const canvas = new OffscreenCanvas(100, 100);
	const ctx = canvas.getContext('2d');
	if (!ctx) {
		throw new Error('Could not create 2D context');
	}

	const internalState = makeInternalState();
	try {
		const rect = new DOMRect(0, 0, 100, 100);
		const fill = await getBackgroundFill({
			colorScheme: 'normal',
			pixelated: false,
			backgroundImage:
				'radial-gradient(ellipse 30% 30% at 25% 25%, rgb(255, 0, 0) 0%, rgb(0, 0, 255) 100%)',
			backgroundPosition: '0% 0%',
			backgroundSize: 'auto',
			backgroundRepeat: 'no-repeat',
			internalState,
			positioningArea: rect,
			contextToDraw: ctx,
			boundingRect: rect,
			offsetLeft: 0,
			offsetTop: 0,
		});

		expect(fill).toBeInstanceOf(CanvasPattern);
		ctx.fillStyle = fill as CanvasPattern;
		ctx.fillRect(0, 0, 100, 100);

		const focal = ctx.getImageData(25, 25, 1, 1).data;
		expect(focal[0]).toBeGreaterThan(200);
		expect(focal[2]).toBeLessThan(50);

		const farCorner = ctx.getImageData(90, 90, 1, 1).data;
		expect(farCorner[2]).toBeGreaterThan(200);
		expect(farCorner[0]).toBeLessThan(50);
	} finally {
		internalState[Symbol.dispose]();
	}
});

test('getBackgroundFill crops oversized radial-gradient bitmaps to the visible canvas', async () => {
	const canvas = new OffscreenCanvas(100, 100);
	const ctx = canvas.getContext('2d');
	if (!ctx) {
		throw new Error('Could not create 2D context');
	}

	const internalState = makeInternalState();
	try {
		const hugeRect = new DOMRect(-1000, -1000, 50_000, 50_000);
		const fill = await getBackgroundFill({
			colorScheme: 'normal',
			pixelated: false,
			backgroundImage:
				'radial-gradient(ellipse 50% 50% at 50% 50%, rgb(255, 0, 0) 0%, rgb(0, 0, 255) 100%)',
			backgroundPosition: '0% 0%',
			backgroundSize: 'auto',
			backgroundRepeat: 'no-repeat',
			internalState,
			positioningArea: hugeRect,
			contextToDraw: ctx,
			boundingRect: hugeRect,
			offsetLeft: 0,
			offsetTop: 0,
		});

		expect(fill).toBeInstanceOf(CanvasPattern);
		ctx.fillStyle = fill as CanvasPattern;
		ctx.fillRect(0, 0, 100, 100);

		const pixel = ctx.getImageData(50, 50, 1, 1).data;
		expect(pixel[3]).toBeGreaterThan(200);
	} finally {
		internalState[Symbol.dispose]();
	}
});

test('getBackgroundFill supports radial extent keywords, 2x transform density, and zero-radius fallback', async () => {
	const canvas = new OffscreenCanvas(200, 100);
	const ctx = canvas.getContext('2d');
	if (!ctx) {
		throw new Error('Could not create 2D context');
	}

	const internalState = makeInternalState({
		signal: null,
		maskImageTimeoutInMilliseconds: 30_000,
	});
	try {
		ctx.scale(2, 2);
		const rect = new DOMRect(0, 0, 100, 50);
		const fill = await getBackgroundFill({
			colorScheme: 'normal',
			pixelated: false,
			backgroundImage:
				'radial-gradient(circle closest-side at 25% 50%, rgb(255, 0, 0) 0%, rgb(255, 0, 0) 99%, rgb(0, 0, 255) 100%)',
			backgroundPosition: '0% 0%',
			backgroundSize: 'auto',
			backgroundRepeat: 'no-repeat',
			internalState,
			positioningArea: rect,
			contextToDraw: ctx,
			boundingRect: rect,
			offsetLeft: 0,
			offsetTop: 0,
		});

		expect(fill).toBeInstanceOf(CanvasPattern);
		ctx.fillStyle = fill as CanvasPattern;
		ctx.fillRect(0, 0, 100, 50);

		const insideEdge = ctx.getImageData(97, 50, 1, 1).data;
		const outsideEdge = ctx.getImageData(102, 50, 1, 1).data;
		expect(insideEdge[0]).toBeGreaterThan(220);
		expect(insideEdge[2]).toBeLessThan(30);
		expect(outsideEdge[2]).toBeGreaterThan(220);
		expect(outsideEdge[0]).toBeLessThan(30);

		ctx.resetTransform();
		const zeroRadiusFill = await getBackgroundFill({
			colorScheme: 'normal',
			pixelated: false,
			backgroundImage:
				'radial-gradient(circle closest-side at 0% 50%, rgb(255, 0, 0), rgb(0, 0, 255))',
			backgroundPosition: '0% 0%',
			backgroundSize: 'auto',
			backgroundRepeat: 'no-repeat',
			internalState,
			positioningArea: rect,
			contextToDraw: ctx,
			boundingRect: rect,
			offsetLeft: 0,
			offsetTop: 0,
		});

		expect(zeroRadiusFill).not.toBeNull();
		ctx.fillStyle = zeroRadiusFill as CanvasGradient;
		ctx.fillRect(0, 0, 200, 100);
		expect(Array.from(ctx.getImageData(50, 25, 1, 1).data)).toEqual([
			0, 0, 255, 255,
		]);
	} finally {
		internalState[Symbol.dispose]();
	}
});
