import {useCurrentFrame} from 'remotion';
import {expect, test} from 'vitest';
import {calculateTransforms} from '../drawing/calculate-transforms';
import {drawCssFilterImage} from '../drawing/css-filter-image';
import {applySvgFilterToPrecomposedCanvas} from '../drawing/handle-filter';
import {
	getSvgFilterGeometry,
	rebaseSvgFilter,
} from '../drawing/svg-filter-geometry';
import {drawSvgFilterImage} from '../drawing/svg-filter-image';
import {renderStillOnWeb, renderFramesOnWeb} from '../render-still-on-web';
import {
	expectExactPixels,
	expectNativePixels,
	expectNativePixelsWithRounding,
} from './expect-native-pixels';
import {
	cssFilterGrid,
	filter,
	filteredGroup,
	nestedBlur,
} from './fixtures/filter';
import '../symbol-dispose';
import {filterContainingBlockReference} from './fixtures/filter-containing-block';
import {
	svgFilterContainingBlockReference,
	svgFilterReference,
	svgFilterExpandedReference,
	svgFilterBoundingBoxReference,
	svgFilterFractionalReference,
	svgFilterOffsetReference,
	wideSvgShadow,
	halfSizeSvgShadow,
	svgShadowGraphs,
	compactShadowGraphs,
	svgFilterReviewReference,
} from './fixtures/svg-filter-reference';
import {
	captureNativeReference,
	compareNativePixels,
	countNativePixels,
} from './native-reference';
import {testCompositions, testImage} from './utils';

test('should render filter', async () => {
	const blob = await (
		await renderStillOnWeb({
			licenseKey: 'free-license',
			composition: filter,
			frame: 0,
			inputProps: {},
		})
	).blob({format: 'png'});

	await testImage({blob, testId: 'filter'});
});

test('renders SVG filter regions, offsets and fractional bounds', async (t) => {
	if (
		t.task.file.projectName === 'firefox' ||
		!('filter' in CanvasRenderingContext2D.prototype)
	) {
		t.skip();
		return;
	}

	await testCompositions({
		scale: null,
		cases: [
			svgFilterReference,
			svgFilterExpandedReference,
			svgFilterBoundingBoxReference,
			svgFilterFractionalReference,
			svgFilterOffsetReference,
			svgFilterReviewReference,
		].map((composition) => ({composition, frame: 1})),
		columns: 2,
		testId: 'svg-filter-regions',
	});
});

test('SVG filter surfaces release bitmap storage (KINO-7772)', () => {
	const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
	svg.innerHTML =
		'<filter id="filter-disposal" filterUnits="userSpaceOnUse" x="-2" y="-2" width="14" height="14"><feGaussianBlur stdDeviation="1" /></filter>';
	document.body.append(svg);
	try {
		const source = new OffscreenCanvas(10, 10);
		const layer = applySvgFilterToPrecomposedCanvas({
			source,
			scale: 1,
			sourceRect: new DOMRect(0, 0, 10, 10),
			filter: 'url(#filter-disposal)',
			ownerDocument: document,
		});
		const clone = document.querySelector('[id^="remotion-filter-"]')!;
		expect(clone).not.toBeNull();
		layer![Symbol.dispose]();
		expect(clone.isConnected).toBe(false);
		expect(layer!.canvas.width).toBe(0);
		expect(layer!.canvas.height).toBe(0);
	} finally {
		svg.remove();
	}
});

test('retains CSS and SVG filter containing blocks', async (t) => {
	if (!('filter' in OffscreenCanvasRenderingContext2D.prototype)) {
		t.skip();
		return;
	}

	await testCompositions({
		scale: null,
		cases: [
			svgFilterContainingBlockReference,
			filterContainingBlockReference,
		].map((composition) => ({composition, frame: 1})),
		columns: 2,
		testId: 'filter-containing-blocks',
	});
});

// PR #13037: capture must preserve geometry and restore the authored priority.
test('preserves SVG filter containing-block geometry and priority during capture', () => {
	const root = document.createElement('div');
	root.style.cssText = 'position:fixed;left:0;top:0;width:400px;height:200px';
	const parent = document.createElement('div');
	parent.style.cssText = 'margin-left:100px;width:100px;height:80px';
	parent.style.setProperty(
		'filter',
		'url(#containing-block-restore)',
		'important',
	);
	const child = document.createElement('div');
	child.style.cssText =
		'position:absolute;left:10px;top:10px;width:20px;height:20px';
	parent.append(child);
	root.append(parent);
	document.body.append(root);
	const authored = parent.style.getPropertyValue('filter');
	const before = child.getBoundingClientRect().toJSON();
	try {
		{
			using capture = calculateTransforms({
				layoutTranslation: null,
				filterHandled: null,
				textMeasurement: null,
				element: parent,
				rootElement: root,
				transformStyleCache: new WeakMap(),
				isolated: false,
			});
			expect(capture.precompositing.needsFilterPrecompositing).not.toBeNull();
			expect(child.getBoundingClientRect().toJSON()).toEqual(before);
		}

		expect(parent.style.getPropertyValue('filter')).toBe(authored);
		expect(parent.style.getPropertyPriority('filter')).toBe('important');
	} finally {
		root.remove();
	}
});

// PR #13037: capture must preserve geometry and restore the authored priority.
test('preserves filter containing-block geometry and priority during capture', () => {
	const root = document.createElement('div');
	root.style.cssText = 'position:fixed;left:0;top:0;width:400px;height:200px';
	const parent = document.createElement('div');
	parent.style.cssText = 'margin-left:100px;width:100px;height:80px';
	parent.style.setProperty(
		'filter',
		'drop-shadow(0px 0px 0px red)',
		'important',
	);
	const child = document.createElement('div');
	child.style.cssText =
		'position:absolute;left:10px;top:10px;width:20px;height:20px';
	parent.append(child);
	root.append(parent);
	document.body.append(root);
	const authored = parent.style.getPropertyValue('filter');
	const before = child.getBoundingClientRect().toJSON();
	try {
		{
			using capture = calculateTransforms({
				layoutTranslation: null,
				filterHandled: null,
				textMeasurement: null,
				element: parent,
				rootElement: root,
				transformStyleCache: new WeakMap(),
				isolated: false,
			});
			expect(capture.precompositing.needsFilterPrecompositing).not.toBeNull();
			expect(child.getBoundingClientRect().toJSON()).toEqual(before);
		}

		expect(parent.style.getPropertyValue('filter')).toBe(authored);
		expect(parent.style.getPropertyPriority('filter')).toBe('important');
	} finally {
		root.remove();
	}
});

test('paints SVG shadows outside the source at export scale', async (t) => {
	if (!('filter' in CanvasRenderingContext2D.prototype)) {
		t.skip();
		return;
	}

	for (const scale of [1, 2])
		await expectNativePixels({
			composition: compactShadowGraphs,
			frame: 0,
			scale,
		});
});

test('keeps color operations in order around an SVG shadow', async () => {
	const filters = [
		'invert(1)',
		'opacity(0.5)',
		'brightness(0.8)',
		'grayscale(1)',
	];
	const composition = {
		id: 'shadow-color-order',
		width: 480,
		height: 240,
		fps: 30,
		durationInFrames: 1,
		component: () => (
			<div
				style={{
					position: 'relative',
					width: 480,
					height: 240,
					backgroundColor: 'white',
				}}
			>
				<svg width={0} height={0} style={{position: 'absolute'}}>
					<defs>
						<filter
							id="ordered-shadow"
							x="-40%"
							y="-40%"
							width="180%"
							height="180%"
							colorInterpolationFilters="sRGB"
						>
							<feDropShadow
								dx={12}
								dy={8}
								stdDeviation={0}
								floodColor="blue"
								floodOpacity={0.5}
							/>
						</filter>
					</defs>
				</svg>
				{filters.map((effect, row) =>
					[
						effect + ' url(#ordered-shadow)',
						'url(#ordered-shadow) ' + effect,
						effect + ' url(#ordered-shadow) invert(1)',
					].map((effectList, column) => (
						<div
							key={effectList}
							style={{
								position: 'absolute',
								left: column * 160 + 20,
								top: row * 60 + 6,
								width: 112,
								height: 40,
								backgroundColor: '#e35a12',
								filter: effectList,
							}}
						/>
					)),
				)}
			</div>
		),
	};
	await expectNativePixels({composition, frame: 0, scale: 1});
	expect(document.querySelector('[id^="remotion-backdrop-color-"]')).toBeNull();
});

