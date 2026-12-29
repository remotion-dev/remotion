import {Player} from '@remotion/player';
import type {} from '@vitest/browser-playwright';
import type {ComponentType} from 'react';
import {useContext} from 'react';
import {flushSync} from 'react-dom';
import {createRoot} from 'react-dom/client';
import {Internals, type DelayRenderScope} from 'remotion';
import {expect, onTestFinished, TestRunner} from 'vitest';
import {page, server} from 'vitest/browser';
import type {NativePngComparison} from './compare-native-png';

declare module 'vitest' {
	interface TaskMeta {
		nativeReference?: {captures: number; pixels: number};
	}
}

declare module 'vitest/browser' {
	interface BrowserCommands {
		compareNativePngs: (
			reference: string,
			actual: string,
			createDiff: boolean,
		) => Promise<NativePngComparison>;
	}
}

export type NativeFixture = {
	component: ComponentType;
	id: string;
	width: number;
	height: number;
	fps: number;
	durationInFrames: number;
};

// Playwright sends base64 and the comparison command expects the same bytes.
const encodedPngs = new WeakMap<Blob, string>();
const pngFromBase64 = (base64: string) => {
	const bytes =
		'fromBase64' in Uint8Array && typeof Uint8Array.fromBase64 === 'function'
			? (Uint8Array.fromBase64(base64) as Uint8Array<ArrayBuffer>)
			: Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
	const blob = new Blob([bytes], {type: 'image/png'});
	encodedPngs.set(blob, base64);
	return blob;
};

const encodePng = async (blob: Blob) => {
	const encoded = encodedPngs.get(blob);
	if (encoded !== undefined) return encoded;
	const bytes = new Uint8Array(await blob.arrayBuffer());
	if ('toBase64' in bytes && typeof bytes.toBase64 === 'function') {
		return bytes.toBase64() as string;
	}

	let binary = '';
	for (const byte of bytes) binary += String.fromCharCode(byte);
	return btoa(binary);
};

// Capture browser painting, not another invocation of the DOM composer.
// Fixtures must be deterministic and finish async work through Player buffering.
export const captureNativeReference = async (
	fixture: NativeFixture,
	frame = 0,
	{omitBackground = true}: {omitBackground?: boolean} = {},
) => {
	// The flake check repeats each test four times. Charge only its first run.
	const task = TestRunner.getCurrentTest();
	if (task && !task.result?.repeatCount && !task.result?.retryCount) {
		task.file.meta.nativeReference ??= {captures: 0, pixels: 0};
		const usage = task.file.meta.nativeReference;
		usage.captures++;
		usage.pixels += fixture.width * fixture.height;
		if (usage.captures > 40) {
			throw new Error(
				'More than 40 native screenshots in one file. Group related scenes with expectNativePixels() or select representative frames and scales.',
			);
		}
	}

	// Browsers can return a full-size PNG with blank rows outside the viewport.
	const {innerWidth, innerHeight} = window;
	if (fixture.width > innerWidth || fixture.height > innerHeight) {
		onTestFinished(() => page.viewport(innerWidth, innerHeight));
		await page.viewport(fixture.width, fixture.height);
	}

	const host = document.createElement('div');
	host.dataset.testid = `${fixture.id}-native-${frame}`;
	Object.assign(host.style, {
		width: `${fixture.width}px`,
		height: `${fixture.height}px`,
		position: 'relative',
	});
	document.body.appendChild(host);
	const root = createRoot(host);
	const delayRenderScope: DelayRenderScope = {
		remotion_renderReady: true,
		remotion_delayRenderTimeouts: {},
		remotion_puppeteerTimeout: 10000,
		remotion_attempt: 0,
		remotion_delayRenderHandles: [],
	};
	let renderError: Error | null = null;
	const deadline = performance.now() + 10000;
	const checkReadyError = () => {
		if (renderError) throw renderError;
		if (delayRenderScope.remotion_cancelledErrorObject)
			throw delayRenderScope.remotion_cancelledErrorObject;
		if (delayRenderScope.remotion_cancelledError !== undefined) {
			const error = new Error(
				delayRenderScope.remotion_cancelledError
					.split('\n')[0]
					.replace(/^Error: /, ''),
			);
			error.stack = delayRenderScope.remotion_cancelledError;
			throw error;
		}

		if (performance.now() > deadline)
			throw new Error('Native reference remained pending or buffering');
	};

	let readBuffering: () => boolean;
	const isPending = () =>
		!delayRenderScope.remotion_renderReady ||
		delayRenderScope.remotion_delayRenderHandles.length > 0 ||
		readBuffering!();
	const nextReadyFrame = async () => {
		await new Promise<void>((resolve) =>
			requestAnimationFrame(() => resolve()),
		);
		checkReadyError();
	};

	const Component = fixture.component;
	const Reference = () => {
		readBuffering = useContext(Internals.SetTimelineContext).isBuffering;
		return <Component />;
	};

	try {
		flushSync(() => {
			root.render(
				<Internals.DelayRenderContextType.Provider value={delayRenderScope}>
					<Player
						component={Reference}
						compositionWidth={fixture.width}
						compositionHeight={fixture.height}
						fps={fixture.fps}
						durationInFrames={fixture.durationInFrames}
						initialFrame={frame}
						style={{width: fixture.width, height: fixture.height}}
						acknowledgeRemotionLicense
						errorFallback={({error}) => {
							renderError = error;
							return null;
						}}
					/>
				</Internals.DelayRenderContextType.Provider>,
			);
		});

		// Delay-render handles and Player playback buffering are independent stores.
		// The local scope completes only after asynchronous fixture DOM has committed.
		do {
			do {
				await nextReadyFrame();
			} while (isPending());

			host.getBoundingClientRect();
			const resources = {ready: false, error: null as unknown};
			Promise.all([
				document.fonts.ready,
				...Array.from(host.querySelectorAll('img'), (img) => img.decode()),
			]).then(
				() => {
					resources.ready = true;
				},
				(error: unknown) => {
					resources.error = error;
					resources.ready = true;
				},
			);
			do {
				await nextReadyFrame();
			} while (!resources.ready);

			if (resources.error !== null) throw resources.error;
		} while (isPending());

		// `save: false` skips writing the PNG to disk. Vitest 5.0.3 then resolves
		// to the base64 string even though its types still declare {path, base64}.
		const screenshot: string | {base64: string} = await page
			.getByTestId(host.dataset.testid)
			.screenshot({
				base64: true,
				save: false,
				omitBackground,
				scale: 'css',
				style:
					'html, body, iframe[data-vitest] { background: transparent !important; }',
			});
		const base64 =
			typeof screenshot === 'string' ? screenshot : screenshot.base64;
		return pngFromBase64(base64);
	} finally {
		try {
			root.unmount();
		} finally {
			for (const pending of Object.values(
				delayRenderScope.remotion_delayRenderTimeouts,
			))
				clearTimeout(pending.timeout);
			delayRenderScope.remotion_delayRenderTimeouts = {};
			delayRenderScope.remotion_delayRenderHandles = [];
			delayRenderScope.remotion_renderReady = true;
			host.remove();
		}
	}
};

