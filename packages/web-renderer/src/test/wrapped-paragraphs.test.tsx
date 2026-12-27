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
						? (['slice', 'clone'] as const).map((mode, index) => (
								<div
									key={mode}
									style={{
										position: 'absolute',
										top: 384,
										left: 700 + index * 200,
										width: 120,
										font: 'bold 18px/24px Arial',
										textAlign: 'center',
									}}
								>
									<span
										style={{
											boxDecorationBreak: mode,
											backgroundImage:
												'linear-gradient(90deg, yellow 45%, cyan 45%)',
											backgroundClip: 'text',
											color: 'transparent',
										}}
									>
										One more time here
									</span>
								</div>
							))
						: null}
					{chromium ? (
						<div
							style={{
								position: 'absolute',
								top: 384,
								left: 1044,
								width: 58,
								font: 'bold 16px/16px Arial',
								transformOrigin: '0 0',
								transform: 'translateX(0.4px) scale(2)',
							}}
						>
							{/* The fractional translation moves the hard stop into the second glyph. */}
							<span
								style={{
									boxDecorationBreak: 'clone',
									backgroundImage:
										'linear-gradient(90deg,yellow 14.2px,cyan 14.2px)',
									backgroundClip: 'text',
									color: 'transparent',
								}}
							>
								OOOO OOOO
							</span>
						</div>
					) : null}
					{chromium ? (
						<div
							dir="rtl"
							style={{
								position: 'absolute',
								top: 384,
								left: 612,
								width: 84,
								font: 'bold 16px/20px Arial',
								textAlign: 'center',
							}}
						>
							<span
								style={{
									backgroundImage:
										'linear-gradient(270deg,yellow 46%,cyan 46%)',
									backgroundClip: 'text',
									color: 'transparent',
								}}
							>
								שלום עולם שלום עולם
							</span>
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
				</div>
			),
		},
		frame: 0,
		scale: 1,
	});
});
