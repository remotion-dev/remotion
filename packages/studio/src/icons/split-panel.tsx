import React from 'react';

export const SplitPanelIcon: React.FC<{
	readonly color: string;
	readonly side: 'left' | 'right';
}> = ({color, side}) => (
	<svg
		aria-hidden
		width="18"
		height="18"
		viewBox="0 0 18 18"
		fill="none"
		stroke={color}
		strokeLinecap="round"
	>
		<rect x="1.5" y="2.5" width="15" height="13" rx="2" />
		<path d="M9 2.5v13" />
		<path
			transform={side === 'left' ? 'translate(-7.5 0)' : undefined}
			d="M11 9h3.5M12.75 7.25v3.5"
		/>
	</svg>
);
