import '../symbol-dispose';
import {expect, test, vi} from 'vitest';
import {server} from 'vitest/browser';
import {hasHardImageEdges} from '../drawing/has-hard-image-edges';
import {renderFramesOnWeb, renderStillOnWeb} from '../render-still-on-web';
import {
	expectExactPixels,
	expectNativePixels,
	makeNativeGrid,
} from './expect-native-pixels';
import {
	backdropFilter,
	blendedBackdrop,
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
import {slidingBackdrop} from './fixtures/sliding-backdrop';
import {zoomedBackdrop} from './fixtures/zoomed-backdrop';
import {
	type NativeFixture,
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

// Trim the margins without changing the position or size of the filter
// relative to its input. Each isolated grid cell clips its own scene.
const crop = (
	fixture: NativeFixture,
	[left, top, width, height]: [number, number, number, number],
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

const filterCases = (card: boolean) =>
	scenes
		.filter((scene) => scene.mode.startsWith('card') === card)
		.flatMap((scene) => {
			expect(CSS.supports('backdrop-filter', scene.filter)).toBe(true);
			const composition = backdropFilter({scene, enabled: true});
			const viewport = card
				? crop(composition, [12, 16, 176, 116])
				: crop(composition, [40, 35, 110, 69]);
			return (scene.mode === 'visibility' ? [0, 1] : [0]).map((frame) => ({
				composition: viewport,
				frame,
			}));
		});

test.runIf(server.browser === 'chromium')(
	'samples projected, moving and nested backdrops on cards',
	async () => {
		await expectNativePixels({
			columns: 7,
			cases: [
				// Keep the clipped panel at the viewport's left edge.
				{composition: projectedBackdrop, frame: 2},
				{composition: projectedBackdrop, frame: 0},
				{composition: projectedBackdrop, frame: 1},
				...filterCases(true),
				{composition: crop(filteredParent, [12, 12, 176, 116]), frame: 0},
				...Array.from(
					{length: movingBackdrop.durationInFrames},
					(_, frame) => ({
						composition: crop(movingBackdrop, [10, 10, 176, 116]),
						frame,
					}),
				),
				...Array.from(
					{length: nestedBackdrop.durationInFrames},
					(_, frame) => ({composition: {...nestedBackdrop, width: 176}, frame}),
				),
				// The 180° panel fits the landscape grid. The quarter turns are portrait.
				{composition: crop(rotatedGlass, [88, 52, 144, 76]), frame: 2},
			],
		});
	},
);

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

const FadingBlur = ({
	opacity,
	turn,
}: {
	readonly opacity: number;
	readonly turn: boolean;
}) => (
	<div
		style={{
			position: 'absolute',
			inset: 0,
			background: 'linear-gradient(90deg,black 50%,white 50%)',
		}}
	>
		<div
			style={{
				position: 'absolute',
				...(turn
					? {
							left: 20.25,
							top: 8.25,
							width: 48,
							height: 48,
							transform: 'rotate(90deg)',
						}
					: {inset: 8}),
				backdropFilter: 'blur(4px)',
				opacity,
				borderRadius: 8,
			}}
		>
			<div
				style={{position: 'absolute', inset: '18px 8px', background: 'red'}}
			/>
		</div>
	</div>
);
const TurningBlur = () => <FadingBlur opacity={2 / 3} turn />;
const TwoThirdsBlur = () => <FadingBlur opacity={2 / 3} turn={false} />;
const OneThirdBlur = () => <FadingBlur opacity={1 / 3} turn={false} />;
const HiddenPanel = () => (
	<>
		<div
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
			<div style={{flex: 'none', width: 24, height: 40, background: 'gold'}} />
			<div style={{width: 32, height: 40, backdropFilter: 'invert(1)'}} />
		</div>
		{/* The 40px sibling puts the baseline at y=40. The gold box
		    starts at y=30, entirely outside this visible strip. */}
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
				style={{
					display: 'flex',
					alignItems: 'baseline',
					height: 40,
					backdropFilter: 'invert(1)',
				}}
			>
				<div
					style={{flex: 'none', width: 24, height: 10, background: 'gold'}}
				/>
				<div style={{width: 32, height: 40, backdropFilter: 'invert(1)'}} />
			</div>
		</div>
	</>
);

const BlurWithMask = ({
	rounded,
	transform,
	opacity,
}: {
	readonly rounded: boolean;
	readonly transform: 'rotate(90deg)' | 'scale(2)' | null;
	readonly opacity: number;
}) => (
	<div style={{position: 'absolute', inset: 0, background: 'black'}}>
		<div
			style={{
				position: 'absolute',
				left: 44,
				top: 0,
				width: 44,
				height: 64,
				background: 'white',
			}}
		/>
		<div
			style={{
				position: 'absolute',
				// Keep a 48px square with a 12px radius and 4px blur in output pixels.
				inset:
					transform === 'scale(2)' ? '20px 32px' : transform ? '8px 20px' : 8,
				transform: transform ?? undefined,
				borderRadius: rounded ? (transform === 'scale(2)' ? 6 : 12) : 0,
				backdropFilter: transform === 'scale(2)' ? 'blur(2px)' : 'blur(4px)',
				opacity,
				maskImage: 'linear-gradient(black 50%,transparent 50%)',
			}}
		/>
	</div>
);

const MaskedBlur = () => (
	<BlurWithMask transform={null} rounded={false} opacity={1} />
);
const RoundedMaskedBlur = () => (
	<BlurWithMask transform={null} rounded opacity={1} />
);
const FadingMaskedBlur = () => (
	<BlurWithMask transform={null} rounded opacity={2 / 3} />
);
const RotatedMask = () => (
	<BlurWithMask transform="rotate(90deg)" rounded opacity={1} />
);
const ScaledMask = () => (
	<BlurWithMask transform="scale(2)" rounded opacity={1} />
);
const TranslatedPanel = () => <Translated rounded={false} />;
const RoundedPanel = () => (
	<div style={{position: 'absolute', inset: 0, background: 'white'}}>
		<Translated rounded />
	</div>
);
// The lower half exposes the filtered scene. The upper half must
// blend with the panel tint alone, even over the black stripe.
const BlendingChildPanel = ({clipped}: {readonly clipped: boolean | null}) => {
	const child = (
		<div
			style={{
				position: 'absolute',
				inset: clipped ? '2px 8px 10px' : '8px 8px 28px',
				background: '#fc0',
				mixBlendMode: 'multiply',
			}}
		/>
	);
	return (
		<div
			style={{
				position: 'absolute',
				inset: 0,
				background: 'linear-gradient(90deg,black 50%,white 50%)',
			}}
		>
			{(clipped
				? [
						'inset(4px 16px 2px 4px)',
						'polygon(0 0,60px 0,60px 12px,100% 12px,100% 100%,0 100%)',
					]
				: [undefined]
			).map((clipPath, i) => (
				<div
					key={clipPath ?? 'plain'}
					style={{
						position: 'absolute',
						inset: clipped ? (i === 0 ? '4px 4px 32px' : '32px 4px 4px') : 4,
						transform: clipped && i === 0 ? 'translate(3px, 2px)' : undefined,
						clipPath,
						backdropFilter: 'blur(6px)',
						background: i === 0 ? '#fff3' : 'transparent',
					}}
				>
					{clipped && i === 0 ? <div>{child}</div> : child}
					{i === 1 ? (
						<div
							style={{
								position: 'absolute',
								top: 20,
								left: 8,
								width: 8,
								height: 4,
								background: 'red',
							}}
						/>
					) : null}
				</div>
			))}
		</div>
	);
};

const BlendingChild = () => <BlendingChildPanel clipped={null} />;
const ClippedBlendingChild = () => <BlendingChildPanel clipped />;
const ClippedBlur = ({
	opacity,
	clipPath,
	transform,
}: {
	readonly clipPath: string;
	readonly opacity: number | null;
	readonly transform: 'scale(2)' | 'rotate(90deg)' | null;
}) => (
	<div
		style={{
			position: 'absolute',
			inset: 0,
			background: 'linear-gradient(90deg,black 50%,white 50%)',
		}}
	>
		<div
			style={{
				position: 'absolute',
				inset:
					transform === 'scale(2)' ? '20px 32px' : transform ? '8px 20px' : 8,
				transform: transform ?? undefined,
				opacity: opacity ?? undefined,
				clipPath,
				backdropFilter: 'blur(4px)',
			}}
		/>
	</div>
);
const InsetBlur = () => (
	<>
		<ClippedBlur opacity={null} transform={null} clipPath="inset(0 0 50%)" />
		{/* Use the other half of the same black/white split for fading filters. */}
		{['invert(1)', 'brightness(0) blur(4px)'].map((chain, index) => (
			<div
				key={chain}
				style={{
					position: 'absolute',
					left: 8,
					top: 32 + index * 16,
					width: 72,
					height: 16,
					opacity: 2 / 3,
					clipPath: 'inset(2px)',
					backdropFilter: chain,
				}}
			/>
		))}
	</>
);
const RoundInsetBlur = () => (
	<>
		<ClippedBlur
			opacity={null}
			transform={null}
			clipPath="inset(0 0 50% round 6px)"
		/>
		{/* The stripe crosses each rounded clip, keeping the samples off its antialiased corners. */}
		<div
			style={{
				position: 'absolute',
				inset: '32px 0 0',
				transform: 'translateZ(0)',
				background: 'linear-gradient(black 14px,white 14px 18px,black 18px)',
			}}
		>
			{['scale(2)', 'rotate(90deg)', 'rotate(180deg)', 'rotateY(60deg)'].map(
				(transform, index) => (
					<div
						key={transform}
						style={{
							position: 'absolute',
							left: 3 + 22 * index,
							top: 8,
							width: 16,
							height: 16,
							opacity: 0.5,
							transform,
							clipPath:
								index === 0 ? 'inset(3px round 2px)' : 'inset(2px round 2px)',
							backdropFilter: 'brightness(0)',
						}}
					/>
				),
			)}
		</div>
	</>
);
const PolygonBlur = () => (
	<ClippedBlur
		opacity={null}
		transform={null}
		clipPath="polygon(0 0, 100% 0, 100% 50%, 0 50%)"
	/>
);
const CircleBlur = () => (
	<ClippedBlur opacity={null} transform={null} clipPath="circle(32px)" />
);
const ZoomClip = () => (
	<ClippedBlur
		opacity={null}
		transform="scale(2)"
		clipPath="inset(0 50% 0 0 round 5px)"
	/>
);
const MovingClip = () => (
	<div
		style={{
			position: 'absolute',
			inset: 0,
			background: 'linear-gradient(90deg,black 50%,white 50%)',
		}}
	>
		<div
			style={{
				position: 'absolute',
				left: 20.375,
				top: 8.625,
				width: 48,
				height: 48,
				transform: 'rotate(90deg)',
				clipPath: 'inset(0 round 6px)',
				backdropFilter: 'blur(4px)',
				textAlign: 'center',
				lineHeight: '14px',
				fontFamily: 'monospace',
				fontSize: '12px',
				color: 'black',
			}}
		>
			01
		</div>
	</div>
);
const RotatedClip = () => (
	<ClippedBlur
		opacity={null}
		transform="rotate(90deg)"
		clipPath="inset(0 50% 0 0 round 6px)"
	/>
);
test.runIf(server.browser === 'chromium')(
	'samples the parent before masking or clipping transformed and fading glass',
	async () => {
		const cases = [
			RotatedClip,
			ZoomClip,
			RotatedMask,
			ScaledMask,
			InsetBlur,
			RoundInsetBlur,
			PolygonBlur,
			CircleBlur,
		].map((component) => ({component, id: component.name}));
		const fades = [2 / 3, 0.8].flatMap((opacity) =>
			[
				'inset(0 0 50% round 6px)',
				'inset(0 0 50%)',
				'circle(32px)',
				'polygon(0 0, 100% 0, 100% 50%, 0 50%)',
			].map((clipPath, i) => ({
				id: 'fade-' + i + '-' + Math.round(opacity * 100),
				component: () => (
					<ClippedBlur transform={null} opacity={opacity} clipPath={clipPath} />
				),
			})),
		);
		await expectNativePixels({
			columns: 6,
			cases: [
				...cases,
				...fades,
				{component: MovingClip, id: 'MovingClip'},
				{component: ClippedBlendingChild, id: 'ClippedBlendingChild'},
			].map(({component, id}) => ({
				composition: {
					component,
					id,
					width: 88,
					height: 64,
					durationInFrames: 1,
					fps: 30,
				},
				frame: 0,
			})),
		});
	},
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
	'paints filter chains, shadows, translations and nested clips',
	async () => {
		await expectNativePixels({
			columns: 7,
			cases: [
				...filterCases(false),
				...Array.from(
					{length: shadowedBackdrop.durationInFrames},
					(_, frame) => ({
						composition: {...shadowedBackdrop, width: 96, height: 80},
						frame,
					}),
				),
				...[
					TranslatedPanel,
					HiddenPanel,
					// Software Chromium uses a different alpha rounding path
					// when fading the sampled backdrop with the foreground.
					...(hasHardImageEdges()
						? []
						: [TwoThirdsBlur, OneThirdBlur, TurningBlur]),
					RoundedPanel,
					RoundedEdge,
					MaskedBlur,
					RoundedMaskedBlur,
					// Software Chrome rounds faded blur samples differently.
					...(hasHardImageEdges() ? [] : [FadingMaskedBlur]),
					BlendingChild,
				].map((component) => ({
					composition: {
						id: component.name,
						width: 88,
						height: 64,
						fps: 30,
						durationInFrames: 1,
						component,
					},
					frame: 0,
				})),
				{composition: zoomedBackdrop, frame: 1},
			],
		});
	},
);

test.runIf(server.browser === 'chromium')(
	'clips nested blur and aligns fractional backdrop edges at double resolution',
	async () => {
		await expectNativePixels({
			composition: {
				...nestedBackdrop,
				width: nestedBackdrop.width + 84,
				component: () => (
					<>
						<nestedBackdrop.component />
						<div
							style={{
								position: 'absolute',
								left: nestedBackdrop.width + 48,
								top: 0,
								width: 24,
								height: 96,
								background: 'linear-gradient(90deg,red 50%,blue 50%)',
							}}
						>
							{[
								'inset(2px 3px)',
								'polygon(0 0, 75% 0, 75% 100%, 0 100%)',
								'path("M 4 4 H 16 V 16 H 4 Z")',
								'inset(3px)',
							].map((clipPath, index) => (
								<div
									key={clipPath}
									style={{
										position: 'absolute',
										left: 2,
										top: 4 + index * 24,
										width: 20,
										height: 20,
										opacity: index === 3 ? 0.7 : 1,
										backdropFilter:
											index === 0 || index === 3
												? 'invert(1)'
												: 'blur(1px) invert(1)',
										clipPath,
									}}
								/>
							))}
						</div>
						<div
							style={{
								position: 'absolute',
								left: nestedBackdrop.width + 72,
								top: 0,
								width: 12,
								height: 96,
								background: 'blue',
							}}
						>
							{/* The zoomed panel starts outside the frame. Its visible sample starts at device row zero. */}
							<div
								style={{
									position: 'absolute',
									top: -12,
									width: 12,
									height: 80,
									transform: 'scale(1.5)',
									opacity: 0.7,
									clipPath: 'inset(2px)',
									backdropFilter: 'invert(1)',
								}}
							/>
						</div>
						{[
							['inset(2px)', 'scale(1.5)'],
							['inset(2px round 2px)', 'scale(1.5)'],
							['inset(2px round 2px)', 'translateX(0.5px)'],
							['inset(2px round 2px)', 'rotate(90deg)'],
						].map(([clipPath, transform], index) => (
							<div
								key={clipPath + transform}
								style={{
									position: 'absolute',
									left: nestedBackdrop.width + 8 + (index % 2) * 20,
									top: index < 2 ? 64 : 88,
									width: 12,
									height: 16,
									background:
										'linear-gradient(black 6px,white 6px 10px,black 10px)',
								}}
							>
								<div
									style={{
										position: 'absolute',
										left: 0,
										top: 2,
										width: 12,
										height: 12,
										opacity: 0.7,
										transform,
										clipPath,
										backdropFilter: 'brightness(0)',
									}}
								/>
							</div>
						))}

						<div
							style={{
								position: 'absolute',
								left: nestedBackdrop.width,
								top: 0,
								width: 48,
								height: 48,
							}}
						>
							<HalfEdge />
						</div>
					</>
				),
			},
			frame: 12,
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
			columns: 3,
			cases: [0, 1, 3].map((frame) => ({
				composition: crop(rotatedGlass, [122, 18, 76, 144]),
				frame,
			})),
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

test.runIf(server.browser === 'chromium').each([0, 1])(
	'blends the foreground against the blurred backdrop on frame %i',
	async (frame) => {
		await expectNativePixels({
			composition: blendedBackdrop,
			frame,
			scale: 1,
		});
	},
);

test.runIf(server.browser === 'chromium')(
	'keeps projected backdrop stripes sharp as a zoomed card moves by quarter pixels',
	async () => {
		const frames = [2, 3, 4, 5, 6];
		const results = await renderFramesOnWeb({
			composition: zoomedBackdrop,
			frames,
			inputProps: {},
			allowHtmlInCanvas: false,
		});
		for (const [index, frame] of frames.entries()) {
			const ctx = (await results[index].canvas()).getContext('2d')!;
			const label = `frame ${frame}`;
			// The left edge moves from x=7 to x=8 halfway through the slide.
			expect(Array.from(ctx.getImageData(7, 40, 1, 1).data), label).toEqual(
				frame < 4 ? [0, 0, 255, 255] : [255, 255, 0, 255],
			);
			// The yellow/red boundary at x=50 must stay sharp under both filters.
			expect(Array.from(ctx.getImageData(49, 40, 2, 1).data), label).toEqual([
				0, 0, 255, 255, 0, 255, 255, 255,
			]);
			expect(Array.from(ctx.getImageData(49, 4, 2, 1).data), label).toEqual([
				255, 255, 0, 255, 255, 0, 0, 255,
			]);
		}
	},
);

test.runIf(server.browser === 'chromium').each([0, 1])(
	'samples a fractionally translated backdrop on the device grid (frame %i)',
	async (frame) => {
		const render = async (at: number) =>
			(
				await renderStillOnWeb({
					composition: slidingBackdrop,
					frame: at,
					licenseKey: 'free-license',
					inputProps: {},
					allowHtmlInCanvas: false,
				})
			).blob({format: 'png'});
		// Native Chromium puts blur at x + 1 and invert at x for a 0.75px shift.
		const actual = await render(frame);
		const aligned = await render(frame + 2);
		expect((await compareNativePixels(actual, aligned)).mismatchedPixels).toBe(
			0,
		);
	},
);
test.runIf(server.browser === 'chromium')(
	'respects backdrop boundaries for bordered filters, clips, animations and will-change',
	async () => {
		const hints = [
			'bordered',
			'shadowed',
			// Chromium still samples outside when animated clip-path resolves to none.
			'clip-path-animation',
			'opacity-animation',
			'filter-animation',
			'backdrop-filter-animation',
			'clip',
			'opacity',
			'transform, opacity',
			'filter',
			'backdrop-filter',
			'clip-path',
			'mask',
			'mask-image',
			'mix-blend-mode',
		];
		const background = 'linear-gradient(90deg,black 50%,white 50%)';
		const box = {position: 'absolute', inset: 0} as const;
		await expectNativePixels({
			columns: 6,
			cases: hints.flatMap((hint) =>
				[false, true].map((local) => ({
					composition: {
						id: [hint.replace(', ', '-'), local ? 'local' : 'outside'].join(
							'-',
						),
						width: 88,
						height: 64,
						durationInFrames: 1,
						fps: 30,
						component: () => (
							<div style={{...box, background: local ? 'white' : background}}>
								<div
									style={{
										...box,
										...(hint === 'shadowed'
											? {boxShadow: '0 0 1px red', backdropFilter: 'invert(1)'}
											: hint === 'bordered'
												? {
														borderBlock: '1px solid red',
														backdropFilter: 'invert(1)',
													}
												: hint.endsWith('-animation')
													? {animation: hint + ' 1s -0.5s paused'}
													: hint === 'clip'
														? {clipPath: 'circle(50%)'}
														: {willChange: hint}),
									}}
								>
									{hint.endsWith('-animation') ? (
										<style>{`
                                     @keyframes clip-path-animation {from {clip-path:inset(4px)} 25%, to {clip-path:none}}
                                     @keyframes opacity-animation {from {opacity:0} 25%, to {opacity:1}}
                                     @keyframes filter-animation {from {filter:blur(1px)} 25%, to {filter:none}}
                                     @keyframes backdrop-filter-animation {from {backdrop-filter:blur(1px)} 25%, to {backdrop-filter:none}}
                                    `}</style>
									) : null}
									{local ? (
										<div style={{...box, inset: '14px 26px', background}} />
									) : null}
									<div
										style={{
											...box,
											inset: '16px 28px',
											backdropFilter: 'blur(4px)',
											clipPath: 'inset(0 0 50%)',
										}}
									/>
								</div>
							</div>
						),
					},
					frame: 0,
				})),
			),
		});
	},
);

test.runIf(server.browser === 'chromium').each([1, 2])(
	'preserves the outer filter of a hinted backdrop root at scale %i',
	async (scale) => {
		const box = {position: 'absolute', inset: 0} as const;
		const composition = makeNativeGrid(
			{
				columns: 3,
				cases: [
					{filter: 'blur(4px)'},
					{filter: 'invert(1)'},
					{filter: 'brightness(0.5) blur(4px)'},
					{filter: 'blur(4px) brightness(0.5)'},
					{filter: 'invert(1)', transform: 'scale(2)'},
					{filter: 'brightness(0.5)', transform: 'scale(1.5)'},
					// Odd widths leave a half-covered final column at scale 1.
					{filter: 'invert(1)', transform: 'scale(1.5)', right: 35},
					{filter: 'invert(1)', transform: 'scale(1.5)', right: 3},
					{filter: 'invert(1)', transform: 'scale(1.5)', right: 33},
				].map(({filter, transform, right}, index) => ({
					frame: 0,
					composition: {
						id: 'outer-filter-' + index,
						width: 88,
						height: 64,
						durationInFrames: 1,
						fps: 30,
						component: () => (
							<div
								style={{
									...box,
									background: 'linear-gradient(90deg,black 50%,white 50%)',
								}}
							>
								<div
									style={{
										...box,
										inset:
											right !== undefined
												? '20px ' + right + 'px 20px 20px'
												: transform
													? '20px 28px'
													: scale === 2
														? '4px'
														: 0,
										transform,
										willChange: 'opacity',
										backdropFilter: filter,
									}}
								>
									<div
										style={{
											...box,
											inset: transform
												? '4px 22px 4px 2px'
												: '8px 66px 8px 8px',
											backdropFilter: 'blur(4px)',
										}}
									/>
								</div>
							</div>
						),
					},
				})),
			},
			'white',
		);
		await expectNativePixels({composition, frame: 0, scale});
	},
);
test.runIf(server.browser === 'chromium').each([false, true])(
	'clips the completed glass panel once (translucent %s)',
	async (translucent) => {
		const render = async (blur: boolean) => {
			// Inverting the blurred black background produces white. Half-red over white
			// must have the same edge coverage as a single opaque pink layer.
			const color = translucent
				? blur
					? 'rgba(255,0,0,0.5)'
					: 'rgb(255,127,127)'
				: 'red';
			const {blob} = await renderStillOnWeb({
				composition: {
					id: 'solid-glass',
					width: 264,
					height: 64,
					durationInFrames: 1,
					fps: 30,
					component: () => (
						<div style={{position: 'absolute', inset: 0, background: 'black'}}>
							{[
								'circle(24px)',
								'ellipse(32px 24px)',
								'polygon(0 0,100% 50%,0 100%)',
							].map((clipPath, i) => (
								<div
									key={clipPath}
									style={{
										position: 'absolute',
										left: 88 * i,
										top: 0,
										width: 88,
										height: 64,
										background: color,
										clipPath,
										backdropFilter: blur ? 'blur(4px) invert(1)' : 'none',
									}}
								>
									{translucent ? <span /> : null}
								</div>
							))}
						</div>
					),
				},
				frame: 0,
				licenseKey: 'free-license',
				inputProps: {},
				allowHtmlInCanvas: false,
			});
			return blob({format: 'png'});
		};

		expect(
			(await compareNativePixels(await render(true), await render(false)))
				.mismatchedPixels,
		).toBe(0);
	},
);

test.runIf(server.browser === 'chromium' && !hasHardImageEdges())(
	'translates the rounded tint and child together across half-pixel edges',
	async () => {
		const {blob} = await renderStillOnWeb({
			composition: {
				id: 'moving-glass',
				fps: 30,
				durationInFrames: 1,
				width: 88,
				height: 64,
				component: () => (
					<div style={{position: 'absolute', inset: 0, background: 'black'}}>
						<div
							style={{
								position: 'absolute',
								inset: 8,
								transform: 'translateX(0.5px)',
								opacity: 2 / 3,
								borderRadius: 8,
								backdropFilter: 'blur(4px)',
								background: 'red',
							}}
						>
							<div
								style={{
									position: 'absolute',
									inset: '18px 8px',
									background: 'lime',
								}}
							/>
						</div>
					</div>
				),
			},
			frame: 0,
			licenseKey: 'free-license',
			inputProps: {},
			allowHtmlInCanvas: false,
		});
		const image = await createImageBitmap(await blob({format: 'png'}));
		try {
			const ctx = new OffscreenCanvas(88, 64).getContext('2d')!;
			ctx.drawImage(image, 0, 0);
			// Native Chrome covers half of each edge pixel at 2/3 opacity.
			for (const x of [8, 80, 16, 72]) {
				const {data} = ctx.getImageData(x, 28, 1, 8);
				const expected =
					x === 8 || x === 80 ? [85, 0, 0, 255] : [85, 85, 0, 255];
				expect(Array.from(data)).toEqual(Array(8).fill(expected).flat());
			}
		} finally {
			image.close();
		}
	},
);

// As for the 2D fade cases, software Chromium rounds group alpha differently.
test.runIf(server.browser === 'chromium' && !hasHardImageEdges())(
	'preserves backdrop blur during a projected fade',
	async () => {
		await expectNativePixels({
			composition: {
				id: 'projected-fade',
				component: () => (
					<div
						style={{
							position: 'absolute',
							inset: 0,
							background: 'linear-gradient(90deg,black 50%,white 50%)',
						}}
					>
						<div
							style={{
								position: 'absolute',
								inset: 8,
								opacity: 2 / 3,
								transform: 'translateZ(1px)',
								backdropFilter: 'blur(4px) contrast(3)',
							}}
						>
							<div
								style={{
									position: 'absolute',
									inset: '18px 8px',
									background: 'red',
								}}
							/>
						</div>
					</div>
				),
				width: 88,
				height: 64,
				durationInFrames: 1,
				fps: 30,
			},
			frame: 0,
			scale: 1,
		});
	},
);

test('keeps the parent blur under stationary and translated hinted roots', async () => {
	const box = {position: 'absolute', inset: 0} as const;
	const composition = (nested: boolean) =>
		makeNativeGrid(
			{
				columns: 3,
				cases: [0, 8, 8.5].map((x, index) => ({
					frame: 0,
					composition: {
						width: 104,
						height: 64,
						id: 'TranslatedBackdrop' + index,
						durationInFrames: 1,
						fps: 30,
						component: () => (
							<div
								style={{
									...box,
									background: 'linear-gradient(90deg,black 50%,white 50%)',
								}}
							>
								<div
									style={{
										...box,
										right: 16,
										transform: x ? 'translateX(' + x + 'px)' : 'none',
										willChange: 'opacity',
										backdropFilter: 'blur(4px)',
									}}
								>
									{nested ? (
										<div
											style={{
												...box,
												inset: '12px 68px 12px 4px',
												backdropFilter: 'blur(2px)',
											}}
										/>
									) : null}
								</div>
							</div>
						),
					},
				})),
			},
			'white',
		);
	if (server.browser === 'chromium') {
		await expectNativePixels({
			composition: composition(true),
			scale: 1,
			frame: 0,
		});
		return;
	}

	// The child lies entirely over solid black. Adding it must leave the
	// parent blur at the center unchanged on other browser backends too.
	const render = async (nested: boolean) => {
		const {blob} = await renderStillOnWeb({
			composition: composition(nested),
			frame: 0,
			inputProps: {},
			licenseKey: 'free-license',
			allowHtmlInCanvas: false,
		});
		return blob({format: 'png'});
	};

	await expectExactPixels(
		composition(true),
		await render(false),
		await render(true),
	);
});

test.runIf(server.browser === 'chromium')(
	'keeps the outer filter on the parent pixel grid',
	async () => {
		const box = {position: 'absolute', inset: 0} as const;
		const panels = [
			{
				id: 'TranslatedInvert',
				transform: 'translateX(8.75px)',
				filter: 'invert(1)',
				hint: 'opacity',
			},
			{
				id: 'RotatedBlur',
				transform: 'rotate(90deg)',
				filter: 'blur(4px)',
				hint: 'opacity',
			},
			{
				id: 'ClippedChild',
				transform: 'translateX(8px)',
				filter: 'invert(1)',
				hint: 'auto',
			},
			{
				id: 'ColorFirst',
				transform: 'none',
				filter: 'brightness(0.5) blur(4px)',
				hint: 'auto',
			},
		].map(({id, transform, filter, hint}) => ({
			frame: 0,
			composition: {
				id,
				width: 112,
				height: 80,
				fps: 30,
				durationInFrames: 1,
				component: () => (
					<div
						style={{
							...box,
							background: 'linear-gradient(90deg,black 50%,white 50%)',
						}}
					>
						<div
							style={{
								position: 'absolute',
								left: 20,
								top: 8,
								width: 64,
								height: 64,
								transform,
								willChange: hint,
								backdropFilter: filter,
								background: id === 'ColorFirst' ? '#fff3' : 'transparent',
							}}
						>
							{id === 'ColorFirst' ? (
								<div
									style={{
										...box,
										inset: 16,
										mixBlendMode: 'multiply',
										background: '#fc0',
									}}
								/>
							) : (
								<div
									style={{
										...box,
										inset: 16,
										backdropFilter: 'blur(2px)',
										clipPath: id === 'ClippedChild' ? 'circle(14px)' : 'none',
									}}
								/>
							)}
						</div>
					</div>
				),
			},
		}));
		await expectNativePixels({
			columns: 5,
			cases: [
				// The panel starts between device rows. Capture the child relative
				// to that origin before compositing the layer.
				{
					composition: {
						id: 'scaled-blending-child',
						width: 136,
						height: 104,
						durationInFrames: 1,
						fps: 30,
						component: () => (
							<div
								style={{position: 'absolute', inset: 0, background: 'black'}}
							>
								<div
									style={{
										position: 'absolute',
										left: 28,
										top: 24,
										width: 80,
										height: 60,
										backdropFilter: 'blur(6px)',
										transform: 'scale(1.025)',
									}}
								>
									<div
										style={{
											position: 'absolute',
											left: 10,
											top: 10,
											width: 60,
											height: 20,
											background: '#fc0',
											mixBlendMode: 'multiply',
										}}
									/>
								</div>
							</div>
						),
					},
					frame: 0,
				},
				...panels,
			],
		});
	},
);

test.runIf(server.browser === 'chromium')(
	'keeps the asymmetric clip on a rotated translucent foreground',
	async () => {
		await expectNativePixels({
			scale: 1,
			composition: {
				id: 'DeviceSpaceClip',
				width: 144,
				height: 144,
				fps: 30,
				durationInFrames: 1,
				component: () => (
					<div style={{position: 'absolute', inset: 0, background: 'black'}}>
						<div
							style={{
								position: 'absolute',
								left: 12,
								top: 32,
								width: 120,
								height: 80,
								opacity: 0.8,
								transform: 'rotate(90deg)',
								background: 'red',
								clipPath:
									'polygon(0 0,100% 0,100% 50%,30% 50%,30% 100%,0 100%)',
								backdropFilter: 'blur(4px)',
							}}
						>
							<span
								style={{
									position: 'absolute',
									bottom: 0,
									right: 0,
									color: 'white',
								}}
							>
								Title
							</span>
						</div>
					</div>
				),
			},
			frame: 0,
		});
	},
);

test.runIf(server.browser === 'chromium').each(['invert(1)', 'blur(4px)'])(
	'keeps the isolated rotated %s backdrop on the 2D canvas',
	async (filter) => {
		const render = async (nested: boolean) =>
			(
				await renderStillOnWeb({
					composition: {
						id: 'RotatedHint',
						width: 160,
						height: 144,
						durationInFrames: 1,
						fps: 30,
						component: () => (
							<div
								style={{
									position: 'absolute',
									inset: 0,
									background: 'linear-gradient(90deg,black 50%,white 50%)',
								}}
							>
								<div
									style={{
										position: 'absolute',
										left: 28,
										top: 36,
										width: 104,
										height: 72,
										transform:
											filter === 'invert(1)'
												? 'rotate(20deg)'
												: 'rotate(90deg)',
										backdropFilter: filter,
										willChange: 'opacity',
									}}
								>
									{nested ? (
										<div
											style={{
												position: 'absolute',
												inset: 12,
												backdropFilter: 'blur(4px)',
												clipPath: 'inset(0)',
											}}
										/>
									) : null}
								</div>
							</div>
						),
					},
					frame: 0,
					inputProps: {},
					licenseKey: 'free-license',
					allowHtmlInCanvas: false,
				})
			).blob({format: 'png'});
		const reference = await render(false);
		let restore: (() => void) | null = null;
		if (filter === 'blur(4px)') {
			const {getContext} = OffscreenCanvas.prototype;
			const disabled = vi
				.spyOn(OffscreenCanvas.prototype, 'getContext')
				.mockImplementation(function (
					this: OffscreenCanvas,
					...args: Parameters<typeof getContext>
				) {
					if (String(args[0]).startsWith('webgl')) return null;
					return getContext.apply(this, args);
				});
			restore = () => disabled.mockRestore();
		}

		try {
			expect(
				(await compareNativePixels(reference, await render(true)))
					.mismatchedPixels,
			).toBe(0);
		} finally {
			restore?.();
		}
	},
);
