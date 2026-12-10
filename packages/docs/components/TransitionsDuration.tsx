import React from 'react';

export const TransitionsDuration: React.FC = () => {
	return (
		<svg
			viewBox="0 0 600 150"
			role="img"
			aria-label="The orange building runs from frame 0 to 40. The blue landscape runs from frame 10 to 70. Both scenes are visible between frames 10 and 40."
			style={{width: '100%', maxWidth: 600, display: 'block'}}
		>
			{[0, 10, 40, 70].map((frame) => (
				<g key={frame}>
					<text
						x={20 + frame * 8}
						y={18}
						textAnchor="middle"
						fill="currentColor"
					>
						{frame}
					</text>
					<line
						x1={20 + frame * 8}
						x2={20 + frame * 8}
						y1={24}
						y2={145}
						stroke="currentColor"
						strokeDasharray="3 4"
					/>
				</g>
			))}
			<rect x={20} y={36} width={320} height={40} rx={5} fill="#d9742f" />
			<text x={32} y={62} fill="black">
				Orange building
			</text>
			<rect x={100} y={83} width={480} height={40} rx={5} fill="#3566c4" />
			<text x={112} y={109} fill="white">
				Blue landscape
			</text>
		</svg>
	);
};
