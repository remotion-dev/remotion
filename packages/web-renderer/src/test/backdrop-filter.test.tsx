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

const ColorOverBlur = ({
	filter,
	rotated,
}: {
	readonly filter: string;
	readonly rotated: boolean;
}) => (
	<div
		style={{
			position: 'absolute',
			inset: 0,
			background: 'linear-gradient(90deg, black 50%, white 50%)',
		}}
	>
		<div
			style={{
				position: 'absolute',
				inset: rotated ? '8px 20px' : 8,
				transform: rotated ? 'rotate(90deg)' : undefined,
				backdropFilter: 'blur(4px)',
				filter,
				background: filter === 'contrast(2)' ? '#eef3' : 'transparent',
				borderRadius: rotated || filter === 'contrast(2)' ? 0 : 8,
			}}
		>
			{filter === 'opacity(0.6666667)' ? null : (
				<div
					style={{position: 'absolute', inset: '18px 8px', background: 'red'}}
				/>
			)}
		</div>
	</div>
);

const InvertedGlass = () => (
	<div
		style={{
			position: 'absolute',
			inset: 0,
			background: 'linear-gradient(90deg, red 50%, blue 50%)',
		}}
	>
		{['none', 'translateX(4px)', 'scale(1.25)', 'rotate(90deg)'].map(
			(transform, index) => (
				<div
					key={transform}
					style={{
						position: 'absolute',
						left: 12 + 36 * (index % 2),
						top: index < 2 ? 6 : 34,
						width: index === 3 ? 20 : 24,
						height: 20,
						transform,
						backdropFilter: 'invert(1)',
						filter: 'brightness(0.5)',
					}}
				/>
			),
		)}
	</div>
);
const ColorFirstGlass = () => (
	<div
		style={{
			position: 'absolute',
			inset: 0,
			background: 'linear-gradient(90deg, black 50%, white 50%)',
		}}
	>
		<div
			style={{
				position: 'absolute',
				inset: '8px 8px 32px',
				backdropFilter: 'invert(1) blur(2px)',
				filter: 'contrast(2)',
			}}
		/>
		<div
			style={{
				position: 'absolute',
				left: 12,
				top: 40,
				width: 24,
				height: 16,
				backdropFilter: 'invert(1)',
				filter: 'grayscale(1)',
				opacity: 2 / 3,
			}}
		/>
		<div
			style={{
				position: 'absolute',
				left: 52,
				top: 40,
				width: 24,
				height: 16,
				transform: 'scale(1.25)',
				backdropFilter: 'invert(1)',
				filter: 'brightness(0.8)',
				opacity: 2 / 3,
			}}
		/>
		{/* Clip the filtered backdrop together with its foreground. */}
		{['none', 'scale(2)'].map((transform, index) => (
			<div
				key={'clip-' + transform}
				style={{
					position: 'absolute',
					left: index === 0 ? 2 : 82,
					top: 44,
					width: index === 0 ? 8 : 4,
					height: 8,
					transform,
					clipPath: 'inset(0 0 50%)',
					backdropFilter: 'invert(1)',
					filter: 'grayscale(1)',
					opacity: 2 / 3,
				}}
			/>
		))}
		{/* A mask and a clip each keep only half of a fully opaque panel. */}
		{[true, false].map((masked) => (
			<div
				key={masked ? 'mask' : 'clip'}
				style={{
					position: 'absolute',
					left: masked ? 12 : 52,
					top: 59,
					width: 24,
					height: 4,
					backdropFilter: 'invert(1)',
					filter: 'brightness(.8)',
					...(masked
						? {maskImage: 'linear-gradient(90deg,black 50%,transparent 50%)'}
						: {clipPath: 'inset(0 50% 0 0)'}),
				}}
			/>
		))}
		{/* Intersect the left half of the mask with the top half of the clip. */}
		<div
			style={{
				position: 'absolute',
				left: 38,
				top: 58,
				width: 12,
				height: 6,
				backdropFilter: 'invert(1)',
				filter: 'brightness(.8)',
				maskImage: 'linear-gradient(90deg,black 50%,transparent 50%)',
				clipPath: 'inset(0 0 50% 0)',
			}}
		/>
		{/* Mask the combined foreground and backdrop before fading. */}
		{['rotateY(60deg)', 'none'].map((transform, index) => (
			<div
				key={transform}
				style={{
					position: 'absolute',
					left: index === 0 ? 36 : 44,
					top: 40,
					width: index === 0 ? 8 : 4,
					height: 16,
					transform,
					maskImage: 'linear-gradient(black 50%,transparent 50%)',
					filter: 'grayscale(1)',
					backdropFilter: 'invert(1)',
					opacity: 2 / 3,
				}}
			/>
		))}
	</div>
);
const BrightGlass = ({faded}: {readonly faded: boolean}) => (
	<div
		style={{
			position: 'absolute',
			inset: 0,
			background: faded
				? 'white'
				: 'linear-gradient(90deg,black 50%,white 50%)',
		}}
	>
		<div
			style={{
				position: 'absolute',
				inset: '8px 20px',
				borderRadius: faded ? 0 : 8,
				transform: 'rotate(90deg)',
				backdropFilter: 'blur(4px)',
				filter: 'brightness(1.25)',
				opacity: faded ? 0.75 : 1,
				background: faded ? '#0003' : '#eef3',
			}}
		>
			<div
				style={{
					position: 'absolute',
					inset: '18px 8px',
					background: faded ? 'black' : 'red',
				}}
			/>
		</div>
	</div>
);
const FadedBrightGlass = () => <BrightGlass faded />;
const RoundedBrightGlass = () => <BrightGlass faded={false} />;
const FadedFilteredBlur = () => (
	<ColorOverBlur rotated={false} filter="opacity(0.6666667)" />
);
const IdentityFilteredBlur = () => (
	<ColorOverBlur rotated={false} filter="opacity(1)" />
);
const RotatedFilteredBlur = () => (
	<ColorOverBlur rotated filter="brightness(0.5)" />
);
const FilteredBlur = () => (
	<ColorOverBlur rotated={false} filter="brightness(0.5)" />
);
const ContrastedBlur = () => (
	<ColorOverBlur rotated={false} filter="contrast(2)" />
);
const DropShadowBlur = () => (
	<ColorOverBlur rotated={false} filter="drop-shadow(4px 6px 0 blue)" />
);

