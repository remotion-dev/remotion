import type {
	CallExpression,
	Expression,
	File,
	JSXAttribute,
	JSXOpeningElement,
	ObjectExpression,
	ObjectProperty,
} from '@babel/types';
import type {
	CanUpdateEffectPropsResponse,
	CanUpdateSequencePropSource,
	EffectsSource,
	SequenceNodePath,
	InteractivitySchema,
} from 'remotion';
import {
	extractStaticValue,
	findJsxElementAtNodePath,
	getComputedStatus,
	isStaticValue,
} from '../sequence-props';
import {
	enumerateEffectArrayElements,
	type EffectArrayElement,
} from './effect-array-elements';
import {parseAst} from './parse-ast';
import {parseVideoConfigNumericExpression} from './video-config-numeric-expression';
import {
	getVideoConfigIdentifiers,
	type VideoConfigIdentifierValues,
} from './video-config-values';

const staticStatus = (codeValue: unknown): CanUpdateSequencePropSource => ({
	status: 'static',
	keyframeDisplayOffsetAdjustment: null,
	codeValue,
});

export const findEffectsAttr = (
	attributes: JSXOpeningElement['attributes'],
): JSXAttribute | null => {
	for (const attr of attributes) {
		if (attr.type !== 'JSXAttribute') {
			continue;
		}

		if (attr.name.type === 'JSXIdentifier' && attr.name.name === 'effects') {
			return attr;
		}
	}

	return null;
};

export const getEffectsSource = (
	attributes: JSXOpeningElement['attributes'],
): EffectsSource => {
	const attr = findEffectsAttr(attributes);
	if (attr === null) {
		return 'editable';
	}

	const lastSpread = attributes
		.map((attribute) => attribute.type === 'JSXSpreadAttribute')
		.lastIndexOf(true);
	if (attributes.indexOf(attr) < lastSpread) {
		return 'overridden-by-spread';
	}

	if (
		attr.value?.type !== 'JSXExpressionContainer' ||
		attr.value.expression.type !== 'ArrayExpression'
	) {
		return 'effects-not-inline';
	}

	return 'editable';
};

export const findEffectCallExpression = ({
	attr,
	effectIndex,
}: {
	attr: JSXAttribute;
	effectIndex: number;
}):
	| {kind: 'ok'; call: CallExpression; callee: string}
	| {kind: 'error'; reason: 'not-found' | 'not-call-expression'} => {
	if (!attr.value || attr.value.type !== 'JSXExpressionContainer') {
		return {kind: 'error', reason: 'not-call-expression'};
	}

	const expr = attr.value.expression as Expression;
	if (expr.type !== 'ArrayExpression') {
		return {kind: 'error', reason: 'not-call-expression'};
	}

	const elements = enumerateEffectArrayElements(expr);
	if (effectIndex < 0 || effectIndex >= elements.length) {
		return {kind: 'error', reason: 'not-found'};
	}

	const target = elements[effectIndex];
	if (target.kind !== 'call') {
		return {kind: 'error', reason: 'not-call-expression'};
	}

	return {kind: 'ok', call: target.node, callee: target.callee};
};

const getEffectsArrayElements = (
	attr: JSXAttribute | null,
): EffectArrayElement[] | null => {
	if (!attr || !attr.value || attr.value.type !== 'JSXExpressionContainer') {
		return null;
	}

	const expr = attr.value.expression as Expression;
	if (expr.type !== 'ArrayExpression') {
		return null;
	}

	return enumerateEffectArrayElements(expr);
};

const getImportedName = (specifier: {
	readonly imported?: {
		readonly type: string;
		readonly name?: string;
		readonly value?: string;
	};
}) => {
	if (!specifier.imported) {
		return null;
	}

	if (specifier.imported.type === 'Identifier') {
		return specifier.imported.name ?? null;
	}

	return specifier.imported.value ?? null;
};

const resolveEffectImport = ({
	ast,
	call,
	fallbackCallee,
}: {
	ast: File;
	call: CallExpression;
	fallbackCallee: string;
}): {callee: string; importPath: string | null} => {
	const {callee} = call;

	if (callee.type === 'Identifier') {
		const localName = callee.name;
		for (const node of ast.program.body) {
			if (node.type !== 'ImportDeclaration') {
				continue;
			}

			const matchingSpecifier = node.specifiers?.find((specifier) => {
				return (
					specifier.type === 'ImportSpecifier' &&
					specifier.local?.name === localName
				);
			});

			if (matchingSpecifier?.type === 'ImportSpecifier') {
				return {
					callee: getImportedName(matchingSpecifier) ?? fallbackCallee,
					importPath: String(node.source.value),
				};
			}
		}
	}

	if (
		callee.type === 'MemberExpression' &&
		callee.object.type === 'Identifier' &&
		callee.property.type === 'Identifier' &&
		!callee.computed
	) {
		const namespaceName = callee.object.name;
		for (const node of ast.program.body) {
			if (node.type !== 'ImportDeclaration') {
				continue;
			}

			const matchingSpecifier = node.specifiers?.find((specifier) => {
				return (
					specifier.type === 'ImportNamespaceSpecifier' &&
					specifier.local?.name === namespaceName
				);
			});

			if (matchingSpecifier) {
				return {
					callee: callee.property.name,
					importPath: String(node.source.value),
				};
			}
		}
	}

	return {callee: fallbackCallee, importPath: null};
};

