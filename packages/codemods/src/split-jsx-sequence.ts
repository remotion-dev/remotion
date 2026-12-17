import type {
	ArrowFunctionExpression,
	Expression,
	JSXAttribute,
	JSXElement,
	JSXExpressionContainer,
	JSXFragment,
	JSXIdentifier,
	JSXMemberExpression,
	JSXNamespacedName,
	Node,
	ReturnStatement,
} from '@babel/types';
import {
	hasSequenceTimingTraits,
	type SequenceNodePathRemapping,
} from '@remotion/studio-shared';
import type {namedTypes as AstNamedTypes} from 'ast-types';
import * as recast from 'recast';
import type {
	SequenceNodePath,
	VideoConfigNumericExpression,
	VideoConfigValues,
} from 'remotion';
import {NoReactInternals} from 'remotion/no-react';
import {
	findJsxElementPathForDeletion,
	getJsxElementTagLabel,
} from './delete-jsx-nodes-internal';
import {
	captureJsxNodePaths,
	getNodePathRemappings,
} from './get-node-path-remappings';
import {printJsxOpeningElement} from './print-jsx';
import {recastLocToOffset} from './recast-loc-to-offset';
import {ensureOfficialNamedImport} from './sequence-props/imports';
import {getJsxComponentIdentity} from './sequence-props/jsx-component-identity';
import {parseAst, parseAstForReadOnly} from './sequence-props/parse-ast';
import {
	parseVideoConfigNumericExpression,
	updateVideoConfigNumericExpression,
} from './sequence-props/video-config-numeric-expression';
import {
	getVideoConfigIdentifierValues,
	type VideoConfigIdentifierValues,
} from './sequence-props/video-config-values';
import {
	applySourceEdits,
	captureImportSnapshots,
	getInsertImportSourceEdits,
} from './source-edits';
import {
	getEndOfLine,
	getIndentationUnit,
	getLineIndent,
	indentContinuationLines,
} from './source-style';
import {stripParenthesizedExtra} from './strip-parenthesized-extra';

const {builders: b, namedTypes} = recast.types;

// Remove arithmetic noise without rounding fractional frames to whole frames.
const normalizeComputedTiming = (value: number): number => {
	return Number.isInteger(value) ? value : Number(value.toPrecision(15));
};

const getSplitBoundaryTolerance = (...values: number[]): number => {
	let scale = 1;
	for (const value of values) {
		if (Number.isFinite(value)) {
			scale = Math.max(scale, Math.abs(value));
		}
	}

	return Number.EPSILON * scale * 64;
};

// `null` means the prop is absent.
type SequenceTiming = {
	from: VideoConfigNumericExpression | null;
	durationInFrames: VideoConfigNumericExpression | null;
	trimBefore: VideoConfigNumericExpression | null;
	playbackRate: number;
};

const jsxId = (name: string) => ({type: 'JSXIdentifier' as const, name});

const numericAttribute = ({
	name,
	value,
	expression,
}: {
	name: string;
	value: number;
	expression: VideoConfigNumericExpression | null;
}): JSXAttribute => ({
	type: 'JSXAttribute',
	name: jsxId(name),
	value: {
		type: 'JSXExpressionContainer',
		expression:
			value === Infinity
				? b.identifier('Infinity')
				: expression
					? updateVideoConfigNumericExpression({expression, value})
					: b.numericLiteral(value),
	} as JSXExpressionContainer,
});

const getAttributeName = (
	attribute: JSXElement['openingElement']['attributes'][number],
) => {
	if (
		attribute.type !== 'JSXAttribute' ||
		attribute.name.type !== 'JSXIdentifier'
	) {
		return null;
	}

	return attribute.name.name;
};

const getStaticNumber = ({
	attribute,
	videoConfigValues,
}: {
	attribute: JSXElement['openingElement']['attributes'][number];
	videoConfigValues: VideoConfigIdentifierValues;
}): VideoConfigNumericExpression | null => {
	if (attribute.type !== 'JSXAttribute') {
		return null;
	}

	if (!attribute.value) {
		return null;
	}

	if (attribute.value.type === 'StringLiteral') {
		const parsed = Number(attribute.value.value);
		return Number.isFinite(parsed) ? {type: 'literal', value: parsed} : null;
	}

	if (attribute.value.type !== 'JSXExpressionContainer') {
		return null;
	}

	const {expression} = attribute.value;
	if (expression.type === 'JSXEmptyExpression') {
		return null;
	}

	if (expression.type === 'Identifier' && expression.name === 'Infinity') {
		return {type: 'literal', value: Infinity};
	}

	return parseVideoConfigNumericExpression({
		node: expression,
		videoConfigValues,
	});
};