test('scales SVG shadow offsets, blur radii and primitive bounds without editing the source', () => {
	const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
	svg.innerHTML =
		'<filter id="scaled-shadow" filterUnits="userSpaceOnUse" x="-10" y="-20" width="100" height="90"><feDropShadow dx="-3" dy="7" stdDeviation="2 4" x="-6" y="-8" width="80" height="60"/></filter>';
	document.body.append(svg);
	try {
		const read = (filterList = 'url(#scaled-shadow)') =>
			getSvgFilterGeometry({
				zoom: null,
				filter: filterList,
				ownerDocument: document,
				width: 80,
				height: 50,
			});
		expect(read('blur(2px) url(#scaled-shadow)')).toBeNull();
		expect(read('url(#scaled-shadow) drop-shadow(2px 2px red)')).toBeNull();
		expect(read('url(#scaled-shadow) url(#scaled-shadow)')).toBeNull();
		const source = svg.querySelector('feDropShadow')!;
		const original = source.outerHTML;
		using _layer = rebaseSvgFilter({
			primitiveOrigin: null,
			detached: false,
			geometry: read()!,
			scale: 2,
			ownerDocument: document,
		});
		const clone = document.querySelector(
			'[id^="remotion-filter-"] feDropShadow',
		)!;
		expect(
			['dx', 'dy', 'stdDeviation', 'x', 'y', 'width', 'height'].map((k) =>
				clone.getAttribute(k),
			),
		).toEqual(['-6', '14', '4 8', '8', '24', '160', '120']);
		expect(source.outerHTML).toBe(original);
		source.setAttribute('x', '10%');
		expect(read()).toBeNull();
	} finally {
		svg.remove();
	}
});

test('paints local SVG filter graphs without Canvas 2D filters', async (t) => {
	if ('filter' in CanvasRenderingContext2D.prototype) {
		t.skip();
		return;
	}

	for (const composition of [
		svgShadowGraphs,
		svgFilterReference,
		svgFilterReviewReference,
	]) {
		for (const frame of [0, 1]) {
			const reference = await captureNativeReference(composition, frame);
			const actual = await renderStillOnWeb({
				composition,
				frame,
				licenseKey: 'free-license',
				inputProps: {},
				allowHtmlInCanvas: false,
			});
			await expectExactPixels(
				composition,
				reference,
				await actual.blob({format: 'png'}),
			);
			expect(document.querySelector('[id^="remotion-filter-"]')).toBeNull();
		}
	}
});

test('cancelling SVG filter embedding leaves the source intact', async () => {
	const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
	svg.innerHTML = '<filter id="cancel-filter"><feOffset dx="1"/></filter>';
	document.body.append(svg);
	try {
		const source = new OffscreenCanvas(12, 12);
		const context = source.getContext('2d')!;
		context.fillRect(0, 0, 1, 1);
		const controller = new AbortController();
		const painting = drawSvgFilterImage({
			source,
			context,
			sourceRect: new DOMRect(0, 0, 12, 12),
			scale: 1,
			ownerDocument: document,
			origin: null,
			filter: 'url(#cancel-filter)',
			signal: controller.signal,
		});
		expect(document.querySelector('[id^="remotion-filter-"]')).toBeNull();
		controller.abort();
		await expect(painting).rejects.toThrow();
		expect(context.getImageData(0, 0, 1, 1).data[3]).toBe(255);
		expect(document.querySelector('[id^="remotion-filter-"]')).toBeNull();
	} finally {
		svg.remove();
	}
});

test('positions untransformed SVG filter regions and primitive bounds in WebKit', async (t) => {
	if ('filter' in CanvasRenderingContext2D.prototype) {
		t.skip();
		return;
	}

	const composition = {
		id: 'filter-coordinate-spaces',
		width: 360,
		height: 180,
		fps: 30,
		durationInFrames: 1,
		component: () => (
			<div style={{width: 360, height: 180, backgroundColor: 'white'}}>
				<svg width={0} height={0} style={{position: 'absolute'}}>
					<defs>
						<filter
							id="page-blur"
							filterUnits="userSpaceOnUse"
							x={-20}
							y={-20}
							width={140}
							height={120}
							colorInterpolationFilters="sRGB"
						>
							<feGaussianBlur stdDeviation={3} />
						</filter>
						<filter
							id="page-primitive"
							x="-20%"
							y="-25%"
							width="140%"
							height="150%"
							colorInterpolationFilters="sRGB"
						>
							<feGaussianBlur
								x={190}
								y={30}
								width={115}
								height={80}
								stdDeviation={3}
							/>
						</filter>
					</defs>
				</svg>
				<div
					style={{
						position: 'absolute',
						left: 40,
						top: 40,
						width: 100,
						height: 80,
						backgroundColor: 'red',
						filter: 'url(#page-blur)',
					}}
				/>
				<div
					style={{
						position: 'absolute',
						left: 220,
						top: 40,
						width: 100,
						height: 80,
						backgroundColor: 'blue',
						filter: 'url(#page-primitive)',
					}}
				/>
			</div>
		),
	};
	await expectNativePixels({composition, frame: 0, scale: 1});
});

test('loads the entire raster before applying an SVG shadow in WebKit', async (t) => {
	if ('filter' in CanvasRenderingContext2D.prototype) {
		t.skip();
		return;
	}

	// WebKit resamples a CSS-scaled filter differently from a higher
	// device scale. Compare both exports to the same physical layout.
	const reference = await captureNativeReference(wideSvgShadow, 0, {
		omitBackground: false,
	});
	for (const composition of [wideSvgShadow, halfSizeSvgShadow]) {
		const actual = await renderStillOnWeb({
			composition,
			frame: 0,
			scale: wideSvgShadow.width / composition.width,
			licenseKey: 'free-license',
			inputProps: {},
			allowHtmlInCanvas: false,
		});
		await expectExactPixels(
			composition,
			reference,
			await actual.blob({format: 'png'}),
		);
	}
});

