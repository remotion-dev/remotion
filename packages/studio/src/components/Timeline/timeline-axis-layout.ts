import type React from 'react';

export const axisRowStyle: React.CSSProperties = {
	display: 'flex',
	alignItems: 'center',
	gap: 4,
};

export const axisGapStyle: React.CSSProperties = {
	marginLeft: -6,
	marginRight: -6,
};

export const firstAxisStyle: React.CSSProperties = {
	paddingLeft: 0,
};

export const nextAxisStyle: React.CSSProperties = {
	paddingRight: 0,
};

export const firstScaleAxisStyle: React.CSSProperties = {
	...firstAxisStyle,
	textAlign: 'left',
	width: 40,
};

export const nextScaleAxisStyle: React.CSSProperties = {
	...nextAxisStyle,
	textAlign: 'left',
	width: 40,
};

export const rotationAxisStyle: React.CSSProperties = {
	paddingLeft: 2,
	paddingRight: 2,
};
