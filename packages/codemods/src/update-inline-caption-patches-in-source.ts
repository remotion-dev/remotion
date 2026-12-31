import type {Expression, ObjectExpression, ObjectProperty} from '@babel/types';
import type {CaptionPatch} from '@remotion/studio-shared';
import type {SequenceNodePath} from 'remotion';
import {findJsxElementNodeAtNodePath} from './sequence-props';
import {parseAstForReadOnly} from './sequence-props/parse-ast';

const captionKeys = [
	'text',
	'startMs',
	'endMs',
	'timestampMs',
	'confidence',
	'pageBreakAfter',
] as const;

type CaptionKey = (typeof captionKeys)[number];
type StaticCaption = CaptionPatch['before'];

const getPropertyKey = (property: ObjectProperty): string | null => {
	if (property.key.type === 'Identifier') {
		return property.key.name;
	}

	if (property.key.type === 'StringLiteral') {
		return property.key.value;
	}

	return null;
};

const getStaticValue = (
	value: Expression,
): string | number | boolean | null => {
	if (value.type === 'StringLiteral' || value.type === 'NumericLiteral') {
		return value.value;
	}

	if (value.type === 'BooleanLiteral') {
		return value.value;
	}

	if (value.type === 'NullLiteral') {
		return null;
	}

	throw new Error('Captions must use static literal values to be edited');
};

const getStaticCaption = (expression: ObjectExpression): StaticCaption => {
	const values = new Map<string, string | number | boolean | null>();
	for (const property of expression.properties) {
		if (property.type !== 'ObjectProperty' || property.computed) {
			throw new Error(
				'Captions must use static object properties to be edited',
			);
		}

		const key = getPropertyKey(property);
		if (key !== null && captionKeys.includes(key as CaptionKey)) {
			values.set(key, getStaticValue(property.value as Expression));
		}
	}

	const text = values.get('text');
	const startMs = values.get('startMs');
	const endMs = values.get('endMs');
	const timestampMs = values.get('timestampMs');
	const confidence = values.get('confidence');
	const pageBreakAfter = values.get('pageBreakAfter');
	if (
		typeof text !== 'string' ||
		typeof startMs !== 'number' ||
		typeof endMs !== 'number' ||
		(timestampMs !== null && typeof timestampMs !== 'number') ||
		(confidence !== null && typeof confidence !== 'number') ||
		(pageBreakAfter !== undefined && typeof pageBreakAfter !== 'boolean')
	) {
		throw new Error(
			'Captions must have the standard static caption shape to edit',
		);
	}

	return {
		text,
		startMs,
		endMs,
		timestampMs,
		confidence,
		pageBreakAfter: pageBreakAfter ?? null,
	};
};

const isCaptionKey = (key: string): key is CaptionKey =>
	captionKeys.includes(key as CaptionKey);

