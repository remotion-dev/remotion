import {copyText} from '../../helpers/copy-text';
import type {SelectionItem} from '../NewComposition/ComboBox';
import {showNotification} from '../Notifications/NotificationCenter';

export const formatValueForClipboard = (value: unknown): string | null => {
	if (value === undefined) {
		return null;
	}

	if (typeof value === 'string') {
		return value;
	}

	try {
		return JSON.stringify(value) ?? null;
	} catch {
		return null;
	}
};

export const getCopyValueMenuItem = ({
	getValue,
}: {
	readonly getValue: () => unknown;
}): SelectionItem => {
	return {
		type: 'item',
		id: 'copy-value',
		keyHint: null,
		label: 'Copy value',
		leftItem: null,
		disabled: formatValueForClipboard(getValue()) === null,
		onClick: () => {
			const text = formatValueForClipboard(getValue());
			if (text === null) {
				return;
			}

			copyText(text).catch((err) => {
				showNotification(
					`Could not copy to clipboard: ${(err as Error).message}`,
					2000,
				);
			});
		},
		quickSwitcherLabel: null,
		subMenu: null,
		value: 'copy-value',
	};
};
