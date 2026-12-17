import {AbsoluteFill, useCurrentFrame} from 'remotion';
const Component = () => {
	const frame = useCurrentFrame();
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
	durationInFrames: 2,
} as const;
