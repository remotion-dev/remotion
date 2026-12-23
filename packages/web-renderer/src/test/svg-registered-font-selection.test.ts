import {loadFont} from '@remotion/fonts';
import {createElement} from 'react';
import {flushSync} from 'react-dom';
import {createRoot} from 'react-dom/client';
import {NoReactInternals} from 'remotion/no-react';
import {expect, test, vi} from 'vitest';
import {getEmbeddedFontStyleForSvg} from '../drawing/embed-registered-fonts-in-svg';
import {turnSvgIntoDrawable} from '../drawing/turn-svg-into-drawable';
import '../symbol-dispose';
import {renderFramesOnWeb, renderStillOnWeb} from '../render-still-on-web';
import {
	svgExternalCarrierModes,
	svgExternalEmptyCarrier,
	svgExternalFontReady,
	svgExternalFontSelection,
	svgExternalStyleSelectors,
} from './fixtures/svg-external-font-selection';
import {
	SvgFontFamilyLifetimeScene,
	svgFontFamilyLifetime,
	svgFontFamilyLifetimeFamily,
	svgFontFamilyLifetimeReady,
	svgFontFamilyLifetimeUrl,
} from './fixtures/svg-font-family-lifetime';
import {compareNativePixels} from './native-reference';
import {testCompositions} from './utils';

test('embeds only the font faces needed by SVG text', async () => {
	const family = 'Registered SVG font selection test';
	const face = await new FontFace(
		family,
		await NoReactInternals.fetchFontData(
			new URL('../../../example/public/bangers.woff2', import.meta.url).href,
		),
	).load();
	document.fonts.add(face);
	const register = ({
		fontData,
		unicodeRange,
		weight,
	}: {
		fontData: ArrayBuffer;
		unicodeRange: string;
		weight: string;
	}) => {
		NoReactInternals.registerFontFace({
			ascentOverride: '90%',
			descentOverride: '20%',
			display: 'swap',
			featureSettings: '"liga" 0',
			fontFamily: family,
			fontData,
			fontUrl: `https://example.com/${weight}-${unicodeRange}.woff2`,
			format: 'woff2',
			lineGapOverride: '10%',
			stretch: null,
			style: 'normal',
			unicodeRange,
			variant: 'small-caps',
			weight,
		});
	};

	register({
		fontData: new Uint8Array([1]).buffer,
		unicodeRange: 'U+0000-00FF',
		weight: '400',
	});
	register({
		fontData: new Uint8Array([2]).buffer,
		unicodeRange: 'U+0400-04FF',
		weight: '400',
	});
	register({
		fontData: new Uint8Array([3]).buffer,
		unicodeRange: 'U+0000-00FF',
		weight: '700',
	});

	register({
		fontData: new Uint8Array([4]).buffer,
		unicodeRange: 'U+2026',
		weight: '400',
	});
	register({
		fontData: new Uint8Array([5]).buffer,
		unicodeRange: 'U+3040-309F',
		weight: '400',
	});
	const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
	const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
	text.style.fontFamily = family;
	text.style.fontStyle = 'normal';
	text.style.fontWeight = '400';
	text.textContent = 'Hello';
	svg.appendChild(text);
	document.body.appendChild(svg);

	try {
		const embedded = getEmbeddedFontStyleForSvg(svg, null, null);
		expect(embedded).not.toBeNull();
		const css = await embedded!.css;
		expect(css).toContain('base64,AQ==');
		expect(css).not.toContain('base64,Ag==');
		expect(css).not.toContain('base64,Aw==');
		expect(css).toContain('ascent-override:90%');
		expect(css).toContain('descent-override:20%');
		expect(css).toContain('font-display:swap');
		expect(css).toContain('font-feature-settings:"liga" 0');
		expect(css).toContain('line-gap-override:10%');
		expect(css).toContain('font-variant:small-caps');
		const block = document.createElement('div');
		block.style.cssText =
			'writing-mode:vertical-rl;overflow:hidden;white-space:nowrap;height:32px';
		block.style.fontFamily = family;
		const run = document.createElement('span');
		run.textContent = 'あいうえお';
		block.appendChild(run);
		document.body.appendChild(block);
		try {
			const clipped = await getEmbeddedFontStyleForSvg(svg, [block], null)!.css;
			expect(clipped).toContain('base64,BQ==');
			expect(clipped).not.toContain('base64,BA==');
			block.style.textOverflow = 'ellipsis';
			const truncated = await getEmbeddedFontStyleForSvg(svg, [block], null)!
				.css;
			expect(truncated).toContain('base64,BQ==');
			expect(truncated).toContain('base64,BA==');
			expect(truncated).not.toContain('base64,AQ==');
			if (/Chrome\/|Chromium\//.test(navigator.userAgent)) {
				block.style.cssText =
					'display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:1;overflow:hidden;width:32px';
				block.style.fontFamily = family;
				const clamped = await getEmbeddedFontStyleForSvg(svg, [block], null)!
					.css;
				expect(clamped).toContain('base64,BQ==');
				expect(clamped).toContain('base64,BA==');
				expect(clamped).not.toContain('base64,AQ==');
			}
		} finally {
			block.remove();
		}
	} finally {
		svg.remove();
		document.fonts.delete(face);
	}
});

