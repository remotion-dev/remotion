import React from 'react';
import {AbsoluteFill} from 'remotion';
import {expect, test, vi} from 'vitest';
import {page} from 'vitest/browser';
import {hasHardImageEdges} from '../drawing/has-hard-image-edges';
import {makeProjectedFill} from '../drawing/projected-fill';
import {renderStillOnWeb} from '../render-still-on-web';
import '../symbol-dispose';
import {expectExactPixels, makeNativeGrid} from './expect-native-pixels';
import {
	box,
	preserve3d,
	clippedWalls,
	diagonalCrossings,
	fadingCrossings,
	perspectiveCrossings,
	flatFaceCrossings,
	flatOrthographicCrossings,
	filteredFractionalCrossings,
	fractionalCrossings,
	orthographicFaces,
	parallelFloors,
} from './fixtures/preserve-3d';
import {captureNativeReference, compareNativePixels} from './native-reference';
import {testCompositionsWithThreshold} from './utils';

const ringColors = [
	'#dd2222',
	'#22dd44',
	'#2244dd',
	'#dddd22',
	'#dd22dd',
	'#22dddd',
	'#dd8822',
	'#8822dd',
];

const makeCarouselRing = (id: string, turnDegrees: number) => ({
	id,
	width: 640,
	height: 480,
	fps: 30,
	durationInFrames: 1,
	component: () => (
		<AbsoluteFill style={{backgroundColor: '#101820'}}>
			<div
				style={{
					position: 'absolute',
					left: 320,
					top: 250,
					width: 0,
					height: 0,
					transformStyle: 'preserve-3d',
					transform: 'perspective(700px) translateZ(-120px) rotateX(-17deg)',
				}}
			>
				<div
					style={{
						position: 'absolute',
						left: 0,
						top: 0,
						width: 0,
						height: 0,
						transformStyle: 'preserve-3d',
						transform: `rotateY(${turnDegrees}deg)`,
					}}
				>
					{ringColors.map((backgroundColor, i) => (
						<div
							key={backgroundColor}
							style={{
								position: 'absolute',
								left: -80,
								top: -55,
								width: 160,
								height: 110,
								backgroundColor,
								transform: `rotateY(${i * 45}deg) translateZ(200px)`,
							}}
						/>
					))}
				</div>
			</div>
		</AbsoluteFill>
	),
});

// A lone ceiling touches at most the outermost pixel. Keep the projection
// and the tested viewport edge in place, with a margin for stray paint.
const stripSize = 32;
// The visible part of each 960px edge is centered and spans less than 350px.
const stripLength = 384;

const makeTunnel = (
	id: string,
	[width, height]: [number, number],
	perspective: number,
	{
		depth,
		ceilingEdge,
	}: {depth: number; ceilingEdge: 'top' | 'bottom' | 'left' | 'right' | null},
) => ({
	id,
	width:
		ceilingEdge === 'left' || ceilingEdge === 'right'
			? stripSize
			: ceilingEdge
				? stripLength
				: width,
	height:
		ceilingEdge === 'top' || ceilingEdge === 'bottom'
			? stripSize
			: ceilingEdge
				? stripLength
				: height,
	fps: 30,
	durationInFrames: 1,
	component: () => (
		<AbsoluteFill
			style={{
				backgroundColor: '#101820',
				perspective,
				width,
				height,
				left:
					ceilingEdge === 'right'
						? stripSize - width
						: ceilingEdge === 'top' || ceilingEdge === 'bottom'
							? (stripLength - width) / 2
							: 0,
				top:
					ceilingEdge === 'bottom'
						? stripSize - height
						: ceilingEdge === 'left' || ceilingEdge === 'right'
							? (stripLength - height) / 2
							: 0,
			}}
		>
			<div
				style={{
					position: 'absolute',
					left: width / 2,
					top: height / 2,
					width: 0,
					height: 0,
					transformStyle: 'preserve-3d',
					transform: ceilingEdge
						? {
								top: 'none',
								bottom: 'rotate(180deg)',
								left: 'rotate(-90deg)',
								right: 'rotate(90deg)',
							}[ceilingEdge]
						: undefined,
				}}
			>
				{[0, 1, 2].flatMap((i) =>
					(
						[
							['rotateY(90deg)', '#dd2222'],
							['rotateY(-90deg)', '#22dd44'],
							['rotateX(-90deg)', '#2244dd'],
							['rotateX(90deg)', '#dddd22'],
						] as const
					)
						.filter(
							([r]) => !ceilingEdge || (i === 0 && r === 'rotateX(-90deg)'),
						)
						.map(([r, backgroundColor]) => (
							<div
								key={`${i}-${r}`}
								style={{
									position: 'absolute',
									left: -200,
									top: -200,
									width: 400,
									height: 180,
									backgroundColor,
									transform: new DOMMatrix(
										`translate3d(0px,0px,${-i * 200 + depth}px) ${r} translateZ(-200px)`,
									).toString(),
								}}
							/>
						)),
				)}
			</div>
		</AbsoluteFill>
	),
});

