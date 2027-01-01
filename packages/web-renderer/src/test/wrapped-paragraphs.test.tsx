import {test, expect} from 'vitest';
import {page} from 'vitest/browser';
import {hasVisibleColumnRule} from '../drawing/text/draw-text-with-svg';
import {renderStillOnWeb} from '../render-still-on-web';
import '../symbol-dispose';
import {expectNativePixels} from './expect-native-pixels';
import {paragraphs} from './fixtures/text/paragraphs';
import {captureNativeReference, compareNativePixels} from './native-reference';
import {renderOpaquePixels} from './utils';

test('paints wrapped paragraphs at the browser’s glyph positions', async (t) => {
	if (t.task.file.projectName !== 'chromium') {
		t.skip();
		return;
	}

	await page.viewport(paragraphs.width, paragraphs.height);
	const reference = await captureNativeReference(paragraphs, 0, {
		omitBackground: true,
	});
	const actual = await (
		await renderStillOnWeb({
			composition: paragraphs,
			frame: 0,
			licenseKey: 'free-license',
			inputProps: {},
			allowHtmlInCanvas: false,
		})
	).blob({format: 'png'});
	expect((await compareNativePixels(reference, actual)).mismatchedPixels).toBe(
		0,
	);
});

test('a wrapped highlight follows the text on each line', async (t) => {
	const chromium = t.task.file.projectName === 'chromium';
	await expectNativePixels({
		composition: {
			id: 'WrappedHighlight',
			width: chromium ? 1172 : 360,
			height: chromium ? 448 : 192,
			fps: 30,
			durationInFrames: 1,
			component: () => (
				<div
					style={{
						position: 'absolute',
						inset: 0,
						background: 'black',
						// Isolate line box coverage from glyph antialiasing.
						color: 'transparent',
						font: 'bold 20px/32px Arial',
					}}
				>
					<div style={{width: 180}}>
						Start{' '}
						<span style={{backgroundColor: 'red'}}>here and continue</span>{' '}
						today
					</div>
					<div
						style={{
							width: 180,
							transform: 'scale(2)',
							transformOrigin: '0 0',
						}}
					>
						Start{' '}
						<span style={{backgroundColor: 'blue'}}>here and continue</span>{' '}
						today
					</div>
					{chromium ? (
						<div
							style={{
								position: 'absolute',
								top: 134,
								left: 190,
								width: 136,
								display: 'flex',
								font: 'bold 14px/19px Arial',
								color: 'white',
							}}
						>
							<ol
								reversed
								start={12}
								style={{margin: 0, paddingLeft: 30, width: 36}}
							>
								<li>Draft</li>
								<li value={5}>
									<em>Edit</em>
								</li>
								<li>Ship</li>
							</ol>
							<div>
								<ul style={{margin: 0, paddingLeft: 20, width: 40}}>
									<li style={{marginTop: 6, height: 25, alignContent: 'end'}}>
										One
									</li>
									<li style={{listStyleType: 'circle'}}>Two</li>
									<li style={{listStyleType: 'square'}}>Three</li>
								</ul>
							</div>
						</div>
					) : null}
					{chromium
						? (['slice', 'clone'] as const).map((mode, index) => (
								<div
									key={mode}
									style={{
										position: 'absolute',
										top: 0,
										left: 360 + index * 412,
										color: 'white',
										background: 'black',
										width: 400,
										font: 'bold 40px/64px Arial',
										textAlign: 'center',
									}}
								>
									Every{' '}
									<span
										style={{
											borderRadius: 8,
											backgroundColor: 'transparent',
											// The color boundary restarts on each cloned line.
											backgroundImage:
												'linear-gradient(90deg, red 50%, blue 50%)',
											boxDecorationBreak: mode,
										}}
									>
										moment deserves
									</span>{' '}
									a second look
								</div>
							))
						: null}
					{chromium
						? [0, -2].map((offset, index) => (
								<div
									key={offset}
									style={{
										position: 'absolute',
										top: 200,
										left: 10 + index * 380,
										width: 400,
										color: 'white',
										font: 'bold 40px/46px Arial',
										textAlign: 'center',
									}}
								>
									Every{' '}
									<span
										style={{
											outline: '2px solid #66ff66',
											outlineOffset: offset,
											backgroundColor: offset === 0 ? 'transparent' : '#d63626',
										}}
									>
										moment deserves
									</span>{' '}
									a second look
								</div>
							))
						: null}
					{chromium ? (
						<div
							style={{
								position: 'absolute',
								top: 192,
								left: 770,
								width: 400,
								color: 'white',
								font: 'bold 40px/64px Arial',
								textAlign: 'center',
							}}
						>
							Every{' '}
							<span
								style={{
									backgroundImage:
										'linear-gradient(90deg, red 140px, blue 140px)',
									backgroundOrigin: 'content-box',
									padding: '3px 6px',
									backgroundRepeat: 'no-repeat',
								}}
							>
								moment deserves
							</span>{' '}
							a second look
						</div>
					) : null}
					{chromium ? (
						<div
							style={{
								position: 'absolute',
								left: 200,
								top: 4,
								width: 126,
								height: 36,
								overflow: 'clip',
								font: 'bold 16px/24px Arial',
							}}
						>
							Start{' '}
							<span style={{outline: '3px solid lime'}}>
								here and continue
								<span
									style={{
										position: 'fixed',
										top: 48,
										left: 320,
										width: 8,
										height: 8,
										background: 'red',
									}}
								/>
							</span>
						</div>
					) : null}
					{chromium ? (
						<div
							style={{
								position: 'absolute',
								top: 384,
								left: 12,
								width: 110,
								font: 'bold 12px/16px Arial',
								transform: 'scale(2)',
								transformOrigin: '0 0',
							}}
						>
							Start{' '}
							<span
								style={{
									backgroundImage:
										'linear-gradient(90deg, red 40px, blue 40px)',
								}}
							>
								here and continue
							</span>{' '}
							today
						</div>
					) : null}
					{chromium
						? [4, 12].map((width) => (
								<div
									key={width}
									style={{
										position: 'absolute',
										top: 384,
										left: width === 4 ? 300 : 480,
										width: 126,
										font:
											width === 4
												? 'bold 16px/24px Arial'
												: 'bold 17px/28px Arial',
									}}
								>
									Start{' '}
									<span
										style={{
											outline: width + 'px solid lime',
											outlineOffset: -16,
										}}
									>
										here and continue
									</span>{' '}
									today
								</div>
							))
						: null}
					{chromium ? (
						<div
							style={{
								position: 'absolute',
								left: 238,
								top: 388,
								width: '4ch',
								font: '24px/24px monospace',
								overflowWrap: 'anywhere',
								color: 'white',
							}}
						>
							א(1<a style={{textDecoration: 'none'}}>)ABCD</a>
						</div>
					) : null}
					{chromium ? (
						<div
							style={{
								position: 'absolute',
								left: 206,
								top: 78,
								width: '5ch',
								font: '16px monospace',
								color: 'white',
								direction: 'rtl',
								unicodeBidi: 'bidi-override',
							}}
						>
							<span style={{direction: 'ltr'}}>a b c d e f</span>
						</div>
					) : null}
					{chromium ? (
						<div
							style={{
								position: 'absolute',
								top: 388,
								left: 650,
								width: 500,
								color: 'white',
								font: 'bold 21px/27px Arial',
								letterSpacing: 1.3,
								display: 'flex',
								gap: 20,
							}}
						>
							<div style={{width: 240}}>
								<span style={{WebkitTextStroke: '1px #ff0077'}}>
									A bright title on a dark blue field
								</span>
							</div>
							<div style={{width: 240, overflowWrap: 'anywhere'}}>
								<span>remotion.example/launch-video</span>
							</div>
						</div>
					) : null}
				</div>
			),
		},
		frame: 0,
		scale: 1,
	});
});

