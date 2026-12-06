import {AbsoluteFill} from 'remotion';
import {expect, test} from 'vitest';
import {renderStillOnWeb} from '../render-still-on-web';
import '../symbol-dispose';
import {captureNativeReference, compareNativePixels} from './native-reference';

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

const carouselRing = {
	id: 'carousel-ring-transform-perspective',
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
						transform: 'rotateY(0deg)',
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
};

const carouselRingMidTurn = {
	id: 'carousel-ring-mid-turn',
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
						transform: 'rotateY(-22.5deg)',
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
};

const matrix3dTunnel = {
	id: 'matrix3d-tunnel',
	width: 640,
	height: 480,
	fps: 30,
	durationInFrames: 1,
	component: () => (
		<AbsoluteFill style={{backgroundColor: '#101820', perspective: 500}}>
			<div
				style={{
					position: 'absolute',
					left: 320,
					top: 240,
					width: 0,
					height: 0,
					transformStyle: 'preserve-3d',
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
					).map(([r, backgroundColor]) => (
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
									`translate3d(0px,0px,${-i * 200 + 60}px) ${r} translateZ(-200px)`,
								).toString(),
							}}
						/>
					)),
				)}
			</div>
		</AbsoluteFill>
	),
};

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

const steepPlaneAtOrigin = {
	id: 'steep-plane-at-origin',
	width: 640,
	height: 480,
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

test(
	'renders steep 3D planes, carousel rings, and matrix3d tunnels like native paint',
	{timeout: 60_000},
	async (t) => {
		if (t.task.file.projectName !== 'chromium') {
			t.skip();
			return;
		}

		for (const composition of [
			carouselRing,
			carouselRingMidTurn,
			matrix3dTunnel,
			perspectiveParentVsTransform,
			steepPlaneAtOrigin,
		]) {
			const reference = await captureNativeReference(composition, 0, {
				omitBackground: false,
			});
			const actual = await (
				await renderStillOnWeb({
					composition,
					frame: 0,
					licenseKey: 'free-license',
					inputProps: {},
					allowHtmlInCanvas: false,
				})
			).blob({format: 'png'});

			const diff = await compareNativePixels(reference, actual);
			const ratio =
				diff.mismatchedPixels / (composition.width * composition.height);
			expect(ratio, `${composition.id}: ratio=${ratio}`).toBeLessThan(0.02);
		}
	},
);
