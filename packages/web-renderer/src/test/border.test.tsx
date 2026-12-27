import {test} from 'vitest';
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
