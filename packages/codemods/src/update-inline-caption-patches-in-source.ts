import type {
	Expression,
	ObjectExpression,
	ObjectProperty,
	SpreadElement,
} from '@babel/types';
import type {CaptionChanges, CaptionPatch} from '@remotion/studio-shared';
import type {SequenceNodePath} from 'remotion';
import {findJsxElementNodeAtNodePath} from './sequence-props';
import {parseAstForReadOnly} from './sequence-props/parse-ast';
import {applySourceEdits, type SourceEdit} from './source-edits';
import {getEndOfLine, getLineIndent} from './source-style';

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

const getPropertyInsertionEdits = ({
	input,
	caption,
	key,
	value,
}: {
	input: string;
	caption: ObjectExpression;
	key: CaptionKey;
	value: string | number | boolean | null;
}): SourceEdit[] => {
	const closingBrace = caption.end! - 1;
	const lastProperty = caption.properties[caption.properties.length - 1];
	const closingLineStart = input.lastIndexOf('\n', closingBrace - 1) + 1;
	const hasTrailingComma = typeof caption.extra?.trailingComma === 'number';
	if (lastProperty.end! > closingLineStart) {
		return [
			{
				start: closingBrace,
				end: closingBrace,
				replacement: `${hasTrailingComma ? ' ' : ', '}${key}: ${String(value)}`,
			},
		];
	}

	const propertyIndent = getLineIndent({input, offset: lastProperty.start!});
	const edits: SourceEdit[] = [
		{
			start: closingLineStart,
			end: closingLineStart,
			replacement: `${propertyIndent}${key}: ${String(value)},${getEndOfLine(input)}`,
		},
	];

	if (!hasTrailingComma) {
		edits.push({
			start: lastProperty.end!,
			end: lastProperty.end!,
			replacement: ',',
		});
	}

	return edits;
};

const updateCaption = ({
	input,
	caption,
	index,
	changes,
}: {
	input: string;
	caption: ObjectExpression;
	index: number;
	changes: CaptionChanges;
}): {changedFields: CaptionKey[]; edits: SourceEdit[]} => {
	const changedKeys = Object.keys(changes);
	if (!changedKeys.every(isCaptionKey)) {
		throw new Error('Unknown caption field');
	}

	const edits: SourceEdit[] = [];
	for (const key of changedKeys) {
		const value = changes[key];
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
				edits.push(
					...getPropertyInsertionEdits({
						input,
						caption,
						key,
						value,
					}),
				);
				continue;
			}

			throw new Error(`Caption ${index} is missing ${key}`);
		}

		edits.push({
			start: property.value.start!,
			end: property.value.end!,
			replacement: getReplacementValue({
				value: value as string | number | boolean | null,
				previous: property.value as Expression,
			}),
		});
	}

	return {changedFields: changedKeys, edits};
};

const getCaptionStart = (caption: Expression | SpreadElement) => {
	return (
		caption.leadingComments?.[0]?.start ??
		(typeof caption.extra?.parenStart === 'number'
			? caption.extra.parenStart
			: caption.start!)
	);
};

export const updateInlineCaptionPatches = ({
	input,
	nodePath,
	patches,
}: {
	input: string;
	nodePath: SequenceNodePath;
	patches: CaptionPatch[];
}): {output: string; logLine: number; changedFields: CaptionKey[][]} => {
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

	const array = captionsAttribute.value.expression;
	const captions = array.elements;
	const deleted = new Set<number>();
	const changedFields: CaptionKey[][] = [];
	const edits: SourceEdit[] = [];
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

		if (patch.type === 'delete') {
			deleted.add(patch.index);
			changedFields.push([]);
			continue;
		}

		if (patch.type !== 'update' && patch.type !== 'split') {
			throw new Error('Unknown caption patch type');
		}

		const result = updateCaption({
			input,
			caption,
			index: patch.index,
			changes: patch.changes,
		});
		if (patch.type === 'update' && result.changedFields.length === 0) {
			throw new Error('Caption updates must change at least one caption field');
		}

		changedFields.push(result.changedFields);
		edits.push(...result.edits);

		if (patch.type === 'split') {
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
				index: patch.index + 1,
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
			});
			const captionStart = caption.start!;
			const captionEnd = caption.end!;
			const insertedSource = applySourceEdits({
				input: input.slice(captionStart, captionEnd),
				edits: insertedCaption.edits.map(({start, end, replacement}) => ({
					start: start - captionStart,
					end: end - captionStart,
					replacement,
				})),
			});
			const separator =
				array.loc!.start.line === array.loc!.end.line
					? ', '
					: `,${getEndOfLine(input)}${getLineIndent({input, offset: captionStart})}`;
			edits.push({
				start: captionEnd,
				end: captionEnd,
				replacement: separator + insertedSource,
			});
		}
	}

	for (const first of deleted) {
		if (deleted.has(first - 1)) {
			continue;
		}

		let last = first;
		while (deleted.has(last + 1)) {
			last++;
		}

		const previous = captions[first - 1];
		const next = captions[last + 1];
		if (next === null || previous === null) {
			throw new Error('Cannot delete captions from a sparse array');
		}

		let start: number;
		let end: number;
		if (next) {
			start = getCaptionStart(captions[first]!);
			end = getCaptionStart(next);
		} else if (previous) {
			const comma = ast.tokens?.find(
				(token) => token.start >= previous.end! && token.type.label === ',',
			);
			if (!comma) {
				throw new Error(
					'Could not locate the comma before the deleted caption',
				);
			}

			start = comma.start;
			end =
				typeof array.extra?.trailingComma === 'number'
					? array.extra.trailingComma
					: input.slice(0, array.end! - 1).trimEnd().length;
		} else {
			start = array.start! + 1;
			end = array.end! - 1;
		}

		edits.unshift({start, end, replacement: ''});
	}

	const output = applySourceEdits({input, edits});

	return {
		output,
		logLine: jsxElement.openingElement.loc?.start.line ?? 1,
		changedFields,
	};
};