test('positions page-relative and inset SVG filter regions in WebKit', async (t) => {
	if ('filter' in CanvasRenderingContext2D.prototype) {
		t.skip();
		return;
	}

	const composition = {
		id: 'grouped-offset-filter',
		width: 320,
		height: 220,
		durationInFrames: 1,
		fps: 30,
		component: () => (
			<div style={{width: 320, height: 220, backgroundColor: 'white'}}>
				<svg width={0} height={0} style={{position: 'absolute'}}>
					<defs>
						<filter
							id="grouped-offset"
							filterUnits="userSpaceOnUse"
							x={-20}
							y={-20}
							width={140}
							height={140}
							colorInterpolationFilters="sRGB"
						>
							<feOffset dx={-40} dy={-40} />
						</filter>
						<filter
							id="inset-offset"
							filterUnits="objectBoundingBox"
							x="20%"
							y="10%"
							width="40%"
							height="60%"
						>
							<feOffset dx={0} dy={8} />
						</filter>
						<filter
							id="hidden-flood"
							x="0%"
							y="0%"
							width="100%"
							height="100%"
							colorInterpolationFilters="sRGB"
						>
							<feFlood floodColor="blue" />
						</filter>
					</defs>
				</svg>
				{/* A flood produces pixels even without a source. Only the last group has a visible descendant. */}
				{['leaf', 'hidden', 'none', 'visible'].map((mode, index) => (
					<div
						key={mode}
						style={{
							position: 'absolute',
							top: 170,
							left: 10 + index * 50,
							width: 32,
							height: 32,
							backgroundColor: 'red',
							visibility: 'hidden',
							filter: 'url(#hidden-flood)',
						}}
					>
						{mode === 'leaf' ? null : (
							<div
								style={{
									width: 16,
									height: 16,
									backgroundColor: 'lime',
									visibility: mode === 'hidden' ? 'hidden' : 'visible',
									display: mode === 'none' ? 'none' : 'block',
								}}
							/>
						)}
					</div>
				))}
				{['offset', 'nested', 'suppressed'].map((mode, index) => {
					const source = (
						<div
							style={{
								position: 'absolute',
								inset: 4,
								background: 'lime',
								visibility: mode === 'suppressed' ? 'hidden' : 'visible',
							}}
						/>
					);
					return (
						<div
							key={mode}
							style={{
								position: 'absolute',
								left: 202 + index * 38,
								top: 170,
								width: 32,
								height: 32,
								visibility: 'hidden',
								filter:
									mode === 'offset'
										? 'url(#inset-offset)'
										: 'url(#hidden-flood)',
							}}
						>
							{mode === 'nested' ? (
								<div style={{position: 'absolute', inset: 0}}>{source}</div>
							) : (
								source
							)}
						</div>
					);
				})}
				{/* display: contents contributes text without an element box. */}
				{['A', ' ', ''].map((text, index) => (
					<div
						key={text}
						style={{
							position: 'absolute',
							left: 10 + index * 46,
							top: 10,
							width: 32,
							height: 32,
							visibility: 'hidden',
							filter: 'url(#hidden-flood)',
						}}
					>
						<span style={{display: 'contents', visibility: 'visible'}}>
							{text}
						</span>
					</div>
				))}
				{['visible', 'hidden'].map((show, index) => (
					<div
						key={show}
						style={{
							position: 'absolute',
							top: 10,
							left: 148 + index * 42,
							width: 32,
							height: 32,
							visibility: 'hidden',
							filter: 'url(#hidden-flood)',
						}}
					>
						<svg width={32} height={32} style={{display: 'block'}}>
							<style>
								{'defs[style] .flood-instance {visibility:hidden!important}'}
							</style>
							<defs>
								<rect
									className="flood-instance"
									id={'filter-instance-' + show}
									width={32}
									height={32}
									fill="lime"
									style={{
										visibility:
											'var(--show, var(--fallback, hidden))' as React.CSSProperties['visibility'],
									}}
								/>
							</defs>
							<use
								href={'#filter-instance-' + show}
								style={
									{
										'--show': show === 'hidden' ? show : undefined,
										'--fallback': 'var(--missing, visible)',
									} as React.CSSProperties
								}
							/>
						</svg>
					</div>
				))}
				{/* The two colors distinguish a shifted source from a shifted clip. */}
				<div
					style={{
						position: 'absolute',
						left: 200,
						top: 30,
						width: 100,
						height: 100,
						backgroundColor: 'red',
						filter: 'url(#inset-offset)',
					}}
				>
					<div style={{width: 50, height: 44, backgroundColor: 'lime'}} />
				</div>

				<div
					style={{
						position: 'absolute',
						left: 100,
						top: 100,
						width: 100,
						height: 100,
						opacity: 0.5,
					}}
				>
					<div
						style={{
							width: 100,
							height: 100,
							backgroundColor: 'red',
							filter: 'url(#grouped-offset)',
						}}
					/>
				</div>
			</div>
		),
	};
	await expectNativePixelsWithRounding({
		maxRgbDelta: 1,
		composition,
		frame: 0,
		scale: 1,
	});
});

test('individual translates establish local SVG filter coordinates in WebKit', async (t) => {
	if ('filter' in CanvasRenderingContext2D.prototype) {
		t.skip();
		return;
	}

	const composition = {
		id: 'translated-svg-filter',
		width: 800,
		height: 560,
		durationInFrames: 1,
		fps: 30,
		component: () => (
			<div style={{width: 800, height: 560, backgroundColor: 'white'}}>
				<svg width={0} height={0} style={{position: 'absolute'}}>
					<defs>
						<filter
							id="translated-offset"
							filterUnits="userSpaceOnUse"
							x={-20}
							y={-20}
							width={140}
							height={140}
						>
							<feOffset dx={40} dy={-14} />
						</filter>
					</defs>
				</svg>
				{/* Keep the transformed ancestor outside the opacity capture.
 A nonzero offset also checks that its origin isn't the child's. */}
				{[0, 40].map((left, i) => (
					<div
						key={left}
						style={{
							position: 'absolute',
							translate: '0px',
							left: 20,
							top: 180 + i * 150,
						}}
					>
						<div
							style={{
								position: 'relative',
								left,
								width: 100,
								height: 100,
								opacity: 0.5,
							}}
						>
							<div
								style={{
									width: 100,
									height: 100,
									backgroundColor: 'blue',
									filter: 'url(#translated-offset)',
								}}
							/>
						</div>
					</div>
				))}

				{['none', '0px', '8px 4px', '10% 10%'].map((translate, column) =>
					[
						{parent: false, opacity: 1},
						{parent: false, opacity: 0.5},
						{parent: true, opacity: 1},
						{parent: true, opacity: 0.5},
					].map(({opacity, parent}, row) => (
						<div
							key={translate + String(parent) + opacity}
							style={{
								position: 'absolute',
								left: 220 + column * 144,
								top: 20 + row * 140,
								width: 100,
								height: 100,
								opacity,
								translate: parent ? translate : undefined,
							}}
						>
							<div
								style={{
									width: 100,
									height: 100,
									translate: !parent ? translate : undefined,
									backgroundColor: 'red',
									filter: 'url(#translated-offset)',
								}}
							/>
						</div>
					)),
				)}
			</div>
		),
	};
	await expectNativePixelsWithRounding({
		maxRgbDelta: 1,
		composition,
		frame: 0,
		scale: 1,
	});
});