const readSequenceTiming = ({
	element,
	videoConfigValues,
}: {
	element: JSXElement;
	videoConfigValues: VideoConfigIdentifierValues;
}): SequenceTiming => {
	let from: VideoConfigNumericExpression | null = null;
	let durationInFrames: VideoConfigNumericExpression | null = null;
	let trimBefore: VideoConfigNumericExpression | null = null;
	let playbackRate = 1;

	for (const attribute of element.openingElement.attributes) {
		const name = getAttributeName(attribute);
		if (!name) {
			continue;
		}

		if (
			name !== 'from' &&
			name !== 'durationInFrames' &&
			name !== 'trimBefore' &&
			name !== 'playbackRate'
		) {
			continue;
		}

		const value = getStaticNumber({attribute, videoConfigValues});
		if (value === null) {
			throw new Error(`Cannot split sequence with dynamic ${name}`);
		}

		if (name === 'from') {
			from = value;
		}

		if (name === 'durationInFrames') {
			durationInFrames = value;
		}

		if (name === 'trimBefore') {
			trimBefore = value;
		}

		if (name === 'playbackRate') {
			if (
				!Number.isFinite(
					NoReactInternals.evaluateSourceNumericValue(value, null),
				) ||
				NoReactInternals.evaluateSourceNumericValue(value, null) <= 0
			) {
				throw new Error('Cannot split sequence with invalid playbackRate');
			}

			playbackRate = NoReactInternals.evaluateSourceNumericValue(value, null);
		}
	}

	return {
		from,
		durationInFrames,
		trimBefore,
		playbackRate,
	};
};

const setNumericAttribute = ({
	element,
	name,
	value,
	expression,
	omitIfMissing,
}: {
	element: JSXElement;
	name: string;
	value: number | null;
	expression: VideoConfigNumericExpression | null;
	omitIfMissing: boolean;
}) => {
	const {
		openingElement: {attributes},
	} = element;
	const index = attributes.findIndex(
		(attribute) => getAttributeName(attribute) === name,
	);

	if (value === null || (index === -1 && omitIfMissing)) {
		if (index !== -1) {
			attributes.splice(index, 1);
		}

		return;
	}

	const next = numericAttribute({name, value, expression});
	if (index === -1) {
		attributes.push(next);
	} else {
		attributes[index] = next;
	}
};

const timingAttributeOrder = ['from', 'durationInFrames', 'trimBefore'];

const orderTimingAttributes = (element: JSXElement) => {
	const {
		openingElement: {attributes},
	} = element;
	const timingAttributes = new Map<string, (typeof attributes)[number]>();
	const otherAttributes: typeof attributes = [];
	let firstTimingIndex: number | null = null;

	for (let i = 0; i < attributes.length; i++) {
		const attribute = attributes[i];
		const name = getAttributeName(attribute);
		if (name && timingAttributeOrder.includes(name)) {
			timingAttributes.set(name, attribute);
			firstTimingIndex = firstTimingIndex === null ? i : firstTimingIndex;
		} else {
			otherAttributes.push(attribute);
		}
	}

	if (firstTimingIndex === null) {
		return;
	}

	const orderedTimingAttributes = timingAttributeOrder.flatMap((name) => {
		const attribute = timingAttributes.get(name);
		return attribute ? [attribute] : [];
	});
	const insertionIndex = Math.min(firstTimingIndex, otherAttributes.length);
	attributes.splice(
		0,
		attributes.length,
		...otherAttributes.slice(0, insertionIndex),
		...orderedTimingAttributes,
		...otherAttributes.slice(insertionIndex),
	);
};

const jsxMemberNameToString = (
	name: JSXIdentifier | JSXMemberExpression,
): string => {
	if (name.type === 'JSXIdentifier') {
		return name.name;
	}

	return `${jsxMemberNameToString(name.object)}.${name.property.name}`;
};

const jsxNameToString = (
	name: JSXIdentifier | JSXMemberExpression | JSXNamespacedName,
): string => {
	if (name.type === 'JSXNamespacedName') {
		return `${name.namespace.name}:${name.name.name}`;
	}

	return jsxMemberNameToString(name);
};

const getSplittableSequenceTagName = (element: JSXElement): string => {
	return jsxNameToString(element.openingElement.name);
};

const makeFragment = (first: JSXElement, second: JSXElement): JSXFragment => ({
	type: 'JSXFragment',
	openingFragment: {type: 'JSXOpeningFragment'},
	closingFragment: {type: 'JSXClosingFragment'},
	children: [first, second],
});