const matrix3dTunnel = makeTunnel('matrix3d-tunnel', [640, 480], 500, {
	depth: 60,
	ceilingEdge: null,
});
// A fully visible strip keeps analytical edge coverage even when both
// edges fall in the same pixel. Compare a flat and a tilted face.
const onScreenStrips = [0, 12].map((angle) => ({
	id: `matrix3d-visible-strip-${angle}`,
	width: 320,
	height: 240,
	fps: 30,
	durationInFrames: 1,
	component: () => (
		<AbsoluteFill style={{backgroundColor: '#101820', perspective: 400}}>
			<AbsoluteFill style={{transformStyle: 'preserve-3d'}}>
				<div
					style={{
						position: 'absolute',
						left: 120,
						top: 60,
						width: 1,
						height: 120,
						backgroundColor: '#dd2222',
						transform: `translateZ(-20px) rotateY(${angle}deg) scaleX(0.2)`,
					}}
				/>
			</AbsoluteFill>
		</AbsoluteFill>
	),
}));
// Both ceilings cover the same samples in the top row. Resolving each
// ceiling separately leaks the blue one through the foreground green one.
const overlappingCeilings = {
	id: 'matrix3d-overlapping-ceilings',
	width: 960,
	// Keep the perspective origin and the zero-size faces near the center.
	// The last rows below them contain only the background.
	height: 352,
	fps: 30,
	durationInFrames: 1,
	component: () => (
		<AbsoluteFill
			style={{backgroundColor: '#101820', perspective: 400, height: 540}}
		>
			<div
				style={{
					position: 'absolute',
					left: 480,
					top: 270,
					width: 0,
					height: 0,
					transformStyle: 'preserve-3d',
				}}
			>
				<div
					style={{
						position: 'absolute',
						backgroundColor: 'red',
						left: 0.5,
						top: -50,
						width: 0,
						height: 100,
						transform: 'translateZ(10px)',
					}}
				/>
				<div
					style={{
						position: 'absolute',
						backgroundColor: 'red',
						left: -50,
						top: 0.5,
						width: 100,
						height: 0,
						transform: 'translateZ(10px)',
					}}
				/>
				{['#2244dd', '#00ff00'].map((backgroundColor, i) => (
					<div
						key={backgroundColor}
						style={{
							position: 'absolute',
							left: -200 + i * 65,
							top: -200,
							width: 400,
							height: 180,
							backgroundColor,
							transform: new DOMMatrix(
								'translateZ(30.4px) rotateX(-90deg) translateZ(-200px)',
							).toString(),
						}}
					/>
				))}
			</div>
		</AbsoluteFill>
	),
};

const planeGrid = (
	id: string,
	columns: number | null,
	fixtures: (typeof tiltedCard)[],
) => ({
	...makeNativeGrid(
		{
			columns: columns ?? fixtures.length,
			cases: fixtures.map((composition) => ({composition, frame: 0})),
		},
		'white',
	),
	id,
});

const clippedTunnels = [
	// A ceiling clipped to one layer pixel changes how neighboring walls
	// are sampled. Also cover the depths on either side of that transition.
	...[30.4, 30.6].map((depth) =>
		makeTunnel(`matrix3d-shared-coverage-${depth}`, [960, 540], 400, {
			depth,
			ceilingEdge: null,
		}),
	),
	// The narrow tunnel has no projected surfaces below row 399.
	{
		...makeTunnel('matrix3d-shared-coverage-narrow', [480, 540], 400, {
			depth: 30,
			ceilingEdge: null,
		}),
		height: 416,
	},

	// Keep each tested edge on the outside of the screenshot.
	planeGrid('matrix3d-horizontal-strips', 1, [
		makeTunnel('matrix3d-strip-top', [960, 540], 400, {
			depth: 30,
			ceilingEdge: 'top',
		}),
		makeTunnel('matrix3d-strip-bottom', [960, 540], 400, {
			depth: 30.2,
			ceilingEdge: 'bottom',
		}),
	]),
	planeGrid('matrix3d-vertical-strips', null, [
		makeTunnel('matrix3d-strip-left', [540, 960], 400, {
			depth: 30,
			ceilingEdge: 'left',
		}),
		makeTunnel('matrix3d-strip-right', [540, 960], 400, {
			depth: 30.6,
			ceilingEdge: 'right',
		}),
	]),
	makeTunnel('matrix3d-integer-edge', [640, 480], 600, {
		depth: 30,
		ceilingEdge: null,
	}),
	makeTunnel('matrix3d-near-wall', [480, 360], 400, {
		depth: 90,
		ceilingEdge: null,
	}),
];

