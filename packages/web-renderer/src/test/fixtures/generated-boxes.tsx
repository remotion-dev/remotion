import {AbsoluteFill, useCurrentFrame} from 'remotion';
const Component = () => {
	const frame = useCurrentFrame();
	if (frame === 6) {
		return (
			<AbsoluteFill style={{backgroundColor: 'white', padding: 20}}>
				<style>
					{
						'.generated-float::before,.generated-float::after{content:"";float:right;width:90px;height:60px;background:blue}.generated-float::after{clear:right;background:green}'
					}
				</style>
				<div
					className="generated-float"
					style={{height: 180, backgroundColor: 'red'}}
				/>
			</AbsoluteFill>
		);
	}

	if (frame >= 2) {
		return (
			<AbsoluteFill style={{backgroundColor: 'white', padding: 20}}>
				<style>
					{
						'.generated-cover::before {content:""; display:block; width:100%;height:100%;background:blue}'
					}
				</style>
				<div style={{position: 'relative'}}>
					<div
						className="generated-cover"
						style={{
							backgroundColor: 'red',
							width: 320,
							height: 200,
							filter: frame === 4 ? 'opacity(0.5)' : 'none',
							boxShadow: frame === 5 ? '0 0 4px black' : 'none',
							opacity: frame === 2 ? 0.5 : 1,
							clipPath: frame === 3 ? 'inset(20px)' : 'none',
						}}
					/>
				</div>
			</AbsoluteFill>
		);
	}

	return (
		<AbsoluteFill style={{backgroundColor: '#122036', padding: 20, gap: 20}}>
			<style>{`
 .generated-rule::before{content:"";display:block;background:#d54;width:120px;height:50px}
 .generated-meter {height:36px;background:#314567;position:relative}
 .generated-meter::before,.generated-meter::after {content:"";position:absolute}
 .generated-meter::before{inset:0 auto 0 0;width:var(--progress);background:#3ccdb3}
 .generated-meter::after{width:8px;top:0;bottom:0;left:calc(var(--progress) - 4px);background:white}
 .generated-dots {display:flex;justify-content:space-between;align-items:center;height:60px;background:#244065;padding:0 16px}
 .generated-dots::before,.generated-dots::after{content:"";height:32px;width:32px;border-radius:50%;background:#ffbd47}
 .generated-dots::after{border-radius:0;transform:rotate(45deg)}
 `}</style>
			<div className="generated-rule" />
			<div
				className="generated-meter"
				style={{'--progress': frame ? '75%' : '40%'} as React.CSSProperties}
			/>
			<div className="generated-dots" />
		</AbsoluteFill>
	);
};

export const generatedBoxes = {
	id: 'generated-boxes',
	component: Component,
	width: 360,
	height: 240,
	fps: 30,
	durationInFrames: 7,
} as const;