const insertAfter = (
	parentNode: Node,
	node: JSXElement,
	clone: JSXElement,
): boolean => {
	if (
		namedTypes.JSXElement.check(parentNode) ||
		namedTypes.JSXFragment.check(parentNode)
	) {
		const idx = parentNode.children.indexOf(node);
		if (idx !== -1) {
			parentNode.children.splice(idx + 1, 0, clone);
			return true;
		}
	}

	if (namedTypes.ReturnStatement.check(parentNode)) {
		const parent = parentNode as ReturnStatement;
		if (parent.argument === node) {
			parent.argument = makeFragment(node, clone) as unknown as Expression;
			return true;
		}
	}

	if (namedTypes.ArrowFunctionExpression.check(parentNode)) {
		const parent = parentNode as ArrowFunctionExpression;
		if (parent.body === node) {
			parent.body = makeFragment(
				node,
				clone,
			) as ArrowFunctionExpression['body'];
			return true;
		}
	}

	return false;
};

const getSplitSourceEdit = ({
	input,
	left,
	prettierConfigOverride,
	right,
	track,
	wrapInFragment,
}: {
	input: string;
	left: JSXElement;
	prettierConfigOverride: Record<string, unknown> | null;
	right: JSXElement;
	track: JSXElement | null;
	wrapInFragment: boolean;
}) => {
	if (!left.loc || !left.openingElement.loc) {
		throw new Error('Cannot split a JSX sequence without a source location');
	}

	const start = recastLocToOffset(input, left.loc.start);
	const end = recastLocToOffset(input, left.loc.end);
	const lineStart = input.lastIndexOf('\n', start - 1) + 1;
	const beforeElement = input.slice(lineStart, start);
	const lineIndent = getLineIndent({input, offset: start});
	const isOnlyElementOnLine = beforeElement.trim() === '';
	const endOfLine = getEndOfLine(input);
	const wrapped = track !== null || wrapInFragment;
	const clipIndent = wrapped
		? lineIndent + getIndentationUnit(input, prettierConfigOverride)
		: lineIndent;
	const printOpening = (element: JSXElement, indent: string) =>
		indentContinuationLines({
			indent,
			input,
			printed: printJsxOpeningElement({
				compactLiteralProps: false,
				openingElement:
					element.openingElement as unknown as AstNamedTypes.JSXOpeningElement,
				input,
				prettierConfigOverride,
			}),
		});
	const childrenAndClosingTag = input.slice(
		recastLocToOffset(input, left.openingElement.loc.end),
		end,
	);
	const clips = [left, right]
		.map((element) => printOpening(element, clipIndent) + childrenAndClosingTag)
		.join(wrapped || isOnlyElementOnLine ? endOfLine + clipIndent : '');
	const replacement = wrapped
		? [
				track ? printOpening(track, lineIndent) : '<>',
				clipIndent + clips,
				lineIndent +
					(track ? `</${getSplittableSequenceTagName(track)}>` : '</>'),
			].join(endOfLine)
		: clips;

	return {end, replacement, start};
};

export type SplitJsxSequenceItem = {
	nodePath: SequenceNodePath;
	sequenceKeys: string[];
	splitFrame: number;
	videoConfigValues: VideoConfigValues | null;
};