test('reuses the drawable while an SVG is unchanged', async () => {
	const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
	svg.setAttribute('width', '10');
	svg.setAttribute('height', '10');
	const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
	rect.setAttribute('width', '10');
	rect.setAttribute('height', '10');
	rect.setAttribute('fill', 'red');
	svg.appendChild(rect);
	document.body.appendChild(svg);

	try {
		const first = await turnSvgIntoDrawable(svg, null, null);
		const second = await turnSvgIntoDrawable(svg, null, null);
		expect(second).toBe(first);

		rect.setAttribute('fill', 'blue');
		const changed = await turnSvgIntoDrawable(svg, null, null);
		expect(changed).not.toBe(first);
	} finally {
		svg.remove();
	}
});

const mountLifetimeScene = (owner: Document, family: string | null) => {
	const host = owner.createElement('div');
	owner.body.append(host);
	const root = createRoot(host);
	flushSync(() =>
		root.render(createElement(SvgFontFamilyLifetimeScene, {family})),
	);
	return {
		svg: host.firstElementChild as SVGSVGElement,
		dispose: () => {
			flushSync(() => root.unmount());
			host.remove();
		},
	};
};

const withLifetimeCanvas = async <T>(
	svg: SVGSVGElement,
	read: (
		canvas: OffscreenCanvas,
		context: OffscreenCanvasRenderingContext2D,
	) => T | Promise<T>,
) => {
	const canvas = new OffscreenCanvas(680, 100);
	try {
		const context = canvas.getContext('2d')!;
		context.drawImage(await turnSvgIntoDrawable(svg, null, null), 0, 0);
		return await read(canvas, context);
	} finally {
		canvas.width = 0;
		canvas.height = 0;
	}
};

const lifetimePixels = (svg: SVGSVGElement) =>
	withLifetimeCanvas(svg, (_canvas, context) =>
		context.getImageData(0, 0, 680, 100),
	);