const perspectiveParentVsTransform = {
	id: 'perspective-parent-vs-transform',
	width: 640,
	height: 480,
	fps: 30,
	durationInFrames: 1,
	component: () => (
		<AbsoluteFill style={{backgroundColor: '#101820'}}>
			<div
				style={{
					position: 'absolute',
					left: 0,
					top: 0,
					width: 320,
					height: 480,
					perspective: 500,
				}}
			>
				<div
					style={{
						position: 'absolute',
						left: 80,
						top: 140,
						width: 160,
						height: 200,
						backgroundColor: '#dd2222',
						transform: 'rotateY(85deg) translateZ(100px)',
					}}
				/>
			</div>
			<div
				style={{
					position: 'absolute',
					left: 320,
					top: 0,
					width: 320,
					height: 480,
				}}
			>
				<div
					style={{
						position: 'absolute',
						left: 80,
						top: 140,
						width: 160,
						height: 200,
						backgroundColor: '#22dd44',
						transform: 'perspective(500px) rotateY(85deg) translateZ(100px)',
					}}
				/>
			</div>
		</AbsoluteFill>
	),
};

const makeTiltedCard = (
	transform: string,
	layout: React.CSSProperties | null,
) => ({
	id: 'tilted-card',
	width: 480,
	height: 360,
	fps: 30,
	durationInFrames: 1,
	component: () => (
		<AbsoluteFill style={{backgroundColor: '#101820', perspective: 500}}>
			<div
				style={{
					position: 'absolute',
					left: 140,
					top: 120,
					width: 200,
					height: 120,
					backgroundColor: '#dd2222',
					transform,
					...layout,
				}}
			/>
		</AbsoluteFill>
	),
});

const tiltedCard = makeTiltedCard('rotateX(45deg)', null);
const compoundTilt = {
	...makeTiltedCard('rotateX(60deg) rotateY(45deg)', null),
	id: 'compound-tilt',
};

// Round the layer bounds without rounding the authored translation
// or moving the pivot to the center of the rounded box.
const fractionalTilt = {
	...makeTiltedCard(
		'translate(0.375px, 0.625px) rotateX(30deg) rotateY(45deg)',
		{
			left: 140.5,
			top: 120.125,
			width: 200.125,
			height: 120.5,
		},
	),
	id: 'fractional-tilt',
};

const motionPathCard = {
	...makeTiltedCard('rotateX(30deg) rotateY(45deg)', {
		offsetPath: 'path("M 240 180 H 340")',
		offsetRotate: '0deg',
		offsetDistance: '0.375px',
	}),
	id: 'motion-path-card',
};

const curvedPath = {
	offsetPath: 'path("M 240 180 Q 280 270 360 200")',
	offsetDistance: '32px',
};

const rotatedPathCards = (['auto', 'reverse', '45deg'] as const).map(
	(offsetRotate) => ({
		...makeTiltedCard('rotateX(30deg) rotateY(45deg)', {
			...curvedPath,
			offsetRotate,
		}),
		id: 'path-rotation-' + offsetRotate,
	}),
);

const movingParent = {
	...tiltedCard,
	id: 'moving-parent',
	component: () => (
		<AbsoluteFill style={{backgroundColor: '#101820', perspective: 500}}>
			<div
				style={{
					position: 'absolute',
					width: 200,
					height: 120,
					transformStyle: 'preserve-3d',
					...curvedPath,
					offsetAnchor: '25% 75%',
					offsetRotate: 'auto',
				}}
			>
				<div
					style={{
						position: 'absolute',
						inset: 0,
						backgroundColor: '#dd2222',
						transform: 'rotateX(30deg) rotateY(45deg)',
					}}
				/>
			</div>
		</AbsoluteFill>
	),
};

const centeredCards = [true, false].map((individual) => ({
	...makeTiltedCard(
		(individual ? '' : 'translate(-50%, -50%) ') +
			'rotateX(30deg) rotateY(45deg)',
		{
			left: '50%',
			top: '50%',
			width: 200.125,
			height: 120.125,
			translate: individual ? '-50% -50%' : undefined,
		},
	),
	id: individual ? 'individual-translate' : 'percentage-translate',
}));

