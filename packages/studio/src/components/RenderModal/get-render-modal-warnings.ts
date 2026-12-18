import type {SerializedJSONWithCustomFields} from 'remotion';
import type {PropsEditType} from './DataEditor';

export type RenderModalWarning = {
	readonly id: string;
	readonly message: string;
};

export const getRenderModalWarnings = ({
	cliProps,
	serializedJSON,
	propsEditType,
}: {
	cliProps: Record<string, unknown>;
	serializedJSON: SerializedJSONWithCustomFields | null;
	propsEditType: PropsEditType;
}): RenderModalWarning[] => {
	if (serializedJSON === null) {
		return [];
	}

	const warnings: RenderModalWarning[] = [];
	if (propsEditType === 'default-props' && Object.keys(cliProps).length > 0) {
		warnings.push({
			id: 'input-props-override',
			message:
				'The data that was passed using --props takes priority over the data you enter here.',
		});
	}

	if (serializedJSON.customDateUsed) {
		warnings.push({
			id: 'custom-date-used',
			message:
				'There is a Date in the schema which was serialized. Note the custom syntax.',
		});
	}

	if (serializedJSON.customFileUsed) {
		warnings.push({
			id: 'static-file-used',
			message:
				'There is a staticFile() in the schema which was serialized. Note the custom syntax.',
		});
	}

	if (serializedJSON.mapUsed) {
		warnings.push({
			id: 'map-used',
			message:
				'A `Map` was used in the schema which can not be serialized to JSON.',
		});
	}

	if (serializedJSON.setUsed) {
		warnings.push({
			id: 'set-used',
			message:
				'A `Set` was used in the schema which can not be serialized to JSON.',
		});
	}

	return warnings;
};
