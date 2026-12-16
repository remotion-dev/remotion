import {useContext, useMemo, useState} from 'react';
import {Internals, random, useRemotionEnvironment} from 'remotion';

export const useRenderAssetId = (
	type: 'audio' | 'video',
	src: string,
	toneFrequency: number,
) => {
	const sequence = useContext(Internals.SequenceContext);
	const {isClientSideRendering} = useRemotionEnvironment();
	const [initialToneFrequency] = useState(toneFrequency);
	const sourceHash = useMemo(
		() => (isClientSideRendering ? null : random(src)),
		[isClientSideRendering, src],
	);

	if (!sequence) {
		throw new Error('Expected a sequence for the media render asset.');
	}

	if (isClientSideRendering) {
		return sequence.id;
	}

	return `media-${type}-${sourceHash}-${sequence.cumulatedFrom}-${sequence.relativeFrom}-${sequence.durationInFrames}-${initialToneFrequency}`;
};
