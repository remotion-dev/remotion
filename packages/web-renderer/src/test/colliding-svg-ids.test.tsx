import {Player} from '@remotion/player';
import {flushSync} from 'react-dom';
import {createRoot} from 'react-dom/client';
import {AbsoluteFill, useCurrentFrame} from 'remotion';
import {expect, test} from 'vitest';
import {getSvgClipForPrecompositing} from '../drawing/clip-path';
import {scopeCollidingIds} from '../drawing/scope-colliding-ids';
import {getSvgFilterGeometry} from '../drawing/svg-filter-geometry';
import {renderStillOnWeb} from '../render-still-on-web';
import '../symbol-dispose';

const readPixels = async (blob: Blob, width: number, height: number) => {
	const bitmap = await createImageBitmap(blob);
	try {
		const canvas = new OffscreenCanvas(width, height);
		const ctx = canvas.getContext('2d')!;
		ctx.drawImage(bitmap, 0, 0);
		return ctx.getImageData(0, 0, width, height).data;
	} finally {
		bitmap.close();
	}
};

const countDifferentPixels = (a: Uint8ClampedArray, b: Uint8ClampedArray) => {
	expect(a.length).toBe(b.length);
	let different = 0;
	for (let i = 0; i < a.length; i += 4) {
		if (
			a[i] !== b[i] ||
			a[i + 1] !== b[i + 1] ||
			a[i + 2] !== b[i + 2] ||
			a[i + 3] !== b[i + 3]
		) {
			different++;
		}
	}

	return different;
};

const renderCompositionPixels = async ({
	component,
	frame,
	width,
	height,
	allowHtmlInCanvas,
}: {
	component: React.ComponentType;
	frame: number;
	width: number;
	height: number;
	allowHtmlInCanvas: boolean;
}) => {
	const still = await renderStillOnWeb({
		composition: {
			id: 'colliding-svg-ids-test',
			component,
			width,
			height,
			fps: 30,
			durationInFrames: 30,
		},
		frame,
		inputProps: {},
		licenseKey: 'free-license',
		allowHtmlInCanvas,
	});
	const blob = await still.blob({format: 'png'});
	return readPixels(blob, width, height);
};

const mountPlayer = (
	component: React.ComponentType,
	width: number,
	height: number,
) => {
	const host = document.createElement('div');
	document.body.appendChild(host);
	const root = createRoot(host);
	flushSync(() => {
		root.render(
			<Player
				acknowledgeRemotionLicense
				component={component}
				compositionWidth={width}
				compositionHeight={height}
				fps={30}
				durationInFrames={30}
				style={{width, height}}
			/>,
		);
	});
	return () => {
		root.unmount();
		host.remove();
	};
};

test('scopeCollidingIds is a fast-path no-op when there are no colliding or referenced IDs', (t) => {
	const prior = document.createElement('div');
	prior.innerHTML = '<div id="unreferenced-shared">prior</div>';
	const target = document.createElement('div');
	target.innerHTML =
		'<div id="unreferenced-shared">target</div><svg><defs><linearGradient id="unique-grad"><stop offset="0%" stop-color="red"/></linearGradient></defs><rect width="10" height="10" fill="url(#unique-grad)"/></svg>';
	document.body.append(prior, target);
	t.onTestFinished(() => {
		prior.remove();
		target.remove();
	});

	expect(scopeCollidingIds(target)).toBeNull();
	expect(target.querySelector('#unreferenced-shared')).not.toBeNull();
});

