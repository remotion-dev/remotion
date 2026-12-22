import {expect, test, vi} from 'vitest';
import {page} from 'vitest/browser';
import {svgInactiveTitledFont} from './fixtures/svg-inactive-titled-font';
import {
	captureNativeReference,
	compareNativePixels,
	countNativePixels,
} from './native-reference';

test('captures committed cold large-font native content before screenshotting', async () => {
	// The snapshot grid can already have loaded its own copy in this document.
	const font = {family: 'Cold large titled font', ready: null};
	const isOurFont = (face: {family: string}) =>
		face.family.replace(/^"|"$/g, '') === font.family;
	const faceIds = new WeakMap<FontFace, number>();
	const promiseIds = new WeakMap<Promise<FontFace>, number>();
	let nextFace = 0;
	let nextPromise = 0;
	const fonts = () =>
		Array.from(document.fonts, (face) => {
			if (!faceIds.has(face)) faceIds.set(face, ++nextFace);
			if (!promiseIds.has(face.loaded))
				promiseIds.set(face.loaded, ++nextPromise);
			return {
				id: faceIds.get(face),
				promise: promiseIds.get(face.loaded),
				family: face.family,
				status: face.status,
			};
		});
	const cold = fonts();
	const beforeScreenshots: {
		id: string;
		textCount: number;
		text: string | null;
		fonts: ReturnType<typeof fonts>;
		setStatus: FontFaceSet['status'];
	}[] = [];
	const originalLocator = page.getByTestId.bind(page);
	const locator = vi
		.spyOn(page, 'getByTestId')
		.mockImplementation((...args) => {
			const result = originalLocator(...args);
			return new Proxy(result, {
				get(target, property, receiver) {
					if (property === 'screenshot')
						return (...options: Parameters<typeof result.screenshot>) => {
							const host = Array.from(
								document.querySelectorAll<HTMLElement>('[data-testid]'),
							).find((element) => element.dataset.testid === args[0])!;
							beforeScreenshots.push({
								id: String(args[0]),
								textCount: host.querySelectorAll('text').length,
								text: host.querySelector('text')?.textContent ?? null,
								fonts: fonts(),
								setStatus: document.fonts.status,
							});
							return target.screenshot(...options);
						};

					return Reflect.get(target, property, receiver);
				},
			});
		});
	try {
		const capture = (literal: boolean, fallback: boolean) =>
			captureNativeReference(
				svgInactiveTitledFont({
					mode: 'large',
					literal,
					fallback,
					largeFontOverride: font,
				}),
				0,
				{omitBackground: false},
			);

		expect(cold.some(isOurFont)).toBe(false);
		const first = await capture(false, false);
		const afterFirst = fonts();
		const literalImage = await capture(true, false);
		const second = await capture(false, false);
		const fallbackImage = await capture(true, true);
		expect(beforeScreenshots).toHaveLength(4);
		for (const record of beforeScreenshots) {
			expect(record.textCount).toBe(1);
			expect(record.text).toBe('Titled carrier font');
			expect(record.setStatus).toBe('loaded');
			expect(
				record.fonts.some(
					(face) => isOurFont(face) && face.status === 'loaded',
				),
			).toBe(true);
		}

		expect(fonts()).toEqual(afterFirst);
		expect(
			(await compareNativePixels(first, literalImage)).mismatchedPixels,
		).toBe(0);
		expect((await compareNativePixels(first, second)).mismatchedPixels).toBe(0);
		expect(
			(await countNativePixels(literalImage, fallbackImage)).mismatchedPixels,
		).toBeGreaterThan(0);
	} finally {
		locator.mockRestore();
		for (const face of document.fonts) {
			if (isOurFont(face)) document.fonts.delete(face);
		}
	}
});