const referenceFamily = 'SVG font lifetime reference';
const loadLifetimeReference = async () => {
	const before = new Set(document.fonts);
	await loadFont({
		family: referenceFamily,
		url: svgFontFamilyLifetimeUrl,
		format: 'woff2',
	});
	const faces = Array.from(document.fonts).filter(
		(face) =>
			!before.has(face) &&
			face.family.replace(/^(['"])(.*)\1$/, '$2') === referenceFamily,
	);
	return () => {
		for (const face of faces) document.fonts.delete(face);
	};
};

test('font-family snapshots follow removal, re-addition and the owning document (KINO-7769)', async (t) => {
	let phase = 'loading fixture face';
	const started = performance.now();
	t.onTestFailed(() =>
		// eslint-disable-next-line no-console
		console.error('SVG font lifetime failure', {
			phase,
			elapsedMs: performance.now() - started,
		}),
	);
	const face = await svgFontFamilyLifetimeReady;
	phase = 'loading reference face';
	const releaseReference = await loadLifetimeReference();
	const original = mountLifetimeScene(document, svgFontFamilyLifetimeFamily);
	const registered = mountLifetimeScene(document, referenceFamily);
	const fallback = mountLifetimeScene(document, null);
	const iframe = document.createElement('iframe');
	document.body.append(iframe);
	const child = iframe.contentDocument!;
	const other = mountLifetimeScene(child, svgFontFamilyLifetimeFamily);
	const childFallback = mountLifetimeScene(child, null);
	const textWidth = (svg: SVGSVGElement) =>
		(svg.querySelector('text') as SVGTextElement).getComputedTextLength();
	const markup = new XMLSerializer().serializeToString(original.svg);
	try {
		phase = 'rasterizing registered reference';
		const fontPixels = await lifetimePixels(registered.svg);
		phase = 'rasterizing fallback reference';
		const fallbackPixels = await lifetimePixels(fallback.svg);
		expect(textWidth(registered.svg)).not.toBe(textWidth(fallback.svg));
		const check = async (
			stage: string,
			svg: SVGSVGElement,
			expected: ImageData,
			width: number,
		) => {
			phase = stage + ': measuring native font';
			expect(textWidth(svg), stage).toBe(width);
			const before = Array.from(svg.ownerDocument.fonts);
			phase = stage + ': rasterizing SVG';
			const actual = await lifetimePixels(svg);
			phase = stage + ': comparing RGBA';
			expect(actual.width, stage).toBe(expected.width);
			expect(actual.height, stage).toBe(expected.height);
			expect(
				actual.data.every((value, index) => value === expected.data[index]),
				stage,
			).toBe(true);
			const after = Array.from(svg.ownerDocument.fonts);
			expect(after.length).toBe(before.length);
			expect(after.every((current, index) => current === before[index])).toBe(
				true,
			);
		};

		const pending = turnSvgIntoDrawable(original.svg, null, null);
		expect(turnSvgIntoDrawable(original.svg, null, null)).toBe(pending);
		await check('loaded', original.svg, fontPixels, textWidth(registered.svg));
		document.fonts.delete(face);
		await check(
			'removed',
			original.svg,
			fallbackPixels,
			textWidth(fallback.svg),
		);
		document.fonts.add(face);
		await check(
			're-added',
			original.svg,
			fontPixels,
			textWidth(registered.svg),
		);
		phase = 'rasterizing other-document fallback';
		await check(
			'other document absent',
			other.svg,
			await lifetimePixels(childFallback.svg),
			textWidth(childFallback.svg),
		);
		const win = iframe.contentWindow! as Window & typeof globalThis;
		const data = NoReactInternals.getRegisteredFontFaces().find(
			(font) => font.fontFamily === svgFontFamilyLifetimeFamily,
		)!.fontData;
		phase = 'loading other-document face';
		const childFace = await new win.FontFace(
			svgFontFamilyLifetimeFamily,
			data,
		).load();
		child.fonts.add(childFace);
		await check(
			'other document loaded',
			other.svg,
			fontPixels,
			textWidth(registered.svg),
		);
		child.fonts.delete(childFace);
		phase = 'rasterizing removed-document fallback';
		await check(
			'other document removed',
			other.svg,
			await lifetimePixels(childFallback.svg),
			textWidth(childFallback.svg),
		);
		expect(new XMLSerializer().serializeToString(original.svg)).toBe(markup);
	} finally {
		document.fonts.add(face);
		for (const scene of [original, registered, fallback, other, childFallback])
			scene.dispose();
		iframe.remove();
		releaseReference();
	}
});

test('renders registered font families, carriers and authored selectors', async () => {
	await Promise.all([svgFontFamilyLifetimeReady, svgExternalFontReady]);
	await testCompositions({
		scale: null,
		cases: [
			...[0, 1, 2].map((frame) => ({
				composition: svgFontFamilyLifetime,
				frame,
			})),
			...[
				svgExternalFontSelection,
				svgExternalStyleSelectors({literal: false}),
				...svgExternalCarrierModes
					.filter((mode) => mode !== 'cache')
					.map((mode) => svgExternalEmptyCarrier({mode, literal: false})),
			].map((composition) => ({composition, frame: 1})),
		],
		columns: 3,
		testId: 'svg-registered-font-selection',
	});
});

const carrierOptions = {
	inputProps: {},
	licenseKey: 'free-license',
	allowHtmlInCanvas: false,
} as const;

test('keeps external font carrier batch and fresh frames consistent for CSSOM-only changes', async () => {
	await svgExternalFontReady;
	const fixture = svgExternalEmptyCarrier({mode: 'cache', literal: false});
	const frames = await renderFramesOnWeb({
		...carrierOptions,
		composition: fixture,
		frames: [0, 1, 2],
	});
	const differences = [];
	for (let frame = 0; frame < 3; frame++) {
		const batch = await frames[frame].blob({format: 'png'});
		const fresh = await (
			await renderStillOnWeb({...carrierOptions, composition: fixture, frame})
		).blob({format: 'png'});
		differences.push(
			(await compareNativePixels(batch, fresh)).mismatchedPixels,
		);
	}

	// Includes the existing conservative fallback when a later inactive rule
	// prevents retargeting at frame 1; consistency does not imply native parity.
	expect(differences).toEqual([0, 0, 0]);
});

test('serializes registered font bytes only when rebuilding an SVG drawable', async () => {
	await svgExternalFontReady;
	const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
	svg.setAttribute('width', '160');
	svg.setAttribute('height', '60');
	svg.innerHTML =
		'<text x="4" y="40" style="font-family:&quot;External SVG, class font&quot;;font-size:32px">Cached</text>';
	document.body.appendChild(svg);

	const serialize = XMLSerializer.prototype.serializeToString;
	const embeddedSerializations: number[] = [];
	const spy = vi
		.spyOn(XMLSerializer.prototype, 'serializeToString')
		.mockImplementation(function (this: XMLSerializer, node) {
			const markup = serialize.call(this, node);
			if (markup.includes('base64,'))
				embeddedSerializations.push(markup.length);
			return markup;
		});
	try {
		const initial = await turnSvgIntoDrawable(svg, null, null);
		expect(embeddedSerializations).toHaveLength(1);
		expect(await turnSvgIntoDrawable(svg, null, null)).toBe(initial);
		expect(embeddedSerializations).toHaveLength(1);

		svg.querySelector('text')!.textContent = 'Changed';
		expect(await turnSvgIntoDrawable(svg, null, null)).not.toBe(initial);
		expect(embeddedSerializations).toHaveLength(2);
	} finally {
		spy.mockRestore();
		svg.remove();
	}
});