test('scopeCollidingIds rewrites colliding referenced IDs without mutating live <style> tags and restores DOM cleanly', (t) => {
	const prior = document.createElement('div');
	prior.innerHTML =
		'<svg><style>.s { fill: url(#shared-grad); }</style><defs><linearGradient id="shared-grad"/><mask id="shared-mask"/><g id="shared-sym"/></defs><rect class="s" width="10" height="10"/></svg>';
	const target = document.createElement('div');
	target.innerHTML =
		'<svg><style>#shared-grad stop { stop-color: rgb(220, 38, 38); } .s { fill: url(#shared-grad); }</style><defs><linearGradient id="shared-grad"><stop offset="0%"/></linearGradient><mask id="shared-mask"><rect width="10" height="10" fill="white"/></mask><g id="shared-sym"><rect width="5" height="5"/></g></defs><rect class="s" fill="url(#shared-grad)"/><use href="#shared-sym"/><use xlink:href="#shared-sym"/></svg><div class="ext-masked" style="mask-image: url(#shared-mask)"></div>';
	const extStyle = document.createElement('style');
	extStyle.textContent =
		'.ext-only { mask-image: url(#shared-mask); } .ext-only[style] { opacity: 0.1; } #shared-sym { fill: rgb(220, 38, 38); }';
	const extNode = document.createElement('div');
	extNode.className = 'ext-only';
	target.append(extNode);

	document.head.append(extStyle);
	document.body.append(prior, target);
	t.onTestFinished(() => {
		prior.remove();
		target.remove();
		extStyle.remove();
	});

	const originalHtml = target.innerHTML;
	const originalStyleText = target.querySelector('style')!.textContent;
	const initialSheets = document.adoptedStyleSheets.length;
	let firstScopedId: string | null = null;

	{
		using scoped = scopeCollidingIds(target);
		expect(scoped).not.toBeNull();

		const grad = target.querySelector('linearGradient')!;
		firstScopedId = grad.id;
		expect(firstScopedId).not.toBe('shared-grad');
		expect(document.getElementById(firstScopedId)).toBe(grad);

		const mask = target.querySelector('mask')!;
		expect(document.getElementById(mask.id)).toBe(mask);
		expect(target.querySelector('rect.s')!.getAttribute('fill')).toBe(
			`url(#${firstScopedId})`,
		);
		// Live <style> stays untouched so prior/<Player> elements never flicker.
		expect(target.querySelector('style')!.textContent).toBe(originalStyleText);
		expect(getComputedStyle(prior.querySelector('rect.s')!).fill).toContain(
			'#shared-grad',
		);
		expect(getComputedStyle(target.querySelector('rect.s')!).fill).toContain(
			`#${firstScopedId}`,
		);
		// Host and embedded #id rules still apply to the renamed nodes.
		expect(
			getComputedStyle(target.querySelector('linearGradient stop')!).stopColor,
		).toBe('rgb(220, 38, 38)');
		expect(getComputedStyle(target.querySelector('g')!).fill).toBe(
			'rgb(220, 38, 38)',
		);
		expect(target.querySelector('use')!.getAttribute('href')).toBe(
			`#${target.querySelector('g')!.id}`,
		);
		expect(extNode.hasAttribute('style')).toBe(false);
		expect(getComputedStyle(extNode).opacity).toBe('1');
		expect(getComputedStyle(extNode).maskImage).toContain(`#${mask.id}`);
		expect(document.adoptedStyleSheets.length).toBe(initialSheets + 1);
	}

	// Restored cleanly on dispose.
	expect(target.innerHTML).toBe(originalHtml);
	expect(document.adoptedStyleSheets.length).toBe(initialSheets);
	expect(extNode.hasAttribute('style')).toBe(false);

	// Reuses the same deterministic scoped ID on subsequent captures for caching.
	{
		using scopedAgain = scopeCollidingIds(target);
		expect(scopedAgain).not.toBeNull();
		expect(target.querySelector('linearGradient')!.id).toBe(firstScopedId);
	}

	expect(target.innerHTML).toBe(originalHtml);
});

