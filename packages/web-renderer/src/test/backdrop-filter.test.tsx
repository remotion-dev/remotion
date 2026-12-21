import '../symbol-dispose';
import {expect, test, vi} from 'vitest';
import {server} from 'vitest/browser';
import {hasHardImageEdges} from '../drawing/has-hard-image-edges';
import {renderStillOnWeb} from '../render-still-on-web';
import {
	expectExactPixels,
	expectNativePixels,
	makeNativeGrid,
} from './expect-native-pixels';
import {
	backdropFilter,
	nestedBackdrop,
	rotatedGlass,
	borderedBackdrop,
	shadowedBackdrop,
	backdropCaption,
	scaledBackdrop,
	backdropFilterCases,
	colorBackdropCases,
	roundedBackdropCases,
	filteredParent,
	movingBackdrop,
	projectedBackdrop,
} from './fixtures/backdrop-filter';
import {
	captureNativeReference,
	compareNativePixels,
	countNativePixels,
} from './native-reference';
import {testCompositions} from './utils';

const scenes = [
	...backdropFilterCases,
	...roundedBackdropCases,
	...colorBackdropCases,
];

test.runIf(server.browser === 'chromium')(
	'samples projected backdrops at the viewport edge',
	async () => {
		await expectNativePixels({
			columns: 3,
			cases: [
				// Keep the clipped panel at the viewport's left edge.
				{composition: projectedBackdrop, frame: 2},
				{composition: projectedBackdrop, frame: 0},
				{composition: projectedBackdrop, frame: 1},
			],
		});
	},
);

test.runIf(server.browser === 'chromium').for([
	{card: true, name: 'backdrop filters on cards and inside a filtered parent'},
	{
		card: false,
		name: 'backdrop blurs, color filters and chains on crossed bars',
	},
])('matches $name', async ({card}) => {
	const cases = scenes
		.filter((scene) => scene.mode.startsWith('card') === card)
		.flatMap((scene) => {
			expect(CSS.supports('backdrop-filter', scene.filter)).toBe(true);
			const composition = backdropFilter({scene, enabled: true});
			// The panel on the crossed bars ends at (148, 102).
			const viewport = card
				? composition
				: {...composition, width: 150, height: 104};
			return (scene.mode === 'visibility' ? [0, 1] : [0]).map((frame) => ({
				composition: viewport,
				frame,
			}));
		});
	await expectNativePixels({
		columns: card ? 3 : 5,
		cases: card
			? [
					...cases,
					{composition: filteredParent, frame: 0},
					...Array.from(
						{length: movingBackdrop.durationInFrames},
						(_, frame) => ({composition: movingBackdrop, frame}),
					),
				]
			: cases,
	});
});

test.runIf(server.browser === 'chromium')(
	'paints uniform solid borders over rounded backdrop filters',
	async () => {
		await testCompositions({
			testId: 'rounded-backdrop-borders',
			scale: null,
			columns: 4,
			cases: Array.from(
				{length: borderedBackdrop.durationInFrames},
				(_, frame) => ({composition: borderedBackdrop, frame}),
			),
		});
	},
);

test.runIf(server.browser === 'chromium')(
	'keeps both blur and brightness when a backdrop exceeds the texture limit',
	async () => {
		const render = async (mode: 'crossBlurNormal' | 'crossBlurLarge') => {
			const scene = colorBackdropCases.find((c) => c.mode === mode)!;
			return (
				await renderStillOnWeb({
					composition: backdropFilter({scene, enabled: true}),
					frame: 0,
					inputProps: {},
					licenseKey: 'free-license',
					allowHtmlInCanvas: false,
				})
			).blob({format: 'png'});
		};

		const blur = await render('crossBlurNormal');
		const {getContext} = OffscreenCanvas.prototype;
		const disabled = vi
			.spyOn(OffscreenCanvas.prototype, 'getContext')
			.mockImplementation(function (
				this: OffscreenCanvas,
				...args: Parameters<typeof getContext>
			) {
				if (String(args[0]) === 'webgl') return null;
				return getContext.apply(this, args);
			});
		let expected: Blob;
		try {
			expected = await render('crossBlurLarge');
		} finally {
			disabled.mockRestore();
		}

		expect(
			(await countNativePixels(blur, expected)).mismatchedPixels,
		).toBeGreaterThan(0);
		const {getParameter} = WebGLRenderingContext.prototype;
		let limited = false;
		const limit = vi
			.spyOn(WebGLRenderingContext.prototype, 'getParameter')
			.mockImplementation(function (this: WebGLRenderingContext, key: number) {
				if (key === this.MAX_TEXTURE_SIZE) {
					limited = true;
					return 16;
				}

				return getParameter.call(this, key);
			});
		try {
			const actual = await render('crossBlurLarge');
			expect(limited).toBe(!hasHardImageEdges());
			expect(
				(await compareNativePixels(expected, actual)).mismatchedPixels,
			).toBe(0);
		} finally {
			limit.mockRestore();
		}
	},
);

