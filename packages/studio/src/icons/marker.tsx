import type {SVGProps} from 'react';
import React from 'react';

export const MarkerIcon: React.FC<
	Omit<SVGProps<SVGSVGElement>, 'color'> & {readonly color: string}
> = ({color, ...props}) => {
	return (
		<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" {...props}>
			<path
				d="M4.5 1.5h7a1 1 0 0 1 1 1v6.9L8 14.5 3.5 9.4V2.5a1 1 0 0 1 1-1Z"
				fill="none"
				stroke={color}
				strokeWidth="1"
				strokeLinecap="round"
				strokeLinejoin="round"
			/>
		</svg>
	);
};
