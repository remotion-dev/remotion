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

const expectClip = async (
	component: React.FC,
	paint: (ctx: OffscreenCanvasRenderingContext2D) => void,
) => {
	const output = await renderStillOnWeb({
		composition: {...clipPathBox, component},
		frame: 0,
		inputProps: {},
		licenseKey: 'free-license',
		allowHtmlInCanvas: false,
	});
	const expected = new OffscreenCanvas(320, 160).getContext('2d')!;
	expected.fillStyle = 'white';
	expected.fillRect(0, 0, 320, 160);
	expected.fillStyle = 'red';
	paint(expected);
	const result = await compareNativePixels(
		await expected.canvas.convertToBlob(),
		await output.blob({format: 'png'}),
	);
	expect(result.mismatchedPixels, result.evidence ?? undefined).toBe(0);
};

test('retains stylesheet selectors on a clipped HTML group', async () => {
	await expectClip(
		() => (
			<div style={{width: 320, height: 160, backgroundColor: 'white'}}>
				<style>
					{
						'.clip-panel:not([style]) {height: 40px; background: red; clip-path: border-box}'
					}
				</style>
				<div className="clip-panel">
					<div style={{background: 'blue', width: 40, height: 20}} />
				</div>
			</div>
		),
		(ctx) => {
			ctx.fillRect(0, 0, 320, 40);
			ctx.fillStyle = 'blue';
			ctx.fillRect(0, 0, 40, 20);
		},
	);
});

for (const scale of [1, 2]) {
	test(
		'resolves content-box at CSS zoom 2 and transform scale ' + scale,
		async () => {
			// Exercise both direct fill paths. The scaled panel inherits its zoom.
			const parentZoom = scale === 2 ? 2 : 1;
			await expectClip(
				() => (
					<div
						style={{
							width: 320 / parentZoom,
							height: 160 / parentZoom,
							backgroundColor: 'white',
							zoom: parentZoom,
						}}
					>
						<div
							style={{
								zoom: 2 / parentZoom,
								boxSizing: 'border-box',
								width: 100 / scale,
								height: 80 / scale,
								padding: 20 / scale,
								background: 'red',
								clipPath: 'content-box',
								transformOrigin: 'top left',
								transform: scale === 2 ? 'scale(2)' : 'none',
							}}
						/>
					</div>
				),
				(ctx) => ctx.fillRect(40, 40, 120, 80),
			);
		},
	);
}

test('nested geometry clips each capture their own uncut source once', async () => {
	const box = {
		boxSizing: 'border-box',
		clipPath: 'border-box',
		border: '8px solid red',
	} as const;
	await expectClip(
		() => (
			<div style={{...box, width: 320, height: 160, backgroundColor: 'white'}}>
				<div
					style={{
						...box,
						width: 160,
						height: 80,
						borderColor: 'blue',
						backgroundColor: 'red',
					}}
				/>
			</div>
		),
		(ctx) => {
			ctx.fillRect(0, 0, 320, 160);
			ctx.fillStyle = 'white';
			ctx.fillRect(8, 8, 304, 144);
			ctx.fillStyle = 'blue';
			ctx.fillRect(8, 8, 160, 80);
			ctx.fillStyle = 'red';
			ctx.fillRect(16, 16, 144, 64);
		},
	);
});

test('a clipped panel preserves a zoomed child border', async () => {
	await expectClip(
		() => (
			<div
				style={{
					position: 'relative',
					width: 320,
					height: 160,
					backgroundColor: 'white',
					clipPath: 'border-box',
				}}
			>
				<div
					style={{
						position: 'absolute',
						left: 10,
						top: 10,
						width: 100,
						height: 60,
						boxSizing: 'border-box',
						zoom: 2,
						border: '5px solid red',
					}}
				/>
			</div>
		),
		(ctx) => {
			ctx.fillRect(20, 20, 200, 120);
			ctx.fillStyle = 'white';
			ctx.fillRect(30, 30, 180, 100);
		},
	);
});

test('keeps isolated blend groups inside a geometry clip', async () => {
	await expectClip(
		() => (
			<div
				style={{
					position: 'relative',
					width: 320,
					height: 160,
					background: 'red',
					clipPath: 'border-box',
				}}
			>
				<div style={{position: 'absolute', inset: 0, isolation: 'isolate'}}>
					<div
						style={{
							position: 'absolute',
							inset: 0,
							background: 'blue',
							mixBlendMode: 'screen',
						}}
					/>
				</div>
			</div>
		),
		(ctx) => {
			ctx.fillStyle = 'blue';
			ctx.fillRect(0, 0, 320, 160);
		},
	);
});

test('keeps RTL flex items in a scaled geometry clip', async () => {
	await expectClip(
		() => (
			<div
				style={{
					position: 'relative',
					width: 160,
					height: 80,
					clipPath: 'border-box',
					transform: 'scale(2)',
					transformOrigin: 'top left',
				}}
			>
				<div
					style={{
						position: 'absolute',
						inset: 0,
						display: 'flex',
						direction: 'rtl',
					}}
				>
					<div style={{width: 80, height: 80, background: 'red'}} />
					<div style={{width: 80, height: 80, background: 'blue'}} />
				</div>
			</div>
		),
		(ctx) => {
			ctx.fillRect(160, 0, 160, 160);
			ctx.fillStyle = 'blue';
			ctx.fillRect(0, 0, 160, 160);
		},
	);
});