const aliasCases = [
	'multi-input',
	'typed-local',
	'layers',
	'shadowed',
	'empty',
	'space',
	'rollback',
	'inline',
	'chain',
	'parent-chain',
	'sheet-chain',
	'animated',
	'start',
	'middle',
	'ease',
	'registered',
	'priority',
];
test.for(aliasCases)(
	'retains the %s visibility alias on a nested use',
	async (mode) => {
		const original =
			mode === 'multi-input'
				? '--show:var(--a,hidden) var(--b,hidden)'
				: mode === 'typed-local'
					? '--unused:hidden'
					: mode === 'shadowed'
						? '--mid:hidden'
						: ['space', 'empty', 'animated', 'registered'].includes(mode)
							? '--show:var(--outer,hidden)'
							: mode.endsWith('-chain')
								? '--show:var(--mid,hidden)'
								: mode === 'chain'
									? '--show:var(--mid,hidden);--mid:var(--outer,hidden)'
									: '--show:var(--unused,hidden)';
		const rules: Record<string, string> = {
			'typed-local':
				'@property --outer {syntax:"visible | hidden"; inherits:true; initial-value:hidden} .nested-rollback {--show:var(--outer,hidden);--outer:visible}',
			layers:
				'@layer low,high; @layer high {@keyframes reveal {from,to {--show:var(--outer,hidden)}}} @layer low {@keyframes reveal {from,to {--show:hidden}}} .nested-rollback {animation:reveal 1s linear paused}',
			shadowed:
				'#rollback-group {--show:var(--mid,hidden);--mid:var(--outer,visible)}',
			start:
				'@keyframes changing {from {--show:var(--outer,hidden)} to {--show:hidden}} .nested-rollback {animation:changing 1s linear paused}',
			middle:
				'@keyframes changing {from,to {--show:hidden} 40% {--show:var(--outer,hidden)}} .nested-rollback {animation:changing 1s linear -0.5s paused}',
			ease: '@keyframes changing {from {--show:hidden;animation-timing-function:steps(1,start)} to {--show:var(--outer,hidden)}} .nested-rollback {animation:changing 1s linear -0.25s paused}',
			priority:
				'@keyframes block-use {from,to {--show:var(--unused,hidden)}} .nested-rollback {animation:block-use 1s linear paused;--show:var(--outer,hidden)!important}',
			animated:
				'@keyframes reveal-use {from,to {--show:var(--outer,visible)}} .nested-rollback {animation:reveal-use 1s linear paused}',
			registered:
				'@property --outer {syntax:"visible | hidden"; inherits:true; initial-value:hidden}',
			'sheet-chain': '#rollback-group {--mid: var(--outer,hidden)}',
			inline: `use[style="${original}"] {--show:var(--outer,hidden) !important}`,
			rollback:
				'@layer lower, higher; @layer lower {.nested-rollback {--show:var(--outer,hidden)}} @layer higher {.nested-rollback {--show:revert-layer}}',
		};
		const nodes = new Set<SVGUseElement>();
		const composition = {
			id: 'rollback-instance',
			width: 48,
			height: 24,
			durationInFrames: 1,
			fps: 30,
			component: () => (
				<div style={{backgroundColor: 'white', width: 48, height: 24}}>
					<style>{rules[mode]}</style>
					<svg width={48} height={24}>
						{mode === 'space' ? (
							<style>{'defs[style] rect {visibility:hidden!important}'}</style>
						) : null}
						<defs>
							<rect
								id="rollback-shape"
								width={24}
								height={24}
								fill="lime"
								visibility="var(--show,hidden)"
							/>
							<g
								id="rollback-group"
								style={
									mode === 'parent-chain'
										? ({'--mid': 'var(--outer,hidden)'} as React.CSSProperties)
										: undefined
								}
							>
								<use
									ref={(node) => {
										if (node && mode !== 'rollback') {
											node.setAttribute('style', original);
											nodes.add(node);
										}
									}}
									className="nested-rollback"
									href="#rollback-shape"
								/>
							</g>
						</defs>
						<use
							href="#rollback-group"
							visibility={mode === 'multi-input' ? 'hidden' : undefined}
							style={
								mode === 'multi-input'
									? ({
											'--a': 'visible',
											'--b': 'var(--missing,)',
										} as React.CSSProperties)
									: mode === 'animated'
										? undefined
										: ({
												'--outer':
													mode === 'space'
														? 'var(--missing, visible)'
														: mode === 'empty'
															? 'var(--missing,)'
															: 'visible',
											} as React.CSSProperties)
							}
						/>
						<use
							href="#rollback-group"
							visibility={mode === 'multi-input' ? 'hidden' : undefined}
							x={24}
							style={{'--outer': 'hidden'} as React.CSSProperties}
						/>
					</svg>
				</div>
			),
		};
		const result = await renderStillOnWeb({
			composition,
			frame: 0,
			inputProps: {},
			licenseKey: 'free-license',
			allowHtmlInCanvas: false,
		});
		if (mode !== 'rollback') {
			expect(nodes.size).toBeGreaterThan(0);
			for (const node of nodes)
				expect(node.getAttribute('style')).toBe(original);
		}

		const ctx = (await result.canvas()).getContext('2d')!;
		expect(Array.from(ctx.getImageData(12, 12, 1, 1).data)).toEqual([
			0, 255, 0, 255,
		]);
		expect(Array.from(ctx.getImageData(36, 12, 1, 1).data)).toEqual(
			mode === 'typed-local' ? [0, 255, 0, 255] : [255, 255, 255, 255],
		);
	},
);

