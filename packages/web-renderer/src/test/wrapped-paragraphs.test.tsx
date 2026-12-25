import {test, expect} from 'vitest';
import {page} from 'vitest/browser';
import {renderStillOnWeb} from '../render-still-on-web';
import '../symbol-dispose';
import {expectNativePixels} from './expect-native-pixels';
import {paragraphs} from './fixtures/text/paragraphs';
import {captureNativeReference, compareNativePixels} from './native-reference';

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
			height: chromium ? 624 : 192,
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
								left: 328,
								top: 126,
								width: '2ch',
								overflowWrap: 'anywhere',
								color: 'white',
								font: '16px/19px monospace',
							}}
						>
							<span>aa ؋(؋</span>
						</div>
					) : null}
					{chromium
						? ['א a(b)', 'א a(\u0301b)'].map((text, index) => (
								<div
									key={text}
									dir="rtl"
									style={{
										position: 'absolute',
										left: 158 + 22 * index,
										top: 74,
										width: '1ch',
										overflowWrap: 'anywhere',
										color: 'white',
										font: '16px/19px monospace',
									}}
								>
									<span>{text}</span>
								</div>
							))
						: null}
					{chromium ? (
						<div
							dir="rtl"
							style={{
								position: 'absolute',
								left: 160,
								top: 384,
								width: '3.5ch',
								color: 'white',
								font: '18px/24px monospace',
							}}
						>
							<span>א a 1 b</span>
						</div>
					) : null}
					{chromium
						? [
								'أهلاً (بالعالم) — الآن!',
								'שָׁלוֹם עוֹלָם',
								'مرحبًا! حركة سريعة!',
								'الفيديو 2026 على Remotion',
								'שלום Alec עולם 2026',
								'مرحبا (Alex) بالعالم',
							].map((title, index) => (
								<div
									key={title}
									dir="rtl"
									style={{
										position: 'absolute',
										left: 12 + (index % 3) * 380,
										top: index < 3 ? 448 : 536,
										width: index % 3 === 1 ? 320 : 270,
										font: 'bold 34px/42px Arial',
										letterSpacing: index % 3 === 0 ? 1.2 : 0,
										color: 'white',
									}}
								>
									<span>{title}</span>
								</div>
							))
						: null}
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
							className="generated-override"
							style={{
								position: 'absolute',
								left: 850,
								top: 390,
								width: '5ch',
								font: '16px monospace',
								color: 'white',
							}}
						>
							<style>
								{
									'.generated-override::before,.sibling-override::before{content:"\\202e"}.generated-override::after{content:"\\202c"}'
								}
							</style>
							<span>a b c d e f</span>
						</div>
					) : null}
					{chromium ? (
						<div
							style={{
								position: 'absolute',
								left: 940,
								top: 390,
								width: '5ch',
								font: '16px monospace',
								color: 'white',
							}}
						>
							<span className="sibling-override" />
							<span>a b c d e f</span>
						</div>
					) : null}
					{chromium ? (
						<div
							style={{
								position: 'absolute',
								left: 272,
								top: 78,
								width: '5ch',
								font: '16px monospace',
								color: 'white',
							}}
						>
							{'\u202e'}
							<span>a b c d e f</span>
							{'\u202c'}
						</div>
					) : null}
					{chromium
						? [320, 205].map((width) => (
								<div
									key={width}
									dir="rtl"
									style={{
										position: 'absolute',
										left: width === 320 ? 12 : 380,
										top: 340,
										width,
										color: 'white',
										font: 'bold 34px/42px Arial',
									}}
								>
									<span>حركة سريعة مع نص قصير</span>
								</div>
							))
						: null}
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
