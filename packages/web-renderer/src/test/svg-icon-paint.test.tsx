import {expect, test} from 'vitest';
import {isWebKit} from '../drawing/opacity';
import '../symbol-dispose';
import {renderStillOnWeb} from '../render-still-on-web';
import {svgIconPaint} from './fixtures/svg-icon-paint';
import {compareNativePixels, captureNativeReference} from './native-reference';

test('preserves page CSS on SVG paths and groups without freezing each use to one color', async () => {
	const expected = new OffscreenCanvas(320, 160).getContext('2d')!;
	for (const frame of [0, 1]) {
		expected.fillStyle = '#142339';
		expected.fillRect(0, 0, 320, 160);
		expected.fillStyle = frame ? '#ffbb40' : '#37daba';
		expected.fillRect(24, 40, 80, 24);
		expected.fillRect(24, 64, 24, 56);
		expected.strokeStyle = frame ? '#37daba' : '#ffbb40';
		expected.lineWidth = 8;
		expected.strokeRect(64, 80, 36, 36);
		['#37daba', '#ffbb40', 'white'].forEach((color, index) => {
			expected.fillStyle = color;
			expected.fillRect(184 + 40 * index, 40, 24, 80);
		});
		const output = await renderStillOnWeb({
			composition: svgIconPaint,
			frame,
			allowHtmlInCanvas: false,
			inputProps: {},
			licenseKey: 'free-license',
		});
		const result = await compareNativePixels(
			await expected.canvas.convertToBlob(),
			await output.blob({format: 'png'}),
		);
		expect(result.mismatchedPixels, result.evidence ?? undefined).toBe(0);
	}
});

test('resolves gradient stops and paint on each use from page CSS', async () => {
	const output = await renderStillOnWeb({
		composition: {
			...svgIconPaint,
			component: () => (
				<>
					<style>
						{
							'.icon-stop {stop-color: red} .icon-end {stop-color: gold} .icon-first {fill:url(#icon-gradient)} .icon-second {fill:blue}'
						}
					</style>
					<svg width={320} height={160}>
						<defs>
							<linearGradient id="icon-gradient">
								<stop className="icon-stop" offset="0" />
								<stop className="icon-end" offset="1" />
							</linearGradient>
							<path id="icon-tile" d="M0 0H160V160H0Z" />
						</defs>
						<use href="#icon-tile" className="icon-first" />
						<use href="#icon-tile" className="icon-second" x={160} />
					</svg>
				</>
			),
		},
		frame: 0,
		inputProps: {},
		licenseKey: 'free-license',
		allowHtmlInCanvas: false,
	});
	const expected = new OffscreenCanvas(320, 160).getContext('2d')!;
	// Use the browser's SVG gradient rasterizer, including WebKit dithering.
	// The reference has no page stylesheet or instances.
	const image = new Image();
	image.src =
		'data:image/svg+xml,' +
		encodeURIComponent(
			'<svg xmlns="http://www.w3.org/2000/svg" width="320" height="160">' +
				'<linearGradient id="g"><stop stop-color="red"/><stop offset="1" stop-color="gold"/></linearGradient>' +
				'<rect width="160" height="160" fill="url(#g)"/><rect x="160" width="160" height="160" fill="blue"/></svg>',
		);
	await image.decode();
	expected.drawImage(image, 0, 0);
	const result = await compareNativePixels(
		await expected.canvas.convertToBlob(),
		await output.blob({format: 'png'}),
	);
	expect(result.mismatchedPixels, result.evidence ?? undefined).toBe(0);
});