test.runIf(server.browser === 'chromium')(
	'paints shadows on rounded backdrop filters',
	async () => {
		await expectNativePixels({
			columns: 4,
			cases: Array.from(
				{length: shadowedBackdrop.durationInFrames},
				(_, frame) => ({
					// Preserve the radius and shadow margins in a smaller reference grid.
					composition: {...shadowedBackdrop, width: 96, height: 80},
					frame,
				}),
			),
		});
	},
);

test.runIf(server.browser === 'chromium')(
	'preserves overflowing captions and text over transparent backdrops',
	async () => {
		const composition = makeNativeGrid(
			{
				columns: 3,
				cases: [0, 1, 2].map((frame) => ({
					composition: backdropCaption,
					frame,
				})),
			},
			'transparent',
		);
		const reference = await captureNativeReference(composition, 0);
		const actual = await renderStillOnWeb({
			composition,
			frame: 0,
			licenseKey: 'free-license',
			inputProps: {},
			allowHtmlInCanvas: false,
		});
		await expectExactPixels(
			composition,
			reference,
			await actual.blob({format: 'png'}),
		);
	},
);

test.runIf(server.browser === 'chromium')(
	'samples parent paint and earlier siblings inside nested backdrop roots',
	async () => {
		await expectNativePixels({
			// Two columns fit all 22 frames without allocating blank cells.
			columns: 2,
			cases: Array.from(
				{length: nestedBackdrop.durationInFrames},
				(_, frame) => ({composition: nestedBackdrop, frame}),
			),
		});
	},
);

test.runIf(server.browser === 'chromium')(
	'clips nested backdrop blur at double resolution',
	async () => {
		await expectNativePixels({
			composition: nestedBackdrop,
			frame: 12,
			scale: 2,
		});
	},
);

const Translated = ({rounded}: {readonly rounded: boolean}) => (
	<div
		style={{position: 'absolute', translate: '0.5px 0.5px', left: 4, top: 4}}
	>
		<div
			style={{
				position: 'absolute',
				translate: '0.5px 0.5px',
				width: 80,
				height: 56,
				borderRadius: rounded ? 8 : 0,
				background: '#13579b',
				backdropFilter: 'invert(1)',
			}}
		>
			<div
				style={{
					position: 'absolute',
					left: 12,
					top: 8,
					width: 48,
					height: 36,
					backdropFilter: 'invert(1)',
				}}
			/>
			{!rounded && (
				<span
					style={{
						position: 'absolute',
						left: 62,
						top: 20,
						color: 'white',
						font: '14px/16px Arial',
					}}
				>
					Hi
				</span>
			)}
		</div>
	</div>
);

const HiddenPanel = () => (
	<>
		<style>
			{
				'.hidden-panel::before {content:"";flex:none;width:24px;height:40px;background:gold;}'
			}
		</style>
		<div
			className="hidden-panel"
			style={{
				position: 'absolute',
				left: 4,
				top: 4,
				width: 80,
				height: 56,
				display: 'flex',
				contentVisibility: 'hidden',
				backdropFilter: 'invert(1)',
			}}
		>
			<div style={{width: 32, height: 40, backdropFilter: 'invert(1)'}} />
		</div>
		{/* The 40px sibling puts the baseline at y=40. The gold decoration
		    starts at y=30, entirely outside this visible strip. */}
		<style>
			{
				'.baseline-panel::before {content:"";flex:none;width:24px;height:10px;background:gold;}'
			}
		</style>
		<div
			style={{
				position: 'absolute',
				left: 4,
				top: 4,
				width: 80,
				height: 20,
				overflow: 'hidden',
			}}
		>
			<div
				className="baseline-panel"
				style={{
					display: 'flex',
					alignItems: 'baseline',
					height: 40,
					backdropFilter: 'invert(1)',
				}}
			>
				<div style={{width: 32, height: 40, backdropFilter: 'invert(1)'}} />
			</div>
		</div>
	</>
);

