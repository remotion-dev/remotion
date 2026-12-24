import {test, vi, expect} from 'vitest';
import '../symbol-dispose';
import {renderStillOnWeb} from '../render-still-on-web';

test('releases source layers after projecting 3D panels', async () => {
	const sources: OffscreenCanvas[] = [];
	const {getContext} = OffscreenCanvas.prototype;
	const contexts = vi
		.spyOn(OffscreenCanvas.prototype, 'getContext')
		.mockImplementation(function (
			this: OffscreenCanvas,
			...args: Parameters<typeof getContext>
		) {
			// Allow for extra padding around the panel, excluding the output and tiny feature probes.
			if (
				args[0] === '2d' &&
				this.width >= 120 &&
				this.width < 160 &&
				this.height >= 100 &&
				this.height < 160
			)
				sources.push(this);
			return getContext.apply(this, args);
		});
	try {
		const result = await renderStillOnWeb({
			licenseKey: 'free-license',
			inputProps: {},
			frame: 0,
			composition: {
				id: 'Panels',
				width: 480,
				height: 160,
				fps: 30,
				durationInFrames: 1,
				component: () => (
					<>
						{[0, 1, 2].map((i) => (
							<div
								key={i}
								style={{
									position: 'absolute',
									left: 20 + i * 160,
									top: 30,
									width: 120,
									height: 100,
									transform: 'perspective(300px) rotateY(25deg)',
									background: 'red',
								}}
							>
								<div style={{width: 60, height: 100, background: 'blue'}} />
							</div>
						))}
					</>
				),
			},
		});
		const ctx = (await result.canvas()).getContext('2d')!;
		for (const x of [80, 240, 400]) {
			expect([...ctx.getImageData(x - 25, 80, 1, 1).data]).toEqual([
				0, 0, 255, 255,
			]);
			expect([...ctx.getImageData(x + 25, 80, 1, 1).data]).toEqual([
				255, 0, 0, 255,
			]);
		}

		expect(sources).toHaveLength(3);
		expect(sources.map((source) => source.width * source.height)).toEqual([
			0, 0, 0,
		]);
	} finally {
		contexts.mockRestore();
	}
});
