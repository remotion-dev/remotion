import {Easing, Freeze, interpolate, useCurrentFrame} from 'remotion';
import {CopyContextCapture} from '../AgenticallyProgrammatically/CopyContextCaptureComposition';

export const StudioReferencingItems = () => {
	const frame = useCurrentFrame();
	const captureFrame = Math.floor(
		interpolate(frame, [0, 45, 87, 122, 149], [18, 63, 106, 106, 133], {
			extrapolateRight: 'clamp',
		}),
	);
	const zoom = interpolate(frame, [44, 87, 131, 159], [0, 1, 1, 0], {
		easing: Easing.bezier(0.35, 0, 0.38, 1),
		extrapolateLeft: 'clamp',
		extrapolateRight: 'clamp',
	});
	const scale = 1.17 + zoom * 0.43;
	const focusX = 884 + zoom * 294;
	const focusY = 1013 - zoom * 488;

	return (
		<div
			style={{
				position: 'absolute',
				left: '50%',
				top: '50%',
				transformOrigin: '0 0',
				transform: `scale(${scale}) translate(${-focusX}px, ${-focusY}px)`,
			}}
		>
			<Freeze frame={captureFrame}>
				<CopyContextCapture useDefaultCursor />
			</Freeze>
		</div>
	);
};
