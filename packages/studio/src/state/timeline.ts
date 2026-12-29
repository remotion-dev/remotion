export const useTimelineFlex = (
	id: string,
): [number | null, (value: number) => void] => {
	const key = `remotion.editor.timelineFlex.${id}`;
	const item = localStorage.getItem(key);

	return [
		item ? parseFloat(item) : null,
		(value) => localStorage.setItem(key, String(value)),
	];
};
