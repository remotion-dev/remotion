import {loadFont} from '@remotion/fonts';
import {AbsoluteFill} from 'remotion';
import {afterEach, expect, test, vi} from 'vitest';
import {renderStillOnWeb} from '../render-still-on-web';
import '../symbol-dispose';
import {withResolvers} from '../with-resolvers';
import {countNativePixels} from './native-reference';

const fontUrl = new URL(
	'../../../example/public/bangers.woff2',
	import.meta.url,
).href;

// Keep the real request pending until the composition mounts, even on a cold run.
const deferFontRequest = (url: string) => {
	const mounted = withResolvers<void>();
	const fetchFont = window.fetch;
	vi.stubGlobal('fetch', async (...args: Parameters<typeof fetch>) => {
		if (String(args[0]) === url) await mounted.promise;
		return fetchFont(...args);
	});
	return mounted.resolve;
};

const render = async (fontFamily: string, onMount: (() => void) | null) => {
	const {blob} = await renderStillOnWeb({
		licenseKey: 'free-license',
		composition: {
			component: () => (
				<AbsoluteFill
					ref={(node) => {
						if (node) onMount?.();
					}}
					style={{backgroundColor: 'white', fontFamily, fontSize: 42}}
				>
					Hamburgefonstiv
				</AbsoluteFill>
			),
			id: 'pending-font-load',
			width: 360,
			height: 60,
			fps: 30,
			durationInFrames: 1,
		},
		frame: 0,
		inputProps: {},
	});
	return blob({format: 'png'});
};

afterEach(() => {
	vi.unstubAllGlobals();
});

test('waits for a loadFont() call that is still fetching', async () => {
	const onMount = deferFontRequest(fontUrl);
	const loading = loadFont({family: 'Pending Bangers', url: fontUrl});
	const whileLoading = await render("'Pending Bangers', serif", onMount);
	await loading;
	const afterLoading = await render("'Pending Bangers', serif", null);
	const fallback = await render('serif', null);

	expect(
		(await countNativePixels(afterLoading, fallback)).mismatchedPixels,
	).toBeGreaterThan(0);
	expect(
		(await countNativePixels(afterLoading, whileLoading)).mismatchedPixels,
	).toBe(0);
});

test('fails with the font error when a pending loadFont() call fails', async () => {
	const missingUrl = new URL('/missing-pending-font.woff2', fontUrl).href;
	const onMount = deferFontRequest(missingUrl);
	try {
		const loading = loadFont({family: 'Missing Bangers', url: missingUrl});
		const [loadResult, renderResult] = await Promise.allSettled([
			loading,
			render("'Missing Bangers', serif", onMount),
		]);

		expect(loadResult.status).toBe('rejected');
		expect(renderResult.status).toBe('rejected');
		expect(renderResult.status === 'rejected' && renderResult.reason).toBe(
			loadResult.status === 'rejected' && loadResult.reason,
		);
	} finally {
		delete window.remotion_cancelledError;
		delete window.remotion_cancelledErrorObject;
	}
});