// A transparent group has no surface at z=0. Splitting the card there
// composites its antialiased edges twice at the crossing.
const nestedTilt = {
	...compoundTilt,
	id: 'nested-tilt',
	component: () => (
		<AbsoluteFill style={{backgroundColor: '#101820', perspective: 500}}>
			<AbsoluteFill style={{transformStyle: 'preserve-3d'}}>
				<div
					style={{
						position: 'absolute',
						left: 140,
						top: 120,
						width: 200,
						height: 120,
						backgroundColor: '#dd2222',
						transform: 'rotateX(30deg) rotateY(45deg)',
					}}
				/>
			</AbsoluteFill>
		</AbsoluteFill>
	),
};

// The right edge is offscreen. The grouped card has a cropped render
// pass, while the same transform painted directly keeps the full quad.
const clippedCards = ['group', 'direct', 'contents'].map((parent) => ({
	...compoundTilt,
	id: 'clipped-' + parent,
	width: 320,
	height: 240,
	component: () => {
		const layer = (
			<div
				style={{
					position: 'absolute',
					left: 230,
					top: 40,
					width: 240,
					height: 140,
					backgroundColor: '#dd2222',
					transform: 'rotateY(-45deg) rotateX(25deg)',
				}}
			/>
		);
		return (
			<AbsoluteFill style={{backgroundColor: '#101820', perspective: 500}}>
				{parent !== 'direct' ? (
					<AbsoluteFill style={{transformStyle: 'preserve-3d'}}>
						{parent === 'contents' ? (
							<div style={{display: 'contents'}}>
								<div style={{display: 'contents'}}>{layer}</div>
							</div>
						) : (
							layer
						)}
					</AbsoluteFill>
				) : (
					layer
				)}
			</AbsoluteFill>
		);
	},
}));

const translatedPerspective = {
	...compoundTilt,
	id: 'translated-perspective',
	component: () => (
		<AbsoluteFill style={{backgroundColor: '#101820'}}>
			<AbsoluteFill style={{perspective: 500, translate: '0.375px 0.625px'}}>
				<div
					style={{
						position: 'absolute',
						left: '50%',
						top: '50%',
						width: 200,
						height: 120,
						boxSizing: 'content-box',
						padding: '10px 35px 15px 5px',
						transformBox: 'content-box',
						backgroundColor: '#dd2222',
						transform: 'translate(-50%, -50%) rotateX(30deg) rotateY(45deg)',
					}}
				/>
			</AbsoluteFill>
		</AbsoluteFill>
	),
};

const steepPlaneAtOrigin = {
	id: 'steep-plane-at-origin',
	// With both origins at (0, 0), the projected face ends at x=200, y=300.
	width: 256,
	height: 352,
	fps: 30,
	durationInFrames: 1,
	component: () => (
		<AbsoluteFill
			style={{
				backgroundColor: '#101820',
				perspective: 500,
				perspectiveOrigin: '0px 0px',
			}}
		>
			<div
				style={{
					position: 'absolute',
					left: 0,
					top: 100,
					width: 300,
					height: 200,
					backgroundColor: '#dd2222',
					transformOrigin: '0px 0px',
					transform: 'translate3d(200px, 0px, 0px) rotateY(90deg)',
				}}
			/>
		</AbsoluteFill>
	),
};

// Keep the original containing block and perspective origin.
// Crop only empty background around the projected card. The path card
// still reaches the original bottom edge.
const cropCard = (
	card: typeof tiltedCard,
	{x, y, width, height}: {x: number; y: number; width: number; height: number},
) => {
	return {
		...card,
		width,
		height,
		component: () => (
			<AbsoluteFill
				style={{left: -x, top: -y, width: card.width, height: card.height}}
			>
				<card.component />
			</AbsoluteFill>
		),
	};
};

// Preserve the right viewport edge. Software Chromium changes one edge pixel when moved.
const clipped = hasHardImageEdges()
	? clippedCards
	: clippedCards.map((card) =>
			cropCard(card, {x: 80, y: 32, width: 240, height: 160}),
		);
