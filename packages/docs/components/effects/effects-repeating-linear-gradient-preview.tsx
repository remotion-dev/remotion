import {
	repeatingLinearGradient,
	type RepeatingLinearGradientParams,
} from '@remotion/effects/repeating-linear-gradient';
import React from 'react';
import {Solid, useVideoConfig} from 'remotion';

export const EffectsRepeatingLinearGradientPreview: React.FC<
	RepeatingLinearGradientParams
> = ({start, end, startColor, endColor}) => {
	const {width, height} = useVideoConfig();

	return (
		<Solid
			width={width}
			height={height}
			effects={[repeatingLinearGradient({start, end, startColor, endColor})]}
		/>
	);
};
