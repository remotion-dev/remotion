import {useCurrentFrame} from 'remotion';
import {expect, test} from 'vitest';
import {renderMediaOnWeb} from '../render-media-on-web';
import {renderStillOnWeb} from '../render-still-on-web';
import '../symbol-dispose';
import {expectNativePixels} from './expect-native-pixels';
import {border} from './fixtures/border';
import {borderIndividualSides} from './fixtures/border-individual-sides';
import {testImage} from './utils';

test('should render border', async () => {
	const blob = await (
		await renderStillOnWeb({
			licenseKey: 'free-license',
			composition: border,
			frame: 0,
			inputProps: {},
		})
	).blob({format: 'png'});

	await testImage({blob, testId: 'border'});
});

test('should render border with different styles for each side', async () => {
	const blob = await (
		await renderStillOnWeb({
			licenseKey: 'free-license',
			composition: borderIndividualSides,
			frame: 0,
			inputProps: {},
		})
	).blob({format: 'png'});

	await testImage({blob, testId: 'border-individual-sides'});
});

test('collapsed cells share a single border across rows and columns', async () => {
	await expectNativePixels({
		composition: {
			id: 'CollapsedBorders',
			width: 160,
			height: 48,
			fps: 30,
			durationInFrames: 1,
			component: () => (
				<div
					style={{display: 'flex', background: 'white', width: 160, height: 48}}
				>
					{[1, 2, 3].map((width) => (
						<table
							key={width}
							style={{borderCollapse: 'collapse', width: 50, height: 44}}
						>
							<tbody>
								{['blue', 'red'].map((background) => (
									<tr key={background} style={{background}}>
										{[0, 1].map((column) => (
											<td
												key={column}
												style={{border: width + 'px solid white', padding: 0}}
											/>
										))}
									</tr>
								))}
							</tbody>
						</table>
					))}
				</div>
			),
		},
		frame: 0,
		scale: 1,
	});
});

test('rechecks collapsed borders when the same cells change between frames', async (t) => {
	if (t.task.file.projectName === 'webkit') return t.skip();
	const pixels: number[][] = [];
	const canvas = new OffscreenCanvas(96, 48);
	const context = canvas.getContext('2d');
	if (!context) throw new Error('Cannot read table pixels');
	const Tables = () => {
		const frame = useCurrentFrame();
		return (
			<div style={{display: 'flex', background: 'white'}}>
				{(['collapse', 'separate'] as const).map((borderCollapse) => (
					<table
						key={borderCollapse}
						style={{borderCollapse, borderSpacing: 4, width: 48, height: 40}}
					>
						<tbody>
							<tr>
								{[0, 1].map((column) => (
									<td
										key={column}
										style={{
											padding: 0,
											borderCollapse: 'collapse',
											border: '4px solid black',
											borderColor:
												column === 1 && frame === 1 ? 'red' : 'black',
										}}
									/>
								))}
							</tr>
						</tbody>
					</table>
				))}
			</div>
		);
	};

	await renderMediaOnWeb({
		licenseKey: 'free-license',
		composition: {
			component: Tables,
			id: 'AnimatedTable',
			width: 96,
			height: 48,
			fps: 30,
			durationInFrames: 3,
		},
		inputProps: {},
		onFrame: (frame) => {
			context.drawImage(frame, 0, 0);
			const row = context.getImageData(0, 18, 96, 1).data;
			// Sample the centered border and the separate table's spacing gap.
			pixels.push([row[0], row[51 * 4]]);
			return frame;
		},
	});
	expect(pixels).toEqual([
		[0, 255],
		[255, 255],
		[0, 255],
	]);
});
