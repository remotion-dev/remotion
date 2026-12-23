import {expect, test} from 'vitest';
import '../symbol-dispose';
import {hasHardImageEdges} from '../drawing/has-hard-image-edges';
import {projectedGridOffset} from '../drawing/projected-grid-offset';
import type {NativeGrid} from './expect-native-pixels';
import {expectNativePixels} from './expect-native-pixels';
import {projectedGrid} from './fixtures/projected-grid';

test('projects canvas detail before reducing it to CSS pixels', async (t) => {
	if (
		t.task.file.projectName !== 'chromium' ||
		!navigator.gpu ||
		hasHardImageEdges()
	)
		return t.skip();
	const grid: NativeGrid = {
		columns: 2,
		cases: [
			{density: 1},
			{density: 2},
			{density: 4},
			{density: 2, hidden: true},
			{density: 2, background: '#000'},
			{density: 4, background: '#223344'},
			{density: 2, before: true},
			{density: 4, after: true, background: '#223344'},
		].map(({density, hidden, background, before, after}) => ({
			composition: {
				id:
					before || after
						? 'HiddenSibling' + density
						: hidden
							? 'HiddenCanvas'
							: (background ? 'PaintedCanvas' : 'ProjectedCanvas') + density,
				width: 160,
				height: 112,
				fps: 30,
				durationInFrames: 1,
				component: () => (
					<div style={{position: 'absolute', inset: 0, background: '#152344'}}>
						<div
							style={{
								position: 'absolute',
								left: 24,
								top: 24,
								width: 112,
								height: 64,
								background,
								transform: 'perspective(180px) rotateY(30deg)',
							}}
						>
							{before ? <canvas style={{display: 'none'}} /> : null}
							<canvas
								ref={(canvas) => {
									if (!canvas) return;
									const ctx = canvas.getContext('2d')!;
									ctx.fillStyle = 'white';

									for (let x = 8; x < 112; x += 8)
										ctx.fillRect(
											x * density,
											12 * density,
											density,
											40 * density,
										);
								}}
								width={112 * density}
								height={64 * density}
								style={{
									position: 'absolute',
									inset: 0,
									width: 112,
									height: 64,
									opacity: hidden ? 0 : 1,
								}}
							/>
							{after ? <div style={{display: 'none'}}>Next</div> : null}
						</div>
					</div>
				),
			},
			frame: 0,
		})),
	};
	for (const frame of [0, 1, 2, 3])
		grid.cases.push({composition: projectedGrid, frame});
	await expectNativePixels(grid);
});

test('keeps inherited motion separate from the fitted media grid across opacity captures', () => {
	const origin = {
		root: document.createElement('div'),
		includesTranslation: false,
		x: -0.375,
		y: 0.625,
		pendingX: 0.375,
		pendingY: -0.25,
	};
	expect(projectedGridOffset(origin)).toEqual({x: 0, y: 0.375});
	expect(projectedGridOffset(origin, {x: 0.375, y: -0.25})).toEqual({
		x: 0.375,
		y: 0.125,
	});
});