test('resolves nested SVG instance visibility for each filtered frame', async (t) => {
	if (t.task.file.projectName !== 'webkit') return t.skip();
	const Component = () => {
		const frame = useCurrentFrame();
		return (
			<div style={{width: 1024, height: 32, background: 'white'}}>
				<style>
					{
						'#icon-local-constant {--value:visible;visibility:var(--value,hidden)} #icon-external-constant {visibility:visible} @layer base, override; @layer base {.rollback {--show:var(--outer,hidden)}} @layer override {.rollback {--show:revert-layer}} .instance-alias { --show: var(--outer, hidden) } #instance-defs { --show: hidden !important }'
					}
				</style>
				<svg style={{position: 'absolute'}} width={0} height={0}>
					<defs>
						<filter
							id="instance-flood"
							x="0%"
							y="0%"
							width="100%"
							height="100%"
						>
							<feFlood floodColor="blue" />
						</filter>
					</defs>
				</svg>
				{[
					'direct',
					'nested',
					'override',
					'alias',
					'hidden-use',
					'local',
					'hidden-group',
					'hidden-rect',
					'local-alias',
					'losing-inline',
					'losing-rule',
					'attribute',
					'parent-priority',
					'sheet-priority',
					'outer-template',
					'scoped-alias',
					'painted-use',
					'enclosing-alias',
					'inline-alias',
					'instance-display',
					'sheet-display',
					'nested-display',
					'group-alias',
					'group-layout',
					'suppressed-use',
					'constant',
					'external-constant',
					'local-constant',
					'parent-inputs',
					// WebKit still paints feFlood for a suppressed *nested* use.
					// Compare with hidden-use, where the painted use itself is hidden.
					'suppressed-inner',
					'variable-inner',
					'rollback-alias',
				].map((name, index) => (
					<div
						key={name}
						style={{
							position: 'absolute',
							top: 0,
							left: index * 32,
							width: 32,
							height: 32,
							visibility: 'hidden',
							filter: 'url(#instance-flood)',
						}}
					>
						<svg
							width={32}
							height={32}
							style={{display: frame === 1 ? 'none' : 'block'}}
						>
							{name === 'sheet-display' ? (
								<style>
									{'#icon-sheet-display {display:var(--layout,none)}'}
								</style>
							) : null}
							{name === 'losing-inline' ? (
								<style>
									{'#icon-losing-inline{visibility:hidden!important}'}
								</style>
							) : null}
							{name === 'losing-rule' ? (
								<style>
									{
										'#icon-losing-rule{visibility:var(--show,hidden)} #icon-losing-rule{visibility:hidden!important}'
									}
								</style>
							) : null}
							<defs
								ref={(node) => {
									if (name === 'parent-inputs') {
										node?.style.setProperty(
											'--show',
											'var(--other,hidden)',
											'important',
										);
										node?.style.setProperty('--other', 'visible', 'important');
									}

									if (name === 'parent-priority')
										node?.style.setProperty('--show', 'hidden', 'important');
								}}
								display={
									name === 'parent-inputs' || name.endsWith('constant')
										? 'none'
										: undefined
								}
								id={name === 'sheet-priority' ? 'instance-defs' : undefined}
							>
								{name === 'enclosing-alias' ? (
									<g
										id="alias-template"
										style={
											{'--show': 'var(--outer,hidden)'} as React.CSSProperties
										}
									>
										<rect
											id="alias-part"
											width={32}
											height={32}
											fill="lime"
											visibility="var(--show,hidden)"
										/>
									</g>
								) : null}
								{name === 'suppressed-use' ? (
									<g display={frame === 2 ? 'inline' : 'none'}>
										<use
											href="#icon-suppressed-use"
											style={{'--show': 'visible'} as React.CSSProperties}
										/>
									</g>
								) : null}
								{name === 'outer-template' ? (
									<g id="enclosing-template">
										<rect
											id="inner-part"
											width={32}
											height={32}
											fill="lime"
											visibility="var(--show,hidden)"
										/>
									</g>
								) : null}
								{name === 'scoped-alias' ? (
									<g id="alias-parent">
										<use
											className="instance-alias"
											href="#group-scoped-alias"
										/>
									</g>
								) : null}
								<rect
									visibility={
										name === 'constant'
											? 'visible'
											: name === 'attribute'
												? 'var(--show,hidden)'
												: undefined
									}
									id={'icon-' + name}
									display={
										name === 'nested-display' || name === 'group-layout'
											? 'var(--layout,none)'
											: name === 'instance-display'
												? 'var(--display,none)'
												: name === 'hidden-rect'
													? 'none'
													: undefined
									}
									style={{
										...(name === 'local-alias'
											? {'--show': 'var(--outer,hidden)'}
											: {}),
										...(name === 'local' ? {'--show': 'hidden'} : {}),
										visibility:
											name.endsWith('constant') ||
											name === 'losing-rule' ||
											name === 'attribute'
												? undefined
												: ((name === 'parent-inputs'
														? 'var(--show,var(--other,hidden))'
														: 'var(--show, hidden)') as React.CSSProperties['visibility']),
									}}
									width={32}
									height={32}
									fill="lime"
								/>
								<g
									id={'group-' + name}
									style={
										name === 'group-layout'
											? ({
													'--layout': 'var(--outer,none)',
												} as React.CSSProperties)
											: name === 'group-alias'
												? ({
														'--show': 'var(--outer,hidden)',
													} as React.CSSProperties)
												: undefined
									}
									display={name === 'hidden-group' ? 'none' : undefined}
								>
									<use
										display={
											name === 'suppressed-inner'
												? 'none'
												: name === 'variable-inner'
													? 'var(--nested-display,none)'
													: undefined
										}
										className={
											name === 'rollback-alias'
												? 'rollback'
												: name === 'alias'
													? 'instance-alias'
													: undefined
										}
										id={name === 'group-alias' ? 'group-part' : undefined}
										href={'#icon-' + name}
										style={
											name === 'nested-display'
												? ({'--layout': 'block'} as React.CSSProperties)
												: name === 'inline-alias'
													? ({
															'--show': 'var(--outer,hidden)',
														} as React.CSSProperties)
													: name === 'scoped-alias'
														? ({'--outer': 'hidden'} as React.CSSProperties)
														: name === 'override'
															? ({'--show': 'hidden'} as React.CSSProperties)
															: undefined
										}
									/>
								</g>
							</defs>
							{name === 'suppressed-use' ? (
								<g display={frame === 2 ? 'inline' : 'none'}>
									<use
										href="#icon-suppressed-use"
										style={{'--show': 'visible'} as React.CSSProperties}
									/>
								</g>
							) : null}
							{name === 'group-alias' && frame === 2 ? (
								<use href="#group-part" display="none" />
							) : null}
							{name === 'outer-template' ? (
								<use href="#inner-part" display="none" />
							) : null}
							{name === 'painted-use' ? (
								<use href="#direct-instance" display="none" />
							) : null}
							{name === 'enclosing-alias' ? (
								<use href="#alias-part" display="none" />
							) : null}
							{name !== 'suppressed-use' ? (
								<use
									id={name === 'painted-use' ? 'direct-instance' : undefined}
									display={name === 'hidden-use' ? 'none' : undefined}
									href={
										name === 'enclosing-alias'
											? '#alias-template'
											: name === 'outer-template'
												? '#enclosing-template'
												: name === 'scoped-alias'
													? '#alias-parent'
													: (index === 0 ||
														name === 'painted-use' ||
														name === 'instance-display'
															? '#icon-'
															: '#group-') + name
									}
									style={
										{
											...(name === 'parent-inputs'
												? {'--other': 'hidden'}
												: {}),
											...(name === 'variable-inner'
												? {'--nested-display': frame === 0 ? 'inline' : 'none'}
												: {}),
											...(name === 'group-layout' ? {'--outer': 'block'} : {}),
											...(name === 'sheet-display'
												? {'--layout': 'block'}
												: {}),
											...(name === 'instance-display'
												? {'--display': frame === 0 ? 'block' : 'none'}
												: {}),
											[name.endsWith('alias') ? '--outer' : '--show']:
												'visible',
										} as React.CSSProperties
									}
								/>
							) : null}
						</svg>
					</div>
				))}
			</div>
		);
	};

	const composition = {
		id: 'filter-instances',
		component: Component,
		width: 1024,
		height: 32,
		durationInFrames: 3,
		fps: 30,
	};
	const frames = await renderFramesOnWeb({
		composition,
		frames: [0, 1, 2],
		licenseKey: 'free-license',
		inputProps: {},
		allowHtmlInCanvas: false,
	});
	expect(frames).toHaveLength(3);
	for (const [i, frame] of frames.entries()) {
		const reference = await captureNativeReference(composition, i, {
			omitBackground: false,
		});
		await expectExactPixels(
			composition,
			reference,
			await frame.blob({format: 'png'}),
		);
	}
});

test('keeps the expanded filter region under a centered scale in WebKit', async (t) => {
	if (t.task.file.projectName !== 'webkit') return t.skip();
	const composition = {
		id: 'scaled-filter-region',
		width: 800,
		height: 400,
		durationInFrames: 1,
		fps: 30,
		component: () => (
			<div style={{width: 800, height: 400, background: 'white'}}>
				<svg width={0} height={0} style={{position: 'absolute'}}>
					<defs>
						<filter
							id="scaled-offset"
							filterUnits="userSpaceOnUse"
							x={0}
							y={0}
							width={140}
							height={140}
						>
							<feOffset dx={40} dy={40} />
						</filter>
					</defs>
				</svg>
				{['layer', 'parent'].map((target, index) => {
					const layer = (
						<div
							style={{
								width: 100,
								height: 100,
								transform: target === 'layer' ? 'scale(2)' : 'none',
								backgroundColor: 'red',
								filter: 'url(#scaled-offset)',
							}}
						/>
					);
					return (
						<div
							key={target}
							style={{
								position: 'absolute',
								left: 100 + 400 * index,
								top: 100,
								width: 100,
								height: 100,
								opacity: 0.5,
							}}
						>
							{target === 'parent' ? (
								<div style={{transform: 'scale(2)'}}>{layer}</div>
							) : (
								layer
							)}
						</div>
					);
				})}
			</div>
		),
	};
	await expectNativePixelsWithRounding({
		maxRgbDelta: 1,
		composition,
		frame: 0,
		scale: 1,
	});
});

test('keeps overflowing sources until SVG offsets move them into the filter region', async (t) => {
	if (t.task.file.projectName !== 'webkit') return t.skip();
	const composition = {
		id: 'overflow-filter',
		width: 480,
		height: 240,
		durationInFrames: 1,
		fps: 30,
		component: () => (
			<div style={{width: 480, height: 240, backgroundColor: 'white'}}>
				{[true, false].map((horizontal, index) => (
					<div
						key={horizontal ? 'horizontal' : 'vertical'}
						style={{position: 'absolute', left: 240 * index, top: 0}}
					>
						<svg width={0} height={0} style={{position: 'absolute'}}>
							<defs>
								<filter
									id={'bring-back-' + index}
									x="0%"
									y="0%"
									width="100%"
									height="100%"
								>
									<feOffset
										dx={horizontal ? -150 : 0}
										dy={horizontal ? 0 : -150}
									/>
								</filter>
							</defs>
						</svg>
						<div
							style={{
								position: 'absolute',
								left: 20,
								top: 20,
								width: 100,
								height: 100,
								filter: 'url(#bring-back-' + index + ')',
							}}
						>
							<div
								style={{
									position: 'absolute',
									top: horizontal ? 0 : 150,
									left: horizontal ? 150 : 0,
									width: 20,
									height: 20,
									backgroundColor: 'red',
								}}
							/>
						</div>
					</div>
				))}
			</div>
		),
	};
	await expectNativePixels({composition, frame: 0, scale: 1});
});

