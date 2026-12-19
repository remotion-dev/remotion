import {test, expect} from 'vitest';
import {renderStillOnWeb} from '../render-still-on-web';
import '../symbol-dispose';
import {compareNativePixels} from './native-reference';

test.for(['opacity(0.5)', 'opacity(0.4) invert(1)', 'blur(4px)'])(
	'applies %s once to overlapping siblings',
	async (filter) => {
		const render = async (overlap: boolean) => {
			const result = await renderStillOnWeb({
				composition: {
					id: 'filtered-siblings',
					width: 160,
					height: 160,
					durationInFrames: 1,
					fps: 30,
					component: () => (
						<div
							style={{
								position: 'absolute',
								left: 30,
								top: 30,
								width: 100,
								height: 100,
								filter,
							}}
						>
							{overlap ? (
								<div
									style={{
										position: 'absolute',
										inset: 0,
										backgroundColor: 'red',
									}}
								/>
							) : null}
							<div
								style={{
									position: 'absolute',
									inset: 0,
									backgroundColor: 'blue',
								}}
							/>
						</div>
					),
				},
				frame: 0,
				licenseKey: 'free-license',
				inputProps: {},
				allowHtmlInCanvas: false,
			});
			return result.blob({format: 'png'});
		};

		expect(
			(await compareNativePixels(await render(false), await render(true)))
				.mismatchedPixels,
		).toBe(0);
	},
);

test('includes the child blur halo before inverting the group', async () => {
	const render = async (padding: number) => {
		const result = await renderStillOnWeb({
			composition: {
				id: 'filtered-halo',
				width: 180,
				height: 180,
				durationInFrames: 1,
				fps: 30,
				component: () => (
					<div
						style={{
							position: 'absolute',
							inset: 40 - padding,
							filter: 'invert(1)',
						}}
					>
						<div
							style={{
								position: 'absolute',
								inset: padding,
								backgroundColor: 'red',
								filter: 'blur(10px)',
							}}
						/>
					</div>
				),
			},
			frame: 0,
			licenseKey: 'free-license',
			inputProps: {},
			allowHtmlInCanvas: false,
		});
		return result.blob({format: 'png'});
	};

	const actual = await render(0);
	expect(
		(await compareNativePixels(await render(40), actual)).mismatchedPixels,
	).toBe(0);
	const bitmap = await createImageBitmap(actual);
	try {
		const ctx = new OffscreenCanvas(180, 180).getContext('2d')!;
		ctx.drawImage(bitmap, 0, 0);
		expect(Array.from(ctx.getImageData(90, 90, 1, 1).data)).toEqual([
			0, 255, 255, 255,
		]);
	} finally {
		bitmap.close();
	}
});