const groups = [
	planeGrid('nested-and-moving', null, [
		cropCard(nestedTilt, {x: 144, y: 64, width: 192, height: 240}),
		cropCard(movingParent, {x: 208, y: 100, width: 192, height: 240}),
	]),
	// A grid changes ten edge pixels on the grouped card. Keep it separate.
	clipped[0],
	planeGrid('clipped-cards', 1, clipped.slice(1)),
];
const acceleratedGroups = [
	filteredFractionalCrossings,
	// Both axes regressed at 29.969. Keep one control across the snap threshold.
	// Preserve both viewport edges along the projection axis.
	planeGrid(
		'horizontal-walls',
		1,
		clippedWalls
			.filter(
				({id}) =>
					id === 'projected-wall-horizontal-29968' ||
					id === 'projected-wall-horizontal-29969',
			)
			.map((wall) => cropCard(wall, {x: 0, y: 0, width: 640, height: 288})),
	),
	...clippedWalls
		.filter(({id}) => id === 'projected-wall-vertical-29969')
		.map((wall) => cropCard(wall, {x: 110, y: 0, width: 320, height: 640})),
	// Only the top row is painted. Keep the original perspective origin inside the crop wrapper.
	cropCard(overlappingCeilings, {x: 288, y: 0, width: 448, height: 64}),
	...clippedTunnels,
	planeGrid(
		'matrix3d-visible-strips',
		null,
		onScreenStrips.map((strip) =>
			cropCard(strip, {x: 112, y: 48, width: 32, height: 144}),
		),
	),
];
const cards = [
	planeGrid(
		'tilt-and-translation',
		null,
		[compoundTilt, fractionalTilt, ...centeredCards, translatedPerspective].map(
			(card) => cropCard(card, {x: 128, y: 76, width: 208, height: 224}),
		),
	),
	cropCard(motionPathCard, {x: 288, y: 184, width: 192, height: 176}),
	// Keep the original bottom and right edges. The offset affects Chromium antialiasing.
	planeGrid(
		'rotated-path-cards',
		null,
		rotatedPathCards.map((card) =>
			cropCard(card, {x: 224, y: 160, width: 256, height: 200}),
		),
	),
];
const ringsAndTunnel = [
	...[
		makeCarouselRing('carousel-ring-transform-perspective', 0),
		makeCarouselRing('carousel-ring-mid-turn', -22.5),
	].map((ring) => cropCard(ring, {x: 96, y: 0, width: 448, height: 416})),
	matrix3dTunnel,
];

// Pack the three original viewports side by side without widening
// their crops or moving the perspective origins within each card.
const cardCrops = [
	cropCard(perspectiveParentVsTransform, {
		x: 224,
		y: 96,
		width: 400,
		height: 288,
	}),
	cropCard(steepPlaneAtOrigin, {x: 96, y: 32, width: 128, height: 288}),
	cropCard(tiltedCard, {x: 112, y: 76, width: 256, height: 224}),
];
const compactCards = {
	...tiltedCard,
	id: 'projection-cards',
	width: cardCrops.reduce((width, card) => width + card.width, 0),
	height: Math.max(...cardCrops.map((card) => card.height)),
	component: () => (
		<AbsoluteFill style={{flexDirection: 'row', backgroundColor: 'white'}}>
			{cardCrops.map((card) => (
				<div
					key={card.id}
					style={{
						position: 'relative',
						overflow: 'hidden',
						width: card.width,
						height: card.height,
					}}
				>
					<card.component />
				</div>
			))}
		</AbsoluteFill>
	),
};

for (const composition of [
	...ringsAndTunnel,
	...groups,
	...acceleratedGroups,
	compactCards,
	...cards,
]) {
	test(
		`renders ${composition.id} like native paint`,
		{timeout: 60_000},
		async (t) => {
			if (t.task.file.projectName !== 'chromium') {
				t.skip();
				return;
			}

			const software = hasHardImageEdges();
			const softwareGroups =
				software &&
				Number(/(?:Chrome|Chromium)\/(\d+)/.exec(navigator.userAgent)?.[1]) >=
					161;
			const accelerated =
				!software && Boolean(await navigator.gpu?.requestAdapter());
			if (
				(!accelerated &&
					!softwareGroups &&
					groups.some((item) => item === composition)) ||
				(!accelerated &&
					acceleratedGroups.some((item) => item === composition)) ||
				(!accelerated &&
					!software &&
					cards.some((item) => item === composition))
			) {
				t.skip();
				return;
			}

			if (accelerated)
				await page.viewport(1280, Math.max(960, composition.height));
			const reference = await captureNativeReference(composition, 0, {
				omitBackground: false,
			});
			// A crop that misses the one painted row would compare two empty
			// backgrounds successfully. Check that the green ceiling is still visible.
			if (composition.id === overlappingCeilings.id) {
				const pixel = await createImageBitmap(
					reference,
					composition.width / 2,
					0,
					1,
					1,
				);
				const ctx = new OffscreenCanvas(1, 1).getContext('2d')!;
				ctx.drawImage(pixel, 0, 0);
				pixel.close();
				const [, green, blue] = ctx.getImageData(0, 0, 1, 1).data;
				expect(green).toBeGreaterThan(blue);
			}

			const actual = await (
				await renderStillOnWeb({
					composition,
					frame: 0,
					licenseKey: 'free-license',
					inputProps: {},
					allowHtmlInCanvas: false,
				})
			).blob({format: 'png'});

			if (
				!accelerated &&
				!softwareGroups &&
				ringsAndTunnel.some((item) => item === composition)
			) {
				const diff = await compareNativePixels(reference, actual);
				const ratio =
					diff.mismatchedPixels / (composition.width * composition.height);
				expect(ratio, `${composition.id}: ratio=${ratio}`).toBeLessThan(0.02);
				return;
			}

			await expectExactPixels(composition, reference, actual);
		},
	);
}