test.for([cssFilterGrid, filteredGroup, nestedBlur])(
	'matches native CSS filters without canvas filters ($id)',
	async (composition, t) => {
		if ('filter' in OffscreenCanvasRenderingContext2D.prototype) {
			t.skip();
			return;
		}

		const reference = await captureNativeReference(composition, 0, {
			omitBackground: false,
		});
		const actual = await (
			await renderStillOnWeb({
				composition,
				frame: 0,
				licenseKey: 'free-license',
				inputProps: {},
				allowHtmlInCanvas: false,
			})
		).blob({format: 'png'});
		expect((await countNativePixels(reference, actual)).mismatchedPixels).toBe(
			0,
		);
	},
);

test('cancelling CSS filter encoding leaves the original layer intact', async () => {
	const context = new OffscreenCanvas(32, 32).getContext('2d')!;
	context.fillStyle = 'red';
	context.fillRect(0, 0, 32, 32);
	const controller = new AbortController();
	const painting = drawCssFilterImage({
		filter: 'invert(1)',
		ownerDocument: document,
		context,
		signal: controller.signal,
	});
	controller.abort();
	await expect(painting).rejects.toThrow();
	expect(Array.from(context.getImageData(0, 0, 1, 1).data)).toEqual([
		255, 0, 0, 255,
	]);
});

test('matches WebKit flood output when an ancestor suppresses an SVG instance', async (t) => {
	if (t.task.file.projectName !== 'webkit') return t.skip();
	const composition = {
		id: 'suppressed-instance',
		width: 96,
		height: 32,
		durationInFrames: 1,
		fps: 30,
		component: () => (
			<div style={{width: 96, height: 32, background: 'white'}}>
				<svg width={0} height={0} style={{position: 'absolute'}}>
					<defs>
						<filter
							id="suppressed-flood"
							x="0%"
							y="0%"
							width="100%"
							height="100%"
						>
							<feFlood floodColor="blue" />
						</filter>
					</defs>
				</svg>
				{['group', 'use', 'visible'].map((mode, index) => (
					<div
						key={mode}
						style={{
							position: 'absolute',
							left: index * 32,
							top: 0,
							width: 32,
							height: 32,
							visibility: 'hidden',
							filter: 'url(#suppressed-flood)',
						}}
					>
						<svg width={32} height={32} style={{display: 'block'}}>
							<defs>
								<rect
									id={'shape-' + mode}
									width={32}
									height={32}
									visibility="var(--show,hidden)"
								/>
							</defs>
							<g display={mode === 'group' ? 'none' : undefined}>
								<use
									display={mode === 'use' ? 'none' : undefined}
									href={'#shape-' + mode}
									style={{'--show': 'visible'} as React.CSSProperties}
								/>
							</g>
						</svg>
					</div>
				))}
			</div>
		),
	};
	await expectNativePixels({composition, frame: 0, scale: 1});
});

test('resolves inherited visibility and CSS resets at the painted use', async (t) => {
	if (t.task.file.projectName !== 'webkit') return t.skip();
	const composition = {
		id: 'visibility-reset',
		width: 384,
		height: 32,
		fps: 30,
		durationInFrames: 1,
		component: () => (
			<div style={{background: 'white', width: 384, height: 32}}>
				<svg width={0} height={0} style={{position: 'absolute'}}>
					<defs>
						<filter id="reset-flood" x="0%" y="0%" width="100%" height="100%">
							<feFlood floodColor="blue" />
						</filter>
					</defs>
				</svg>
				{[
					'inline',
					'sheet',
					'inherit',
					'fallback',
					'selector',
					'chain',
					'nested',
					'empty',
					'empty-layout',
					'initial',
					'animated-visible',
					'animated-hidden',
				].map((mode, i) => (
					<div
						key={mode}
						style={{
							position: 'absolute',
							top: 0,
							left: i * 32,
							width: 32,
							height: 32,
							visibility: 'hidden',
							filter: 'url(#reset-flood)',
						}}
					>
						<svg width={32} height={32}>
							{mode.startsWith('animated-') ? (
								<style>
									{'@keyframes show-icon {from,to{visibility:var(--show,hidden)}} #reset-' +
										mode +
										' {animation:show-icon 1s linear paused}'}
								</style>
							) : null}
							{mode === 'sheet' ? (
								<style>{'#reset-sheet {all:initial}'}</style>
							) : null}
							{mode === 'selector' ? (
								<style>
									{
										'#parent-selector {--show:hidden!important} #parent-selector[style] rect {visibility:hidden!important}'
									}
								</style>
							) : null}
							<defs
								ref={(node) => {
									if (mode === 'empty')
										node?.style.setProperty('--show', 'initial', 'important');
								}}
								id={'parent-' + mode}
								display="none"
								style={mode === 'inline' ? {display: 'none'} : undefined}
								visibility={
									mode === 'inherit' || mode === 'fallback'
										? 'visible'
										: undefined
								}
							>
								{mode === 'inline' || mode === 'sheet' ? (
									<g
										id={'reset-' + mode}
										style={mode === 'inline' ? {all: 'initial'} : undefined}
									>
										<rect width={32} height={32} />
									</g>
								) : (
									<rect
										id={'reset-' + mode}
										display={
											mode === 'empty-layout' ? 'var(--layout,none)' : undefined
										}
										width={32}
										height={32}
										visibility={
											mode.startsWith('animated-')
												? undefined
												: mode === 'initial' || mode === 'empty'
													? 'var(--show,visible)'
													: ['inherit', 'nested'].includes(mode)
														? 'inherit'
														: mode === 'fallback'
															? 'var(--absent,inherit)'
															: 'var(--show,hidden)'
										}
									/>
								)}
								{mode === 'nested' ? (
									<use
										id="visible-nested"
										visibility="visible"
										href="#reset-nested"
									/>
								) : null}
								{mode === 'empty-layout' ? (
									<use
										id="nested-empty-layout"
										href="#reset-empty-layout"
										style={
											{'--layout': 'var(--missing,)'} as React.CSSProperties
										}
									/>
								) : null}
								{mode === 'chain' ? (
									<use
										id="nested-chain"
										href="#reset-chain"
										style={
											{
												'--show': 'var(--mid,hidden)',
												'--mid': 'var(--outer,hidden)',
											} as React.CSSProperties
										}
									/>
								) : null}
							</defs>
							<use
								href={
									mode === 'empty-layout'
										? '#nested-empty-layout'
										: mode === 'nested'
											? '#visible-nested'
											: mode === 'chain'
												? '#nested-chain'
												: '#reset-' + mode
								}
								style={
									{
										'--show':
											mode === 'initial'
												? 'initial'
												: mode === 'animated-hidden'
													? 'hidden'
													: mode === 'empty'
														? 'var(--missing,)'
														: 'visible',
										'--outer': 'visible',
									} as React.CSSProperties
								}
							/>
						</svg>
					</div>
				))}
			</div>
		),
	};
	await expectNativePixels({composition, frame: 0, scale: 1});
});

