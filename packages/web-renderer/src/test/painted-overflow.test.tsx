import {test} from 'vitest';
import '../symbol-dispose';
import {renderStillOnWeb} from '../render-still-on-web';
import {expectExactPixels} from './expect-native-pixels';

test('restores painted overflow clips on either side of an intervening sibling', async () => {
	const box = {
		position: 'absolute',
		width: 120,
		height: 64,
		left: 0,
		top: 0,
	} as const;
	const panel = (
		<div style={{...box, background: '#a23', left: 32, width: 88, zIndex: 2}} />
	);
	const outside = (
		<div style={{...box, background: '#287', left: 96, width: 12, zIndex: 5}} />
	);
	const base = {
		width: 120,
		height: 64,
		fps: 30,
		id: 'PaintedOverflow',
		durationInFrames: 1,
	};
	const render = async (component: () => React.ReactElement) => {
		const still = await renderStillOnWeb({
			composition: {...base, component},
			frame: 0,
			inputProps: {},
			licenseKey: 'free-license',
			allowHtmlInCanvas: false,
		});
		return still.blob({format: 'png'});
	};

	// The first bar ends at the inner clip. The second only has the outer
	// clip. A later green sibling must not inherit either one.
	const reference = () => (
		<div style={{...box, isolation: 'isolate', background: '#246'}}>
			{panel}
			<div
				style={{
					...box,
					background: '#fc3',
					left: 8,
					top: 8,
					width: 48,
					height: 24,
					zIndex: 3,
				}}
			/>
			<div
				style={{
					...box,
					background: '#18c',
					left: 8,
					top: 40,
					width: 72,
					height: 16,
					zIndex: 4,
				}}
			/>
			{outside}
		</div>
	);
	const expected = await render(reference);
	for (const overflow of [
		'hidden',
		'clip',
		'auto',
		'scroll',
		'clip visible',
		'auto hidden',
	] as const) {
		// Scroll the bars back to the reference position. The absolute badge
		// outside a static wrapper must stay put.
		const shift = overflow === 'scroll' || overflow.startsWith('auto') ? 12 : 0;
		// An absolute child of a static wrapper uses the root as its containing block.
		for (const mixed of [false, true]) {
			const layers = () => (
				<div style={{...box, isolation: 'isolate'}}>
					<div
						ref={(node) => {
							if (node && shift) node.scrollLeft = shift;
						}}
						style={{
							...box,
							scrollbarWidth: 'none',
							position: mixed ? 'static' : 'absolute',
							width: 80,
							background: '#246',
							overflow,
						}}
					>
						<div
							style={{
								...box,
								position: 'relative',
								left: shift,
								width: 56,
								height: 32,
								overflow: 'hidden',
							}}
						>
							<div
								style={{...box, background: '#fc3', left: 8, top: 8, zIndex: 3}}
							/>
						</div>
						<div
							style={{
								...box,
								background: '#18c',
								left: 8 + shift,
								position: mixed ? 'relative' : 'absolute',
								top: mixed ? 8 : 40,
								height: 16,
								zIndex: 4,
							}}
						/>
						{mixed ? outside : null}
					</div>
					{panel}
					{mixed ? null : outside}
				</div>
			);
			await expectExactPixels(
				{...base, component: reference},
				expected,
				await render(layers),
			);
		}
	}

	// The red panel fits inside the rounded padding box. Moving it into the
	// wrapper keeps its pixels and stacking level, but avoids splitting the clip.
	for (const [Wrapper, border, backgroundClip, outline] of [
		['div', 0, 'border-box', 'none'],
		['div', 4, 'border-box', 'none'],
		['section', 0, 'border-box', 'none'],
		['div', 4, 'padding-box', 'none'],
		['header', 4, 'padding-box', '2px solid black'],
		['aside', 4, 'content-box', 'none'],
		['article', 4, 'content-box', '2px solid red'],
		['div', 0, 'border-box', '2px solid black'],
	] as const) {
		const inset = 12 - border;
		const middle = (offset: number) => (
			<div
				style={{
					...box,
					left: offset,
					top: offset,
					width: 52,
					height: 38,
					background: '#a23',
					zIndex: 2,
				}}
			/>
		);
		const card = (nested: boolean) => () => (
			<div style={{...box, isolation: 'isolate', background: 'white'}}>
				<Wrapper
					style={{
						...box,
						width: 80,
						boxSizing: 'border-box',
						borderRadius: 16,
						outline,
						outlineOffset: '-3px',
						border: border + 'px solid #135',
						background: border ? 'linear-gradient(#456, #789)' : '#246',
						backgroundClip,
						boxShadow: border ? '2px 0 4px black' : 'none',
						overflow: 'hidden',
					}}
				>
					{nested ? middle(inset) : null}
					<div
						style={{
							...box,
							background: '#fc3',
							top: 24 - border,
							height: 48,
							zIndex: 3,
						}}
					/>
				</Wrapper>
				{nested ? null : middle(12)}
			</div>
		);
		await expectExactPixels(
			{...base, component: card(true)},
			await render(card(true)),
			await render(card(false)),
		);
	}

	// The negative child needs its clip before the transparent wrapper paints.
	const zoomedClip = (zoom: number) => () => (
		<div style={{...box, isolation: 'isolate', background: 'white'}}>
			<div
				style={{
					position: 'absolute',
					width: 120 / zoom,
					height: 64 / zoom,
					borderRadius: 32 / zoom,
					overflow: 'hidden',
					zoom,
				}}
			>
				<div
					style={{
						position: 'absolute',
						inset: 0,
						zIndex: -1,
						background: '#fc3',
					}}
				/>
				<div
					style={{position: 'absolute', inset: 20 / zoom, background: '#246'}}
				/>
			</div>
		</div>
	);
	await expectExactPixels(
		{...base, component: zoomedClip(2)},
		await render(zoomedClip(1)),
		await render(zoomedClip(2)),
	);

	// The negative layer paints before the background but still has to
	// respect the clip. Neither its center nor its overhang should be visible.
	const behind = (negative: boolean) => () => (
		<div style={{...box, isolation: 'isolate', background: 'white'}}>
			<div
				style={{
					...box,
					left: 16,
					width: 80,
					background: '#246',
					overflow: 'hidden',
				}}
			>
				{negative ? (
					<div style={{...box, left: -16, zIndex: -1, background: '#fc3'}} />
				) : null}
				<div style={{...box, width: 12, zIndex: 3, background: '#287'}} />
			</div>
			{panel}
		</div>
	);
	await expectExactPixels(
		{...base, component: behind(false)},
		await render(behind(false)),
		await render(behind(true)),
	);
});

