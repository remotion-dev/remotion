import type {AnyZodSchema} from '../components/RenderModal/SchemaEditor/zod-schema-type';

let warned = false;

/**
 * @deprecated Use the value directly. Visual Controls have been removed from the Studio.
 */
export const visualControl = <T>(
	_key: string,
	value: T,
	_schema?: AnyZodSchema,
): T => {
	if (!warned) {
		warned = true;
		// eslint-disable-next-line no-console
		console.warn(
			'visualControl() is deprecated and returns its value unchanged. Replace the call with its second argument.',
		);
	}

	return value;
};
