import {test} from 'vitest';
import '../symbol-dispose';
import {hasHardImageEdges} from '../drawing/has-hard-image-edges';
import {expectNativePixels} from './expect-native-pixels';

test('projects canvas detail before reducing it to CSS pixels', async (t) => {
	if (
		t.task.file.projectName !== 'chromium' ||
		!navigator.gpu ||
		hasHardImageEdges()
	)
		return t.skip();
	await expectNativePixels({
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
	});
});

test('samples a transformed canvas from its original bitmap', async (t) => {
	if (
		t.task.file.projectName !== 'chromium' ||
		hasHardImageEdges() ||
		!(await navigator.gpu?.requestAdapter())
	)
		return t.skip();
	await expectNativePixels({
		composition: {
			id: 'TiltedCanvas',
			width: 162,
			height: 48,
			fps: 30,
			durationInFrames: 1,
			component: () => (
				<div style={{position: 'absolute', inset: 0, background: '#152344'}}>
					{[2, 0.5].map((density, i) => (
						<canvas
							key={density}
							ref={(canvas) => {
								if (!canvas) return;
								const ctx = canvas.getContext('2d')!;
								ctx.fillStyle = 'white';
								for (let x = 4; x < 44; x += 4)
									ctx.fillRect(
										x * density,
										6 * density,
										Math.max(1, density),
										20 * density,
									);
							}}
							width={48 * density}
							height={32 * density}
							style={{
								position: 'absolute',
								left: 3 + i * 54,
								top: 8,
								width: 48,
								height: 32,
								transform: 'perspective(90px) rotateY(30deg)',
							}}
						/>
					))}
					<canvas
						ref={(canvas) => {
							if (!canvas) return;
							const ctx = canvas.getContext('2d')!;
							ctx.fillStyle = 'white';
							for (let x = 8; x < 88; x += 8) ctx.fillRect(x + 1, 24, 1, 40);
						}}
						width={96}
						height={128}
						style={{
							position: 'absolute',
							left: 111,
							top: 8,
							width: 48,
							height: 32,
							objectFit: 'cover',
							objectPosition: '50% 25%',
							transform: 'rotateY(60deg)',
						}}
					/>
				</div>
			),
		},
		frame: 0,
		scale: 1,
	});
});