test('a column rule spans the full height of a horizontal paragraph', async () => {
	await expectNativePixels({
		composition: {
			id: 'ColumnRule',
			width: 120,
			height: 80,
			fps: 30,
			durationInFrames: 1,
			component: () => (
				<div
					style={{
						width: 120,
						height: 80,
						columnCount: 2,
						columnGap: 16,
						columnRule: '4px solid blue',
						font: '16px/40px Arial',
						color: 'transparent',
						background: 'white',
					}}
				>
					North East South West
				</div>
			),
		},
		frame: 0,
		scale: 1,
	});
});

test('column rule width alone does not require a paragraph image', () => {
	const {style} = document.createElement('div');
	style.columnCount = '2';
	style.columnRuleWidth = '3px';
	for (const rule of ['none', 'hidden', 'solid']) {
		style.columnRuleStyle = rule;
		expect(hasVisibleColumnRule(style)).toBe(rule === 'solid');
	}

	style.columnRuleWidth = '0px';
	expect(hasVisibleColumnRule(style)).toBe(false);
});

test('rotates wrapped highlights and their shadows with each line', async () => {
	const boxShadow = '10px 0 blue, inset 8px 0 lime';
	const variants = {
		clone: {
			boxShadow,
			boxDecorationBreak: 'clone',
			WebkitBoxDecorationBreak: 'clone',
		},
		slice: {boxShadow},
		plain: {},
	} as const;
	const {check, read} = await renderOpaquePixels(
		{
			id: 'RotatedHighlight',
			width: 288,
			height: 180,
			fps: 30,
			durationInFrames: 1,
			component: () => (
				<div
					style={{
						position: 'absolute',
						inset: 0,
						background: 'black',
						color: 'transparent',
						font: 'bold 20px/32px Arial',
					}}
				>
					{Object.entries(variants).map(([mode, decoration], index) => (
						<div
							key={mode}
							style={{
								position: 'absolute',
								top: 0,
								left: 96 + 96 * index,
								width: 180,
								transformOrigin: '0 0',
								transform: 'rotate(90deg)',
							}}
						>
							Start{' '}
							<span
								style={{
									backgroundColor: 'orange',
									borderRadius: 4,
									padding: '2px 4px',
									...decoration,
								}}
							>
								here and continue
							</span>{' '}
							today
						</div>
					))}
				</div>
			),
		},
		0,
		0,
	);
	// Each paragraph is rotated by a quarter turn. The words before the
	// first fragment and after the second must keep the black background.
	const black = [0, 0, 0];
	const orange = [255, 165, 0];
	for (const x of [80, 176, 272]) {
		check(x, 20, black);
		check(x, 88, orange);
		check(x - 32, 40, orange);
		check(x - 32, 135, black);
	}

	// A clone casts a shadow at both ends of every fragment. A slice
	// only casts one at the start of the first and end of the last.
	const line = (x: number) => Array.from({length: 180}, (_, y) => read(x, y));
	const inner = [0, 255, 0];
	const outer = [0, 0, 255];
	for (const x of [80, 48]) {
		expect(line(x)).toContainEqual(inner);
		expect(line(x)).toContainEqual(outer);
	}

	expect(line(176)).toContainEqual(inner);
	expect(line(176)).not.toContainEqual(outer);
	expect(line(144)).not.toContainEqual(inner);
	expect(line(144)).toContainEqual(outer);
});
