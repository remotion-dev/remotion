import {useState, useEffect} from 'react';
import {AbsoluteFill, Img, useCurrentFrame, useDelayRender} from 'remotion';

const source =
	'data:image/svg+xml,' +
	encodeURIComponent(
		'<svg xmlns="http://www.w3.org/2000/svg" width="240" height="80" viewBox="0 0 240 80"><rect width="240" height="80" fill="#3253aa"/><rect x="8" y="8" width="64" height="64" fill="#ec3e74"/><rect x="88" y="8" width="64" height="64" fill="#ffbf38"/><rect x="168" y="8" width="64" height="64" fill="#23c595"/></svg>',
	);
const SvgObjectOverflow = () => {
	const frame = useCurrentFrame();
	// Firefox can lay out a cold SVG before its intrinsic dimensions are known.
	const {delayRender, continueRender, cancelRender} = useDelayRender();
	const [handle] = useState(() => delayRender('Decode fitted SVG'));
	const [ready, setReady] = useState(false);
	useEffect(() => {
		let active = true;
		const img = new Image();
		img.src = source;
		img.decode().then(
			() => {
				if (active) setReady(true);
			},
			(err) => {
				if (active) cancelRender(err);
			},
		);
		return () => {
			active = false;
		};
	}, [cancelRender]);
	useEffect(() => {
		if (ready) continueRender(handle);
	}, [ready, handle, continueRender]);
	if (!ready) return null;

	return (
		<AbsoluteFill style={{backgroundColor: '#111827'}}>
			<div
				style={{
					position: 'absolute',
					left: 40,
					top: 28,
					width: 240,
					height: 80,
					overflow: frame === 2 ? 'hidden' : 'visible',
				}}
			>
				<Img
					src={source}
					style={{
						position: 'absolute',
						left: frame === 0 ? 160 : frame === 1 ? 80 : 240,
						top: 0,
						width: 80,
						height: 80,
						objectFit: frame === 1 ? 'cover' : 'none',
						objectPosition: frame === 1 ? 'center' : 'right top',
						overflow: frame === 3 ? 'hidden' : 'visible',
					}}
				/>
			</div>
		</AbsoluteFill>
	);
};

export const svgObjectOverflow = {
	id: 'svg-object-overflow',
	width: 320,
	height: 136,
	fps: 30,
	durationInFrames: 4,
	component: SvgObjectOverflow,
} as const;