test('keeps filters on projected fills and their parents', async (t) => {
	if (t.task.file.projectName !== 'chromium') {
		t.skip();
		return;
	}

	const composition = {
		...tiltedCard,
		id: 'filtered-tilted-card',
		component: () => (
			<AbsoluteFill style={{backgroundColor: '#101820'}}>
				{['opacity(0)', 'brightness(0)', 'none'].map((filter, i) => (
					<div
						key={filter}
						style={{
							position: 'absolute',
							left: 160 * i,
							width: 160,
							height: 360,
							filter: i === 2 ? 'blur(8px)' : 'none',
						}}
					>
						<div
							style={{
								position: 'absolute',
								left: 20,
								top: 80,
								width: 120,
								height: 200,
								backgroundColor: '#dd2222',
								transform: 'perspective(500px) rotateY(30deg)',
								filter,
							}}
						/>
					</div>
				))}
			</AbsoluteFill>
		),
	};
	const actual = await renderStillOnWeb({
		composition,
		frame: 0,
		licenseKey: 'free-license',
		inputProps: {},
		allowHtmlInCanvas: false,
	});
	const context = (await actual.canvas()).getContext('2d')!;
	for (const [i, color] of [
		[16, 24, 32, 255],
		[0, 0, 0, 255],
		[221, 34, 34, 255],
	].entries()) {
		const {data} = context.getImageData(80 + 160 * i, 178, 1, 4);
		expect
			.soft(Array.from(data), 'column ' + i)
			.toEqual(Array(4).fill(color).flat());
	}
});

test('renders parallel floors in both paint orders and at overlapping depths', async (t) => {
	if (
		t.task.file.projectName !== 'chromium' ||
		hasHardImageEdges() ||
		!(await navigator.gpu?.requestAdapter())
	) {
		t.skip();
		return;
	}

	// Keep a separate perspective viewport for each pair of planes.
	const floors = parallelFloors.filter(({id}) =>
		[
			'parallel-floors-near-first',
			'parallel-floors-far-first',
			'parallel-floors-shared-paint',
			'parallel-floors-overlap',
		].includes(id),
	);
	await testCompositionsWithThreshold({
		cases: floors.map((composition) => ({composition, frame: 0})),
		columns: 2,
		testId: 'parallel-floors',
		// Multisampled edges can differ by a single channel value.
		threshold: 0,
		scale: null,
	});
});

for (const composition of [
	planeGrid('crossings', 2, [
		fractionalCrossings,
		flatOrthographicCrossings,
		flatFaceCrossings,
		perspectiveCrossings,
	]),
	orthographicFaces,
	diagonalCrossings,
	fadingCrossings,
]) {
	test(`renders ${composition.id} with and without a WebGPU adapter`, async (t) => {
		if (t.task.file.projectName !== 'chromium' || hasHardImageEdges()) {
			t.skip();
			return;
		}

		await page.viewport(1280, 960);
		const reference = await captureNativeReference(composition, 0, {
			omitBackground: false,
		});
		const check = async () => {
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
		};

		if (await navigator.gpu?.requestAdapter()) {
			await check();
			if (composition === orthographicFaces) {
				const request = vi
					.spyOn(GPUAdapter.prototype, 'requestDevice')
					.mockRejectedValue(new Error('Device unavailable'));
				try {
					await check();
					expect(request).toHaveBeenCalled();
				} finally {
					request.mockRestore();
				}
			}
		}

		const adapter = navigator.gpu
			? vi.spyOn(navigator.gpu, 'requestAdapter').mockResolvedValue(null)
			: null;
		try {
			await check();
			if (adapter) expect(adapter).toHaveBeenCalled();
			if (adapter && composition === orthographicFaces) {
				adapter.mockRejectedValue(new Error('Adapter unavailable'));
				await check();
			}
		} finally {
			adapter?.mockRestore();
		}
	});
}

const projectedPanel = {
	matrix: new DOMMatrix().translate(4, 4),
	dimensions: new DOMRect(0, 0, 12, 12),
	sampleThinStrip: false,
	color: 'rgb(255, 0, 0)',
	opacity: 1,
};