test.for(['outer', 'fallback'])(
	'keeps captured inputs for %s visibility aliases',
	async (mode, t) => {
		if (t.task.file.projectName !== 'webkit') return t.skip();
		const composition = {
			id: 'filtered-constant',
			width: 32,
			height: 32,
			durationInFrames: 1,
			fps: 30,
			component: () => (
				<div style={{background: 'white', width: 32, height: 32}}>
					<style>
						{
							'.constant-svg {transform:translateX(1px)} .constant-svg[style] use {--layout:none!important;--gate:hidden!important}'
						}
					</style>
					<svg style={{position: 'absolute'}} width={0} height={0}>
						<defs>
							<filter
								id="constant-flood"
								x="0%"
								y="0%"
								width="100%"
								height="100%"
							>
								<feFlood floodColor="blue" />
							</filter>
						</defs>
					</svg>
					<div
						style={{
							position: 'absolute',
							inset: 0,
							visibility: 'hidden',
							filter: 'url(#constant-flood)',
						}}
					>
						<svg className="constant-svg" width={32} height={32}>
							<defs>
								<rect
									id="constant-shape"
									width={30}
									height={30}
									visibility="var(--show,hidden)"
									display="var(--layout,none)"
								/>
								<g id="constant-icon">
									<use
										href="#constant-shape"
										style={
											{
												'--layout': 'block',
												'--gate': 'visible',
												'--show':
													mode === 'fallback'
														? 'var(--outer,var(--gate,hidden))'
														: 'var(--outer,hidden)',
											} as React.CSSProperties
										}
									/>
								</g>
							</defs>
							<use
								href="#constant-icon"
								style={
									mode === 'outer'
										? ({'--outer': 'visible'} as React.CSSProperties)
										: undefined
								}
							/>
						</svg>
					</div>
				</div>
			),
		};
		const actual = await (
			await renderStillOnWeb({
				composition,
				frame: 0,
				inputProps: {},
				licenseKey: 'free-license',
				allowHtmlInCanvas: false,
			})
		).blob({format: 'png'});
		const ref = await captureNativeReference(composition, 0, {
			omitBackground: false,
		});
		expect((await countNativePixels(ref, actual)).mismatchedPixels).toBe(0);
	},
);