test('renders frame-dependent SVG gradient, mask, clipPath, filter, and use correctly when <Player> is mounted', async (t) => {
	const width = 320;
	const height = 160;

	const Comp = () => {
		const frame = useCurrentFrame();
		const color = frame === 0 ? '#10b981' : '#ef4444';
		const endColor = frame === 0 ? '#059669' : '#f97316';
		const maskWidth = frame === 0 ? 70 : 35;
		const clipHeight = frame === 0 ? 70 : 35;
		const floodColor = frame === 0 ? '#16a34a' : '#7c3aed';
		const useColor = frame === 0 ? '#0ea5e9' : '#eab308';

		return (
			<AbsoluteFill
				style={{
					backgroundColor: '#f8fafc',
					flexDirection: 'row',
					alignItems: 'center',
					justifyContent: 'space-evenly',
					padding: 10,
				}}
			>
				<svg width={70} height={70}>
					<defs>
						<linearGradient id="repro-shared-grad" x1="0" y1="0" x2="1" y2="1">
							<stop offset="0%" stopColor={color} />
							<stop offset="100%" stopColor={endColor} />
						</linearGradient>
						<mask id="repro-shared-mask">
							<rect x={0} y={0} width={maskWidth} height={70} fill="white" />
						</mask>
						<clipPath id="repro-shared-clip">
							<rect x={0} y={0} width={70} height={clipHeight} />
						</clipPath>
						<filter
							id="repro-shared-filter"
							filterUnits="userSpaceOnUse"
							x={0}
							y={0}
							width={70}
							height={70}
						>
							<feFlood floodColor={floodColor} />
						</filter>
						<rect
							id="repro-shared-shape"
							x={40}
							y={40}
							width={25}
							height={25}
							fill={useColor}
						/>
					</defs>
					<rect width={70} height={70} fill="url(#repro-shared-grad)" />
					<use href="#repro-shared-shape" />
				</svg>
				<div
					style={{
						width: 70,
						height: 70,
						backgroundColor: '#2563eb',
						maskImage: 'url(#repro-shared-mask)',
					}}
				/>
				<div
					style={{
						width: 70,
						height: 70,
						backgroundColor: '#db2777',
						clipPath: 'url(#repro-shared-clip)',
					}}
				/>
				<div
					style={{
						width: 70,
						height: 70,
						backgroundColor: '#000000',
						filter: 'url(#repro-shared-filter)',
					}}
				/>
			</AbsoluteFill>
		);
	};

	const expected = await renderCompositionPixels({
		component: Comp,
		frame: 15,
		width,
		height,
		allowHtmlInCanvas: false,
	});

	const unmountPlayer = mountPlayer(Comp, width, height);
	t.onTestFinished(unmountPlayer);

	const withPlayer = await renderCompositionPixels({
		component: Comp,
		frame: 15,
		width,
		height,
		allowHtmlInCanvas: false,
	});

	expect(countDifferentPixels(withPlayer, expected)).toBe(0);
});

test('scopes external stylesheet url(#...) references without activating [style] selectors or renaming unreferenced IDs', async (t) => {
	const width = 200;
	const height = 100;
	const styleEl = document.createElement('style');
	styleEl.textContent = `
		.repro-ext-masked { mask-image: url(#repro-ext-mask); }
		.repro-ext-masked[style] { background-color: rgb(255, 0, 255) !important; }
		#repro-unreferenced-box { background-color: rgb(22, 163, 74); }
	`;
	document.head.appendChild(styleEl);
	t.onTestFinished(() => styleEl.remove());

	const Comp = () => {
		const frame = useCurrentFrame();
		const maskWidth = frame === 0 ? 80 : 40;
		return (
			<AbsoluteFill
				style={{
					backgroundColor: '#ffffff',
					flexDirection: 'row',
					alignItems: 'center',
					justifyContent: 'space-evenly',
				}}
			>
				<svg width={0} height={0} style={{position: 'absolute'}}>
					<defs>
						<mask id="repro-ext-mask">
							<rect x={0} y={0} width={maskWidth} height={80} fill="white" />
						</mask>
					</defs>
				</svg>
				<div
					className="repro-ext-masked"
					style={undefined}
					data-testid="ext-masked"
				>
					<div style={{width: 80, height: 80, backgroundColor: '#2563eb'}} />
				</div>
				<div id="repro-unreferenced-box" style={{width: 80, height: 80}} />
			</AbsoluteFill>
		);
	};

	const expected = await renderCompositionPixels({
		component: Comp,
		frame: 15,
		width,
		height,
		allowHtmlInCanvas: false,
	});

	const unmountPlayer = mountPlayer(Comp, width, height);
	t.onTestFinished(unmountPlayer);

	const withPlayer = await renderCompositionPixels({
		component: Comp,
		frame: 15,
		width,
		height,
		allowHtmlInCanvas: false,
	});

	expect(countDifferentPixels(withPlayer, expected)).toBe(0);
});

