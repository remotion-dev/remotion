import {test} from 'vitest';
import {renderStillOnWeb} from '../render-still-on-web';
import '../symbol-dispose';
import {expectNativePixels} from './expect-native-pixels';
import {border} from './fixtures/border';
import {borderIndividualSides} from './fixtures/border-individual-sides';
import {scaledBorder} from './fixtures/scaled-border';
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

test('aligns fractional layout before scaling bordered panels', async (t) => {
	if (t.task.file.projectName !== 'chromium') return t.skip();
	// Trim only the blank right and bottom margins around the largest panel.
	await expectNativePixels({
		columns: 1,
		cases: Array.from({length: scaledBorder.durationInFrames}, (_, frame) => ({
			composition: {...scaledBorder, width: 264, height: 224},
			frame,
		})),
	});
});
