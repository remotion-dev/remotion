import React from 'react';
import {AbsoluteFill, useCurrentFrame} from 'remotion';

const row: React.CSSProperties = {
	fontFamily: 'Arial, sans-serif',
	fontSize: 38,
	fontWeight: 700,
	lineHeight: 1.45,
	margin: 0,
};

const styleRow: React.CSSProperties = {
	...row,
	fontSize: 30,
	lineHeight: 1.35,
};

const Component: React.FC = () => {
	return (
		<AbsoluteFill
			style={{
				backgroundColor: 'white',
				color: '#1d2330',
				justifyContent: 'center',
				padding: 32,
			}}
		>
			<p
				style={{
					...row,
					textDecorationLine: 'underline',
				}}
			>
				Underlined text
			</p>
			<p
				style={{
					...row,
					textDecorationLine: 'overline',
					textDecorationColor: '#2b9a66',
					textDecorationThickness: 5,
				}}
			>
				Green overline
			</p>
			<p
				style={{
					...row,
					textDecorationLine: 'line-through',
					textDecorationColor: '#d13131',
					textDecorationThickness: 4,
				}}
			>
				Line-through
			</p>
			<p
				style={{
					...row,
					color: '#623aa2',
					textDecorationLine: 'underline overline line-through',
					textDecorationThickness: 3,
				}}
			>
				Combined lines
			</p>
			<p
				dir="rtl"
				style={{
					...row,
					textDecoration: 'underline solid #0b7fab 4px',
				}}
			>
				مرحبا بالعالم
			</p>
		</AbsoluteFill>
	);
};

const StylesComponent: React.FC = () => {
	return (
		<AbsoluteFill
			style={{
				backgroundColor: 'white',
				color: '#1d2330',
				justifyContent: 'center',
				padding: 24,
			}}
		>
			<p
				style={{
					...styleRow,
					textDecorationLine: 'underline',
					textDecorationStyle: 'dotted',
					textDecorationColor: '#1976d2',
					textDecorationThickness: 4,
				}}
			>
				Dotted underline
			</p>
			<p
				style={{
					...styleRow,
					textDecorationLine: 'underline',
					textDecorationStyle: 'dashed',
					textDecorationColor: '#c56b12',
					textDecorationThickness: 4,
				}}
			>
				Dashed underline
			</p>
			<p
				style={{
					...styleRow,
					textDecorationLine: 'underline',
					textDecorationStyle: 'double',
					textDecorationColor: '#2b9a66',
					textDecorationThickness: 3,
				}}
			>
				Double underline
			</p>
			<p
				style={{
					...styleRow,
					textDecorationLine: 'overline',
					textDecorationStyle: 'dashed',
					textDecorationColor: '#d13131',
					textDecorationThickness: 6,
				}}
			>
				Thick dashed overline
			</p>
			<p
				style={{
					...styleRow,
					textDecorationLine: 'line-through',
					textDecorationStyle: 'dotted',
					textDecorationColor: '#623aa2',
					textDecorationThickness: 4,
				}}
			>
				Dotted line-through
			</p>
			<p
				style={{
					...styleRow,
					textDecorationLine: 'line-through',
					textDecorationStyle: 'double',
					textDecorationColor: '#0b7fab',
					textDecorationThickness: 4,
				}}
			>
				Double line-through
			</p>
			<p
				style={{
					...styleRow,
					color: '#7b2f91',
					textDecorationLine: 'underline',
					textDecorationStyle: 'dashed',
					textDecorationThickness: 4,
				}}
			>
				Current color dash
			</p>
			<p
				style={{
					...styleRow,
					textDecorationLine: 'underline',
					textDecorationStyle: 'wavy',
					textDecorationColor: '#d13131',
					textDecorationThickness: 4,
				}}
			>
				Wavy underline
			</p>
		</AbsoluteFill>
	);
};

const WavyComponent: React.FC = () => {
	return (
		<AbsoluteFill
			style={{
				backgroundColor: 'white',
				color: '#1d2330',
				justifyContent: 'center',
				padding: 24,
			}}
		>
			<p
				style={{
					...styleRow,
					textDecorationLine: 'underline',
					textDecorationStyle: 'wavy',
					textDecorationColor: '#d13131',
					textDecorationThickness: 4,
				}}
			>
				Wavy across words
			</p>
			<p
				style={{
					...styleRow,
					textDecorationLine: 'overline',
					textDecorationStyle: 'wavy',
					textDecorationColor: '#1976d2',
					textDecorationThickness: 4,
				}}
			>
				Wavy overline
			</p>
			<p
				style={{
					...styleRow,
					textDecorationLine: 'line-through',
					textDecorationStyle: 'wavy',
					textDecorationColor: '#2b9a66',
					textDecorationThickness: 3,
				}}
			>
				Wavy line-through
			</p>
			<p
				style={{
					...styleRow,
					textDecoration: 'underline wavy #623aa2 6px',
				}}
			>
				Wavy shorthand thick
			</p>
			<p
				style={{
					...styleRow,
					textDecorationLine: 'underline',
					textDecorationStyle: 'wavy',
				}}
			>
				Default thickness wave
			</p>
			<p
				style={{
					...styleRow,
					color: '#7b2f91',
					textDecorationLine: 'underline',
					textDecorationStyle: 'wavy',
					textDecorationThickness: 4,
				}}
			>
				Current color wave
			</p>
		</AbsoluteFill>
	);
};

