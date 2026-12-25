import {AbsoluteFill, useCurrentFrame} from 'remotion';

const Icons = () => {
	const alternate = useCurrentFrame() > 0;
	return (
		<AbsoluteFill style={{backgroundColor: '#142339'}}>
			<style>{`
 .icon-brand {fill: ${alternate ? '#ffbb40' : '#37daba'};}
 .icon-frame {color: ${alternate ? '#37daba' : '#ffbb40'};stroke: currentColor;stroke-width:8px;fill:none;}
 .icon-badge {display:none;}
 `}</style>
			<svg width={320} height={160} viewBox="0 0 320 160">
				<path className="icon-brand" d="M24 40H104V64H48V120H24Z" />
				<g className="icon-frame">
					<rect x={64} y={80} width={36} height={36} />
				</g>
				<path className="icon-badge" d="M120 40H152V120H120Z" />
				<defs>
					<path id="icon-bar" d="M0 0H24V80H0Z" />
				</defs>
				<use href="#icon-bar" x={184} y={40} fill="#37daba" />
				<use href="#icon-bar" x={224} y={40} fill="#ffbb40" />
				<use href="#icon-bar" x={264} y={40} fill="white" />
			</svg>
		</AbsoluteFill>
	);
};

export const svgIconPaint = {
	id: 'svg-icon-paint',
	component: Icons,
	width: 320,
	height: 160,
	durationInFrames: 2,
	fps: 30,
} as const;