test('clips the in-flow bar but keeps an out-of-flow badge without z-index', async () => {
	const badge = (
		<div
			style={{
				position: 'absolute',
				left: 72,
				top: 8,
				width: 32,
				height: 16,
				background: '#287',
			}}
		/>
	);
	const scene = (clipped: boolean, opacity: number) => () => (
		<div style={{width: 120, height: 48, background: 'white'}}>
			<div
				style={{
					position: 'relative',
					width: 64,
					height: 32,
					opacity: opacity === 1 ? 0.75 : 1,
					transform: opacity === 1 ? 'none' : 'translateX(6px)',
				}}
			>
				<div
					style={{
						overflow: clipped ? 'hidden' : 'visible',
						width: 64,
						height: 32,
						background: '#246',
					}}
				>
					<div style={{opacity}}>
						<div
							style={{
								width: clipped ? 100 : 64,
								height: 12,
								background: '#fc3',
							}}
						/>
						{clipped || opacity < 1 ? badge : null}
					</div>
				</div>
				{clipped || opacity < 1 ? null : badge}
			</div>
		</div>
	);
	const composition = {
		id: 'OverflowBadge',
		width: 120,
		height: 48,
		durationInFrames: 1,
		fps: 30,
		component: scene(false, 1),
	};
	const render = async (clipped: boolean, opacity: number) => {
		const still = await renderStillOnWeb({
			composition: {...composition, component: scene(clipped, opacity)},
			frame: 0,
			inputProps: {},
			licenseKey: 'free-license',
			allowHtmlInCanvas: false,
		});
		return still.blob({format: 'png'});
	};

	// The inner opacity group has its own offscreen surface. Its bar
	// must be clipped there without cropping the badge in the same group.
	for (const opacity of [1, 0.5]) {
		await expectExactPixels(
			composition,
			await render(false, opacity),
			await render(true, opacity),
		);
	}
});