const getReplacementValue = ({
	value,
	previous,
}: {
	value: string | number | boolean | null;
	previous: Expression;
}): string => {
	if (
		value === null ||
		typeof value === 'number' ||
		typeof value === 'boolean'
	) {
		return String(value);
	}

	if (
		previous.type === 'StringLiteral' &&
		typeof previous.extra?.raw === 'string' &&
		previous.extra.raw.startsWith("'")
	) {
		return `'${value.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
	}

	return JSON.stringify(value);
};

const getSourceValueRange = ({
	input,
	property,
	key,
}: {
	input: string;
	property: ObjectProperty;
	key: string;
}): {start: number; end: number} => {
	const line = property.loc?.start.line;
	if (line === null || line === undefined) {
		throw new Error(`Could not locate caption ${key} in the source file`);
	}

	const lines = input.split('\n');
	const lineStart = lines
		.slice(0, line - 1)
		.reduce((length, current) => length + current.length + 1, 0);
	const sourceLine = lines[line - 1];
	if (sourceLine === undefined) {
		throw new Error(`Could not locate caption ${key} in the source file`);
	}

	const keyStart = sourceLine.indexOf(key);
	const valueStart = sourceLine.indexOf(':', keyStart) + 1;
	const rawValue: string =
		property.value.type === 'StringLiteral' &&
		typeof property.value.extra?.raw === 'string'
			? property.value.extra.raw
			: property.value.type === 'StringLiteral'
				? JSON.stringify(property.value.value)
				: String(getStaticValue(property.value as Expression));
	const valueOffset = sourceLine.indexOf(rawValue, valueStart);
	if (keyStart === -1 || valueOffset === -1) {
		throw new Error(`Could not locate caption ${key} in the source file`);
	}

	return {
		start: lineStart + valueOffset,
		end: lineStart + valueOffset + rawValue.length,
	};
};

const getObjectSourceRange = ({
	input,
	caption,
}: {
	input: string;
	caption: ObjectExpression;
}): {
	start: number;
	end: number;
	lastPropertyKey: string;
	lastPropertyValue: {start: number; end: number};
} => {
	const firstProperty = caption.properties.find(
		(property): property is ObjectProperty =>
			property.type === 'ObjectProperty',
	);
	const lastProperty = caption.properties
		.slice()
		.reverse()
		.find(
			(property): property is ObjectProperty =>
				property.type === 'ObjectProperty',
		);
	if (!firstProperty || !lastProperty) {
		throw new Error('Captions must have static object properties to be edited');
	}

	const firstPropertyKey = getPropertyKey(firstProperty);
	const lastPropertyKey = getPropertyKey(lastProperty);
	if (firstPropertyKey === null || lastPropertyKey === null) {
		throw new Error('Captions must have static object properties to be edited');
	}

	const firstPropertyValue = getSourceValueRange({
		input,
		property: firstProperty,
		key: firstPropertyKey,
	});
	const lastPropertyValue = getSourceValueRange({
		input,
		property: lastProperty,
		key: lastPropertyKey,
	});
	const start = input.lastIndexOf('{', firstPropertyValue.start);
	const closingBrace = input.indexOf('}', lastPropertyValue.end);
	if (start === -1 || closingBrace === -1) {
		throw new Error('Could not locate a caption in the source file');
	}

	return {
		start,
		end: closingBrace + 1,
		lastPropertyKey,
		lastPropertyValue,
	};
};

const getPropertyInsertionReplacements = ({
	input,
	caption,
	key,
	value,
}: {
	input: string;
	caption: ObjectExpression;
	key: CaptionKey;
	value: string | number | boolean | null;
}): SourceReplacement[] => {
	const {
		start: openingBrace,
		end,
		lastPropertyKey,
		lastPropertyValue,
	} = getObjectSourceRange({input, caption});
	const closingBrace = end - 1;

	const objectSource = input.slice(openingBrace, closingBrace + 1);
	if (!objectSource.includes('\n')) {
		const currentProperties = input.slice(openingBrace + 1, closingBrace);
		const separator =
			currentProperties.trim() === ''
				? ''
				: currentProperties.trimEnd().endsWith(',')
					? ' '
					: ', ';
		return [
			{
				start: closingBrace,
				end: closingBrace,
				value: `${separator}${key}: ${String(value)}`,
			},
		];
	}

	const propertyLineStart =
		input.lastIndexOf('\n', lastPropertyValue.start - 1) + 1;
	const propertyLine = input.slice(
		propertyLineStart,
		input.indexOf('\n', propertyLineStart),
	);
	const keyOffset = propertyLine.indexOf(lastPropertyKey);
	if (keyOffset === -1) {
		throw new Error(`Could not locate caption ${key} in the source file`);
	}

	const propertyIndent = propertyLine.slice(0, keyOffset);
	const closingLineStart = input.lastIndexOf('\n', closingBrace - 1) + 1;
	const replacements: SourceReplacement[] = [
		{
			start: closingLineStart,
			end: closingLineStart,
			value: `${propertyIndent}${key}: ${String(value)},\n`,
		},
	];

	if (!input.slice(lastPropertyValue.end, closingBrace).includes(',')) {
		replacements.push({
			start: lastPropertyValue.end,
			end: lastPropertyValue.end,
			value: ',',
		});
	}

	return replacements;
};

const updateCaption = ({
	input,
	caption,
	patch,
}: {
	input: string;
	caption: ObjectExpression;
	patch: CaptionPatch;
}): {changedFields: string[]; replacements: SourceReplacement[]} => {
	const changedKeys = Object.keys(patch.changes);
	if (
		(changedKeys.length === 0 && patch.insertAfter === null) ||
		!changedKeys.every(isCaptionKey)
	) {
		throw new Error('Caption patches must change at least one caption field');
	}

	const replacements: SourceReplacement[] = [];
	for (const key of changedKeys) {
		const value = patch.changes[key];
		if (
			(key === 'text' && typeof value !== 'string') ||
			((key === 'startMs' || key === 'endMs') &&
				(typeof value !== 'number' || !Number.isFinite(value))) ||
			((key === 'timestampMs' || key === 'confidence') &&
				value !== null &&
				(typeof value !== 'number' || !Number.isFinite(value))) ||
			(key === 'pageBreakAfter' && typeof value !== 'boolean')
		) {
			throw new Error(`Caption ${key} has an invalid value`);
		}

		const property = caption.properties.find((candidate) => {
			return (
				candidate.type === 'ObjectProperty' &&
				!candidate.computed &&
				getPropertyKey(candidate) === key
			);
		});
		if (!property || property.type !== 'ObjectProperty') {
			if (key === 'pageBreakAfter' && typeof value === 'boolean') {
				replacements.push(
					...getPropertyInsertionReplacements({
						input,
						caption,
						key,
						value,
					}),
				);
				continue;
			}

			throw new Error(`Caption ${patch.index} is missing ${key}`);
		}

		const {start, end} = getSourceValueRange({input, property, key});
		replacements.push({
			start,
			end,
			value: getReplacementValue({
				value: value as string | number | boolean | null,
				previous: property.value as Expression,
			}),
		});
	}

	return {changedFields: changedKeys, replacements};
};

type SourceReplacement = {
	start: number;
	end: number;
	value: string;
};

const getCaptionDeletionReplacements = ({
	input,
	caption,
	tokens,
}: {
	input: string;
	caption: ObjectExpression;
	tokens: {start: number; end: number; type: string | {label: string}}[];
}): SourceReplacement[] => {
	const syntax = tokens.filter((token) => typeof token.type !== 'string');
	let first = syntax.findIndex((token) => token.start === caption.start);
	let last = syntax.findIndex((token) => token.end === caption.end);
	if (first < 1 || last < first) {
		throw new Error('Could not locate the inline caption to delete');
	}

	while (
		input[syntax[first - 1].start] === '(' &&
		input[syntax[last + 1].start] === ')'
	) {
		first--;
		last++;
	}

	const previous = syntax[first - 1];
	const next = syntax[last + 1];
	const {start} = syntax[first];
	const replacements = [
		{
			start: input.slice(previous.end, start).trim() ? start : previous.end,
			end: syntax[last].end,
			value: '',
		},
	];
	if (input[next.start] === ',') {
		replacements.push({start: next.start, end: next.end, value: ''});
	}

	return replacements;
};

export const updateInlineCaptionPatches = ({
	input,
	nodePath,
	patches,
}: {
	input: string;
	nodePath: SequenceNodePath;
	patches: CaptionPatch[];
}): {output: string; logLine: number; changedFields: string[][]} => {
	if (patches.length === 0) {
		throw new Error('Expected at least one caption patch');
	}

	const ast = parseAstForReadOnly(input);
	const jsxElement = findJsxElementNodeAtNodePath(ast, nodePath);
	if (!jsxElement) {
		throw new Error(
			'Could not find a JSX element at the specified line to update',
		);
	}

	const captionsAttribute = jsxElement.openingElement.attributes?.find(
		(attribute) =>
			attribute.type === 'JSXAttribute' &&
			attribute.name.type === 'JSXIdentifier' &&
			attribute.name.name === 'captions',
	);
	if (
		!captionsAttribute ||
		captionsAttribute.type !== 'JSXAttribute' ||
		captionsAttribute.value?.type !== 'JSXExpressionContainer' ||
		captionsAttribute.value.expression.type !== 'ArrayExpression'
	) {
		throw new Error('Captions must be an inline JSX array to edit them');
	}

	const captions = captionsAttribute.value.expression.elements;
	const changedFields: string[][] = [];
	const replacements: SourceReplacement[] = [];
	for (const patch of patches) {
		if (!Number.isInteger(patch.index) || patch.index < 0) {
			throw new Error('Caption patch index must be a non-negative integer');
		}

		const caption = captions[patch.index];
		if (!caption || caption.type !== 'ObjectExpression') {
			throw new Error(`Could not find inline caption ${patch.index}`);
		}

		const current = getStaticCaption(caption);
		if (!captionKeys.every((key) => current[key] === patch.before[key])) {
			throw new Error(
				`Caption ${patch.index} changed in the source file before this edit could be saved`,
			);
		}

		if (patch.delete === true) {
			if (
				Object.keys(patch.changes).length > 0 ||
				patch.insertAfter !== null ||
				patches.filter((other) => other.index === patch.index).length > 1
			) {
				throw new Error(
					'Cannot combine a caption deletion with another change to the same caption',
				);
			}

			replacements.push(
				...getCaptionDeletionReplacements({
					input,
					caption,
					tokens: ast.tokens ?? [],
				}),
			);
			changedFields.push([]);
			continue;
		}

		const result = updateCaption({input, caption, patch});
		changedFields.push(result.changedFields);
		replacements.push(...result.replacements);

		if (patch.insertAfter !== null) {
			if (
				current.pageBreakAfter !== null &&
				patch.insertAfter.pageBreakAfter === null
			) {
				throw new Error(
					'An inserted caption must preserve an existing pageBreakAfter field',
				);
			}

			const insertedCaption = updateCaption({
				input,
				caption,
				patch: {
					index: patch.index + 1,
					before: patch.before,
					changes: {
						text: patch.insertAfter.text,
						startMs: patch.insertAfter.startMs,
						endMs: patch.insertAfter.endMs,
						timestampMs: patch.insertAfter.timestampMs,
						confidence: patch.insertAfter.confidence,
						...(patch.insertAfter.pageBreakAfter === null
							? {}
							: {pageBreakAfter: patch.insertAfter.pageBreakAfter}),
					},
					insertAfter: null,
				},
			});
			const {start: captionStart, end: captionEnd} = getObjectSourceRange({
				input,
				caption,
			});
			const arrayLocation = captionsAttribute.value.expression.loc;
			if (!arrayLocation) {
				throw new Error('Could not locate the inline caption to insert after');
			}

			const captionSource = input.slice(captionStart, captionEnd);
			const insertedSource = insertedCaption.replacements
				.sort((a, b) => b.start - a.start)
				.reduce((currentSource, replacement) => {
					const start = replacement.start - captionStart;
					const end = replacement.end - captionStart;
					return (
						currentSource.slice(0, start) +
						replacement.value +
						currentSource.slice(end)
					);
				}, captionSource);
			const closingLineStart = input.lastIndexOf('\n', captionEnd - 1) + 1;
			const indentation =
				input.slice(closingLineStart, captionEnd - 1).match(/^\s*/)?.[0] ?? '';
			const arrayIsMultiline =
				arrayLocation.start.line !== arrayLocation.end.line;
			const hasTrailingComma = input[captionEnd] === ',';
			replacements.push({
				start: captionEnd + (hasTrailingComma ? 1 : 0),
				end: captionEnd + (hasTrailingComma ? 1 : 0),
				value: arrayIsMultiline
					? `${hasTrailingComma ? '' : ','}\n${indentation}${insertedSource},`
					: `${hasTrailingComma ? '' : ','} ${insertedSource},`,
			});
		}
	}

	const output = replacements
		.sort((a, b) => b.start - a.start || b.end - a.end)
		.reduce(
			(current, replacement) =>
				current.slice(0, replacement.start) +
				replacement.value +
				current.slice(replacement.end),
			input,
		);

	return {
		output,
		logLine: jsxElement.openingElement.loc?.start.line ?? 1,
		changedFields,
	};
};