test('clip-path and svg-filter-geometry resolve fragment targets within a ShadowRoot', (t) => {
	const lightSvg = document.createElementNS(
		'http://www.w3.org/2000/svg',
		'svg',
	);
	lightSvg.innerHTML =
		'<defs><clipPath id="shadow-shared-clip"><rect width="10" height="10"/></clipPath><filter id="shadow-shared-filter" filterUnits="userSpaceOnUse" x="0" y="0" width="10" height="10"><feFlood flood-color="red"/></filter></defs>';

	const host = document.createElement('div');
	const shadow = host.attachShadow({mode: 'open'});
	const shadowSvg = document.createElementNS(
		'http://www.w3.org/2000/svg',
		'svg',
	);
	shadowSvg.innerHTML =
		'<defs><clipPath id="shadow-shared-clip"><rect width="50" height="50"/></clipPath><filter id="shadow-shared-filter" filterUnits="userSpaceOnUse" x="0" y="0" width="50" height="50"><feFlood flood-color="blue"/></filter></defs>';
	const shadowTarget = document.createElement('div');
	shadow.append(shadowSvg, shadowTarget);
	document.body.append(lightSvg, host);
	t.onTestFinished(() => {
		lightSvg.remove();
		host.remove();
	});

	const clip = getSvgClipForPrecompositing(
		'url(#shadow-shared-clip)',
		shadowTarget,
		false,
	);
	expect(clip).toBe(shadow.getElementById('shadow-shared-clip'));

	const filter = getSvgFilterGeometry({
		zoom: null,
		filter: 'url(#shadow-shared-filter)',
		element: shadowTarget,
		width: 50,
		height: 50,
	});
	expect(filter?.element).toBe(shadow.getElementById('shadow-shared-filter'));
	expect(filter?.rect.width).toBe(50);
});

test('scopes chained references and duplicate IDs across sibling SVGs when <Player> is mounted', async (t) => {
	const width = 240;
	const height = 100;

	const Comp = () => {
		const frame = useCurrentFrame();
		const stopA = frame === 0 ? '#10b981' : '#ef4444';
		const stopB = frame === 0 ? '#059669' : '#f59e0b';
		const rightStop = frame === 0 ? '#3b82f6' : '#a855f7';

		return (
			<AbsoluteFill
				style={{
					backgroundColor: '#ffffff',
					flexDirection: 'row',
					alignItems: 'center',
					justifyContent: 'space-evenly',
				}}
			>
				<svg width={80} height={80}>
					<defs>
						<linearGradient id="dup-grad-base">
							<stop offset="0%" stopColor={stopA} />
							<stop offset="100%" stopColor={stopB} />
						</linearGradient>
						<linearGradient
							id="dup-grad"
							href="#dup-grad-base"
							x1="0"
							y1="0"
							x2="1"
							y2="1"
						/>
					</defs>
					<rect width={80} height={80} fill="url(#dup-grad)" />
				</svg>
				<svg width={80} height={80}>
					<defs>
						<linearGradient id="dup-grad" x1="0" y1="0" x2="1" y2="1">
							<stop offset="0%" stopColor={rightStop} />
							<stop offset="100%" stopColor={rightStop} />
						</linearGradient>
					</defs>
					<rect width={80} height={80} fill="url(#dup-grad)" />
				</svg>
			</AbsoluteFill>
		);
	};

	const expected = await renderCompositionPixels({
		component: Comp,
		frame: 15,
		width,
		height,
		allowHtmlInCanvas: false,
	});

	const unmountPlayer = mountPlayer(Comp, width, height);
	t.onTestFinished(unmountPlayer);

	const withPlayer = await renderCompositionPixels({
		component: Comp,
		frame: 15,
		width,
		height,
		allowHtmlInCanvas: false,
	});

	expect(countDifferentPixels(withPlayer, expected)).toBe(0);
});