// Compare decoded PNG bytes before canvas can round translucent RGB values.
const compareNativePixelData = async (
	reference: Blob,
	actual: Blob,
	createDiff: boolean,
) => {
	const [expected, received] = await Promise.all([
		encodePng(reference),
		encodePng(actual),
	]);
	const result = await server.commands.compareNativePngs(
		expected,
		received,
		createDiff,
	);
	return {...result, expected, received};
};

export const countNativePixels = async (reference: Blob, actual: Blob) => {
	const {mismatchedPixels, maxChannelDelta} = await compareNativePixelData(
		reference,
		actual,
		false,
	);
	return {mismatchedPixels, maxChannelDelta};
};

// Keep alpha and the RGB of translucent pixels exact, even when an opaque
// blend can round differently.
export const matchesWithRgbRounding = async (
	reference: Blob,
	actual: Blob,
	maxRgbDelta: 1 | 2,
) => {
	const {maxChannelDelta, onlyOpaqueDifferences} = await compareNativePixelData(
		reference,
		actual,
		false,
	);
	return onlyOpaqueDifferences && maxChannelDelta <= maxRgbDelta;
};

export const compareNativePixels = async (reference: Blob, actual: Blob) => {
	const {
		mismatchedPixels,
		maxChannelDelta,
		firstMismatch,
		diff,
		expected,
		received,
		width,
		height,
	} = await compareNativePixelData(reference, actual, true);
	let evidence: string | null = null;
	if (diff !== null) {
		const testName = expect.getState().currentTestName ?? 'native-pixels';
		const hashes = await Promise.all(
			[reference, actual].map(async (blob) => {
				const hash = await crypto.subtle.digest(
					'SHA-256',
					await blob.arrayBuffer(),
				);
				return Array.from(new Uint8Array(hash), (byte) =>
					byte.toString(16).padStart(2, '0'),
				).join('');
			}),
		);
		evidence = `src/test/__screenshots__/native-pixel-failures/${server.browser}/${testName.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 80)}-${hashes[0]}-${hashes[1]}`;
		await Promise.all(
			Object.entries({reference: expected, actual: received, diff}).map(
				([name, base64]) =>
					server.commands.writeFile(
						`${evidence}/${name}.png`,
						base64,
						'base64',
					),
			),
		);
		await server.commands.writeFile(
			`${evidence}/comparison.json`,
			JSON.stringify(
				{
					testName,
					browser: server.browser,
					platform: server.platform,
					runtime: server.version,
					userAgent: navigator.userAgent,
					devicePixelRatio: window.devicePixelRatio,
					width,
					height,
					mismatchedPixels,
					firstMismatch,
					maxChannelDelta,
					referenceSha256: hashes[0],
					actualSha256: hashes[1],
				},
				null,
				2,
			),
		);
	}

	return {
		width,
		height,
		mismatchedPixels,
		maxChannelDelta,
		firstMismatch,
		diff: diff === null ? null : pngFromBase64(diff),
		evidence,
	};
};
