import {useCurrentFrame} from 'remotion';
import {expect, test} from 'vitest';
import {server} from 'vitest/browser';
import '../symbol-dispose';
import {findCanvas} from '../drawing/canvas-zoom';
import {hasHardImageEdges} from '../drawing/has-hard-image-edges';
import {renderStillOnWeb} from '../render-still-on-web';
import {expectExactPixels} from './expect-native-pixels';
import {countNativePixels} from './native-reference';

// The top and bottom of the wipe extend beyond the video viewport.
// Its straight edge still cuts through the moving picture.
const Wipe = () => {
	const frame = useCurrentFrame();
	const downsample = frame === 1 || frame === 4 || frame === 6;
	const bitmap = (
		<canvas
			ref={(canvas) => {
				if (!canvas) return;
				const source = document.createElement('canvas');
				source.width = 512;
				source.height = 256;
				const ctx = source.getContext('2d')!;
				ctx.fillStyle = '#26387c';
				ctx.fillRect(0, 0, 512, 256);
				ctx.fillStyle = '#fb5';
				for (let x = 0; x < 512; x += 13) ctx.fillRect(x, 0, 4, 256);
				canvas
					.getContext('2d')!
					.drawImage(source, 0, 0, canvas.width, canvas.height);
			}}
			width={downsample ? 256 : 512}
			height={downsample ? 128 : 256}
			style={{
				display: 'block',
				width: '100%',
				height: '100%',
				objectFit: 'cover',
			}}
		/>
	);
	return (
		<div style={{position: 'absolute', inset: 0, background: '#152344'}}>
			<div
				style={{
					position: 'absolute',
					inset: 0,
					background: '#271961',
					clipPath: 'inset(0 25% 0 0 round 4px)',
					transform: 'scale(1.25)',
				}}
			>
				{frame !== 2 ? (
					bitmap
				) : (
					<div style={{position: 'absolute', inset: 0}}>
						<div style={{position: 'absolute', inset: 0}}>{bitmap}</div>
					</div>
				)}
				{frame >= 3 ? (
					<div
						style={{
							position: 'absolute',
							inset: 0,
							background:
								frame < 5
									? 'rgba(255,0,0,0.2)'
									: 'linear-gradient(90deg, #0008, transparent)',
						}}
					/>
				) : null}
			</div>
		</div>
	);
};

const composition = {
	id: 'RoundedVideoZoom',
	component: Wipe,
	width: 128,
	height: 64,
	durationInFrames: 7,
	fps: 30,
};
test.runIf(server.browser === 'chromium')(
	'keeps fitted canvas detail under a scaled rounded inset',
	async () => {
		const render = async (frame: number) =>
			(
				await renderStillOnWeb({
					composition,
					frame,
					licenseKey: 'free-license',
					inputProps: {},
					allowHtmlInCanvas: false,
				})
			).blob({format: 'png'});
		// Accelerated Chromium first samples this 4x bitmap at 2x.
		// Software Chromium samples the original directly.
		const original = await render(0);
		const downsampled = await render(1);
		// Transparent layout wrappers do not start a new painted layer.
		await expectExactPixels(composition, original, await render(2));
		if (hasHardImageEdges()) {
			expect(
				(await countNativePixels(original, downsampled)).mismatchedPixels,
			).toBeGreaterThan(0);
		} else {
			await expectExactPixels(composition, downsampled, original);
			for (const frame of [3, 5]) {
				await expectExactPixels(
					composition,
					await render(frame + 1),
					await render(frame),
				);
			}
		}
	},
);

test('only follows transparent wrappers without another paint or clip', (t) => {
	const host = document.createElement('div');
	const wrapper = document.createElement('div');
	const bitmap = document.createElement('canvas');
	bitmap.style.objectFit = 'cover';
	wrapper.append(bitmap);
	host.append(wrapper);
	document.body.append(host);
	t.onTestFinished(() => host.remove());
	const transform = {hasMatrixTranslation: () => false};
	const find = () => findCanvas(host, transform, 'wrapped');
	expect(findCanvas(host, transform)).toBeNull();
	expect(find()).toBe(bitmap);
	for (const css of [
		'opacity:0.6',
		'background:blue',
		'overflow:hidden',
		'transform:scale(2)',
		'contain:paint',
		'filter:blur(1px)',
	]) {
		wrapper.style.cssText = css;
		expect(find(), css).toBeNull();
	}

	wrapper.style.cssText = '';
	wrapper.append(document.createElement('span'));
	expect(find()).toBeNull();
});

test('keeps captions and filters out of the simple video overlay path', (t) => {
	const host = document.createElement('div');
	const bitmap = document.createElement('canvas');
	bitmap.style.objectFit = 'cover';
	const overlay = document.createElement('div');
	overlay.style.cssText = 'position:absolute;inset:0;background:#0008';
	host.append(bitmap, overlay);
	document.body.append(host);
	t.onTestFinished(() => host.remove());
	const transform = {hasMatrixTranslation: () => false};
	const find = () => findCanvas(host, transform, 'wrapped');
	expect(findCanvas(host, transform)).toBeNull();
	expect(find()).toBe(bitmap);
	overlay.textContent = 'Title';
	expect(find()).toBeNull();
	overlay.textContent = '';
	overlay.style.backdropFilter = 'blur(4px)';
	expect(find()).toBeNull();
});
