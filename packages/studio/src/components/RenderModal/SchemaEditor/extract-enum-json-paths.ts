import type {ZodTypesType} from '../../get-zod-if-possible';
import {
	type AnyZodSchema,
	getArrayElement,
	getBrandedInner,
	getDiscriminatedOption,
	getDiscriminator,
	getEffectsInner,
	getInnerType,
	getIntersectionSchemas,
	getObjectShape,
	getPipelineInput,
	getPipelineOutput,
	getRecordValueType,
	getTupleItems,
	getUnionOptions,
	getZodSchemaDescription,
	getZodSchemaType,
} from './zod-schema-type';

export const extractEnumJsonPaths = ({
	schema,
	value,
	currentPath,
	zodTypes,
}: {
	schema: AnyZodSchema;
	value: unknown;
	zodTypes: ZodTypesType | null;
	currentPath: (string | number)[];
}): (string | number)[][] => {
	// In v4, .refine()/.describe() don't wrap in effects — the description
	// lives directly on the schema. Check for branded descriptions early
	// so they are detected regardless of the underlying type.
	const description = getZodSchemaDescription(schema);
	if (
		zodTypes &&
		description === zodTypes.ZodZypesInternals.REMOTION_MATRIX_BRAND
	) {
		return [currentPath];
	}

	const visit = (inner: AnyZodSchema) =>
		extractEnumJsonPaths({schema: inner, value, currentPath, zodTypes});

	const child = (inner: AnyZodSchema, key: string | number) =>
		extractEnumJsonPaths({
			schema: inner,
			value: (value as Record<string, unknown> | null)?.[key],
			currentPath: [...currentPath, key],
			zodTypes,
		});

	const typeName = getZodSchemaType(schema);

	switch (typeName) {
		case 'object': {
			const shape = getObjectShape(schema);
			return Object.keys(shape).flatMap((key) => child(shape[key], key));
		}

		case 'array': {
			const element = getArrayElement(schema);
			return Array.isArray(value)
				? value.flatMap((_, i) => child(element, i))
				: [];
		}

		case 'union': {
			return getUnionOptions(schema).flatMap(visit);
		}

		case 'discriminatedUnion': {
			const discriminator = getDiscriminator(schema);
			if (!value || typeof value !== 'object') return [];
			const option = getDiscriminatedOption(
				schema,
				(value as Record<string, string>)[discriminator],
			);
			return option ? visit(option) : [];
		}

		case 'literal':
		case 'enum':
		case 'nativeEnum': {
			return [currentPath];
		}

		case 'effects': {
			return visit(getEffectsInner(schema));
		}

		case 'intersection': {
			const {left, right} = getIntersectionSchemas(schema);
			return [...visit(left), ...visit(right)];
		}

		case 'tuple': {
			return getTupleItems(schema).flatMap((item, i) => child(item, i));
		}

		case 'record': {
			const item = getRecordValueType(schema);
			return Object.keys(value ?? {}).flatMap((key) => child(item, key));
		}

		case 'function': {
			throw new Error('Cannot create a value for type function');
		}

		case 'optional':
		case 'nullable':
		case 'catch':
		case 'readonly':
		case 'nonoptional':
		case 'prefault':
		case 'default': {
			return visit(getInnerType(schema));
		}

		case 'branded': {
			return visit(getBrandedInner(schema));
		}

		case 'pipeline':
		case 'pipe': {
			const out = getPipelineOutput(schema);
			// In v4, .transform() creates pipe { in, out: transform }.
			if (getZodSchemaType(out) === 'transform') {
				return visit(getPipelineInput(schema));
			}

			return visit(out);
		}

		case 'transform':
		case 'promise':
		case 'string':
		case 'template_literal':
		case 'number':
		case 'bigint':
		case 'boolean':
		case 'nan':
		case 'date':
		case 'symbol':
		case 'undefined':
		case 'null':
		case 'any':
		case 'unknown':
		case 'never':
		case 'void':
		case 'map':
		case 'lazy':
		case 'set':
		case 'custom': {
			return [];
		}

		default:
			throw new Error('Not implemented: ' + typeName);
	}
};
