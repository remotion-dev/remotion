import {test} from 'vitest';
import {expectNativePixels} from './expect-native-pixels';

test('scales SVG filter regions and offsets under direct and inherited CSS zoom', async (t) => {
	if (!('filter' in CanvasRenderingContext2D.prototype)) return t.skip();
	const composition = {
		id: 'zoomed-svg-offset',
		width: 560,
		height: 300,
		durationInFrames: 1,
		fps: 30,
		component: () => (
			<div style={{width: 560, height: 300, backgroundColor: 'white'}}>
				<svg width={0} height={0} style={{position: 'absolute'}}>
					<defs>
						<filter
							id="user-offset"
							filterUnits="userSpaceOnUse"
							x={-10}
							y={-10}
							width={80}
							height={80}
						>
							<feOffset dx={16} dy={8} />
						</filter>
						<filter
							id="relative-offset"
							x="-25%"
							y="-25%"
							width="175%"
							height="175%"
						>
							<feOffset dx={16} dy={8} />
						</filter>
					</defs>
				</svg>
				{[0.5, 1, 1.5, 2].map((zoom, i) => (
					<div
						key={zoom}
						style={{position: 'absolute', left: 12 + i * 136, top: 12}}
					>
						<div
							style={{
								zoom,
								width: 48,
								height: 48,
								backgroundColor: '#245bff',
								filter: 'url(#user-offset)',
							}}
						/>
						<div style={{position: 'absolute', left: 24, top: 150}}>
							<div style={{zoom}}>
								<div
									style={{
										width: 48,
										height: 48,
										backgroundColor: '#e04422',
										transform: 'rotate(90deg)',
										filter: 'url(#relative-offset)',
									}}
								/>
							</div>
						</div>
					</div>
				))}
			</div>
		),
	};
	await expectNativePixels({composition, frame: 0, scale: 1});
});
