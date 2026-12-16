import {useContext} from 'react';
import type {RemotionAudioProps} from './audio/props.js';
import type {PlaybackRate} from './playback-rate.js';
import {SequenceContext} from './SequenceContext.js';
import type {VolumeProp} from './volume-prop.js';

export const validateMediaProps = (
	props: {
		volume: VolumeProp | undefined;
		playbackRate: PlaybackRate | undefined;
		preservePitch?: boolean | undefined;
	},
	component: 'Html5Video' | 'Html5Audio' | 'OffthreadVideo' | 'Audio' | 'Video',
) => {
	if (
		typeof props.volume !== 'number' &&
		typeof props.volume !== 'function' &&
		typeof props.volume !== 'undefined'
	) {
		throw new TypeError(
			`You have passed a volume of type ${typeof props.volume} to your <${component} /> component. Volume must be a number or a function with the signature '(frame: number) => number' undefined.`,
		);
	}

	if (typeof props.volume === 'number' && !Number.isFinite(props.volume)) {
		throw new TypeError(
			`You have passed a volume of ${props.volume} to your <${component} /> component. Volume must be a real number.`,
		);
	}

	if (typeof props.volume === 'number' && props.volume < 0) {
		throw new TypeError(
			`You have passed a volume below 0 to your <${component} /> component. Volume must be between 0 and 1`,
		);
	}

	if (
		typeof props.playbackRate !== 'number' &&
		typeof props.playbackRate !== 'undefined' &&
		!(
			(component === 'Video' || component === 'Audio') &&
			typeof props.playbackRate === 'function'
		)
	) {
		throw new TypeError(
			`You have passed a playbackRate of type ${typeof props.playbackRate} to your <${component} /> component. Playback rate must be a real number or undefined.`,
		);
	}

	if (
		typeof props.playbackRate === 'number' &&
		(isNaN(props.playbackRate) ||
			!Number.isFinite(props.playbackRate) ||
			props.playbackRate <= 0)
	) {
		throw new TypeError(
			`You have passed a playbackRate of ${props.playbackRate} to your <${component} /> component. Playback rate must be a real number above 0.`,
		);
	}

	if (
		typeof props.preservePitch !== 'boolean' &&
		typeof props.preservePitch !== 'undefined'
	) {
		throw new TypeError(
			`'preservePitch' must be a boolean or undefined but got '${typeof props.preservePitch}' instead`,
		);
	}
};

export const useValidateNativeMediaProps = (
	props: Pick<
		RemotionAudioProps,
		'volume' | 'playbackRate' | 'preservePitch' | 'toneFrequency'
	>,
	component: 'Html5Video' | 'Html5Audio' | 'OffthreadVideo',
) => {
	const sequence = useContext(SequenceContext);
	const replacement = component === 'Html5Audio' ? 'Audio' : 'Video';
	if (sequence?.frameMapping) {
		throw new TypeError(
			`<${component}> cannot play inside a speed ramp. Use <${replacement}> from @remotion/media instead.`,
		);
	}

	for (const key of ['playbackRate', 'toneFrequency'] as const) {
		if (typeof props[key] === 'function') {
			throw new TypeError(
				`<${component}> does not support a ${key} callback. Use <${replacement}> from @remotion/media instead.`,
			);
		}
	}

	validateMediaProps(
		{
			playbackRate: props.playbackRate,
			preservePitch: props.preservePitch,
			volume: props.volume,
		},
		component,
	);
};
