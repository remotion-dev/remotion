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
		].map(({density, hidden}) => ({
			composition: {
				id: hidden ? 'HiddenCanvas' : 'ProjectedCanvas' + density,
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
								transform: 'perspective(180px) rotateY(30deg)',
							}}
						>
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
						</div>
					</div>
				),
			},
			frame: 0,
		})),
	});
});
