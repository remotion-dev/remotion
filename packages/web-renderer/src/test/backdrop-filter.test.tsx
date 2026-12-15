import '../symbol-dispose';
import {expect, test} from 'vitest';
import {server} from 'vitest/browser';
import {hasHardImageEdges} from '../drawing/has-hard-image-edges';
import {renderStillOnWeb} from '../render-still-on-web';
import {
	backdropFilter,
	backdropFilterCases,
	roundedBackdropCases,
	filteredParent,
} from './fixtures/backdrop-filter';
import {
	captureNativeReference,
	compareNativePixels,
	countNativePixels,
} from './native-reference';

for (const scene of [...backdropFilterCases, ...roundedBackdropCases]) {
	for (const frame of [0, 1]) {
		test.runIf(
			server.browser === 'chromium' &&
				(!('radius' in scene) || !hasHardImageEdges()),
		)(
			`matches native ${scene.mode} backdrop filtering at frame ${frame}`,
			async () => {
				expect(
					CSS.supports('backdrop-filter', scene.filter) ||
						CSS.supports('-webkit-backdrop-filter', scene.filter),
				).toBe(true);
				const composition = backdropFilter({scene, enabled: true});
				const reference = await captureNativeReference(composition, frame, {
					omitBackground: false,
				});
				const control = await captureNativeReference(
					backdropFilter({scene, enabled: false}),
					frame,
					{omitBackground: false},
				);
				const actual = await (
					await renderStillOnWeb({
						composition,
						frame,
						inputProps: {},
						licenseKey: 'free-license',
						allowHtmlInCanvas: false,
					})
				).blob({format: 'png'});
				const differentFromControl = await countNativePixels(
					control,
					reference,
				);
				const comparison = await compareNativePixels(reference, actual);
				if (scene.mode === 'visibility' && frame === 0) {
					expect(differentFromControl.mismatchedPixels).toBe(0);
				} else {
					expect(differentFromControl.mismatchedPixels).toBeGreaterThan(0);
				}

				expect(comparison.mismatchedPixels).toBe(0);
			},
		);
	}
}

// An otherwise empty filtered parent establishes a backdrop root. The
// panel cannot sample the stripes outside it or apply brightness to them.
test.runIf(server.browser === 'chromium')(
	'keeps the backdrop inside a filtered parent',
	async () => {
		const composition = filteredParent;
		const reference = await captureNativeReference(composition, 0, {
			omitBackground: false,
		});
		const actual = await (
			await renderStillOnWeb({
				composition,
				frame: 0,
				inputProps: {},
				licenseKey: 'free-license',
				allowHtmlInCanvas: false,
			})
		).blob({format: 'png'});
		expect(
			(await compareNativePixels(reference, actual)).mismatchedPixels,
		).toBe(0);
	},
);
