import type {SVGProps} from 'react';

export const StarIcon: React.FC<
	SVGProps<SVGSVGElement> & {readonly color: string}
> = ({color, ...props}) => (
	<svg
		{...props}
		viewBox="0 0 24 24"
		fill="none"
		stroke={color}
		strokeWidth={1.8}
		strokeLinejoin="round"
	>
		<path d="M12 2 15.1 8.5 22.3 9.5 17.1 14.5 18.4 21.6 12 18.2 5.6 21.6 6.9 14.5 1.7 9.5 8.9 8.5Z" />
	</svg>
);