const TranslatedPanel = () => <Translated rounded={false} />;
const RoundedPanel = () => (
	<div style={{position: 'absolute', inset: 0, background: 'white'}}>
		<Translated rounded />
	</div>
);
const Edge = ({
	rounded,
	translated,
	offset,
	shift,
	height,
}: {
	readonly rounded: boolean;
	readonly translated: boolean;
	readonly offset: number;
	readonly shift: boolean;
	readonly height: number;
}) => (
	<div style={{position: 'absolute', inset: 0, background: '#13579b'}}>
		<div
			style={{
				position: 'absolute',
				left: rounded ? 20 : translated ? 24 : 24.5,
				translate: translated ? '0.5px' : 'none',
				top: 0,
				width: 23,
				height,
				overflow: 'hidden',
				background: '#13579b',
				backdropFilter: 'invert(1)',
			}}
		>
			<div
				style={{
					position: 'absolute',
					left: offset,
					transform: shift ? 'translateX(1px)' : 'none',
					top: 2,
					width: 40,
					height: height - 4,
					borderRadius: rounded ? 6 : 0,
					backdropFilter: 'blur(4px) invert(1)',
				}}
			/>
		</div>
	</div>
);
const RoundedEdge = () => (
	<>
		<div style={{position: 'absolute', inset: '0 0 auto', height: 32}}>
			<Edge translated={false} shift={false} rounded offset={-16} height={32} />
		</div>
		<div style={{position: 'absolute', inset: '32px 0 auto', height: 32}}>
			<Edge rounded={false} translated={false} offset={-16} height={32} shift />
		</div>
	</>
);
const HalfEdge = () => (
	<>
		{[false, true, false].map((translated, index) => (
			<div
				key={index === 2 ? 'integer' : translated ? 'translated' : 'fractional'}
				style={{
					position: 'absolute',
					inset: index * 9 + 'px 0 auto',
					height: 9,
				}}
			>
				<Edge
					rounded={false}
					translated={translated}
					shift={false}
					offset={index === 2 ? -15 : -15.5}
					height={9}
				/>
			</div>
		))}
		<div
			style={{
				position: 'absolute',
				top: 27,
				left: 0,
				width: 48,
				height: 9,
				background: 'white',
			}}
		>
			<div
				style={{
					position: 'absolute',
					top: 0,
					left: 23.5,
					translate: '0.5px',
					width: 23,
					height: 9,
					background: 'red',
					backdropFilter: 'invert(1)',
				}}
			>
				<div
					style={{
						position: 'absolute',
						top: 2,
						left: 2,
						width: 8,
						height: 5,
						backdropFilter: 'invert(1)',
					}}
				/>
			</div>
		</div>
		<div
			style={{
				position: 'absolute',
				top: 36,
				left: 0,
				width: 48,
				height: 12,
				background: '#13579b',
			}}
		>
			<div
				style={{
					position: 'absolute',
					left: 24,
					width: 23,
					height: 12,
					boxSizing: 'border-box',
					overflow: 'clip',
					overflowClipMargin: 'content-box 0px',
					padding: 0.5,
					background: '#13579b',
					backdropFilter: 'invert(1)',
				}}
			>
				<div
					style={{
						position: 'absolute',
						left: -16,
						top: 2,
						width: 32,
						height: 7,
						backdropFilter: 'blur(4px) invert(1)',
					}}
				/>
			</div>
		</div>
	</>
);
test.runIf(server.browser === 'chromium')(
	'preserves translation, visibility and rounded clips in nested backdrop roots',
	async () => {
		await expectNativePixels({
			columns: 2,
			cases: [TranslatedPanel, HiddenPanel, RoundedPanel, RoundedEdge].map(
				(component) => ({
					composition: {
						id: component.name,
						width: 88,
						height: 64,
						fps: 30,
						durationInFrames: 1,
						component,
					},
					frame: 0,
				}),
			),
		});
	},
);

test.runIf(server.browser === 'chromium')(
	'aligns both edges of a fractional backdrop root at double resolution',
	async () => {
		await expectNativePixels({
			composition: {
				id: 'HalfEdge',
				width: 48,
				height: 48,
				fps: 30,
				durationInFrames: 1,
				component: HalfEdge,
			},
			frame: 0,
			scale: 2,
		});
	},
);

