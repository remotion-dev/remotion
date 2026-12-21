import type {SVGProps} from 'react';
import React, {useMemo} from 'react';
import {
	FAIL_COLOR,
	LIGHT_TEXT,
	WARNING_COLOR,
	WHITE,
} from '../../helpers/colors';
import {Row, Spacing} from '../layout';

export const WarningTriangle: React.FC<SVGProps<SVGSVGElement>> = (props) => {
	return (
		<svg viewBox="0 0 576 512" {...props}>
			<path d="M248.747 204.705l6.588 112c.373 6.343 5.626 11.295 11.979 11.295h41.37a12 12 0 0 0 11.979-11.295l6.588-112c.405-6.893-5.075-12.705-11.979-12.705h-54.547c-6.903 0-12.383 5.812-11.978 12.705zM330 384c0 23.196-18.804 42-42 42s-42-18.804-42-42 18.804-42 42-42 42 18.804 42 42zm-.423-360.015c-18.433-31.951-64.687-32.009-83.154 0L6.477 440.013C-11.945 471.946 11.118 512 48.054 512H527.94c36.865 0 60.035-39.993 41.577-71.987L329.577 23.985zM53.191 455.002L282.803 57.008c2.309-4.002 8.085-4.002 10.394 0l229.612 397.993c2.308 4-.579 8.998-5.197 8.998H58.388c-4.617.001-7.504-4.997-5.197-8.997z" />
		</svg>
	);
};

const style: React.CSSProperties = {
	width: 12,
	height: 12,
	flexShrink: 0,
};

const compactStyle: React.CSSProperties = {
	...style,
	width: 10,
	height: 10,
};

const container: React.CSSProperties = {
	width: '100%',
	maxWidth: 500,
	minWidth: 0,
};

const row: React.CSSProperties = {
	minWidth: 0,
};

const label: React.CSSProperties = {
	fontSize: 13,
	color: WHITE,
	fontFamily: 'sans-serif',
	minWidth: 0,
	whiteSpace: 'normal',
	overflowWrap: 'anywhere',
};

const compactLabel: React.CSSProperties = {
	...label,
	fontSize: 12,
};

const compactWarningLabel: React.CSSProperties = {
	...compactLabel,
	color: LIGHT_TEXT,
};

type ValidationMessageSize = 'default' | 'compact';

export const ValidationMessage: React.FC<{
	readonly message: React.ReactNode;
	readonly align: 'flex-start' | 'flex-end';
	readonly type: 'warning' | 'error';
	readonly action?: React.ReactNode;
	readonly size?: ValidationMessageSize;
}> = ({message, align, type, action, size = 'default'}) => {
	const iconStyle = size === 'compact' ? compactStyle : style;
	const labelStyle =
		size === 'default'
			? label
			: type === 'warning'
				? compactWarningLabel
				: compactLabel;
	const finalStyle = useMemo(() => {
		return {
			...iconStyle,
			fill: type === 'warning' ? WARNING_COLOR : FAIL_COLOR,
		};
	}, [iconStyle, type]);

	return (
		<div style={container}>
			<Row align="center" justify={align} style={row}>
				<WarningTriangle style={finalStyle} />
				<Spacing x={size === 'compact' ? 0.75 : 1} />
				<div style={labelStyle}>{message}</div>
				{action ? (
					<>
						<Spacing x={size === 'compact' ? 0.75 : 1} />
						{action}
					</>
				) : null}
			</Row>
		</div>
	);
};
