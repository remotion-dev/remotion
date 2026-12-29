import type React from 'react';
import {CURRENT_COLOR} from '../../helpers/colors';
import type {RenderInlineAction} from '../InlineAction';

export const RENDER_STATUS_INDICATOR_SIZE = 16;

const iconProps = {
	width: RENDER_STATUS_INDICATOR_SIZE,
	height: RENDER_STATUS_INDICATOR_SIZE,
	viewBox: '0 0 16 16',
	fill: 'none',
	strokeWidth: 1,
	strokeLinecap: 'round',
	strokeLinejoin: 'round',
	'aria-hidden': true,
} as const;

export const renderClearIcon: RenderInlineAction = (color) => (
	<svg {...iconProps} stroke={color}>
		<path d="M3.5 3.5l9 9m0-9-9 9" />
	</svg>
);

export const renderCancelIcon: RenderInlineAction = (color) => (
	<svg {...iconProps} stroke={color}>
		<circle cx={8} cy={8} r={6.5} />
		<path d="M3.5 3.5l9 9" />
	</svg>
);

export const renderRetryIcon: RenderInlineAction = (color) => (
	<svg {...iconProps} stroke={color}>
		<path d="M13.5 1.5v4h-4M13.5 5.5l-1.6-1.4a5.5 5.5 0 1 0 0 7.8" />
	</svg>
);

export const renderDownloadIcon: RenderInlineAction = (color) => (
	<svg {...iconProps} stroke={color}>
		<path d="M7.5 1.5v9m-3-3 3 3 3-3M1.5 10.5v2a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1v-2" />
	</svg>
);

export const renderCopyIcon: RenderInlineAction = (color) => (
	<svg {...iconProps} stroke={color}>
		<rect x={5.5} y={1.5} width={5} height={3} rx={1} />
		<path d="M5.5 2.5h-2a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h9a1 1 0 0 0 1-1v-10a1 1 0 0 0-1-1h-2" />
	</svg>
);

export const renderCopiedIcon: RenderInlineAction = (color) => (
	<svg {...iconProps} stroke={color}>
		<path d="M2.5 8.5l3.5 3.5 7.5-8" />
	</svg>
);

export const renderOpenInFolderIcon: RenderInlineAction = (color) => (
	<svg
		{...iconProps}
		stroke={color}
		strokeLinecap="butt"
		strokeLinejoin="miter"
	>
		{/* Font Awesome Pro v7.3.1 by @fontawesome - https://fontawesome.com License - https://fontawesome.com/license (Commercial License) Copyright 2026 Fonticons, Inc. */}
		<path d="M12.5 6V4.5H8.35L6.85 3.5H1.5V12.5H12.64L14.31 7.5H3.36L1.69 12.5" />
	</svg>
);

export const QueuedIcon: React.FC = () => (
	<svg {...iconProps} stroke={CURRENT_COLOR}>
		<circle cx={8} cy={8} r={7.5} />
		<path d="M7.5 3.5v5l3 2" />
	</svg>
);

export const SuccessIcon: React.FC<{readonly color: string}> = ({color}) => (
	<svg {...iconProps} stroke={color}>
		<circle cx={8} cy={8} r={7.5} />
		<path d="M4.5 8l2.5 2.5 4.5-5" />
	</svg>
);

export const StoppedIcon: React.FC<{readonly color: string}> = ({color}) => (
	<svg {...iconProps} stroke={color}>
		<path d="M5 .5h6L15.5 5v6L11 15.5H5L.5 11V5ZM5.5 5.5l5 5m0-5-5 5" />
	</svg>
);

export const CircularProgress: React.FC<{
	readonly progress: number;
	readonly color: string;
}> = ({progress, color}) => (
	<svg {...iconProps} stroke={color} strokeLinecap="butt">
		<circle cx={8} cy={8} r={7.5} opacity={0.2} />
		<circle
			cx={8}
			cy={8}
			r={7.5}
			transform="rotate(-90 8 8)"
			pathLength={1}
			strokeDasharray={1}
			strokeDashoffset={1 - progress}
		/>
	</svg>
);