export const splitJsxSequences = ({
	input,
	splits,
	prettierConfigOverride,
}: {
	input: string;
	splits: SplitJsxSequenceItem[];
	prettierConfigOverride?: Record<string, unknown> | null;
}): {
	output: string;
	nodeLabels: string[];
	logLines: number[];
	insertedNodePaths: SequenceNodePath[];
	nodePathRemappings: SequenceNodePathRemapping[];
} => {
	if (splits.length === 0) {
		throw new Error('No JSX sequences were specified for splitting');
	}

	const ast = parseAst(input);
	const copies = parseAstForReadOnly(input);
	const capturedNodePaths = captureJsxNodePaths(ast);
	const importSnapshots = captureImportSnapshots(ast);
	const targets = splits.map(
		({nodePath, sequenceKeys, splitFrame, videoConfigValues}) => {
			if (!Number.isFinite(splitFrame)) {
				throw new Error('Split frame must be finite');
			}

			const jsxPath = findJsxElementPathForDeletion(ast, nodePath);
			const copy = findJsxElementPathForDeletion(copies, nodePath);
			if (!jsxPath || !copy) {
				throw new Error(
					'Could not find a JSX sequence at the specified location to split',
				);
			}

			const jsxElement = jsxPath.node as JSXElement;
			const tagName = getSplittableSequenceTagName(jsxElement);
			if (!hasSequenceTimingTraits(sequenceKeys)) {
				throw new Error(`<${tagName}> cannot be split`);
			}

			const timing = readSequenceTiming({
				element: jsxElement,
				videoConfigValues: getVideoConfigIdentifierValues({
					ast,
					videoConfigValues,
				}),
			});
			const from =
				timing.from === null
					? 0
					: NoReactInternals.evaluateSourceNumericValue(timing.from, null);
			const contentDuration =
				timing.durationInFrames === null
					? Infinity
					: NoReactInternals.evaluateSourceNumericValue(
							timing.durationInFrames,
							null,
						);
			const timelineDuration = contentDuration / timing.playbackRate;
			const finiteEnd =
				timelineDuration === Infinity ? Infinity : from + timelineDuration;

			if (splitFrame <= from + getSplitBoundaryTolerance(splitFrame, from)) {
				throw new Error('Cannot split at or before the sequence start');
			}

			if (
				Number.isFinite(finiteEnd) &&
				splitFrame >=
					finiteEnd - getSplitBoundaryTolerance(splitFrame, from, finiteEnd)
			) {
				throw new Error('Cannot split at or after the sequence end');
			}

			// Match Studio's numeric dragger precision while retaining fractional frames.
			const normalizedSplitFrame = normalizeComputedTiming(splitFrame);
			const leftTimelineDuration = normalizeComputedTiming(splitFrame - from);
			const leftDuration = normalizeComputedTiming(
				leftTimelineDuration * timing.playbackRate,
			);
			const rightDuration =
				contentDuration === Infinity
					? Infinity
					: normalizeComputedTiming(contentDuration - leftDuration);
			if (leftDuration <= 0) {
				throw new Error('Cannot split at or before the sequence start');
			}

			if (rightDuration <= 0) {
				throw new Error('Cannot split at or after the sequence end');
			}

			const rightTrimBefore = normalizeComputedTiming(
				(timing.trimBefore === null
					? 0
					: NoReactInternals.evaluateSourceNumericValue(
							timing.trimBefore,
							null,
						)) + leftDuration,
			);

			let isInsideTrack = false;
			let ancestor = jsxPath.parentPath;
			while (ancestor) {
				if (
					ancestor.node.type === 'JSXElement' &&
					getJsxComponentIdentity({
						ast,
						jsxElement: (ancestor.node as JSXElement).openingElement,
					}) === 'dev.remotion.remotion.Track'
				) {
					isInsideTrack = true;
					break;
				}

				ancestor = ancestor.parentPath;
			}

			return {
				isInsideTrack,
				jsxElement,
				jsxPath,
				leftDuration,
				normalizedSplitFrame,
				right: copy.node as JSXElement,
				rightDuration,
				rightTrimBefore,
				timing,
			};
		},
	);
	const nodeLabels: string[] = [];
	const logLines: number[] = [];
	const insertedElements: JSXElement[] = [];
	const sourceEdits = targets.map(
		({
			isInsideTrack,
			jsxElement,
			jsxPath,
			leftDuration,
			normalizedSplitFrame,
			right,
			rightDuration,
			rightTrimBefore,
			timing,
		}) => {
			insertedElements.push(right);

			setNumericAttribute({
				element: jsxElement,
				name: 'durationInFrames',
				value: leftDuration,
				expression: timing.durationInFrames,
				omitIfMissing: false,
			});
			setNumericAttribute({
				element: right,
				name: 'from',
				value: normalizedSplitFrame,
				expression: timing.from,
				omitIfMissing: false,
			});
			setNumericAttribute({
				element: right,
				name: 'durationInFrames',
				value: rightDuration === Infinity ? null : rightDuration,
				expression: timing.durationInFrames,
				omitIfMissing: false,
			});
			setNumericAttribute({
				element: right,
				name: 'trimBefore',
				value: rightTrimBefore === 0 ? null : rightTrimBefore,
				expression: timing.trimBefore,
				omitIfMissing: timing.trimBefore === null && rightTrimBefore === 0,
			});
			orderTimingAttributes(jsxElement);
			orderTimingAttributes(right);

			const {parentPath} = jsxPath;
			if (!parentPath) {
				throw new Error('Cannot split JSX sequence with no parent');
			}

			const isJsxChild =
				namedTypes.JSXElement.check(parentPath.node) ||
				namedTypes.JSXFragment.check(parentPath.node);
			let track: JSXElement | null = null;
			if (isInsideTrack) {
				if (!insertAfter(parentPath.node, jsxElement, right)) {
					jsxPath.replace(makeFragment(jsxElement, right));
				}
			} else {
				const trackLocalName = ensureOfficialNamedImport({
					ast,
					importedName: 'Track',
					sourcePath: 'remotion',
					preferredLocalName: 'Track',
				});
				const {attributes} = jsxElement.openingElement;
				const nameAttribute = attributes.find(
					(attribute) => getAttributeName(attribute) === 'name',
				);
				const sourceAttribute = attributes.find(
					(attribute) => getAttributeName(attribute) === 'src',
				);
				let name: JSXAttribute['value'] =
					nameAttribute?.type === 'JSXAttribute' ? nameAttribute.value : null;
				if (!name && sourceAttribute?.type === 'JSXAttribute') {
					const source = sourceAttribute.value;
					const expression =
						source?.type === 'JSXExpressionContainer'
							? source.expression
							: source;
					const sourceValue =
						expression?.type === 'StringLiteral'
							? expression.value
							: expression?.type === 'CallExpression' &&
								  expression.arguments[0]?.type === 'StringLiteral' &&
								  expression.callee.type === 'Identifier' &&
								  expression.callee.name === 'staticFile'
								? expression.arguments[0].value
								: null;
					if (sourceValue) {
						let assetName = sourceValue.startsWith('data:')
							? 'Data URL'
							: sourceValue.startsWith('blob:')
								? 'Blob URL'
								: sourceValue.split(/[?#]/)[0].split(/[\\/]/).at(-1) ||
									sourceValue;
						try {
							assetName = decodeURIComponent(assetName);
						} catch {
							// Keep filenames that contain malformed URI escapes readable.
						}

						name = {type: 'StringLiteral', value: assetName};
					} else {
						name = source;
					}
				}

				track = {
					type: 'JSXElement',
					openingElement: {
						type: 'JSXOpeningElement',
						name: jsxId(trackLocalName),
						attributes: [
							{
								type: 'JSXAttribute',
								name: jsxId('name'),
								value: name ?? {
									type: 'StringLiteral',
									value: getSplittableSequenceTagName(jsxElement),
								},
							},
						],
						selfClosing: false,
					},
					closingElement: {
						type: 'JSXClosingElement',
						name: jsxId(trackLocalName),
					},
					children: [
						stripParenthesizedExtra(jsxElement),
						stripParenthesizedExtra(right),
					],
				};
				jsxPath.replace(track);
			}

			nodeLabels.push(getJsxElementTagLabel(jsxElement));
			logLines.push(
				jsxElement.openingElement.loc?.start.line ??
					jsxElement.loc?.start.line ??
					1,
			);
			return getSplitSourceEdit({
				input,
				left: jsxElement,
				prettierConfigOverride: prettierConfigOverride ?? null,
				right,
				track,
				wrapInFragment: !isJsxChild,
			});
		},
	);
	const output = applySourceEdits({
		edits: [
			...sourceEdits,
			...getInsertImportSourceEdits({
				ast,
				input,
				prettierConfigOverride: prettierConfigOverride ?? null,
				snapshots: importSnapshots,
			}),
		],
		input,
	});
	const {nodePathRemappings, finalNodePathByNode} = getNodePathRemappings({
		ast,
		captured: capturedNodePaths,
		output,
	});

	return {
		output,
		nodeLabels,
		logLines,
		insertedNodePaths: insertedElements.map((element) => {
			const nodePath = finalNodePathByNode.get(element.openingElement);
			if (!nodePath) {
				throw new Error('Could not locate the split clip after editing');
			}

			return nodePath;
		}),
		nodePathRemappings,
	};
};

export const splitJsxSequence = ({
	input,
	nodePath,
	sequenceKeys,
	splitFrame,
	videoConfigValues,
	prettierConfigOverride,
}: {
	input: string;
	nodePath: SequenceNodePath;
	sequenceKeys: string[];
	splitFrame: number;
	videoConfigValues: VideoConfigValues | null;
	prettierConfigOverride?: Record<string, unknown> | null;
}): {
	output: string;
	nodeLabel: string;
	logLine: number;
	nodePathRemappings: SequenceNodePathRemapping[];
} => {
	const {output, nodeLabels, logLines, nodePathRemappings} = splitJsxSequences({
		input,
		prettierConfigOverride,
		splits: [{nodePath, sequenceKeys, splitFrame, videoConfigValues}],
	});

	return {
		output,
		nodeLabel: nodeLabels[0],
		logLine: logLines[0],
		nodePathRemappings,
	};
};