export const textDecoration = {
	component: Component,
	id: 'text-decoration',
	width: 500,
	height: 360,
	fps: 30,
	durationInFrames: 1,
} as const;

export const textDecorationStyles = {
	component: StylesComponent,
	id: 'text-decoration-styles',
	width: 500,
	height: 420,
	fps: 30,
	durationInFrames: 1,
} as const;

export const textDecorationWavy = {
	component: WavyComponent,
	id: 'text-decoration-wavy',
	width: 500,
	height: 420,
	fps: 30,
	durationInFrames: 1,
} as const;

const UnderlineInk = () => {
	const frame = useCurrentFrame();
	const inline = {position: 'absolute', font: '24px/48px Arial'} as const;
	return (
		<AbsoluteFill
			style={{
				backgroundColor: 'white',
				color: '#213345',
				font: '32px/48px Arial',
				padding: '8px 16px',
			}}
		>
			<div style={{textDecoration: 'underline'}}>
				{frame !== 1 ? 'playing jazz' : <div>playing jazz</div>}
			</div>
			<div dir="rtl" style={{textDecoration: 'underline'}}>
				שלום (עולם)
			</div>
			<div style={{textDecoration: 'underline double'}}>
				{frame !== 1 ? (
					'Fly high'
				) : (
					<>
						Fly <strong>high</strong> today
					</>
				)}
			</div>
			{/* The RTL row leaves space on the left, the other rows on the right. */}
			{frame !== 1 ? (
				<>
					<div style={{...inline, left: 200, top: 8}}>
						A{' '}
						<span style={{textDecoration: 'underline wavy #d13131 2px'}}>
							glyph
						</span>
					</div>
					{frame === 0 ? (
						<div
							style={{
								...inline,
								left: 12,
								top: 56,
								width: 120,
								font: 'bold 14px/24px Arial',
								textAlign: 'center',
							}}
						>
							Try{' '}
							<span
								style={{
									background: '#ffde36',
									boxDecorationBreak: 'clone',
									padding: '1px 2px',
									border: '1px solid red',
									boxShadow: '2px 2px #254060',
								}}
							>
								something new
							</span>{' '}
							today
						</div>
					) : null}
					{frame >= 2 ? (
						<div style={{...inline, left: 16, top: 56}}>
							Was{' '}
							<strong
								style={{
									textDecoration:
										frame === 2
											? 'line-through double #2b9a66 2px'
											: 'line-through #2b9a66 2px',
								}}
							>
								$60
							</strong>
						</div>
					) : null}
					<div style={{...inline, left: 160, top: 104}}>
						A{' '}
						<span style={{textDecoration: 'overline dotted #1976d2 3px'}}>
							label
						</span>
					</div>
				</>
			) : null}
		</AbsoluteFill>
	);
};

export const underlineInk = {
	id: 'underline-ink',
	width: 320,
	height: 168,
	fps: 30,
	durationInFrames: 4,
	component: UnderlineInk,
} as const;

const boundaryRows: [React.CSSProperties['display'], React.CSSProperties][] = [
	['block', {display: 'inline-block'}],
	['block', {display: 'inline-flex'}],
	['block', {display: 'inline-grid'}],
	['block', {display: 'inline-table'}],
	['block', {position: 'absolute', left: 0, top: 0}],
	['block', {position: 'fixed', left: 0, top: 180}],
	['block', {float: 'left'}],
	['block', {display: 'inline-block', textDecoration: 'underline blue 2px'}],
	['block', {display: 'inline'}],
	['block', {display: 'block'}],
	['block', {position: 'relative'}],
	['block', {display: 'flex'}],
	['flex', {float: 'left'}],
	['grid', {float: 'right'}],
	['flex', {}],
	['grid', {}],
];

export const decorationBoundaries = {
	id: 'decoration-boundaries',
	width: 112,
	height: boundaryRows.length * 36,
	fps: 30,
	durationInFrames: 1,
	component: () => (
		<AbsoluteFill
			style={{
				backgroundColor: 'white',
				font: '24px/36px Arial',
				color: '#162336',
			}}
		>
			{boundaryRows.map(([display, style], index) => (
				<div
					key={JSON.stringify([display, style])}
					style={{
						position: 'relative',
						height: 36,
						display,
						textDecoration: 'underline red 4px',
						textUnderlineOffset: 3,
						textDecorationSkipInk: 'none',
					}}
				>
					<span style={style}>
						<span>Title {index}</span>
					</span>
				</div>
			))}
		</AbsoluteFill>
	),
} as const;
