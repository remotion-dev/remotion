import React from 'react';
import {
	BLACK_ALPHA_60,
	INPUT_BACKGROUND,
	LIGHT_TEXT,
	TRANSPARENT,
	WHITE,
	getBackgroundFromHoverState,
} from '../helpers/colors';
import {
	FOCUS_VISIBLE_ONLY_CLASS_NAME,
	HOVERABLE_CLASS_NAME,
	NO_HOVER_BACKGROUND_STYLE,
	hoverableStyle,
} from '../helpers/hoverable';

const row: React.CSSProperties = {
	...hoverableStyle({
		idleBackground: TRANSPARENT,
		hoverBackground: getBackgroundFromHoverState({
			hovered: true,
			selected: false,
		}),
		idleColor: LIGHT_TEXT,
		hoverColor: WHITE,
	}),
	alignItems: 'center',
	appearance: 'none',
	border: 'none',
	borderRadius: 4,
	boxSizing: 'border-box',
	cursor: 'default',
	display: 'flex',
	fontFamily: 'sans-serif',
	fontSize: 14,
	gap: 8,
	lineHeight: '20px',
	margin: '5px -8px',
	padding: '4px 8px',
	textAlign: 'left',
	userSelect: 'none',
	WebkitUserSelect: 'none',
	width: 'calc(100% + 16px)',
};

const compactRow: React.CSSProperties = {
	...row,
	...NO_HOVER_BACKGROUND_STYLE,
	margin: '0 -8px',
};

const circle: React.CSSProperties = {
	alignItems: 'center',
	backgroundColor: INPUT_BACKGROUND,
	border: `1px solid ${BLACK_ALPHA_60}`,
	borderRadius: '50%',
	boxSizing: 'border-box',
	display: 'flex',
	flexShrink: 0,
	height: 20,
	justifyContent: 'center',
	width: 20,
};

const disabledCircle: React.CSSProperties = {
	...circle,
	backgroundColor: TRANSPARENT,
};

const bullet: React.CSSProperties = {
	backgroundColor: WHITE,
	borderRadius: '50%',
	height: 8,
	width: 8,
};

const label: React.CSSProperties = {
	color: 'inherit',
	fontFamily: 'sans-serif',
	fontSize: 14,
	lineHeight: '20px',
};

export const RadioButton: React.FC<{
	readonly checked: boolean;
	readonly compact: boolean;
	readonly disabled: boolean;
	readonly children: React.ReactNode;
	readonly onClick: () => void;
}> = ({checked, compact, disabled, children, onClick}) => {
	return (
		<button
			aria-checked={checked}
			disabled={disabled}
			className={`${HOVERABLE_CLASS_NAME} ${FOCUS_VISIBLE_ONLY_CLASS_NAME}`}
			onClick={onClick}
			role="radio"
			style={compact ? compactRow : row}
			type="button"
		>
			<span style={disabled ? disabledCircle : circle}>
				{checked ? <span style={bullet} /> : null}
			</span>
			<span style={label}>{children}</span>
		</button>
	);
};