test.for(['missing', 'throw', 'abort'] as const)(
	'releases the device when the projected WebGPU context fails (%s)',
	async (mode, t) => {
		if (
			t.task.file.projectName !== 'chromium' ||
			!(await navigator.gpu?.requestAdapter())
		)
			return t.skip();
		const ctx = new OffscreenCanvas(24, 24).getContext('2d')!;
		const controller = new AbortController();
		const renderer = makeProjectedFill(controller.signal);
		const destroy = vi.spyOn(GPUDevice.prototype, 'destroy');
		const contexts = vi.spyOn(OffscreenCanvas.prototype, 'getContext');
		try {
			if (mode === 'abort')
				contexts.mockImplementationOnce(() => {
					controller.abort();
					return null;
				});
			else if (mode === 'missing') contexts.mockReturnValueOnce(null);
			else
				contexts.mockImplementationOnce(() => {
					throw new Error('Cannot initialize the canvas');
				});
			const painted = await renderer.draw(ctx, [projectedPanel]);
			expect(contexts.mock.calls[0][0]).toBe('webgpu');
			expect(destroy).toHaveBeenCalledTimes(1);
			if (mode === 'abort') {
				expect(painted).toBe(false);
				expect(contexts).toHaveBeenCalledTimes(1);
				return;
			}

			expect(contexts.mock.calls[1][0]).toBe('webgl2');
			if (!contexts.mock.results[1].value) {
				expect(painted).toBe(false);
				return;
			}

			expect(painted).toBe(true);
			expect([...ctx.getImageData(8, 8, 1, 1).data]).toEqual([255, 0, 0, 255]);
		} finally {
			renderer[Symbol.dispose]();
			contexts.mockRestore();
			destroy.mockRestore();
		}
	},
);
test('keeps projected WebGL backdrops isolated across concurrent exports', async (t) => {
	if (t.task.file.projectName !== 'chromium') return t.skip();
	const adapter = navigator.gpu
		? vi.spyOn(navigator.gpu, 'requestAdapter').mockResolvedValue(null)
		: null;
	const contexts = vi.spyOn(OffscreenCanvas.prototype, 'getContext');
	const first = makeProjectedFill(null);
	const second = makeProjectedFill(null);
	const a = new OffscreenCanvas(24, 24).getContext('2d')!;
	const b = new OffscreenCanvas(73, 37).getContext('2d')!;
	b.fillStyle = 'blue';
	b.fillRect(0, 0, 73, 37);
	const translucent = {...projectedPanel, opacity: 0.5};
	try {
		const painted = await Promise.all([
			first.draw(a, [projectedPanel]),
			second.draw(b, [translucent]),
		]);
		const gl = contexts.mock.calls.flatMap(([type], index) =>
			type === 'webgl2' ? [contexts.mock.results[index].value] : [],
		);
		expect(gl).toHaveLength(2);
		if (gl.every((context) => context === null)) return t.skip();
		expect(gl[0]).not.toBe(gl[1]);
		expect(painted).toEqual([true, true]);
		expect([...a.getImageData(8, 8, 1, 1).data]).toEqual([255, 0, 0, 255]);
		expect([...b.getImageData(8, 8, 1, 1).data]).toEqual([127, 0, 128, 255]);
		first[Symbol.dispose]();
		expect(
			await second.draw(b, [
				{...projectedPanel, matrix: new DOMMatrix().translate(60, 24)},
			]),
		).toBe(true);
		expect([...b.getImageData(8, 8, 1, 1).data]).toEqual([127, 0, 128, 255]);
		expect([...b.getImageData(64, 28, 1, 1).data]).toEqual([255, 0, 0, 255]);
		expect([...b.getImageData(72, 36, 1, 1).data]).toEqual([0, 0, 255, 255]);
	} finally {
		first[Symbol.dispose]();
		second[Symbol.dispose]();
		contexts.mockRestore();
		adapter?.mockRestore();
	}
});
test.for(['abort', 'dispose', 'lost', 'unavailable'] as const)(
	'releases the projected WebGL surface on %s without changing the next frame',
	async (action, t) => {
		if (t.task.file.projectName !== 'chromium') return t.skip();
		const controller = new AbortController();
		const renderer = makeProjectedFill(controller.signal);
		const ctx = new OffscreenCanvas(24, 24).getContext('2d')!;
		const adapter = navigator.gpu
			? vi.spyOn(navigator.gpu, 'requestAdapter').mockResolvedValue(null)
			: null;
		const contexts = vi.spyOn(OffscreenCanvas.prototype, 'getContext');
		try {
			if (action === 'unavailable') contexts.mockReturnValue(null);
			const painted = await renderer.draw(ctx, [projectedPanel]);
			if (action === 'unavailable') {
				expect(painted).toBe(false);
			} else {
				const gl = contexts.mock.results.find(
					(r) =>
						typeof WebGL2RenderingContext !== 'undefined' &&
						r.value instanceof WebGL2RenderingContext,
				)?.value as WebGL2RenderingContext | undefined;
				if (!gl) return t.skip();
				expect(painted).toBe(true);
				expect([...ctx.getImageData(8, 8, 1, 1).data]).toEqual([
					255, 0, 0, 255,
				]);
				if (action === 'lost') {
					const extension = gl.getExtension('WEBGL_lose_context');
					if (!extension) return t.skip();
					extension.loseContext();
				} else {
					if (action === 'abort') controller.abort();
					else renderer[Symbol.dispose]();
					expect(gl.canvas.width).toBe(0);
				}
			}

			ctx.fillStyle = 'lime';
			ctx.fillRect(0, 0, 24, 24);
			expect(await renderer.draw(ctx, [projectedPanel])).toBe(false);
			expect([...ctx.getImageData(8, 8, 1, 1).data]).toEqual([0, 255, 0, 255]);
		} finally {
			contexts.mockRestore();
			adapter?.mockRestore();
			renderer[Symbol.dispose]();
		}
	},
);