const OverflowBlur = ({overflow}: {readonly overflow: 'hidden' | 'clip'}) => (
	<div style={{position: 'absolute', inset: 0, background: 'black'}}>
		<div
			style={{
				position: 'absolute',
				inset: 12,
				overflow,
				backdropFilter: 'blur(2px)',
			}}
		>
			<div style={{position: 'absolute', inset: 0, background: 'white'}} />
			<div
				style={{
					position: 'absolute',
					inset: '4px -12px 4px 12px',
					backdropFilter: 'blur(6px)',
					filter: 'brightness(0.5)',
				}}
			/>
		</div>
	</div>
);
const HiddenBlur = () => <OverflowBlur overflow="hidden" />;
const ClipBlur = () => <OverflowBlur overflow="clip" />;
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
test.runIf(server.browser === 'chromium')(
	'samples the parent before applying a rotated or scaled mask',
	async () => {
		await expectNativePixels({
			columns: 2,
			cases: [RotatedMask, ScaledMask].map((component) => ({
				composition: {
					id: component.name,
					component,
					width: 88,
					height: 64,
					fps: 30,
					durationInFrames: 1,
				},
				frame: 0,
			})),
		});
	},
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

const DoubleGlass = () => (
	<div
		style={{
			position: 'absolute',
			top: 52,
			width: 48,
			height: 56,
			background: 'black',
		}}
	>
		{/* Only a color filter after the shadow should darken the blue. */}
		{[
			'brightness(.8) drop-shadow(2px 0 0 blue)',
			'drop-shadow(2px 0 0 blue) brightness(.8)',
			'brightness(.8) drop-shadow(2px 0 0 blue) drop-shadow(2px 0 0 lime)',
		].map((filter, index) => (
			<div
				key={filter}
				style={{
					position: 'absolute',
					left: index * 14,
					top: 0,
					width: 12,
					height: 2,
					filter,
					backdropFilter: 'invert(1)',
					backgroundImage: 'linear-gradient(90deg,red 25%,transparent 25%)',
				}}
			/>
		))}
		{[
			{
				left: 42,
				top: 0,
				width: 6,
				height: 2,
				backgroundColor: 'red',
				filter: 'opacity(0.5)',
			},
			{left: 4, top: 4, transform: 'none'},
			{
				left: 28,
				top: 4,
				transform: 'scale(1.25)',
				backdropFilter: 'blur(2px) invert(1)',
			},
			...['none', 'rotate(90deg)', 'rotateY(60deg)'].map((transform, i) => ({
				left: 8 + i * 12,
				top: 22,
				width: 6,
				height: 6,
				transform,
				filter: 'opacity(0.6666667)',
				backgroundImage: 'linear-gradient(90deg,red 50%,transparent 50%)',
				backdropFilter: i === 0 ? 'invert(1)' : 'blur(1px) invert(1)',
			})),
			// A larger blur downsamples the inverted backdrop before applying opacity.
			{
				left: 40,
				top: 22,
				width: 6,
				height: 6,
				backdropFilter: 'invert(1) blur(4px)',
				filter: 'opacity(0.6666667)',
			},
			{left: 4, top: 30, transform: 'rotate(90deg)', opacity: 2 / 3},
			{left: 28, top: 30, transform: 'rotateY(60deg)'},
			{
				left: 4,
				top: 48,
				width: 40,
				height: 6,
				maskImage: 'linear-gradient(90deg,black 50%,transparent 50%)',
			},
		].map((style) => (
			<div
				key={style.left + '-' + style.top}
				style={{
					position: 'absolute',
					width: 16,
					height: 16,
					backdropFilter: 'invert(1)',
					filter: 'brightness(.8)',
					...style,
				}}
			/>
		))}
		{/* The red foreground casts a blue shadow. The inverted backdrop must not cast one. */}
		{['none', 'rotate(90deg)', 'perspective(64px) translateZ(-64px)'].map(
			(transform, index) => (
				<div
					key={transform}
					style={{
						position: 'absolute',
						left: 21,
						top: 30 + index * 6,
						width: 4,
						height: 4,
						transform,
						backdropFilter: index === 0 ? 'blur(1px) invert(1)' : 'invert(1)',
						filter: 'drop-shadow(1px 0 0 blue)',
						backgroundImage: 'linear-gradient(90deg,red 50%,transparent 50%)',
					}}
				/>
			),
		)}
		{/* With no foreground the tilted backdrop must stay visible without a shadow. */}
		<div
			style={{
				position: 'absolute',
				left: 0,
				top: 32,
				width: 4,
				height: 12,
				transform: 'rotateY(60deg)',
				backdropFilter: 'invert(1)',
				filter: 'drop-shadow(2px 0 0 blue)',
			}}
		/>
		{/* Blur a sharp edge and a previously blurred edge on the last row. */}
		{['invert(1)', 'blur(1px) invert(1)'].map((effect, index) => (
			<div
				key={effect}
				style={{
					position: 'absolute',
					left: index * 24,
					top: 56,
					width: 24,
					height: 4,
					background: 'linear-gradient(90deg,black 50%,white 50%)',
				}}
			>
				<div
					style={{
						position: 'absolute',
						inset: 0,
						backdropFilter: effect,
						filter: 'blur(1px)',
					}}
				/>
			</div>
		))}
	</div>
);

test.runIf(server.browser === 'chromium')(
	'clips nested blur and aligns fractional backdrop edges at double resolution',
	async () => {
		await expectNativePixels({
			composition: {
				...nestedBackdrop,
				width: nestedBackdrop.width + 48,
				component: () => (
					<>
						<nestedBackdrop.component />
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
							<DoubleGlass />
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

// Both panels extend past the canvas edges. The lower one has only
// 10px visible, less than its radius. Neither should gain new corners.
test.runIf(server.browser === 'chromium')(
	'keeps the original color backdrop corners and translated edges',
	async () => {
		await expectNativePixels({
			composition: {
				id: 'cropped-color-backdrop',
				width: 88,
				height: 116,
				fps: 30,
				durationInFrames: 1,
				component: () => (
					<div style={{position: 'absolute', inset: 0, background: 'black'}}>
						<div
							style={{
								position: 'absolute',
								left: 2,
								top: 41,
								width: 10,
								height: 6,
								opacity: 2 / 3,
								transform: 'rotateY(60deg) scale(2)',
								backdropFilter: 'invert(1)',
								filter: 'brightness(.8)',
							}}
						/>
						{/* The individual translate rebases the texture. Complete the
						    pixel with translateX so both projected edges land on integers. */}
						{[4, 6].map((zoom, i) => (
							<div
								key={zoom}
								style={{
									position: 'absolute',
									left: 23 + 30 * i,
									top: 43,
									width: 8,
									height: 2,
									translate: '0.75px',
									opacity: 2 / 3,
									transform:
										'translateX(.25px) rotateY(60deg) scale(' + zoom + ')',
									backdropFilter: 'invert(1)',
									filter: 'brightness(.8)',
								}}
							/>
						))}
						<div
							style={{
								position: 'absolute',
								left: 38,
								top: 41,
								width: 6,
								height: 6,
								transform: 'rotate(90deg)',
								backdropFilter: 'invert(1)',
								filter: 'contrast(2)',
							}}
						/>
						{/* Opaque projected panels also sample behind their foreground. */}
						{['brightness(.8)', 'grayscale(1)'].map((filter, index) => (
							<div
								key={filter}
								style={{
									position: 'absolute',
									left: 74,
									top: 38 + index * 7,
									width: 16,
									height: 6,
									transform: 'rotateY(60deg)',
									filter,
									backdropFilter: 'invert(1)',
								}}
							>
								<div style={{width: 8, height: 6, backgroundColor: 'red'}} />
							</div>
						))}
						{[
							'circle(40%)',
							'ellipse(40% 30%)',
							'polygon(0 0,100% 0,100% 50%,50% 50%,50% 100%,0 100%)',
							'path("M2 2 H18 V10 H10 V18 H2 Z")',
						].map((clipPath, index) => (
							<div
								key={clipPath}
								style={{
									position: 'absolute',
									left: 1 + index * 22,
									top: 55,
									width: 20,
									height: 20,
									clipPath,
									opacity: 2 / 3,
									backdropFilter: 'invert(1)',
									filter: 'grayscale(1)',
								}}
							/>
						))}
						{/* The scaled samples cross both sides of the canvas. */}
						{['invert(1)', 'invert(1) blur(2px)'].map((effect, index) => (
							<div
								key={effect}
								style={{
									position: 'absolute',
									left: 4,
									top: 79 + index * 14,
									width: 80,
									height: 8,
									transform: 'scale(1.5)',
									backdropFilter: effect,
									borderRadius: 4,
								}}
							/>
						))}
						{[4, 106].map((top) => (
							<div
								key={top}
								style={{
									position: 'absolute',
									left: -16,
									top,
									width: 120,
									height: 32,
									opacity: top === 4 ? 1 : 2 / 3,
									borderRadius: 12,
									backdropFilter: 'invert(1)',
									filter: 'brightness(0.5)',
								}}
							/>
						))}
						<div
							style={{
								position: 'absolute',
								left: 14,
								top: 38,
								width: 60,
								height: 12,
								transform: 'translate(.75px,.75px)',
								backdropFilter: 'invert(1)',
								filter: 'brightness(0.5)',
							}}
						/>
					</div>
				),
			},
			frame: 0,
			scale: 1,
		});
	},
);

test.runIf(server.browser === 'chromium')(
	'samples the parent before filtering straight and rotated glass panels',
	async () => {
		await expectNativePixels({
			columns: 4,
			cases: [
				HiddenBlur,
				ClipBlur,
				RotatedFilteredBlur,
				FilteredBlur,
				ContrastedBlur,
				// Software Chrome rounds translucent samples differently.
				...(hasHardImageEdges() ? [] : [FadedFilteredBlur]),
				IdentityFilteredBlur,
				DropShadowBlur,
				RoundedBrightGlass,
				FadedBrightGlass,
				InvertedGlass,
				ColorFirstGlass,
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
		});
	},
);

test
	.runIf(server.browser === 'chromium')
	.each(['brightness(0.5)', 'opacity(1)'])(
	'leaves pixels outside clipped and fragmented glass panels intact for %s',
	async (filter) => {
		const {blob} = await renderStillOnWeb({
			composition: {
				id: 'fragmented-panel',
				width: 160,
				height: 80,
				durationInFrames: 1,
				fps: 30,
				component: () => (
					<div style={{width: 160, height: 80, background: 'white'}}>
						<div
							style={{
								position: 'absolute',
								left: 100,
								top: 0,
								width: 60,
								height: 60,
								clip: 'rect(0px, 30px, 60px, 0px)',
								backdropFilter: 'blur(4px)',
								filter,
							}}
						/>
						<div
							style={{
								position: 'absolute',
								left: 100,
								top: 60,
								width: 60,
								height: 20,
								clip: 'rect(0px, 30px, 20px, 0px)',
								backdropFilter: 'invert(1)',
								filter: 'opacity(1)',
							}}
						/>
						<div
							style={{
								width: 100,
								height: 80,
								columns: 2,
								columnGap: 20,
								columnFill: 'auto',
								background: 'white',
							}}
						>
							<div
								style={{
									height: 120,
									backdropFilter:
										filter === 'opacity(1)' ? 'invert(1)' : 'blur(6px)',
									filter,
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
			const ctx = new OffscreenCanvas(160, 80).getContext('2d')!;
			ctx.drawImage(image, 0, 0);
			for (const [x, y, w, h] of [
				[130, 0, 30, 80],
				[40, 0, 20, 80],
				[60, 40, 40, 40],
			]) {
				const {data} = ctx.getImageData(x, y, w, h);
				expect(data.every((channel) => channel === 255)).toBe(true);
			}
		} finally {
			image.close();
		}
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
