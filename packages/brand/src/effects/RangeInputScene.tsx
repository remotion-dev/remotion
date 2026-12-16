import {shatter} from '@remotion/effects/shatter';
import {hue} from '@remotion/effects/hue';
import {forwardRef, type InputHTMLAttributes} from 'react';
import {
	Easing,
	HtmlInCanvas,
	Img,
	Interactive,
	interpolate,
	useCurrentFrame,
	useVideoConfig,
} from 'remotion';
import {metallicSlider} from './metallic-slider';

const inputScale = 2;
const inputWidth = 112;

const NativeRange = forwardRef<
	HTMLInputElement,
	Pick<InputHTMLAttributes<HTMLInputElement>, 'style'> &
		Partial<Record<'value' | 'min' | 'max' | 'step', number>>
>(({value = 50, min, max, step, style}, ref) => (
	<input
		key={value}
		ref={ref}
		type="range"
		aria-label="Range input"
		defaultValue={value}
		min={min}
		max={max}
		step={step}
		style={{accentColor: '#007aff', outline: 'none', ...style}}
	/>
));

const RangeInput = Interactive.create({
	Component: NativeRange,
	componentName: 'Range input',
	layout: 'none',
	schema: {
		value: {
			type: 'number',
			default: 50,
			description: 'Value',
			hiddenFromList: false,
		},
		min: {
			type: 'number',
			default: 0,
			description: 'Minimum',
			hiddenFromList: false,
		},
		max: {
			type: 'number',
			default: 100,
			description: 'Maximum',
			hiddenFromList: false,
		},
		step: {
			type: 'number',
			default: 1,
			description: 'Step',
			hiddenFromList: false,
		},
	},
});

export const RangeInputScene = () => {
	const frame = useCurrentFrame();
	const {fps} = useVideoConfig();
	const progress = interpolate(frame, [0, fps], [0, 1], {
		easing: Easing.bezier(0.645, 0, 0.355, 1),
		extrapolateLeft: 'clamp',
		extrapolateRight: 'clamp',
	});

	return (
		<div
			style={{
				position: 'absolute',
				inset: 0,
				display: 'grid',
				placeItems: 'center',
				backgroundColor: 'black',
			}}
		>
			<Img
				name="Woven background"
				src={
					'https://remotion.media/effects-promo-2026-11-27/woven-texture-f5b76b5a6e6b.png'
				}
				alt=""
				style={{
					position: 'absolute',
					inset: 0,
					width: '100%',
					height: '100%',
					objectFit: 'cover',
					filter: 'grayscale(1)',
					opacity: 0.2,
					pointerEvents: 'none',
				}}
			/>
			<HtmlInCanvas
				durationInFrames={150}
				width={inputWidth * inputScale}
				height={16 * inputScale}
				style={{display: 'block'}}
				growBounds={56.5 * inputScale}
				pixelDensity={3}
				effects={[
					metallicSlider({
						mix: interpolate(frame, [0, fps], [0, 1], {
							easing: Easing.bezier(0.645, 0, 0.355, 1),
							extrapolateLeft: 'clamp',
							extrapolateRight: 'clamp',
						}),

						reflectionPerspective: interpolate(frame, [0, 28], [-270, -367], {
							extrapolateLeft: 'clamp',
							extrapolateRight: 'clamp',
						}),
					}),
					hue({
						degrees: 90,
					}),
					shatter({
						center: [1.043, 1.285],

						time: interpolate(frame, [53, 110], [0, 0.98], {
							extrapolateLeft: 'clamp',
							extrapolateRight: 'clamp',
						}),

						pattern: 'glass',
						repetitions: 11,
						origin: [0.542, 0.805],
						radius: 0.97,
						rotationSpeed: 0.22,
						strength: 1.7,
						gravity: 0,
						extrusionDepth: 0.01,
						depth: 0.25,
						direction: -5,
						seed: 4,
					}),
				]}
			>
				<RangeInput
					name="Range input"
					value={Math.round(progress * 100)}
					min={0}
					max={100}
					step={1}
					style={{
						width: inputWidth,
						zoom: inputScale,
						translate: '-0.5px 0.6px',
					}}
				/>
			</HtmlInCanvas>
		</div>
	);
};
