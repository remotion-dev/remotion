import {expect, test} from 'vitest';
import {page} from 'vitest/browser';
import {turnSvgIntoDrawable} from '../drawing/turn-svg-into-drawable';
import '../symbol-dispose';
import {cropGridCell, expectNativePixels} from './expect-native-pixels';
import {
	visibilityCascade,
	probeTransition,
	probeRegistration,
	probeBackground,
	trailingVisibility,
	variablePriority,
	namespaceVisibility,
	visibilityDependencies,
	visibilitySnapshot,
	nestedVisibility,
	scopedChild,
	opaqueStylesheet,
	mediaSelector,
	mediaVisibility,
	scopedVisibility,
	queriedVisibility,
	liveVisibility,
	winningVisibility,
	viewportSelectors,
	importedVisibility,
	relativeViewport,
	viewportOpacity,
	referencedShape,
	stylesheetVisibility,
	hiddenOpacityGroup,
	instanceVisibility,
	collapsedRow,
	inheritedBackground,
	scaffoldVisibility,
	svgVisibilityIdentifiers,
	inheritedIconVariables,
	templateVisibility,
	symbolVisibility,
} from './fixtures/stylesheet-visibility';
import {compareNativePixels} from './native-reference';

// These fixtures use distinct class names and SVG IDs. Keep document-wide
// selectors, imported stylesheets and viewport queries isolated below.
test.for([
	{
		name: 'cascade, inheritance and custom properties',
		fixtures: [
			visibilityCascade,
			trailingVisibility,
			variablePriority,
			visibilityDependencies,
			nestedVisibility,
			winningVisibility,
			inheritedIconVariables,
			symbolVisibility,
			templateVisibility,
		],
	},
	{
		name: 'scoped styles, containers and live styles',
		fixtures: [
			scopedChild,
			scopedVisibility,
			queriedVisibility,
			liveVisibility,
			hiddenOpacityGroup,
			collapsedRow,
			inheritedBackground,
			referencedShape,
			probeBackground,
		],
	},
	{
		name: 'transitions and variable registration',
		fixtures: [probeTransition, probeRegistration],
	},
])('respects CSS visibility for $name', async ({fixtures}) => {
	await expectNativePixels({
		columns: 3,
		cases: fixtures.map((composition) => ({composition, frame: 0})),
	});
});

// Only group frames with distinct SVG IDs and compatible styles. Keep the
// 200px containing block for percentage sizing and the scaffold's 400px
// viewport for its min-width media query (four 100px cells in one row).
test.for([
	{composition: stylesheetVisibility, columns: 1},
	{composition: svgVisibilityIdentifiers, columns: 1},
	{
		composition: cropGridCell(relativeViewport, {
			left: 0,
			width: 112,
			height: 112,
		}),
		columns: 2,
	},
	{
		composition: cropGridCell(scaffoldVisibility, {
			left: 0,
			width: 100,
			height: 96,
		}),
		columns: 4,
	},
])(
	'respects CSS visibility across frames in $composition.id',
	async ({composition, columns}) => {
		await expectNativePixels({
			columns,
			cases: Array.from({length: composition.durationInFrames}, (_, frame) => ({
				composition,
				frame,
			})),
		});
	},
);

test.for([
	visibilitySnapshot,
	namespaceVisibility,
	opaqueStylesheet,
	mediaSelector,
	mediaVisibility,
	viewportSelectors,
	importedVisibility,
	viewportOpacity,
	instanceVisibility,
])('respects CSS visibility in $id', async (composition, t) => {
	if (composition === opaqueStylesheet) {
		const sheet = document.createElement('style');
		sheet.textContent =
			'.opaque-hidden{visibility:hidden} @layer theme {#opaque-show{visibility:visible}}';
		document.head.appendChild(sheet);
		t.onTestFinished(() => sheet.remove());
		// Keep browser styling active while simulating a cross-origin CSSOM read.
		Object.defineProperty(sheet.sheet!, 'cssRules', {
			get() {
				throw new DOMException('Cannot read stylesheet', 'SecurityError');
			},
		});
	}

	if (composition === importedVisibility) {
		const sheet = document.createElement('style');
		const url = URL.createObjectURL(
			new Blob(['#import-on {visibility:visible}'], {type: 'text/css'}),
		);
		const inactive = URL.createObjectURL(
			new Blob(['#import-off {visibility:visible}'], {type: 'text/css'}),
		);
		t.onTestFinished(() => {
			sheet.remove();
			URL.revokeObjectURL(url);
			URL.revokeObjectURL(inactive);
		});
		await new Promise<void>((resolve, reject) => {
			sheet.onload = () => resolve();
			sheet.onerror = () =>
				reject(new Error('Could not load visibility stylesheet'));
			sheet.textContent = `@import url("${url}"); @import url("${inactive}") not all;`;
			document.head.appendChild(sheet);
		});
	}

	for (let frame = 0; frame < composition.durationInFrames; frame++) {
		await expectNativePixels({composition, frame, scale: 1});
	}
});

test('preserves the visibility of an icon revealed by an embedded blob import', async (t) => {
	const url = URL.createObjectURL(
		new Blob(['#blob-icon{visibility:visible}'], {type: 'text/css'}),
	);
	const host = document.createElement('div');
	host.dataset.testid = 'imported-svg';
	host.style.cssText =
		'position:fixed;top:0;left:0;width:32px;height:32px;background:white';
	host.innerHTML =
		'<style>.hidden-blob{visibility:hidden}</style><svg class="hidden-blob" width="32" height="32"><style></style><defs visibility="visible"><rect id="blob-icon" width="32" height="32" fill="blue"/></defs><use href="#blob-icon"/></svg>';
	document.body.appendChild(host);
	t.onTestFinished(() => {
		host.remove();
		URL.revokeObjectURL(url);
	});
	const svg = host.querySelector('svg')!;
	const sheet = svg.querySelector('style')!;
	sheet.textContent = '@import url("' + url + '");';
	await expect
		.poll(
			() =>
				(sheet.sheet?.cssRules[0] as CSSImportRule)?.styleSheet?.cssRules
					.length,
		)
		.toBe(1);
	const visibility = Object.assign(new WeakMap<Element, string>(), {
		backgrounds: new WeakMap<Element, string>(),
		svgInstances: null,
		visibleInstances: null,
		useVariables: new WeakMap<Element, Map<string, string>>(),
	});
	for (const node of [svg, ...svg.querySelectorAll('*')])
		visibility.set(node, getComputedStyle(node).visibility);
	const image = await turnSvgIntoDrawable(svg, null, visibility);
	const screenshot = async () => {
		const result: string | {base64: string} = await page
			.getByTestId('imported-svg')
			.screenshot({base64: true, save: false, scale: 'css'});
		return new Blob(
			[
				Uint8Array.from(
					atob(typeof result === 'string' ? result : result.base64),
					(c) => c.charCodeAt(0),
				),
			],
			{type: 'image/png'},
		);
	};

	const reference = await screenshot();
	host.replaceChildren(image);
	expect(
		(await compareNativePixels(reference, await screenshot())).mismatchedPixels,
	).toBe(0);
});