test('keeps fractional depth crossings on the snapped plane without WebGPU', async (t) => {
	if (t.task.file.projectName !== 'chromium' || hasHardImageEdges()) {
		t.skip();
		return;
	}

	const adapter = navigator.gpu
		? vi.spyOn(navigator.gpu, 'requestAdapter').mockResolvedValue(null)
		: null;
	try {
		for (const [perspective, transform] of [
			[500, 'rotateY(30deg) rotateX(20deg)'],
			[27, 'rotateY(30deg)'],
			[25.01, 'rotateY(30deg)'],
			[500, 'rotateY(89.9deg)'],
		] as const)
			for (const reverse of [false, true])
				for (const scale of [1, 2, 4]) {
					const draw = async (left: number) => {
						const tilted = box('red', {
							left,
							transform,
							opacity: 0.5,
						});
						const flat = box('blue', {transform: 'translateZ(0)'});
						const composition = {
							id: 'fractional-perspective',
							width: 180,
							height: 180,
							fps: 30,
							durationInFrames: 1,
							component: () => (
								<div
									style={{
										...preserve3d,
										perspective,
										backgroundColor: 'white',
									}}
								>
									<div style={reverse ? flat : tilted} />
									<div style={reverse ? tilted : flat} />
								</div>
							),
						};
						return (
							await renderStillOnWeb({
								composition,
								frame: 0,
								scale,
								licenseKey: 'free-license',
								inputProps: {},
								allowHtmlInCanvas: false,
							})
						).blob({format: 'png'});
					};

					const {mismatchedPixels} = await compareNativePixels(
						await draw(21),
						await draw(20.5),
					);
					expect(mismatchedPixels).toBe(0);
				}

		if (adapter) expect(adapter).toHaveBeenCalled();
	} finally {
		adapter?.mockRestore();
	}
});

test('retries a rejected WebGPU draw before touching the destination', async (t) => {
	if (
		t.task.file.projectName !== 'chromium' ||
		!(await navigator.gpu?.requestAdapter())
	)
		return t.skip();
	const ctx = new OffscreenCanvas(24, 24).getContext('2d')!;
	ctx.fillStyle = 'blue';
	ctx.fillRect(0, 0, 24, 24);
	const renderer = makeProjectedFill(null);
	const pop = GPUDevice.prototype.popErrorScope;
	const scopes = vi
		.spyOn(GPUDevice.prototype, 'popErrorScope')
		.mockImplementationOnce(async function (this: GPUDevice) {
			await pop.call(this);
			return new GPUValidationError('Rejected projected draw');
		});
	const contexts = vi.spyOn(OffscreenCanvas.prototype, 'getContext');
	try {
		const painted = await renderer.draw(ctx, [projectedPanel]);
		expect(scopes).toHaveBeenCalledTimes(2);
		const gl = contexts.mock.calls.findIndex(([type]) => type === 'webgl2');
		expect(gl).toBeGreaterThanOrEqual(0);
		expect(painted).toBe(Boolean(contexts.mock.results[gl].value));
		expect([...ctx.getImageData(0, 0, 1, 1).data]).toEqual([0, 0, 255, 255]);
		expect([...ctx.getImageData(8, 8, 1, 1).data]).toEqual(
			painted ? [255, 0, 0, 255] : [0, 0, 255, 255],
		);
	} finally {
		contexts.mockRestore();
		scopes.mockRestore();
		renderer[Symbol.dispose]();
	}
});
