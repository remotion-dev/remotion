import {expect, test} from 'vitest';
import {renderStillOnWeb} from '../render-still-on-web';
import '../symbol-dispose';
import {clipPathBox, wipe} from './fixtures/clip-path-box';
import {compareNativePixels} from './native-reference';

test('uses the correct reference box for CSS clips with asymmetric padding', async () => {
	for (const frame of [0, 1]) {
		const expected = new OffscreenCanvas(320, 160).getContext('2d')!;
		expected.fillStyle = '#142339';
		expected.fillRect(0, 0, 320, 160);
		expected.fillStyle = '#37daba';
		if (frame === 0) expected.fillRect(16, 20, 112, 112);
		else expected.fillRect(8, 8, 144, 144);
		expected.fillStyle = '#ffbb40';
		if (frame === 0) expected.fillRect(168, 8, 144, 72);
		else if (CSS.supports('clip-path', wipe))
			expected.fillRect(176, 20, 56, 112);
		else {
			expected.fillStyle = '#e86161';
			expected.fillRect(160, 0, 160, 160);
			expected.fillStyle = '#ffbb40';
			expected.fillRect(168, 8, 144, 144);
		}

		const output = await renderStillOnWeb({
			composition: clipPathBox,
			frame,
			inputProps: {},
			licenseKey: 'free-license',
			allowHtmlInCanvas: false,
		});
		const result = await compareNativePixels(
			await expected.canvas.convertToBlob(),
			await output.blob({format: 'png'}),
		);
		expect(result.mismatchedPixels, result.evidence ?? undefined).toBe(0);
	}
});

test('a percentage shape still clips a filtered panel', async (t) => {
	const clipPath =
		'shape(from 0% 0%, hline to 50%, vline to 100%, hline to 0%, close)';
	if (!CSS.supports('clip-path', clipPath)) return t.skip();
	const output = await renderStillOnWeb({
		composition: {
			...clipPathBox,
			component: () => (
				<div style={{width: 320, height: 160, backgroundColor: 'white'}}>
					<div
						style={{
							width: 320,
							height: 160,
							backgroundColor: 'red',
							clipPath,
							filter: 'invert(1)',
						}}
					/>
				</div>
			),
		},
		frame: 0,
		inputProps: {},
		licenseKey: 'free-license',
		allowHtmlInCanvas: false,
	});
	const expected = new OffscreenCanvas(320, 160).getContext('2d')!;
	expected.fillStyle = 'white';
	expected.fillRect(0, 0, 320, 160);
	expected.fillStyle = 'cyan';
	expected.fillRect(0, 0, 160, 160);
	const result = await compareNativePixels(
		await expected.canvas.convertToBlob(),
		await output.blob({format: 'png'}),
	);
	expect(result.mismatchedPixels, result.evidence ?? undefined).toBe(0);
});

for (const zoomed of [true, false]) {
	test(
		zoomed
			? 'resolves content-box padding at the effective CSS zoom'
			: 'retains stylesheet selectors on a clipped HTML group',
		async () => {
			const output = await renderStillOnWeb({
				composition: {
					...clipPathBox,
					component: () => (
						<div style={{width: 320, height: 160, backgroundColor: 'white'}}>
							{zoomed ? (
								<div
									style={{
										zoom: 2,
										boxSizing: 'border-box',
										width: 100,
										height: 80,
										padding: 20,
										background: 'red',
										clipPath: 'content-box',
									}}
								/>
							) : (
								<>
									<style>
										{
											'.clip-panel:not([style]) {height: 40px; background: red; clip-path: border-box}'
										}
									</style>
									<div className="clip-panel">
										<div style={{background: 'blue', width: 40, height: 20}} />
									</div>
								</>
							)}
						</div>
					),
				},
				frame: 0,
				inputProps: {},
				licenseKey: 'free-license',
				allowHtmlInCanvas: false,
			});
			const expected = new OffscreenCanvas(320, 160).getContext('2d')!;
			expected.fillStyle = 'white';
			expected.fillRect(0, 0, 320, 160);
			expected.fillStyle = 'red';
			if (zoomed) expected.fillRect(40, 40, 120, 80);
			else {
				expected.fillRect(0, 0, 320, 40);
				expected.fillStyle = 'blue';
				expected.fillRect(0, 0, 40, 20);
			}

			const result = await compareNativePixels(
				await expected.canvas.convertToBlob(),
				await output.blob({format: 'png'}),
			);
			expect(result.mismatchedPixels, result.evidence ?? undefined).toBe(0);
		},
	);
}
