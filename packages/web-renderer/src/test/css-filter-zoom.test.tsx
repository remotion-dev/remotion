import {test} from 'vitest';
import '../symbol-dispose';
import {expectNativePixels} from './expect-native-pixels';

test('scales drop shadow offsets and blur radii under direct and inherited zoom', async () => {
	const composition = {
		id: 'zoomed-drop-shadow',
		width: 352,
		height: 216,
		durationInFrames: 1,
		fps: 30,
		component: () => (
			<div style={{width: 352, height: 216, backgroundColor: 'white'}}>
				{[0.5, 1, 1.5, 2].map((zoom, i) => (
					<div
						key={zoom}
						style={{position: 'absolute', left: 4 + i * 88, top: 6}}
					>
						<div
							style={{
								zoom,
								width: 24,
								height: 24,
								backgroundColor: '#245bff',
								filter: 'drop-shadow(16px 8px 0 #ff7540)',
							}}
						/>
						<div style={{position: 'absolute', left: 24, top: 110}}>
							<div style={{zoom}}>
								<div
									style={{
										width: 24,
										height: 24,
										backgroundColor: '#245bff',
										transform: 'rotate(90deg)',
										filter: 'drop-shadow(-16px 8px 0 #ff7540)',
									}}
								/>
							</div>
						</div>
						<div style={{position: 'absolute', left: 16, top: 166}}>
							<div
								style={{
									zoom,
									width: 12,
									height: 12,
									backgroundColor: '#245bff',
									filter: 'blur(2px)',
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
