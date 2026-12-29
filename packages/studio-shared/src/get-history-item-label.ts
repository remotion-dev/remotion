export const getHistoryItemLabel = (count: number, label: string) => {
	if (count > 1) return `${count} items`;
	return label.trim() === '' ||
		label === '<Sequence>' ||
		label === '<Remotion.Sequence>'
		? 'item'
		: label;
};
