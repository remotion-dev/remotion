import {useContext} from 'react';
import {Internals} from 'remotion';
import {isCompositionStill} from './is-composition-still';

export type Dimensions = {
	width: number;
	height: number;
};

export const useIsStill = () => {
	const resolved = Internals.useResolvedVideoConfig(null);

	if (!resolved || resolved.type !== 'success') {
		return false;
	}

	return isCompositionStill(resolved.result);
};

export const useIsVideoComposition = () => {
	const isStill = useIsStill();
	const {canvasContent, currentAssetMetadata} = useContext(
		Internals.CompositionManager,
	);

	return (
		!isStill &&
		(canvasContent?.type === 'composition' || currentAssetMetadata !== null)
	);
};
