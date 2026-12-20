import type {
	Expression,
	File,
	ImportDeclaration,
	ImportSpecifier,
	JSXOpeningElement,
	Node,
	NumericLiteral,
	ObjectExpression,
	ObjectProperty,
} from '@babel/types';
import {isKeyframeEasing} from '@remotion/studio-shared';
import {LINEAR_KEYFRAME_EASING} from '@remotion/studio-shared/keyframe-easing-presets';
import type {NodePath} from 'ast-types';
import * as recast from 'recast';
import {ensureOfficialNamedImport, getImportedName} from './imports';
import {makeEasingExpression} from './make-easing-expression';
import {parseKeyframeEasingExpression} from './parse-keyframe-easing-expression';

const b = recast.types.builders;

export const transitionComponentIdentity =
	'dev.remotion.transitions.TransitionSeries.Transition';

const isImportedReference = (
	path: NodePath,
	reference: Node,
	sourceName: string,
	importedName: string,
): boolean => {
	const binding =
		reference.type === 'MemberExpression' ? reference.object : reference;
	if (binding.type !== 'Identifier') return false;
	const declaration = path.scope.lookup(binding.name)?.getBindings()[
		binding.name
	]?.[0];
	const specifier = declaration?.parent;
	const source = specifier?.parent?.node as ImportDeclaration | undefined;
	if (
		source?.type !== 'ImportDeclaration' ||
		source.source.value !== sourceName
	)
		return false;
	return reference.type === 'Identifier'
		? specifier?.node.type === 'ImportSpecifier' &&
				getImportedName(specifier.node as ImportSpecifier) === importedName
		: specifier?.node.type === 'ImportNamespaceSpecifier' &&
				reference.type === 'MemberExpression' &&
				!reference.computed &&
				reference.property.type === 'Identifier' &&
				reference.property.name === importedName;
};

const getLinearTimingOption = (
	jsxPath: NodePath,
	key: 'durationInFrames' | 'easing',
): {options: ObjectExpression; property: ObjectProperty | null} | null => {
	const element = jsxPath.node as JSXOpeningElement;
	for (const attribute of [...element.attributes].reverse()) {
		if (attribute.type === 'JSXSpreadAttribute') return null;
		if (
			attribute.name.type !== 'JSXIdentifier' ||
			attribute.name.name !== 'timing'
		)
			continue;
		const call =
			attribute.value?.type === 'JSXExpressionContainer'
				? attribute.value.expression
				: null;
		if (call?.type !== 'CallExpression' || call.arguments.length !== 1)
			return null;
		if (
			!isImportedReference(
				jsxPath,
				call.callee,
				'@remotion/transitions',
				'linearTiming',
			)
		)
			return null;
		const options = call.arguments[0];
		if (options.type !== 'ObjectExpression') return null;
		for (const prop of [...options.properties].reverse()) {
			// A later spread or computed key can override this option.
			if (prop.type === 'SpreadElement' || prop.computed) return null;
			const name =
				prop.key.type === 'Identifier'
					? prop.key.name
					: prop.key.type === 'StringLiteral'
						? prop.key.value
						: null;
			if (name === key) {
				return prop.type === 'ObjectProperty'
					? {options, property: prop}
					: null;
			}
		}

		return {options, property: null};
	}

	return null;
};

export const getLinearTimingDurationLiteral = (jsxPath: NodePath) => {
	const value = getLinearTimingOption(jsxPath, 'durationInFrames')?.property
		?.value;
	return value?.type === 'NumericLiteral' ? value : null;
};

export const getLinearTimingEasing = (jsxPath: NodePath) => {
	const option = getLinearTimingOption(jsxPath, 'easing');
	if (!option) return null;
	const easing = option.property
		? parseKeyframeEasingExpression(
				option.property.value as Expression,
				(receiver) =>
					isImportedReference(jsxPath, receiver, 'remotion', 'Easing'),
			)
		: LINEAR_KEYFRAME_EASING;
	return easing ? {...option, easing} : null;
};

// Edits one option of an inline linearTiming() call in place, adding an Easing
// import if needed. updateTransitionTiming() reaches it through updateNodeProps().
// `easing: undefined` restores linear easing here.
export const updateLinearTimingOption = ({
	ast,
	jsxPath,
	key,
	value,
	clipboardParam,
}: {
	ast: File;
	jsxPath: NodePath | null;
	key: 'durationInFrames' | 'easing';
	value: unknown;
	clipboardParam: boolean;
}): {oldValueString: string; duration: NumericLiteral | null} => {
	if (key === 'durationInFrames') {
		const duration = jsxPath && getLinearTimingDurationLiteral(jsxPath);
		if (
			!duration ||
			clipboardParam ||
			typeof value !== 'number' ||
			!Number.isSafeInteger(value) ||
			value < 1
		) {
			throw new Error(
				'Expected an editable linearTiming duration and a positive whole number of frames.',
			);
		}

		const previous = duration.value;
		duration.value = value;
		return {oldValueString: String(previous), duration};
	}

	const option = jsxPath && getLinearTimingEasing(jsxPath);
	const easing = value === undefined ? {type: 'linear'} : value;
	if (!option || clipboardParam || !isKeyframeEasing(easing)) {
		throw new Error('Expected an editable linearTiming easing.');
	}

	const oldValueString = option.property
		? recast.print(option.property.value).code
		: 'undefined';
	if (!option.property && easing.type === 'linear') {
		return {oldValueString, duration: null};
	}

	const expression = makeEasingExpression({
		easing,
		easingLocalName: ensureOfficialNamedImport({
			ast,
			sourcePath: 'remotion',
			importedName: 'Easing',
			preferredLocalName: 'Easing',
		}),
	});
	if (option.property) {
		option.property.value = expression as Expression;
		option.property.shorthand = false;
	} else {
		option.options.properties.push(
			b.objectProperty(b.identifier('easing'), expression) as ObjectProperty,
		);
	}

	return {oldValueString, duration: null};
};