test.for(['markup', 'CSSOM'])(
	'scoped SVG selectors in %s still see the original style attribute',
	async (source, t) => {
		if (source === 'CSSOM' && !('CSSScopeRule' in window)) return t.skip();
		const rule = '@scope (.icon) { rect[style] { display: none; } }';
		const result = await renderStillOnWeb({
			composition: {
				...svgIconPaint,
				component: () => (
					<svg width={320} height={160}>
						{source === 'markup' ? (
							<style>{rule}</style>
						) : (
							<>
								<style
									ref={(node) => {
										if (node?.sheet && !node.sheet.cssRules.length)
											node.sheet.insertRule(rule);
									}}
								/>
								<defs>
									<path id="scope-template" d="M0 0H4V4Z" />
								</defs>
								<use href="#scope-template" />
							</>
						)}
						<g className="icon">
							<rect width={320} height={160} fill="red" />
						</g>
					</svg>
				),
			},
			frame: 0,
			allowHtmlInCanvas: false,
			licenseKey: 'free-license',
			inputProps: {},
		});
		const expected = new OffscreenCanvas(320, 160).getContext('2d')!;
		expected.fillStyle = 'red';
		expected.fillRect(0, 0, 320, 160);
		expect(
			(
				await compareNativePixels(
					await expected.canvas.convertToBlob(),
					await result.blob({format: 'png'}),
				)
			).mismatchedPixels,
		).toBe(0);
	},
);

test('preserves the position, clip and filter of an SVG group styled by the page', async () => {
	const composition = {
		...svgIconPaint,
		component: () => (
			<>
				<style>
					{
						'.icon-shift {transform:translate(32px, 16px)} .icon-crop {clip-path:inset(0 50% 0 0);filter:invert(1)}'
					}
				</style>
				<svg width={320} height={160}>
					<rect width={320} height={160} fill="white" />
					<g className="icon-shift">
						<rect className="icon-crop" width={128} height={96} fill="red" />
					</g>
				</svg>
			</>
		),
	};
	const output = await renderStillOnWeb({
		composition,
		frame: 0,
		inputProps: {},
		licenseKey: 'free-license',
		allowHtmlInCanvas: false,
	});
	const expected = new OffscreenCanvas(320, 160).getContext('2d')!;
	expected.fillStyle = 'white';
	expected.fillRect(0, 0, 320, 160);
	expected.fillStyle = 'cyan';
	expected.fillRect(32, 16, 64, 96);
	const result = await compareNativePixels(
		// The native WebKit SVG may leave CSS filter functions unapplied.
		isWebKit(navigator.userAgent)
			? await captureNativeReference(composition, 0, {omitBackground: false})
			: await expected.canvas.convertToBlob(),
		await output.blob({format: 'png'}),
	);
	expect(result.mismatchedPixels, result.evidence ?? undefined).toBe(0);
});

test('preserves page and inherited paint on dense SVGs', async () => {
	const tiles = Array.from({length: 80}, (_, i) => (
		<path key={i} d={'M' + i * 4 + ' 0h4v160h-4Z'} />
	));
	for (const source of ['attributes', 'inherited', 'page']) {
		const output = await renderStillOnWeb({
			composition: {
				...svgIconPaint,
				component: () => (
					<div
						style={{
							fillOpacity: source === 'inherited' ? 0 : undefined,
							backgroundColor: 'white',
						}}
					>
						{source === 'page' ? (
							<style>{'.dense-icon path {fill:blue}'}</style>
						) : null}
						<svg className="dense-icon" width={320} height={160} fill="red">
							{tiles}
						</svg>
					</div>
				),
			},
			frame: 0,
			inputProps: {},
			allowHtmlInCanvas: false,
			licenseKey: 'free-license',
		});
		const expected = new OffscreenCanvas(320, 160).getContext('2d')!;
		expected.fillStyle =
			source === 'attributes' ? 'red' : source === 'page' ? 'blue' : 'white';
		expected.fillRect(0, 0, 320, 160);
		const result = await compareNativePixels(
			await expected.canvas.convertToBlob(),
			await output.blob({format: 'png'}),
		);
		expect(result.mismatchedPixels, result.evidence ?? undefined).toBe(0);
	}
});
