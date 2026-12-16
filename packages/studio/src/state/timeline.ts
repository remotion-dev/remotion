import {getStudioExperimentalNewLayout} from '../helpers/studio-runtime-config';

export const useTimelineFlex = (
	id: string,
): [number | null, (value: number) => void] => {
	const classicKey = `remotion.editor.timelineFlex.${id}`;
	const fullHeightExplorer =
		id === 'sidebar-to-preview' && getStudioExperimentalNewLayout();
	const key = fullHeightExplorer ? `${classicKey}.experimental` : classicKey;
	const item =
		(fullHeightExplorer ? localStorage.getItem(key) : null) ??
		localStorage.getItem(classicKey);

	return [
		item ? parseFloat(item) : null,
		(value) => localStorage.setItem(key, String(value)),
	];
};