test('does not scope nested layers as collisions when exporting without <Player>', async () => {
	const width = 200;
	const height = 100;

	// Two sibling opacity layers each define #card-m. In browser document order,
	// both cards must resolve url(#card-m) to the first mask (30px wide).
	const Comp = () => (
		<AbsoluteFill
			style={{
				backgroundColor: '#ffffff',
				flexDirection: 'row',
				alignItems: 'center',
				justifyContent: 'space-evenly',
			}}
		>
			<div style={{opacity: 0.5, width: 70, height: 70, position: 'relative'}}>
				<svg width={0} height={0} style={{position: 'absolute'}}>
					<defs>
						<mask id="nested-card-m">
							<rect x={0} y={0} width={30} height={70} fill="white" />
						</mask>
					</defs>
				</svg>
				<div
					style={{
						width: 70,
						height: 70,
						backgroundColor: '#2563eb',
						maskImage: 'url(#nested-card-m)',
					}}
				/>
			</div>
			<div style={{opacity: 0.5, width: 70, height: 70, position: 'relative'}}>
				<svg width={0} height={0} style={{position: 'absolute'}}>
					<defs>
						<mask id="nested-card-m">
							<rect x={0} y={0} width={70} height={70} fill="white" />
						</mask>
					</defs>
				</svg>
				<div
					style={{
						width: 70,
						height: 70,
						backgroundColor: '#2563eb',
						maskImage: 'url(#nested-card-m)',
					}}
				/>
			</div>
		</AbsoluteFill>
	);

	const pixels = await renderCompositionPixels({
		component: Comp,
		frame: 0,
		width,
		height,
		allowHtmlInCanvas: false,
	});

	// Right card starts around x=110..180; its right half (x=165, y=50) must be
	// masked out to white just like the left card's right half.
	const offset = (50 * width + 165) * 4;
	expect([pixels[offset], pixels[offset + 1], pixels[offset + 2]]).toEqual([
		255, 255, 255,
	]);
});

test('renders embedded SVG <style> url(#...) without mutating live <style> when <Player> is mounted', async (t) => {
	const width = 120;
	const height = 120;

	const Comp = () => {
		const frame = useCurrentFrame();
		const color = frame === 0 ? '#10b981' : '#ef4444';
		return (
			<AbsoluteFill style={{backgroundColor: '#ffffff', padding: 10}}>
				<svg width={100} height={100}>
					<style>{`.cls-embed-1 { fill: url(#embed-grad); }`}</style>
					<defs>
						<linearGradient id="embed-grad">
							<stop offset="0%" stopColor={color} />
							<stop offset="100%" stopColor={color} />
						</linearGradient>
					</defs>
					<rect className="cls-embed-1" width={100} height={100} />
				</svg>
			</AbsoluteFill>
		);
	};

	const expected = await renderCompositionPixels({
		component: Comp,
		frame: 15,
		width,
		height,
		allowHtmlInCanvas: false,
	});

	const unmountPlayer = mountPlayer(Comp, width, height);
	t.onTestFinished(unmountPlayer);

	const withPlayer = await renderCompositionPixels({
		component: Comp,
		frame: 15,
		width,
		height,
		allowHtmlInCanvas: false,
	});

	expect(countDifferentPixels(withPlayer, expected)).toBe(0);
});