export const hasUnlistedParams = (
	params: ObjectExpression,
	keys: readonly string[],
): boolean =>
	params.properties.some(
		(property) =>
			property.type !== 'ObjectProperty' ||
			property.computed ||
			!keys.some(
				(key) =>
					(property.key.type === 'Identifier' && property.key.name === key) ||
					(property.key.type === 'StringLiteral' && property.key.value === key),
			),
	);

const getPropsFromObjectExpression = ({
	ast,
	objExpr,
	keys,
	videoConfigValues,
}: {
	ast: File;
	objExpr: ObjectExpression;
	keys: string[];
	videoConfigValues: VideoConfigIdentifierValues;
}): Record<string, CanUpdateSequencePropSource> => {
	const out: Record<string, CanUpdateSequencePropSource> = {};

	for (const key of keys) {
		const prop = objExpr.properties.find(
			(p) =>
				p.type === 'ObjectProperty' &&
				((p.key.type === 'Identifier' && p.key.name === key) ||
					(p.key.type === 'StringLiteral' &&
						(p.key as {value: string}).value === key)),
		) as ObjectProperty | undefined;

		if (!prop) {
			out[key] = staticStatus(undefined);
			continue;
		}

		const valueExpr = prop.value as Expression;
		if (!isStaticValue(valueExpr)) {
			const numericExpression = parseVideoConfigNumericExpression({
				node: valueExpr,
				videoConfigValues,
			});
			out[key] = numericExpression
				? {
						status: 'static',
						keyframeDisplayOffsetAdjustment: null,
						codeValue:
							numericExpression.type === 'literal'
								? numericExpression.value
								: undefined,
						...(numericExpression.type === 'literal'
							? {}
							: {numericExpression}),
					}
				: getComputedStatus(valueExpr, ast, videoConfigValues);
			continue;
		}

		out[key] = {
			status: 'static',
			keyframeDisplayOffsetAdjustment: null,
			codeValue: extractStaticValue(valueExpr),
		};
	}

	return out;
};

export const computeEffectPropStatus = ({
	ast,
	jsx,
	effectIndex,
	keys,
	videoConfigValues,
}: {
	ast: File;
	jsx: JSXOpeningElement;
	effectIndex: number;
	keys: string[];
	videoConfigValues: VideoConfigIdentifierValues;
}): CanUpdateEffectPropsResponse => {
	const effectsSource = getEffectsSource(jsx.attributes);
	if (effectsSource !== 'editable') {
		return {canUpdate: false, effectIndex, reason: effectsSource};
	}

	const attr = findEffectsAttr(jsx.attributes);
	const elements = getEffectsArrayElements(attr);

	if (!elements) {
		return {
			canUpdate: false,
			effectIndex,
			reason: 'not-found',
		};
	}

	if (effectIndex < 0 || effectIndex >= elements.length) {
		return {
			canUpdate: false,
			effectIndex,
			reason: 'not-found',
		};
	}

	const target = elements[effectIndex];
	if (target.kind !== 'call') {
		return {
			canUpdate: false,
			effectIndex,
			reason: 'not-call-expression',
		};
	}

	const call: CallExpression = target.node;
	const effectImport = resolveEffectImport({
		ast,
		call,
		fallbackCallee: target.callee,
	});
	if (call.arguments.length === 0) {
		const emptyProps: Record<string, CanUpdateSequencePropSource> = {};
		for (const key of keys) {
			emptyProps[key] = staticStatus(undefined);
		}

		return {
			canUpdate: true,
			callee: effectImport.callee,
			importPath: effectImport.importPath,
			effectIndex,
			props: emptyProps,
			hasUnlistedParams: false,
		};
	}

	const firstArg = call.arguments[0];
	if (firstArg.type !== 'ObjectExpression') {
		return {
			canUpdate: false,
			effectIndex,
			reason: 'computed',
		};
	}

	const resolvedProps = getPropsFromObjectExpression({
		ast,
		objExpr: firstArg as ObjectExpression,
		keys,
		videoConfigValues,
	});

	return {
		canUpdate: true,
		effectIndex,
		callee: effectImport.callee,
		importPath: effectImport.importPath,
		props: resolvedProps,
		hasUnlistedParams: hasUnlistedParams(firstArg as ObjectExpression, keys),
	};
};

export const computeEffectPropsStatusesFromContent = ({
	fileContents,
	sequenceNodePath,
	effects,
	keysFor,
}: {
	fileContents: string;
	sequenceNodePath: SequenceNodePath;
	effects: InteractivitySchema[];
	keysFor: (effect: InteractivitySchema) => string[];
}): CanUpdateEffectPropsResponse[] => {
	const ast = parseAst(fileContents);
	const videoConfigIdentifierValues = getVideoConfigIdentifiers({
		ast,
	});
	const jsx = findJsxElementAtNodePath(ast, sequenceNodePath);
	if (!jsx) {
		return effects.map((_effect, effectIndex) => ({
			canUpdate: false as const,
			effectIndex,
			reason: 'not-found' as const,
		}));
	}

	return effects.map((effect, effectIndex) =>
		computeEffectPropStatus({
			ast,
			jsx,
			effectIndex,
			keys: keysFor(effect),
			videoConfigValues: videoConfigIdentifierValues,
		}),
	);
};
