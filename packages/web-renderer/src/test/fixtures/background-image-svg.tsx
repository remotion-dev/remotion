import {AbsoluteFill} from 'remotion';

export const backgroundVector =
	'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><path fill="#45cbaa" d="M2 2H14V6H6V14H2Z"/><rect fill="#ffbd45" x="8" y="8" width="6" height="6"/></svg>';

const Component = ({src}: {readonly src: string}) => (
	<AbsoluteFill style={{backgroundColor: '#15243d', flexDirection: 'row'}}>
		{['40px 40px', 'contain'].map((size) => (
			<div
				key={size}
				style={{
					width: 160,
					backgroundImage: `url("${src}")`,
					backgroundSize: size,
					backgroundRepeat: size === 'contain' ? 'no-repeat' : 'repeat',
				}}
			/>
		))}
	</AbsoluteFill>
);

export const backgroundImageSvg = {
	component: Component,
	id: 'background-image-svg',
	width: 320,
	height: 160,
	fps: 30,
	durationInFrames: 1,
	defaultProps: {
		src: 'data:image/svg+xml,' + encodeURIComponent(backgroundVector),
	},
} as const;

const maskVector =
	'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><path fill="white" d="M2 2H14V6H6V14H2Z"/><rect fill="black" x="8" y="8" width="6" height="6"/></svg>';
const Mask = ({src}: {readonly src: string}) => (
	<AbsoluteFill style={{backgroundColor: '#15243d', flexDirection: 'row'}}>
		{(['alpha', 'luminance'] as const).map((mode) => (
			<div
				key={mode}
				style={{
					width: 160,
					backgroundColor: '#45cbaa',
					maskImage: `url("${src}")`,
					maskMode: mode,
					maskSize: 'contain',
					maskRepeat: 'no-repeat',
				}}
			/>
		))}
	</AbsoluteFill>
);

export const maskImageSvg = {
	component: Mask,
	id: 'mask-image-svg',
	width: 320,
	height: 160,
	fps: 30,
	durationInFrames: 1,
	defaultProps: {src: 'data:image/svg+xml,' + encodeURIComponent(maskVector)},
} as const;