test.for(['namespaced-rule', 'nested-target', 'shorthand', 'name', 'inline'])(
	'preserves painted instance inputs for %s',
	async (mode, t) => {
		if (t.task.file.projectName !== 'webkit') return t.skip();
		const composition = {
			...filter,
			id: 'svg-use-probe',
			width: 64,
			height: 32,
			durationInFrames: 1,
			component: () => (
				<div style={{width: 64, height: 32, background: 'white'}}>
					<svg width={0} height={0} style={{position: 'absolute'}}>
						<defs>
							<filter id="probe-flood" x="0%" y="0%" width="100%" height="100%">
								<feFlood floodColor="blue" />
							</filter>
						</defs>
					</svg>
					{['show', 'hide'].map((motion, i) => (
						<div
							key={motion}
							style={{
								position: 'absolute',
								top: 0,
								left: i * 32,
								width: 32,
								height: 32,
								visibility: 'hidden',
								filter: 'url(#probe-flood)',
							}}
						>
							<svg width={32} height={32}>
								{mode === 'namespaced-rule' ? (
									<style>
										{
											'@namespace s url(http://www.w3.org/2000/svg); s|rect#probe-show {visibility:visible}'
										}
									</style>
								) : null}
								{mode !== 'nested-target' ? (
									<style>
										{'@keyframes show {from,to{visibility:visible}} @keyframes hide {from,to{visibility:hidden}} #probe-' +
											motion +
											'{' +
											(mode === 'name'
												? 'animation-name:var(--motion,hide);animation-duration:1s;animation-play-state:paused'
												: mode === 'shorthand'
													? 'animation:var(--motion,hide) 1s linear paused'
													: '') +
											'}'}
									</style>
								) : null}
								<defs display="none">
									<rect
										id={'probe-' + motion}
										width={32}
										height={32}
										visibility={
											mode === 'nested-target'
												? 'var(--show,hidden)'
												: undefined
										}
										style={
											mode === 'inline'
												? {animation: 'var(--motion,hide) 1s linear paused'}
												: undefined
										}
									/>
									{mode === 'nested-target' ? (
										<g id={'group-' + motion}>
											<use id={'part-' + motion} href={'#probe-' + motion} />
										</g>
									) : null}
								</defs>
								{mode === 'nested-target' ? (
									<use display="none" href={'#part-' + motion} />
								) : null}
								<use
									href={
										(mode === 'nested-target' ? '#group-' : '#probe-') + motion
									}
									style={
										{
											'--motion': motion,
											'--show': motion === 'show' ? 'visible' : 'hidden',
										} as React.CSSProperties
									}
								/>
							</svg>
						</div>
					))}
				</div>
			),
		};
		const ref = await captureNativeReference(composition, 0, {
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
		expect((await countNativePixels(ref, actual)).mismatchedPixels).toBe(0);
	},
);

test.for([
	'namespace',
	'animation-delay',
	'animation-none',
	'animation-selected',
	'ancestor-namespace',
	'document-animation',
	'external-namespace',
	'important-motion',
	'initial-token',
	'dynamic-motion',
	'hidden-animation',
	'html-owner',
	'selector-reset',
])('preserves nested SVG use visibility through %s', async (mode, t) => {
	const dynamicBase =
		mode === 'animation-none' || mode === 'animation-selected';
	const inner = (
		<use
			className="alias-inner"
			href="#alias-box"
			style={
				dynamicBase
					? {
							animation:
								mode === 'animation-none'
									? 'var(--choose,none) 1s paused'
									: 'var(--choose,hide-alias) 1s paused',
						}
					: mode === 'animation-delay' ||
						  mode === 'external-namespace' ||
						  mode === 'important-motion' ||
						  mode === 'html-owner' ||
						  mode === 'namespace' ||
						  mode === 'dynamic-motion'
						? undefined
						: ({
								'--show':
									mode === 'ancestor-namespace'
										? 'var(--missing,visible)'
										: mode === 'document-animation' ||
											  mode === 'hidden-animation'
											? 'hidden'
											: 'var(--outer,hidden)',
							} as React.CSSProperties)
			}
		/>
	);
	const composition = {
		id: 'nested-svg-alias',
		width: 48,
		height: 24,
		fps: 30,
		durationInFrames: 1,
		component: () => (
			<div style={{width: 48, height: 24, background: 'white'}}>
				{mode === 'external-namespace' ? (
					<style>{'.alias-inner {--show:var(--outer,hidden)}'}</style>
				) : null}
				{mode === 'important-motion' ? (
					<style>{'.alias-inner {--show:visible!important}'}</style>
				) : null}
				{mode === 'selector-reset' ? (
					<style>
						{
							'.alias-icon {transform:translateX(0px)} .alias-icon[style] .alias-inner {--show:var(--other,hidden)!important}'
						}
					</style>
				) : null}
				{mode === 'document-animation' ? (
					<style>
						{'.alias-inner {animation:var(--animation,show-alias) 1s paused}'}
					</style>
				) : null}
				{dynamicBase ? <style>{'.alias-inner {--show:visible}'}</style> : null}
				<svg width={48} height={24} className="alias-icon">
					{mode === 'animation-delay' ? (
						<style>
							{
								'@keyframes reveal {from,to {--show:visible}} .alias-inner {animation:reveal 1s linear paused;animation-delay:var(--delay,1s)!important;--show:hidden}'
							}
						</style>
					) : null}
					{dynamicBase ? (
						<style>{'@keyframes hide-alias {from,to {--show:hidden}}'}</style>
					) : null}
					{mode === 'document-animation' ? (
						<style>{'@keyframes show-alias {from,to {--show:visible}}'}</style>
					) : null}
					{mode === 'ancestor-namespace' ? (
						<style>
							{
								'@namespace s url(http://www.w3.org/2000/svg); s|g {--show:var(--missing,hidden)!important}'
							}
						</style>
					) : null}
					{mode === 'external-namespace' ? (
						<style>
							{
								'@namespace s url(http://www.w3.org/2000/svg); s|circle.never {--show:hidden}'
							}
						</style>
					) : null}
					{mode === 'namespace' ? (
						<style>
							{
								'@namespace s url(http://www.w3.org/2000/svg); s|use.alias-inner {--show:var(--outer,hidden)}'
							}
						</style>
					) : null}
					{mode.endsWith('motion') ? (
						<style>
							{
								'@keyframes hide {from,to {--show:hidden}} @keyframes show {from,to {--show:visible}} .alias-inner {animation:var(--motion,hide) 1s linear paused}'
							}
						</style>
					) : null}

					{mode === 'hidden-animation' ? (
						<style>
							{
								'@keyframes alias-reveal {from,to {--show:var(--outer,hidden)}} .alias-inner {animation:alias-reveal 1s linear paused}'
							}
						</style>
					) : null}
					<defs display={mode === 'hidden-animation' ? 'none' : undefined}>
						<rect
							id="alias-box"
							width={24}
							height={24}
							fill="lime"
							visibility="var(--show,hidden)"
						/>
						<g id="alias-owner">
							{mode === 'html-owner' ? (
								<foreignObject width={24} height={24}>
									<div
										style={
											{'--show': 'var(--outer,hidden)'} as React.CSSProperties
										}
									>
										<svg width={24} height={24}>
											{inner}
										</svg>
									</div>
								</foreignObject>
							) : (
								inner
							)}
						</g>
					</defs>
					<use
						href={mode === 'initial-token' ? '#alias-box' : '#alias-owner'}
						style={
							mode === 'initial-token'
								? ({'--show': 'var(--missing,initial)'} as React.CSSProperties)
								: ({
										'--outer': 'visible',
										'--motion': 'show',
										...(mode === 'animation-delay' ? {'--delay': '-0.5s'} : {}),
										...(mode === 'animation-selected'
											? {'--choose': 'none'}
											: {}),
									} as React.CSSProperties)
						}
					/>
					<use
						href="#alias-owner"
						x={24}
						style={
							{
								'--outer': 'hidden',
								...(dynamicBase ? {'--choose': 'hide-alias'} : {}),
							} as React.CSSProperties
						}
					/>
				</svg>
			</div>
		),
	};
	const result = await renderStillOnWeb({
		composition,
		frame: 0,
		licenseKey: 'free-license',
		inputProps: {},
		allowHtmlInCanvas: false,
	});
	const ctx = (await result.canvas()).getContext('2d')!;
	const expected = new OffscreenCanvas(48, 24).getContext('2d')!;
	expected.fillStyle = 'white';
	expected.fillRect(0, 0, 48, 24);
	// Firefox paints the nested foreignObject. Chromium and WebKit
	// omit it from the native use instance.
	// All three engines use the hidden fallback for the custom property
	// whose var() fallback is the CSS-wide keyword initial.
	if (
		mode !== 'initial-token' &&
		(mode !== 'html-owner' || t.task.file.projectName === 'firefox')
	) {
		expected.fillStyle = 'lime';
		expected.fillRect(
			0,
			0,
			mode === 'important-motion' ||
				mode === 'ancestor-namespace' ||
				mode === 'document-animation'
				? 48
				: 24,
			24,
		);
	}

	const pixels = expected.getImageData(0, 0, 48, 24).data;
	expect(
		ctx.getImageData(0, 0, 48, 24).data.every((v, i) => v === pixels[i]),
	).toBe(true);
});

test('keeps the last use after copying CSSOM property registrations', async () => {
	const composition = {
		id: 'last-registered-use',
		width: 24,
		height: 24,
		fps: 30,
		durationInFrames: 1,
		component: () => (
			<svg width={24} height={24}>
				<style
					ref={(node) => {
						const sheet = node?.sheet;
						if (!sheet || sheet.cssRules.length) return;
						sheet.insertRule(
							'@property --show-last {syntax:"visible | hidden";inherits:true;initial-value:visible}',
						);
						sheet.insertRule('use:last-child {fill:red}');
					}}
				/>
				<defs>
					<rect
						id="last-icon"
						width={24}
						height={24}
						visibility="var(--show-last,hidden)"
					/>
				</defs>
				<use href="#last-icon" />
			</svg>
		),
	};
	const result = await renderStillOnWeb({
		composition,
		frame: 0,
		licenseKey: 'free-license',
		inputProps: {},
		allowHtmlInCanvas: false,
	});
	const ctx = (await result.canvas()).getContext('2d')!;
	expect(
		ctx
			.getImageData(0, 0, 24, 24)
			.data.every((v, i) => v === (i % 4 === 0 || i % 4 === 3 ? 255 : 0)),
	).toBe(true);
});

// Project the same local pixels with and without a filter. This isolates
// filter placement from the browser's antialiasing of the projected plane.
test.for(['invert', 'offset', 'flood'] as const)(
	'filters a projected group before applying perspective (%s)',
	async (effect) => {
		const render = async (explicit: boolean, scale: number) => {
			const transform =
				effect === 'flood' ? 'rotateY(60deg)' : 'translateZ(100px)';
			const invert = explicit && effect === 'invert';
			const offset = explicit && effect === 'offset';
			const flood = explicit && effect === 'flood';
			const composition = {
				id: 'projected-filter',
				width: 180,
				height: 180,
				durationInFrames: 1,
				fps: 30,
				component: () => (
					<div
						style={{
							width: 180,
							height: 180,
							backgroundColor: 'white',
							// At 60°, the near and far edges project to x=60 and x=105.
							// Keep all four corners on pixel boundaries at both scales.
							perspective: effect === 'flood' ? 60 * Math.sqrt(3) : 500,
						}}
					>
						<svg style={{position: 'absolute'}} width={0} height={0}>
							<defs>
								<filter
									id="projected"
									colorInterpolationFilters="sRGB"
									x="0%"
									y="0%"
									width="100%"
									height="100%"
								>
									{effect === 'invert' ? (
										<feColorMatrix
											type="matrix"
											values="-1 0 0 0 1 0 -1 0 0 1 0 0 -1 0 1 0 0 0 1 0"
										/>
									) : effect === 'offset' ? (
										<feOffset dx={16} />
									) : (
										<feFlood floodColor="blue" />
									)}
								</filter>
							</defs>
						</svg>
						<div
							style={{
								position: 'absolute',
								top: 50,
								left: 50,
								width: 80,
								height: 80,
								filter: explicit ? 'none' : 'url(#projected)',
								transform,
							}}
						>
							<div
								style={{
									marginLeft: offset ? 16 : 0,
									backgroundColor: flood ? 'blue' : invert ? 'cyan' : 'red',
								}}
							>
								<div
									style={{
										width: 40,
										height: 80,
										backgroundColor: flood
											? 'blue'
											: invert
												? 'magenta'
												: 'lime',
									}}
								/>
							</div>
						</div>
					</div>
				),
			};
			return (
				await renderStillOnWeb({
					composition,
					frame: 0,
					scale,
					licenseKey: 'free-license',
					inputProps: {},
					allowHtmlInCanvas: false,
				})
			).blob({format: 'png'});
		};

		for (const scale of [1, 2]) {
			const reference = await render(true, scale);
			const actual = await render(false, scale);
			expect(
				(await compareNativePixels(reference, actual)).mismatchedPixels,
			).toBe(0);
		}
	},
);