test.runIf(server.browser === 'chromium')(
	'keeps the fractional scroll baseline when a nested backdrop starts a new layer',
	async () => {
		const render = async (nested: boolean) =>
			(
				await renderStillOnWeb({
					composition: {
						id: 'ScrolledPanel',
						width: 160,
						height: 64,
						durationInFrames: 1,
						fps: 30,
						component: () => (
							<div
								ref={(node) => {
									// Model a half-pixel displacement on hosts that round scrollTop.
									if (node)
										Object.defineProperty(node, 'scrollTop', {
											value: 0.5,
											configurable: true,
										});
								}}
								style={{
									position: 'absolute',
									inset: 0,
									overflow: 'hidden',
									background: 'white',
								}}
							>
								<div
									style={{
										position: 'relative',
										width: 140,
										height: 56,
										backdropFilter: nested ? 'brightness(1)' : 'none',
									}}
								>
									<div
										style={{
											position: 'absolute',
											left: 4,
											top: 4,
											width: 20,
											height: 12,
											backdropFilter: 'brightness(1)',
										}}
									/>
									<span
										style={{
											position: 'absolute',
											left: 10,
											top: 22.5,
											font: 'bold 16px/24px Arial',
											color: 'red',
										}}
									>
										HELLO
									</span>
								</div>
							</div>
						),
					},
					scale: 2,
					frame: 0,
					inputProps: {},
					allowHtmlInCanvas: false,
					licenseKey: 'free-license',
				})
			).blob({format: 'png'});
		const plain = await render(false);
		const layered = await render(true);
		expect((await countNativePixels(plain, layered)).mismatchedPixels).toBe(0);
	},
);

test.runIf(server.browser === 'chromium').each([2, 4])(
	'preserves the final device column of a translated child outside a backdrop panel at %ix',
	async (scale) => {
		const shift = 1 / scale;
		const blob = await (
			await renderStillOnWeb({
				composition: {
					id: 'RoundedOverflow',
					width: 112,
					height: 64,
					durationInFrames: 1,
					fps: 30,
					component: () => (
						<div style={{position: 'absolute', inset: 0, background: 'white'}}>
							<div
								style={{
									position: 'absolute',
									left: scale === 4 ? 20.25 : 20,
									top: 12,
									width: 80,
									height: 42,
									borderRadius: scale === 4 ? 6 : 0,
									background: '#13579b',
									backdropFilter: 'invert(1)',
								}}
							>
								<div
									style={{
										position: 'absolute',
										left: 14,
										top: 8,
										width: 24,
										height: 22,
										backdropFilter: 'invert(1)',
									}}
								/>
								<div
									style={{
										position: 'absolute',
										left: 76 - shift,
										top: 12,
										width: 4,
										height: 20,
										...(scale === 4
											? {transform: 'translateX(0.25px)'}
											: {translate: '0.5px'}),
										background: 'red',
									}}
								/>
							</div>
						</div>
					),
				},
				frame: 0,
				scale,
				inputProps: {},
				licenseKey: 'free-license',
				allowHtmlInCanvas: false,
			})
		).blob({format: 'png'});
		const image = await createImageBitmap(blob);
		try {
			// Native Chrome paints one device pixel past the snapped right edge. The adjacent column stays white.
			const ctx = new OffscreenCanvas(2, 20 * scale).getContext('2d')!;
			ctx.drawImage(image, -100 * scale, -24 * scale);
			const pixels = ctx.getImageData(0, 0, 2, 20 * scale).data;
			for (let row = 0; row < 20 * scale; row++) {
				expect(Array.from(pixels.subarray(row * 8, row * 8 + 8))).toEqual([
					255, 0, 0, 255, 255, 255, 255, 255,
				]);
			}
		} finally {
			image.close();
		}
	},
);

test.runIf(server.browser === 'chromium')(
	'rotates the backdrop sampling region with its panel',
	async () => {
		await expectNativePixels({
			columns: 2,
			cases: [0, 1, 2, 3].map((frame) => ({composition: rotatedGlass, frame})),
		});
	},
);

test.runIf(server.browser === 'chromium')(
	'keeps a neutral rotated filter sharp and resolves percentage centering',
	async () => {
		const render = async (frame: number) =>
			(
				await renderStillOnWeb({
					composition: rotatedGlass,
					frame,
					licenseKey: 'free-license',
					inputProps: {},
					allowHtmlInCanvas: false,
				})
			).blob({format: 'png'});
		const original = await render(8);
		const neutral = await render(6);
		const centered = await render(7);
		expect(
			(await compareNativePixels(await render(5), centered)).mismatchedPixels,
		).toBe(0);
		expect
			.soft((await compareNativePixels(original, neutral)).mismatchedPixels)
			.toBe(0);
		expect(
			(await compareNativePixels(original, centered)).mismatchedPixels,
		).toBeGreaterThan(0);
	},
);

test.runIf(server.browser === 'chromium')(
	'samples the transformed backdrop and scales its blur and corners',
	async () => {
		await expectNativePixels({
			columns: 2,
			cases: [0, 1, 2, 3].map((frame) => ({
				composition: scaledBackdrop,
				frame,
			})),
		});
	},
);
