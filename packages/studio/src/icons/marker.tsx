import type {SVGProps} from 'react';
import React from 'react';

export const MarkerIcon: React.FC<
	Omit<SVGProps<SVGSVGElement>, 'color'> & {readonly color: string}
> = ({color, fill = 'none', ...props}) => {
	return (
		<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 18 18" {...props}>
			<path
				d="M2 1.5h14a1.5 1.5 0 0 1 1.5 1.5v6q0 1.5-1.2 2.35L9 16.5l-7.3-5.15Q0.5 10.5 0.5 9V3A1.5 1.5 0 0 1 2 1.5Z"
				fill={fill}
				stroke={color}
				strokeWidth="1"
				strokeLinecap="round"
				strokeLinejoin="round"
			/>
		</svg>
	);
};
