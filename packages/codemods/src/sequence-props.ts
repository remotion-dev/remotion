import type {
	CallExpression,
	Expression,
	File,
	JSXAttribute,
	JSXElement,
	JSXOpeningElement,
	NewExpression,
	Node,
	NumericLiteral,
	ObjectExpression,
	ObjectProperty,
	TSAsExpression,
} from '@babel/types';
import type {SubscribeToSequencePropsResponse} from '@remotion/studio-shared';
import {LINEAR_KEYFRAME_EASING} from '@remotion/studio-shared/keyframe-easing-presets';
import * as recast from 'recast';
import type {
	CanUpdateSequencePropsResponseTrue,
	CanUpdateSequencePropSource,
	SourceNumericValue,
	ExtrapolateType,
	InterpolateOutputOption,
	InterpolateOutputType,
	JsxComponentIdentity,
	SequenceNodePath,
	VideoConfigNumericExpression,
} from 'remotion';
import {NoReactInternals} from 'remotion/no-react';
import {
	findEnclosingFunctionPath,
	isComponentFunctionPath,
} from './ensure-imports-and-frame-hook';
import {getJsxSourceLocation} from './recast-loc-to-offset';
import {
	getReadOnlySourceNodePath,
	getReadOnlySourceSnapshot,
} from './sequence-props-snapshot';
import {
	computeEffectPropStatus,
	getEffectsSource,
} from './sequence-props/can-update-effect-props';
import {getCssShorthandForLonghand} from './sequence-props/css-shorthand-properties';
import {getAstNodePath} from './sequence-props/get-ast-node-path';
import {toImportAgnosticNodePath} from './sequence-props/import-agnostic-node-path';
import {
	getJsxComponentIdentity,
	jsxComponentIdentitiesMatch,
	JsxElementIdentityMismatchError,
} from './sequence-props/jsx-component-identity';
import {JsxElementNotFoundAtLocationError} from './sequence-props/jsx-element-not-found-at-location-error';
import {getKeyframeInterpolationFunctionForCallee} from './sequence-props/keyframe-interpolation-function';
import {
	getLinearTimingDurationLiteral,
	getLinearTimingEasing,
	transitionComponentIdentity,
} from './sequence-props/linear-timing-options';
import {parseBorderRadiusShorthand} from './sequence-props/parse-border-radius-shorthand';
import {parseKeyframeEasingExpression} from './sequence-props/parse-keyframe-easing-expression';
import {getStaticNumericValue} from './sequence-props/static-numeric-value';
import {getStaticStringValue} from './sequence-props/static-string-value';
import {parseVideoConfigNumericExpression} from './sequence-props/video-config-numeric-expression';
import {
	getVideoConfigIdentifiers,
	type VideoConfigIdentifierValues,
} from './sequence-props/video-config-values';

type CanUpdatePropStatus = CanUpdateSequencePropSource;
type KeyframedPropStatus = Extract<CanUpdatePropStatus, {status: 'keyframed'}>;
type PropKeyframes = KeyframedPropStatus['keyframes'];
type PropEasing = KeyframedPropStatus['easing'];
type PropClamping = KeyframedPropStatus['clamping'];
type PropPosterize = KeyframedPropStatus['posterize'];
type PropOutput = KeyframedPropStatus['output'];
type PropInterpolationFunction = KeyframedPropStatus['interpolationFunction'];

const staticStatus = (
	codeValue: unknown,
	numericExpression: VideoConfigNumericExpression | null,
): CanUpdatePropStatus => ({
	status: 'static',
	keyframeDisplayOffsetAdjustment: null,
	codeValue,
	...(numericExpression === null || numericExpression.type === 'literal'
		? {}
		: {numericExpression}),
});

const computedStatus = (): CanUpdatePropStatus => ({
	status: 'computed',
});

// Mirrors the encoding that staticFile() from "remotion" applies at runtime
const encodeStaticFilePath = (path: string): string => {
	return path.split('/').map(encodeURIComponent).join('/');
};

type SpecialValueCall =
	| {type: 'static-file'; value: string}
	| {type: 'date'; value: string};

// Detects calls that the Studio knows how to serialize back to source:
// staticFile("...") and new Date("...")
const getSpecialValueCall = (node: Expression): SpecialValueCall | null => {
	if (node.type === 'CallExpression') {
		const call = node as CallExpression;
		if (
			call.callee.type === 'Identifier' &&
			call.callee.name === 'staticFile' &&
			call.arguments.length === 1
		) {
			const value = getStaticStringValue(call.arguments[0]);
			return value === null ? null : {type: 'static-file', value};
		}

		return null;
	}

	if (node.type === 'NewExpression') {
		const newExpr = node as NewExpression;
		if (
			newExpr.callee.type === 'Identifier' &&
			newExpr.callee.name === 'Date' &&
			newExpr.arguments.length === 1
		) {
			const value = getStaticStringValue(newExpr.arguments[0]);
			return value === null ? null : {type: 'date', value};
		}

		return null;
	}

	return null;
};

type StaticValueOptions = {
	allowSpecialValues: boolean;
};

const defaultStaticValueOptions: StaticValueOptions = {
	allowSpecialValues: false,
};

export const isStaticValue = (
	node: Expression,
	options: StaticValueOptions = defaultStaticValueOptions,
): boolean => {
	if (options.allowSpecialValues && getSpecialValueCall(node) !== null) {
		return true;
	}

	switch (node.type) {
		case 'Identifier':
			return options.allowSpecialValues && node.name === 'undefined';
		case 'StringLiteral':
		case 'TemplateLiteral':
			return getStaticStringValue(node) !== null;
		case 'NumericLiteral':
		case 'BooleanLiteral':
		case 'NullLiteral':
			return true;
		case 'UnaryExpression':
		case 'BinaryExpression':
			return getStaticNumericValue(node) !== null;
		case 'TSAsExpression':
			return isStaticValue(
				(node as TSAsExpression).expression as Expression,
				options,
			);
		case 'ArrayExpression':
			return (
				node as Extract<Expression, {type: 'ArrayExpression'}>
			).elements.every(
				(el) =>
					el !== null &&
					el.type !== 'SpreadElement' &&
					isStaticValue(el, options),
			);
		case 'ObjectExpression':
			return (node as ObjectExpression).properties.every(
				(prop) =>
					prop.type === 'ObjectProperty' &&
					(!prop.computed ||
						prop.key.type === 'StringLiteral' ||
						prop.key.type === 'NumericLiteral') &&
					isStaticValue((prop as ObjectProperty).value as Expression, options),
			);
		default:
			return false;
	}
};

export const extractStaticValue = (
	node: Expression,
	options: StaticValueOptions = defaultStaticValueOptions,
): unknown => {
	if (options.allowSpecialValues) {
		const specialValue = getSpecialValueCall(node);
		if (specialValue !== null) {
			if (specialValue.type === 'static-file') {
				return `${NoReactInternals.FILE_TOKEN}${encodeStaticFilePath(specialValue.value)}`;
			}

			return `${NoReactInternals.DATE_TOKEN}${specialValue.value}`;
		}
	}

	switch (node.type) {
		case 'StringLiteral':
		case 'TemplateLiteral':
			return getStaticStringValue(node) ?? undefined;
		case 'NumericLiteral':
		case 'BooleanLiteral':
			return (node as {value: unknown}).value;
		case 'NullLiteral':
			return null;
		case 'UnaryExpression':
		case 'BinaryExpression':
			return getStaticNumericValue(node) ?? undefined;
		case 'TSAsExpression':
			return extractStaticValue(
				(node as TSAsExpression).expression as Expression,
				options,
			);
		case 'ArrayExpression':
			return (
				node as Extract<Expression, {type: 'ArrayExpression'}>
			).elements.map((el) => {
				if (el === null || el.type === 'SpreadElement') {
					return undefined;
				}

				return extractStaticValue(el, options);
			});
		case 'ObjectExpression': {
			const obj = node as ObjectExpression;
			const result: Record<string, unknown> = {};
			for (const prop of obj.properties) {
				if (prop.type === 'ObjectProperty') {
					const p = prop as ObjectProperty;
					const key =
						p.key.type === 'Identifier'
							? (p.key as {name: string}).name
							: p.key.type === 'StringLiteral' ||
								  p.key.type === 'NumericLiteral'
								? String((p.key as {value: unknown}).value)
								: undefined;
					if (key !== undefined) {
						result[key] = extractStaticValue(p.value as Expression, options);
					}
				}
			}

			return result;
		}

		default:
			return undefined;
	}
};

const getExtrapolateType = (node: Expression): ExtrapolateType | null => {
	if (node.type === 'StringLiteral') {
		if (
			node.value === 'extend' ||
			node.value === 'identity' ||
			node.value === 'clamp' ||
			node.value === 'wrap'
		) {
			return node.value;
		}

		return null;
	}

	if (node.type === 'TSAsExpression') {
		return getExtrapolateType(node.expression as Expression);
	}

	return null;
};

const getInterpolateOutputOption = (
	node: Expression,
): InterpolateOutputOption | null => {
	if (node.type === 'StringLiteral') {
		if (node.value === 'linear' || node.value === 'perceptual-scale') {
			return node.value;
		}

		return null;
	}

	if (node.type === 'TSAsExpression') {
		return getInterpolateOutputOption(node.expression as Expression);
	}

	return null;
};

const getInterpolateOutputType = (
	node: Expression,
): InterpolateOutputType | null => {
	if (node.type === 'StringLiteral') {
		if (
			node.value === 'font-weight' ||
			node.value === 'scale' ||
			node.value === 'translate' ||
			node.value === 'rotate' ||
			node.value === 'transform-origin'
		) {
			return node.value;
		}

		return null;
	}

	if (node.type === 'TSAsExpression') {
		return getInterpolateOutputType(node.expression as Expression);
	}

	return null;
};

const getKeyframeEasing = (node: Expression): PropEasing[number] | null =>
	parseKeyframeEasingExpression(node);

const getKeyframeEasingArray = ({
	easingNode,
	segments,
}: {
	easingNode: Expression;
	segments: number;
}): PropEasing | null => {
	if (segments === 0) {
		return [];
	}

	if (easingNode.type === 'TSAsExpression') {
		return getKeyframeEasingArray({
			easingNode: easingNode.expression as Expression,
			segments,
		});
	}

	if (easingNode.type === 'ArrayExpression') {
		if (easingNode.elements.length !== segments) {
			return null;
		}

		const parsed = easingNode.elements.map((element) => {
			if (!element || element.type === 'SpreadElement') {
				return null;
			}

			return getKeyframeEasing(element);
		});

		if (parsed.some((value) => value === null)) {
			return null;
		}

		return parsed as PropEasing;
	}

	const easing = getKeyframeEasing(easingNode);
	if (!easing) {
		return null;
	}

	return new Array(segments).fill(easing) as PropEasing;
};

const getInterpolationMetadata = (
	interpolationFunction: PropInterpolationFunction,
	callExpression: CallExpression,
	keyframeCount: number,
): {
	easing: PropEasing;
	clamping: PropClamping;
	posterize: PropPosterize;
	output: PropOutput;
	outputType: InterpolateOutputType | null;
} | null => {
	const segments = Math.max(0, keyframeCount - 1);
	const defaultClamping: PropClamping =
		interpolationFunction === 'interpolateColors'
			? {
					left: 'clamp',
					right: 'clamp',
				}
			: {
					left: 'extend',
					right: 'extend',
				};
	const defaults = {
		easing: Array.from({length: segments}, () => LINEAR_KEYFRAME_EASING),
		clamping: defaultClamping,
		posterize: undefined,
		output: undefined,
		outputType: null,
	};

	const optionsArg = callExpression.arguments[3];
	if (!optionsArg) {
		return defaults;
	}

	if (optionsArg.type !== 'ObjectExpression') {
		return null;
	}

	let {easing} = defaults;
	let {clamping}: {clamping: PropClamping} = defaults;
	let posterize: PropPosterize;
	let {output}: {output: PropOutput} = defaults;
	let outputType: InterpolateOutputType | null = null;

	for (const property of optionsArg.properties) {
		if (property.type !== 'ObjectProperty' || property.computed) {
			return null;
		}

		const key =
			property.key.type === 'Identifier'
				? property.key.name
				: property.key.type === 'StringLiteral'
					? property.key.value
					: null;

		if (!key) {
			return null;
		}

		const value = property.value as Expression;

		if (key === 'easing') {
			const parsedEasing = getKeyframeEasingArray({
				easingNode: value,
				segments,
			});
			if (!parsedEasing) {
				return null;
			}

			easing = parsedEasing;
			continue;
		}

		if (key === 'extrapolateLeft' || key === 'extrapolateRight') {
			if (interpolationFunction === 'interpolateColors') {
				return null;
			}

			const extrapolateType = getExtrapolateType(value);
			if (
				!extrapolateType ||
				(interpolationFunction === 'interpolatePaths' &&
					extrapolateType === 'identity')
			) {
				return null;
			}

			clamping =
				key === 'extrapolateLeft'
					? {...clamping, left: extrapolateType}
					: {...clamping, right: extrapolateType};
			continue;
		}

		if (key === 'posterize') {
			const parsedPosterize = getStaticNumericValue(value);
			if (
				parsedPosterize === null ||
				!Number.isFinite(parsedPosterize) ||
				parsedPosterize <= 0
			) {
				return null;
			}

			posterize = parsedPosterize;
			continue;
		}

		if (key === 'output') {
			if (interpolationFunction !== 'interpolate') {
				return null;
			}

			const parsedOutput = getInterpolateOutputOption(value);
			if (!parsedOutput) {
				return null;
			}

			output = parsedOutput;
			continue;
		}

		if (key === 'outputType') {
			outputType = getInterpolateOutputType(value);
			if (interpolationFunction !== 'interpolate' || outputType === null) {
				return null;
			}

			continue;
		}

		return null;
	}

	return {
		easing,
		clamping,
		posterize,
		output,
		outputType,
	};
};

const getRemotionImportNames = ({
	ast,
	importedName,
}: {
	ast: File;
	importedName: string;
}): {direct: Set<string>; namespaces: Set<string>} => {
	const direct = new Set<string>();
	const namespaces = new Set<string>();
	for (const statement of ast.program.body) {
		if (
			statement.type !== 'ImportDeclaration' ||
			statement.source.value !== 'remotion'
		) {
			continue;
		}

		for (const specifier of statement.specifiers ?? []) {
			if (
				specifier.type === 'ImportSpecifier' &&
				((specifier.imported.type === 'Identifier' &&
					specifier.imported.name === importedName) ||
					(specifier.imported.type === 'StringLiteral' &&
						specifier.imported.value === importedName))
			) {
				direct.add(specifier.local?.name ?? importedName);
			}

			if (specifier.type === 'ImportNamespaceSpecifier') {
				namespaces.add(specifier.local.name);
			}
		}
	}

	return {direct, namespaces};
};

const isUseCurrentFrameCall = (node: Expression, ast: File): boolean => {
	if (node.type !== 'CallExpression' || node.arguments.length !== 0) {
		return false;
	}

	const imports = getRemotionImportNames({
		ast,
		importedName: 'useCurrentFrame',
	});
	if (node.callee.type === 'Identifier') {
		return imports.direct.has(node.callee.name);
	}

	return (
		node.callee.type === 'MemberExpression' &&
		!node.callee.computed &&
		node.callee.object.type === 'Identifier' &&
		node.callee.property.type === 'Identifier' &&
		imports.namespaces.has(node.callee.object.name) &&
		node.callee.property.name === 'useCurrentFrame'
	);
};

const findNodePath = (
	ast: File,
	target: Node,
): recast.types.NodePath | null => {
	const cachedPath = getReadOnlySourceNodePath(ast, target);
	if (cachedPath !== undefined) return cachedPath;
	let found: recast.types.NodePath | null = null;
	recast.types.visit(ast, {
		visitNode(p) {
			if (p.node === target) {
				found = p as unknown as recast.types.NodePath;
				return false;
			}

			return this.traverse(p);
		},
	});

	return found;
};

const combineSourceNumericValues = (
	operator: '+' | '-' | '*' | '/',
	left: SourceNumericValue,
	right: SourceNumericValue,
): SourceNumericValue => {
	const expression: VideoConfigNumericExpression = {
		type: 'binary',
		operator,
		left,
		right,
	};
	const value = NoReactInternals.evaluateSourceNumericValue(expression, null);
	return Number.isFinite(value) ? value : expression;
};

const getJsxNumericAttribute = ({
	openingElement,
	name,
	defaultValue,
	videoConfigValues,
}: {
	openingElement: JSXOpeningElement;
	name: string;
	defaultValue: number;
	videoConfigValues: VideoConfigIdentifierValues;
}): SourceNumericValue | null => {
	if (
		openingElement.attributes.some(
			(attribute) => attribute.type === 'JSXSpreadAttribute',
		)
	) {
		return null;
	}

	for (let index = openingElement.attributes.length - 1; index >= 0; index--) {
		const attribute = openingElement.attributes[index];
		if (
			attribute.type !== 'JSXAttribute' ||
			attribute.name.type !== 'JSXIdentifier' ||
			attribute.name.name !== name
		) {
			continue;
		}

		if (
			attribute.value?.type !== 'JSXExpressionContainer' ||
			attribute.value.expression.type === 'JSXEmptyExpression'
		) {
			return null;
		}

		const expression = parseVideoConfigNumericExpression({
			node: attribute.value.expression,
			videoConfigValues,
		});
		return expression?.type === 'literal' ? expression.value : expression;
	}

	return defaultValue;
};

const getJsxBooleanAttribute = ({
	openingElement,
	name,
	defaultValue,
}: {
	openingElement: JSXOpeningElement;
	name: string;
	defaultValue: boolean;
}): boolean | null => {
	for (let index = openingElement.attributes.length - 1; index >= 0; index--) {
		const attribute = openingElement.attributes[index];
		if (
			attribute.type !== 'JSXAttribute' ||
			attribute.name.type !== 'JSXIdentifier' ||
			attribute.name.name !== name
		) {
			continue;
		}

		const {value} = attribute;
		if (value === null || value === undefined) {
			return true;
		}

		if (
			value.type === 'JSXExpressionContainer' &&
			value.expression.type === 'BooleanLiteral'
		) {
			return value.expression.value;
		}

		return null;
	}

	return defaultValue;
};

const getJsxFrom = ({
	jsxPath,
	ast,
	videoConfigValues,
}: {
	jsxPath: recast.types.NodePath;
	ast: File;
	videoConfigValues: VideoConfigIdentifierValues;
}): SourceNumericValue | null => {
	const element = jsxPath.value as JSXElement;
	if (
		getJsxComponentIdentity({ast, jsxElement: element.openingElement}) !==
		'dev.remotion.remotion.Series.Sequence'
	) {
		return getJsxNumericAttribute({
			openingElement: element.openingElement,
			name: 'from',
			defaultValue: 0,
			videoConfigValues,
		});
	}

	let {parentPath} = jsxPath;
	while (parentPath && parentPath.value.type !== 'JSXElement') {
		parentPath = parentPath.parentPath;
	}

	const parent = parentPath?.value as JSXElement | undefined;
	if (
		!parent ||
		getJsxComponentIdentity({ast, jsxElement: parent.openingElement}) !==
			'dev.remotion.remotion.Series' ||
		parent.openingElement.attributes.some(
			(attribute) =>
				attribute.type === 'JSXSpreadAttribute' ||
				(attribute.type === 'JSXAttribute' &&
					attribute.name.type === 'JSXIdentifier' &&
					attribute.name.name === 'children'),
		)
	) {
		return null;
	}

	// Series derives each start from the preceding siblings, including their
	// offsets and playback rates. Unknown children must keep the runtime value.
	const children = [...parent.children].reverse();
	let start: SourceNumericValue = 0;
	while (children.length > 0) {
		const child = children.pop()!;
		if (child.type === 'JSXText' && child.value.trim() === '') {
			continue;
		}

		if (child.type === 'JSXFragment') {
			children.push(...[...child.children].reverse());
			continue;
		}

		if (
			child.type === 'JSXExpressionContainer' &&
			(child.expression.type === 'JSXEmptyExpression' ||
				child.expression.type === 'NullLiteral' ||
				child.expression.type === 'BooleanLiteral')
		) {
			continue;
		}

		if (
			child.type !== 'JSXElement' ||
			getJsxComponentIdentity({ast, jsxElement: child.openingElement}) !==
				'dev.remotion.remotion.Series.Sequence'
		) {
			return null;
		}

		const offset = getJsxNumericAttribute({
			openingElement: child.openingElement,
			name: 'offset',
			defaultValue: 0,
			videoConfigValues,
		});
		if (offset === null) {
			return null;
		}

		if (child === element) {
			const currentStart = combineSourceNumericValues('+', start, offset);
			return typeof currentStart !== 'number' || Number.isFinite(currentStart)
				? currentStart
				: null;
		}

		const duration = getJsxNumericAttribute({
			openingElement: child.openingElement,
			name: 'durationInFrames',
			defaultValue: NaN,
			videoConfigValues,
		});
		const rate = getJsxNumericAttribute({
			openingElement: child.openingElement,
			name: 'playbackRate',
			defaultValue: 1,
			videoConfigValues,
		});
		if (
			duration === null ||
			(typeof duration === 'number' &&
				(!Number.isFinite(duration) || duration <= 0)) ||
			rate === null ||
			(typeof rate === 'number' && (!Number.isFinite(rate) || rate <= 0))
		) {
			return null;
		}

		start = combineSourceNumericValues(
			'+',
			combineSourceNumericValues(
				'+',
				start,
				combineSourceNumericValues('/', duration, rate),
			),
			offset,
		);
	}

	return null;
};

const getFrameDisplayOffsetAdjustmentBetweenPaths = ({
	startPath,
	endPath,
	ast,
	videoConfigValues,
}: {
	startPath: recast.types.NodePath;
	endPath: recast.types.NodePath;
	ast: File;
	videoConfigValues: VideoConfigIdentifierValues;
}): {
	readonly adjustment: SourceNumericValue;
	readonly playbackRateAdjustment: SourceNumericValue;
	readonly hasEnclosingElement: boolean;
} | null => {
	let current: recast.types.NodePath | null = startPath;
	let hasSeenControlledElement = false;
	let hasEnclosingElement = false;
	let adjustment: SourceNumericValue = 0;
	let playbackRateAdjustment: SourceNumericValue = 1;
	while (current && current.value !== endPath.value) {
		const currentNode = current.value as Node;
		if (isComponentFunctionPath(current)) {
			return null;
		}

		if (currentNode.type === 'JSXElement') {
			if (!hasSeenControlledElement) {
				hasSeenControlledElement = true;
			} else {
				hasEnclosingElement = true;
				// Sequence-backed built-ins and userland components can both shift
				// their children, so the prop names are the semantic boundary.
				const from = getJsxFrom({
					jsxPath: current,
					ast,
					videoConfigValues,
				});
				const trimBefore = getJsxNumericAttribute({
					openingElement: currentNode.openingElement,
					name: 'trimBefore',
					defaultValue: 0,
					videoConfigValues,
				});
				const playbackRate = getJsxNumericAttribute({
					openingElement: currentNode.openingElement,
					name: 'playbackRate',
					defaultValue: 1,
					videoConfigValues,
				});
				const loop = getJsxBooleanAttribute({
					openingElement: currentNode.openingElement,
					name: 'loop',
					defaultValue: false,
				});
				if (
					from === null ||
					trimBefore === null ||
					playbackRate === null ||
					loop === null ||
					loop ||
					(typeof playbackRate === 'number' &&
						(!Number.isFinite(playbackRate) || playbackRate <= 0))
				) {
					return null;
				}

				// Walk from the controlled element back to the hook's scope.
				// A sequence maps parent time to (parent - from) * rate + trimBefore.
				adjustment = combineSourceNumericValues(
					'-',
					combineSourceNumericValues(
						'/',
						combineSourceNumericValues('+', adjustment, trimBefore),
						playbackRate,
					),
					from,
				);
				playbackRateAdjustment = combineSourceNumericValues(
					'/',
					playbackRateAdjustment,
					playbackRate,
				);
			}
		}

		current = current.parentPath;
	}

	return current
		? {adjustment, playbackRateAdjustment, hasEnclosingElement}
		: null;
};

export const getDefaultFrameDisplayOffsetAdjustment = ({
	jsxPath,
	ast,
	videoConfigValues,
}: {
	jsxPath: recast.types.NodePath;
	ast: File;
	videoConfigValues: VideoConfigIdentifierValues;
}): {
	adjustment: SourceNumericValue;
	playbackRateAdjustment: SourceNumericValue;
	canKeyframe: boolean;
	keyframeUnavailableReason: 'outside-component-function' | null;
} | null => {
	const functionPath = findEnclosingFunctionPath(jsxPath);

	if (!functionPath) {
		return {
			adjustment: 0,
			playbackRateAdjustment: 1,
			canKeyframe: false,
			keyframeUnavailableReason: 'outside-component-function',
		};
	}

	let current: recast.types.NodePath | null = jsxPath;
	let hasSeenControlledElement = false;
	while (current && current.value !== functionPath.value) {
		const currentNode = current.value as Node;
		if (currentNode.type === 'JSXElement') {
			if (!hasSeenControlledElement) {
				hasSeenControlledElement = true;
			} else {
				const loop = getJsxBooleanAttribute({
					openingElement: currentNode.openingElement,
					name: 'loop',
					defaultValue: false,
				});
				const {attributes} = currentNode.openingElement;
				if (
					loop === null ||
					attributes.some((attr) => attr.type === 'JSXSpreadAttribute')
				) {
					return null;
				}

				// A ramp has no single adjustment for an outer frame hook. Keep
				// literal child props editable without treating unknown offsets as ramps.
				const ramp = attributes.some(
					(attr) =>
						attr.type === 'JSXAttribute' &&
						attr.name.type === 'JSXIdentifier' &&
						attr.name.name === 'playbackRate' &&
						attr.value?.type === 'JSXExpressionContainer' &&
						(attr.value.expression.type === 'ArrowFunctionExpression' ||
							attr.value.expression.type === 'FunctionExpression'),
				);
				if (loop || ramp) {
					return {
						adjustment: 0,
						playbackRateAdjustment: 1,
						canKeyframe: false,
						keyframeUnavailableReason: null,
					};
				}
			}
		}

		current = current.parentPath;
	}

	const result = getFrameDisplayOffsetAdjustmentBetweenPaths({
		startPath: jsxPath,
		endPath: functionPath,
		ast,
		videoConfigValues,
	});
	return result
		? {...result, canKeyframe: true, keyframeUnavailableReason: null}
		: null;
};

type ResolvedCurrentFrameExpression = {
	readonly bindingScopePath: recast.types.NodePath;
	readonly offset: number;
};

const resolveCurrentFrameExpression = ({
	node,
	ast,
	seenDeclarations,
}: {
	node: Expression;
	ast: File;
	seenDeclarations: Set<object>;
}): ResolvedCurrentFrameExpression | null => {
	if (node.type === 'TSAsExpression') {
		return resolveCurrentFrameExpression({
			node: node.expression as Expression,
			ast,
			seenDeclarations,
		});
	}

	if (
		node.type === 'BinaryExpression' &&
		(node.operator === '+' || node.operator === '-')
	) {
		const rightValue = getStaticNumericValue(node.right as Expression);
		if (rightValue !== null && Number.isFinite(rightValue)) {
			const resolvedLeft = resolveCurrentFrameExpression({
				node: node.left as Expression,
				ast,
				seenDeclarations,
			});
			if (resolvedLeft !== null) {
				return {
					...resolvedLeft,
					offset:
						resolvedLeft.offset +
						(node.operator === '+' ? rightValue : -rightValue),
				};
			}
		}

		if (node.operator === '+') {
			const leftValue = getStaticNumericValue(node.left as Expression);
			if (leftValue !== null && Number.isFinite(leftValue)) {
				const resolvedRight = resolveCurrentFrameExpression({
					node: node.right as Expression,
					ast,
					seenDeclarations,
				});
				if (resolvedRight !== null) {
					return {
						...resolvedRight,
						offset: resolvedRight.offset + leftValue,
					};
				}
			}
		}

		return null;
	}

	if (node.type !== 'Identifier') {
		return null;
	}

	const nodePath = findNodePath(ast, node);
	const bindingScope = nodePath?.scope?.lookup(node.name);
	if (!nodePath || !bindingScope) {
		return null;
	}

	let matchingDeclarations = 0;
	let matchingDeclaration: object | null = null;
	let initializer: Expression | null = null;
	let isConstDeclaration = false;
	for (const binding of bindingScope.getBindings()[node.name] ?? []) {
		const declarator = binding.parentPath;
		if (
			declarator?.node.type !== 'VariableDeclarator' ||
			declarator.node.id !== binding.node ||
			binding.node.type !== 'Identifier'
		) {
			continue;
		}

		matchingDeclarations++;
		const declaration = declarator.parentPath.node;
		if (declarator.node.init) {
			matchingDeclaration = declarator.node;
			initializer = declarator.node.init as Expression;
			isConstDeclaration =
				declaration.type === 'VariableDeclaration' &&
				declaration.kind === 'const';
		}
	}

	if (
		matchingDeclarations !== 1 ||
		matchingDeclaration === null ||
		initializer === null ||
		seenDeclarations.has(matchingDeclaration)
	) {
		return null;
	}

	if (isUseCurrentFrameCall(initializer, ast)) {
		return {bindingScopePath: bindingScope.path, offset: 0};
	}

	if (!isConstDeclaration) {
		return null;
	}

	const nextSeenDeclarations = new Set(seenDeclarations);
	nextSeenDeclarations.add(matchingDeclaration);
	return resolveCurrentFrameExpression({
		node: initializer,
		ast,
		seenDeclarations: nextSeenDeclarations,
	});
};

export const getCurrentFrameDisplayOffsetAdjustment = ({
	node,
	ast,
	videoConfigValues,
}: {
	node: Expression;
	ast: File;
	videoConfigValues: VideoConfigIdentifierValues;
}): {
	readonly adjustment: SourceNumericValue;
	readonly playbackRateAdjustment: SourceNumericValue;
	readonly hasEnclosingElement: boolean;
} | null => {
	if (node.type === 'TSAsExpression') {
		return getCurrentFrameDisplayOffsetAdjustment({
			node: node.expression as Expression,
			ast,
			videoConfigValues,
		});
	}

	const nodePath = findNodePath(ast, node);
	const resolved = resolveCurrentFrameExpression({
		node,
		ast,
		seenDeclarations: new Set(),
	});
	if (!nodePath || resolved === null) {
		return null;
	}

	const frameDisplayOffset = getFrameDisplayOffsetAdjustmentBetweenPaths({
		startPath: nodePath,
		endPath: resolved.bindingScopePath,
		ast,
		videoConfigValues,
	});
	if (frameDisplayOffset === null) {
		return null;
	}

	return {
		...frameDisplayOffset,
		// interpolate(frame + offset, [keyframe], ...) reaches the keyframe at
		// composition frame `keyframe - offset`.
		adjustment: combineSourceNumericValues(
			'-',
			frameDisplayOffset.adjustment,
			resolved.offset,
		),
	};
};

const getInterpolationKeyframes = (
	node: Expression,
	ast: File,
	videoConfigValues: VideoConfigIdentifierValues,
):
	| {
			keyframeSyntax: KeyframedPropStatus['keyframeSyntax'];
			keyframes: PropKeyframes;
			easing: PropEasing;
			clamping: PropClamping;
			posterize: PropPosterize;
			output: PropOutput;
			outputType: InterpolateOutputType | null;
			interpolationFunction: PropInterpolationFunction;
			keyframeDisplayOffsetAdjustment: SourceNumericValue | null;
			keyframePlaybackRateAdjustment: SourceNumericValue;
	  }
	| undefined => {
	if (node.type === 'TSAsExpression') {
		return getInterpolationKeyframes(
			node.expression as Expression,
			ast,
			videoConfigValues,
		);
	}

	if (
		node.type === 'CallExpression' &&
		node.callee.type === 'Identifier' &&
		node.callee.name === 'String' &&
		node.arguments.length === 1 &&
		node.arguments[0].type !== 'ArgumentPlaceholder' &&
		node.arguments[0].type !== 'JSXNamespacedName' &&
		node.arguments[0].type !== 'SpreadElement'
	) {
		const interpolation = getInterpolationKeyframes(
			node.arguments[0] as Expression,
			ast,
			videoConfigValues,
		);
		if (!interpolation || interpolation.keyframeSyntax === 'frame-callback') {
			return undefined;
		}

		return {
			...interpolation,
			keyframes: interpolation.keyframes.map((keyframe) => ({
				...keyframe,
				value: String(keyframe.value),
			})),
		};
	}

	let callbackParameter: string | null = null;
	if (node.type === 'ArrowFunctionExpression') {
		const [parameter] = node.params;
		if (
			node.async ||
			node.params.length !== 1 ||
			parameter.type !== 'Identifier' ||
			node.body.type !== 'CallExpression'
		) {
			return undefined;
		}

		callbackParameter = parameter.name;
		node = node.body;
	}

	if (node.type !== 'CallExpression') {
		return undefined;
	}

	const callExpression = node as CallExpression;
	if (callExpression.callee.type !== 'Identifier') {
		return undefined;
	}

	const interpolationFunction = getKeyframeInterpolationFunctionForCallee({
		ast,
		callee: callExpression.callee,
	});
	if (interpolationFunction === null) {
		return undefined;
	}

	const frameArg = callExpression.arguments[0];
	const inputArg = callExpression.arguments[1];
	const outputArg = callExpression.arguments[2];
	if (
		!frameArg ||
		frameArg.type === 'SpreadElement' ||
		!inputArg ||
		!outputArg ||
		inputArg.type !== 'ArrayExpression' ||
		outputArg.type !== 'ArrayExpression'
	) {
		return undefined;
	}

	if (
		callbackParameter !== null &&
		(frameArg.type !== 'Identifier' || frameArg.name !== callbackParameter)
	) {
		return undefined;
	}

	const frameDisplayOffset =
		callbackParameter === null
			? getCurrentFrameDisplayOffsetAdjustment({
					node: frameArg as Expression,
					ast,
					videoConfigValues,
				})
			: {hasEnclosingElement: false, adjustment: 0, playbackRateAdjustment: 1};
	if (frameDisplayOffset === null) {
		return undefined;
	}

	if (inputArg.elements.length !== outputArg.elements.length) {
		return undefined;
	}

	const keyframes: PropKeyframes = [];
	for (let i = 0; i < inputArg.elements.length; i++) {
		const inputElement = inputArg.elements[i];
		const outputElement = outputArg.elements[i];
		if (
			!inputElement ||
			!outputElement ||
			inputElement.type === 'SpreadElement' ||
			outputElement.type === 'SpreadElement'
		) {
			return undefined;
		}

		const frameExpression = parseVideoConfigNumericExpression({
			node: inputElement,
			videoConfigValues,
		});
		if (frameExpression === null || !isStaticValue(outputElement)) {
			return undefined;
		}

		keyframes.push({
			frame:
				frameExpression.type === 'literal'
					? frameExpression.value
					: frameExpression,
			value: extractStaticValue(outputElement),
			...(frameExpression.type === 'literal' ? {} : {frameExpression}),
		});
	}

	if (keyframes.length === 0) {
		return undefined;
	}

	const metadata = getInterpolationMetadata(
		interpolationFunction,
		callExpression,
		keyframes.length,
	);
	if (!metadata) {
		return undefined;
	}

	return {
		keyframeSyntax:
			callbackParameter === null ? 'expression' : 'frame-callback',
		interpolationFunction,
		keyframes,
		easing: metadata.easing,
		clamping: metadata.clamping,
		posterize: metadata.posterize,
		output: metadata.output,
		outputType: metadata.outputType,
		keyframePlaybackRateAdjustment: frameDisplayOffset.playbackRateAdjustment,
		keyframeDisplayOffsetAdjustment: frameDisplayOffset.hasEnclosingElement
			? frameDisplayOffset.adjustment
			: null,
	};
};

export const getComputedStatus = (
	node: Expression,
	ast: File,
	videoConfigValues: VideoConfigIdentifierValues,
): CanUpdatePropStatus => {
	const interpolation = getInterpolationKeyframes(node, ast, videoConfigValues);
	if (!interpolation) {
		return computedStatus();
	}

	return {
		status: 'keyframed',
		keyframeSyntax: interpolation.keyframeSyntax,
		interpolationFunction: interpolation.interpolationFunction,
		keyframeDisplayOffsetAdjustment:
			interpolation.keyframeDisplayOffsetAdjustment,
		...(interpolation.keyframePlaybackRateAdjustment === 1
			? {}
			: {
					keyframePlaybackRateAdjustment:
						interpolation.keyframePlaybackRateAdjustment,
				}),
		keyframes: interpolation.keyframes,
		easing: interpolation.easing,
		clamping: interpolation.clamping,
		posterize: interpolation.posterize,
		output: interpolation.output,
		outputType: interpolation.outputType,
	};
};

export const retimeSequenceKeyframes = ({
	ast,
	jsxElement,
	playbackRate,
	videoConfigValues,
}: {
	ast: File;
	jsxElement: JSXElement;
	playbackRate: number;
	videoConfigValues: VideoConfigIdentifierValues;
}): void => {
	if (!Number.isFinite(playbackRate) || playbackRate <= 0) {
		throw new Error('Cannot retime keyframes with an invalid playback rate');
	}

	const {openingElement} = jsxElement;
	const previousPlaybackRateExpression = getJsxNumericAttribute({
		openingElement,
		name: 'playbackRate',
		defaultValue: 1,
		videoConfigValues,
	});
	const fromExpression = getJsxNumericAttribute({
		openingElement,
		name: 'from',
		defaultValue: 0,
		videoConfigValues,
	});
	const previousPlaybackRate =
		previousPlaybackRateExpression === null
			? null
			: NoReactInternals.evaluateSourceNumericValue(
					previousPlaybackRateExpression,
					null,
				);
	const from =
		fromExpression === null
			? null
			: NoReactInternals.evaluateSourceNumericValue(fromExpression, null);

	if (
		previousPlaybackRate === null ||
		!Number.isFinite(previousPlaybackRate) ||
		from === null ||
		!Number.isFinite(from) ||
		previousPlaybackRate <= 0
	) {
		// Retiming requires a known source clock, but changing the rate itself
		// must still work for dynamic timing props and spread attributes.
		return;
	}

	if (previousPlaybackRate === playbackRate) {
		return;
	}

	const rootPath = findNodePath(ast, openingElement);
	if (!rootPath) {
		throw new Error('Could not find the sequence clock');
	}

	const ratio = previousPlaybackRate / playbackRate;
	recast.types.visit(jsxElement, {
		visitCallExpression(p) {
			const call = p.node as unknown as CallExpression;
			const interpolation = getInterpolationKeyframes(
				call,
				ast,
				videoConfigValues,
			);
			if (!interpolation) {
				return this.traverse(p);
			}

			const resolved = resolveCurrentFrameExpression({
				node: call.arguments[0] as Expression,
				ast,
				seenDeclarations: new Set(),
			});
			if (!resolved) {
				return this.traverse(p);
			}

			// Only outer frame bindings need source edits. A hook inside this
			// sequence already inherits its changed playback rate at runtime.
			const clock = getFrameDisplayOffsetAdjustmentBetweenPaths({
				startPath: rootPath,
				endPath: resolved.bindingScopePath,
				ast,
				videoConfigValues,
			});
			if (!clock) {
				return this.traverse(p);
			}

			const anchor =
				from *
					NoReactInternals.evaluateSourceNumericValue(
						clock.playbackRateAdjustment,
						null,
					) -
				NoReactInternals.evaluateSourceNumericValue(clock.adjustment, null) +
				resolved.offset;
			const inputRange = call.arguments[1];
			if (inputRange.type !== 'ArrayExpression') {
				return this.traverse(p);
			}

			inputRange.elements = interpolation.keyframes.map<NumericLiteral>(
				(keyframe) => {
					const frame =
						anchor +
						(NoReactInternals.evaluateSourceNumericValue(keyframe.frame, null) -
							anchor) *
							ratio;
					const nearestInteger = Math.round(frame);
					const value =
						Math.abs(frame - nearestInteger) <=
						Number.EPSILON * Math.max(1, Math.abs(frame)) * 2
							? nearestInteger
							: frame;
					return {type: 'NumericLiteral', value};
				},
			);
			return false;
		},
	});
};

const getPropsStatus = (
	jsxElement: JSXOpeningElement,
	ast: File,
	videoConfigValues: VideoConfigIdentifierValues,
	assetKeys: string[],
): Record<string, CanUpdatePropStatus> => {
	const props: Record<string, CanUpdatePropStatus> = {};

	for (const attr of jsxElement.attributes) {
		if (attr.type === 'JSXSpreadAttribute') {
			// The spread may override every prop written before it
			for (const key of Object.keys(props)) {
				props[key] = computedStatus();
			}

			continue;
		}

		if (attr.name.type === 'JSXNamespacedName') {
			continue;
		}

		const {name} = attr.name;
		if (typeof name !== 'string') {
			continue;
		}

		const {value} = attr as JSXAttribute;

		if (!value) {
			props[name] = staticStatus(true, null);
			continue;
		}

		if (value.type === 'StringLiteral') {
			props[name] = staticStatus((value as {value: string}).value, null);
			continue;
		}

		if (value.type === 'JSXExpressionContainer') {
			const {expression} = value;
			const staticValueOptions = {
				allowSpecialValues: assetKeys.includes(name),
			};
			if (expression.type === 'JSXEmptyExpression') {
				props[name] = computedStatus();
				continue;
			}

			if (
				name === 'durationInFrames' &&
				expression.type === 'Identifier' &&
				expression.name === 'Infinity' &&
				findNodePath(ast, expression)?.scope.lookup('Infinity') === null
			) {
				// Keep the runtime value: JSON would serialize a static Infinity as null.
				props[name] = {status: 'computed', isUnboundedDuration: true};
				continue;
			}

			if (!isStaticValue(expression, staticValueOptions)) {
				const numericExpression = parseVideoConfigNumericExpression({
					node: expression,
					videoConfigValues,
				});
				props[name] = numericExpression
					? staticStatus(
							numericExpression.type === 'literal'
								? numericExpression.value
								: undefined,
							numericExpression,
						)
					: getComputedStatus(expression, ast, videoConfigValues);
				continue;
			}

			props[name] = staticStatus(
				extractStaticValue(expression, staticValueOptions),
				null,
			);
			continue;
		}

		props[name] = computedStatus();
	}

	return props;
};

export const getNodePathForRecastPath = (
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	recastPath: any,
	ast: File,
): SequenceNodePath => {
	const segments: Array<string | number> = [];
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	let current: any = recastPath;
	while (current && current.parentPath) {
		segments.unshift(current.name);
		current = current.parentPath;
	}

	// Recast paths start with "root" which doesn't correspond to a real AST property
	if (segments.length > 0 && segments[0] === 'root') {
		return toImportAgnosticNodePath({ast, nodePath: segments.slice(1)});
	}

	return toImportAgnosticNodePath({ast, nodePath: segments});
};

export const findJsxElementPathAtNodePath = (
	ast: File,
	nodePath: SequenceNodePath,
) => {
	const current = getAstNodePath(ast, nodePath);
	if (!current) {
		return null;
	}

	if (recast.types.namedTypes.JSXOpeningElement.check(current.value)) {
		return current;
	}

	return null;
};

export const findJsxElementAtNodePath = (
	ast: File,
	nodePath: SequenceNodePath,
): JSXOpeningElement | null => {
	const current = findJsxElementPathAtNodePath(ast, nodePath);
	return current ? (current.value as unknown as JSXOpeningElement) : null;
};

const getJsxElementNodeFromJsxPath = (
	jsxPath: recast.types.NodePath,
): JSXElement | null => {
	if (recast.types.namedTypes.JSXElement.check(jsxPath.parentPath?.value)) {
		return jsxPath.parentPath.value as unknown as JSXElement;
	}

	return null;
};

export const getSeriesSequenceFromContent = ({
	fileContents,
	nodePath,
}: {
	fileContents: string;
	nodePath: SequenceNodePath;
}): {from: SourceNumericValue | null} | null => {
	const cachedAst = getReadOnlySourceSnapshot(fileContents);
	const {ast} = cachedAst;
	const jsxPath = findJsxElementPathAtNodePath(ast, nodePath);
	const jsxElement = jsxPath ? getJsxElementNodeFromJsxPath(jsxPath) : null;
	if (!jsxPath || !jsxElement) {
		throw new JsxElementNotFoundAtLocationError();
	}

	let root = jsxElement.openingElement.name;
	while (root.type === 'JSXMemberExpression') {
		root = root.object;
	}

	if (
		getJsxComponentIdentity({ast, jsxElement: jsxElement.openingElement}) !==
			'dev.remotion.remotion.Series.Sequence' ||
		root.type !== 'JSXIdentifier' ||
		jsxPath.scope.lookup(root.name)?.path.node !== ast.program
	) {
		return null;
	}

	let {parentPath} = jsxPath.parentPath;
	while (parentPath && parentPath.value.type !== 'JSXElement') {
		parentPath = parentPath.parentPath;
	}

	const parent = parentPath?.value as JSXElement | undefined;
	if (!parent) {
		return {from: null};
	}

	let parentRoot = parent.openingElement.name;
	while (parentRoot.type === 'JSXMemberExpression') {
		parentRoot = parentRoot.object;
	}

	if (
		parentRoot.type !== 'JSXIdentifier' ||
		parentPath.scope.lookup(parentRoot.name)?.path.node !== ast.program
	) {
		return {from: null};
	}

	const videoConfigIdentifierValues =
		cachedAst.videoConfigIdentifierValues ?? getVideoConfigIdentifiers({ast});
	cachedAst.videoConfigIdentifierValues = videoConfigIdentifierValues;
	return {
		from: getJsxFrom({
			jsxPath: jsxPath.parentPath,
			ast,
			videoConfigValues: videoConfigIdentifierValues,
		}),
	};
};

export const findJsxElementNodeAtNodePath = (
	ast: File,
	nodePath: SequenceNodePath,
): JSXElement | null => {
	const current = findJsxElementPathAtNodePath(ast, nodePath);
	return current ? getJsxElementNodeFromJsxPath(current) : null;
};

export type StaticJsxTextContent =
	| {kind: 'jsx-text'; value: string}
	| {kind: 'string-expression'; value: string};

const findJsxChildrenAttribute = (
	jsxElement: JSXOpeningElement,
): JSXAttribute | null => {
	const childrenAttr = jsxElement.attributes.find((attr) => {
		return (
			attr.type === 'JSXAttribute' &&
			attr.name.type === 'JSXIdentifier' &&
			attr.name.name === 'children'
		);
	});

	return childrenAttr && childrenAttr.type === 'JSXAttribute'
		? childrenAttr
		: null;
};

export const getStaticJsxChildrenAttribute = (
	jsxElement: JSXOpeningElement,
): StaticJsxTextContent | null => {
	const childrenAttr = findJsxChildrenAttribute(jsxElement);
	if (!childrenAttr?.value) {
		return null;
	}

	if (childrenAttr.value.type === 'StringLiteral') {
		return {kind: 'jsx-text', value: childrenAttr.value.value};
	}

	if (
		childrenAttr.value.type === 'JSXExpressionContainer' &&
		childrenAttr.value.expression.type === 'StringLiteral'
	) {
		return {
			kind: 'string-expression',
			value: childrenAttr.value.expression.value,
		};
	}

	return null;
};

export const hasJsxChildrenAttribute = (
	jsxElement: JSXOpeningElement,
): boolean => findJsxChildrenAttribute(jsxElement) !== null;

export const getStaticJsxTextContent = (
	jsxElement: JSXElement,
): StaticJsxTextContent | null => {
	const meaningfulChildren = jsxElement.children.filter((candidate) => {
		return !(candidate.type === 'JSXText' && candidate.value.trim() === '');
	});

	if (meaningfulChildren.length === 0) {
		return {kind: 'jsx-text', value: ''};
	}

	if (meaningfulChildren.length !== 1) {
		return null;
	}

	const child = meaningfulChildren[0];
	if (child.type === 'JSXText') {
		return {
			kind: 'jsx-text',
			value: child.value.includes('\n') ? child.value.trim() : child.value,
		};
	}

	if (
		child.type === 'JSXExpressionContainer' &&
		child.expression.type === 'StringLiteral'
	) {
		return {kind: 'string-expression', value: child.expression.value};
	}

	return null;
};

export const findNodePathForJsxElement = (
	ast: File,
	target: JSXOpeningElement,
): SequenceNodePath | null => {
	let foundPath: SequenceNodePath | null = null;

	recast.types.visit(ast, {
		visitJSXOpeningElement(p) {
			if (p.node === target) {
				foundPath = getNodePathForRecastPath(p, ast);
				return false;
			}

			return this.traverse(p);
		},
	});

	return foundPath;
};

const RECAST_TAB_WIDTH = 4;

const sourceColumnToRecastColumn = ({
	sourceLine,
	column,
}: {
	sourceLine: string | undefined;
	column: number;
}) => {
	if (sourceLine === undefined) {
		return column;
	}

	let recastColumn = 0;
	for (let index = 0; index < column; index++) {
		if (sourceLine[index] === '\t') {
			recastColumn += RECAST_TAB_WIDTH - (recastColumn % RECAST_TAB_WIDTH);
		} else {
			recastColumn++;
		}
	}

	return recastColumn;
};

export const lineColumnToNodePath = (
	ast: File,
	targetLine: number,
	targetColumn?: number,
	fileContents?: string,
): SequenceNodePath | null => {
	const lineMatches: SequenceNodePath[] = [];
	const exactMatches: SequenceNodePath[] = [];

	recast.types.visit(ast, {
		visitJSXOpeningElement(p) {
			const {node} = p;
			if (node.loc && node.loc.start.line === targetLine) {
				const nodePath = getNodePathForRecastPath(p, ast);
				lineMatches.push(nodePath);
				const column =
					fileContents === undefined
						? node.loc.start.column
						: getJsxSourceLocation(fileContents, node.loc.start).column;
				if (column === targetColumn) {
					exactMatches.push(nodePath);
				}
			}

			return this.traverse(p);
		},
	});

	if (exactMatches.length === 1) {
		return exactMatches[0];
	}

	return lineMatches.at(-1) ?? null;
};

export const lineColumnsToNodePaths = ({
	ast,
	targets,
	fileContents,
}: {
	ast: File;
	targets: {line: number; column: number}[];
	fileContents: string;
}): (SequenceNodePath | null)[] => {
	const sourceLines = fileContents.split('\n');
	const targetIndicesByLine = new Map<number, number[]>();
	const recastTargetColumns = targets.map(({line, column}, index) => {
		const indices = targetIndicesByLine.get(line) ?? [];
		indices.push(index);
		targetIndicesByLine.set(line, indices);
		return sourceColumnToRecastColumn({
			sourceLine: sourceLines[line - 1],
			column,
		});
	});
	const lineMatches: (SequenceNodePath | null)[] = targets.map(() => null);
	const exactMatches: (SequenceNodePath | null)[] = targets.map(() => null);
	const exactMatchCounts = targets.map(() => 0);

	recast.types.visit(ast, {
		visitJSXOpeningElement(p) {
			const {node} = p;
			const line = node.loc?.start.line;
			const targetIndices = line ? targetIndicesByLine.get(line) : undefined;
			if (targetIndices) {
				const nodePath = getNodePathForRecastPath(p, ast);
				for (const index of targetIndices) {
					lineMatches[index] = nodePath;
					if (node.loc?.start.column === recastTargetColumns[index]) {
						exactMatches[index] = nodePath;
						exactMatchCounts[index]++;
					}
				}
			}

			return this.traverse(p);
		},
	});

	return targets.map((_, index) =>
		exactMatchCounts[index] === 1 ? exactMatches[index] : lineMatches[index],
	);
};

const TRANSLATE_VALUE_REGEX = /^-?\d+(\.\d+)?(px|%)$/;

const isSupportedTranslateValue = (value: string): boolean => {
	const parts = value.split(/\s+/);
	if (parts.length >= 1 && parts.length <= 3) {
		return parts.every(
			(part, index) =>
				TRANSLATE_VALUE_REGEX.test(part) && (index < 2 || part.endsWith('px')),
		);
	}

	return false;
};

const validateStyleValue = (childKey: string, value: unknown): boolean => {
	if (childKey === 'translate' && typeof value === 'string') {
		return isSupportedTranslateValue(value);
	}

	return true;
};

const getObjectPropertyName = (property: ObjectProperty): string | null => {
	if (property.key.type === 'Identifier') {
		return property.key.name;
	}

	if (property.key.type === 'StringLiteral') {
		return property.key.value;
	}

	return null;
};

const BORDER_RADIUS_SHORTHAND = 'borderRadius';
const BORDER_RADIUS_LONGHANDS = [
	'borderTopLeftRadius',
	'borderTopRightRadius',
	'borderBottomRightRadius',
	'borderBottomLeftRadius',
] as const;
const BORDER_RADIUS_PROPERTIES = new Set<string>([
	BORDER_RADIUS_SHORTHAND,
	...BORDER_RADIUS_LONGHANDS,
]);

const hasMixedBorderRadiusRepresentation = (
	jsxElement: JSXOpeningElement,
): boolean => {
	const style = jsxElement.attributes.find(
		(attribute) =>
			attribute.type === 'JSXAttribute' &&
			attribute.name.type !== 'JSXNamespacedName' &&
			attribute.name.name === 'style',
	);
	if (
		!style ||
		style.type !== 'JSXAttribute' ||
		style.value?.type !== 'JSXExpressionContainer' ||
		style.value.expression.type !== 'ObjectExpression'
	) {
		return false;
	}

	let hasShorthand = false;
	let hasLonghand = false;
	for (const property of style.value.expression.properties) {
		if (property.type !== 'ObjectProperty') {
			continue;
		}

		const name = getObjectPropertyName(property);
		hasShorthand ||= name === BORDER_RADIUS_SHORTHAND;
		hasLonghand ||= BORDER_RADIUS_LONGHANDS.some(
			(longhand) => longhand === name,
		);
	}

	return hasShorthand && hasLonghand;
};

const getUniformBorderRadius = (value: unknown): number | null => {
	const parsed = parseBorderRadiusShorthand(value);
	if (!parsed) {
		return null;
	}

	const values = Object.values(parsed);
	return values.every((radius) => radius === values[0]) ? values[0] : null;
};

const getBorderRadiusShorthandStatus = ({
	propValue,
	ast,
	videoConfigValues,
}: {
	propValue: Expression;
	ast: File;
	videoConfigValues: VideoConfigIdentifierValues;
}): CanUpdatePropStatus => {
	if (isStaticValue(propValue)) {
		const uniform = getUniformBorderRadius(extractStaticValue(propValue));
		return uniform === null ? computedStatus() : staticStatus(uniform, null);
	}

	const numericExpression = parseVideoConfigNumericExpression({
		node: propValue,
		videoConfigValues,
	});
	if (
		numericExpression !== null &&
		(numericExpression.type !== 'literal' || numericExpression.value >= 0)
	) {
		return staticStatus(
			numericExpression.type === 'literal'
				? numericExpression.value
				: undefined,
			numericExpression,
		);
	}

	const computed = getComputedStatus(propValue, ast, videoConfigValues);
	if (
		computed.status === 'keyframed' &&
		computed.interpolationFunction === 'interpolate' &&
		computed.keyframes.every(
			(keyframe) =>
				typeof keyframe.value === 'number' &&
				Number.isFinite(keyframe.value) &&
				keyframe.value >= 0,
		)
	) {
		return computed;
	}

	return computedStatus();
};

const getNestedPropStatus = ({
	jsxElement,
	ast,
	parentKey,
	childKey,
	videoConfigValues,
	allowSpecialValues,
	lastSpreadIndex,
}: {
	jsxElement: JSXOpeningElement;
	ast: File;
	parentKey: string;
	childKey: string;
	videoConfigValues: VideoConfigIdentifierValues;
	allowSpecialValues: boolean;
	lastSpreadIndex: number;
}): CanUpdatePropStatus => {
	const attrIndex = jsxElement.attributes.findIndex(
		(a) =>
			a.type !== 'JSXSpreadAttribute' &&
			a.name.type !== 'JSXNamespacedName' &&
			a.name.name === parentKey,
	);
	const attr =
		attrIndex === -1
			? undefined
			: (jsxElement.attributes[attrIndex] as JSXAttribute);

	if (attrIndex !== -1 && attrIndex < lastSpreadIndex) {
		// A later spread may replace the whole parent object
		return computedStatus();
	}

	if (!attr) {
		if (lastSpreadIndex !== -1) {
			// The spread may provide the parent object
			return computedStatus();
		}

		// Parent attribute doesn't exist, nested prop can be added
		return staticStatus(undefined, null);
	}

	if (!attr.value) {
		return staticStatus(undefined, null);
	}

	if (attr.value.type !== 'JSXExpressionContainer') {
		return computedStatus();
	}

	const {expression} = attr.value;
	if (
		expression.type === 'JSXEmptyExpression' ||
		expression.type !== 'ObjectExpression'
	) {
		// Parent is not an object literal (e.g. style={myStyles})
		return computedStatus();
	}

	const objExpr = expression as ObjectExpression;
	const cssShorthand = getCssShorthandForLonghand({
		parentKey,
		longhand: childKey,
	});
	if (
		cssShorthand &&
		objExpr.properties.some((property) => {
			if (property.type !== 'ObjectProperty') {
				return false;
			}

			const propertyName = getObjectPropertyName(property);
			return (
				propertyName !== null &&
				cssShorthand.isUnsupportedProperty(propertyName)
			);
		})
	) {
		return computedStatus();
	}

	let prop: ObjectProperty | undefined;
	for (let index = objExpr.properties.length - 1; index >= 0; index--) {
		const candidate = objExpr.properties[index];
		if (candidate.type === 'SpreadElement') {
			return computedStatus();
		}

		if (
			candidate.type === 'ObjectProperty' &&
			(getObjectPropertyName(candidate) === childKey ||
				getObjectPropertyName(candidate) === cssShorthand?.shorthand)
		) {
			prop = candidate;
			break;
		}
	}

	if (
		prop &&
		cssShorthand &&
		getObjectPropertyName(prop) === cssShorthand.shorthand
	) {
		const shorthandValue = prop.value as Expression;
		if (!isStaticValue(shorthandValue, {allowSpecialValues: false})) {
			return computedStatus();
		}

		const staticShorthandValue = extractStaticValue(shorthandValue, {
			allowSpecialValues: false,
		});
		const parsed = cssShorthand.parse(staticShorthandValue);
		return parsed ? staticStatus(parsed[childKey], null) : computedStatus();
	}

	if (!prop) {
		// Property not set in the object, can be added
		return staticStatus(undefined, null);
	}

	const propValue = prop.value as Expression;
	if (parentKey === 'style' && childKey === BORDER_RADIUS_SHORTHAND) {
		return getBorderRadiusShorthandStatus({
			propValue,
			ast,
			videoConfigValues,
		});
	}

	const staticValueOptions = {allowSpecialValues};
	if (!isStaticValue(propValue, staticValueOptions)) {
		const numericExpression = parseVideoConfigNumericExpression({
			node: propValue,
			videoConfigValues,
		});
		return numericExpression
			? staticStatus(
					numericExpression.type === 'literal'
						? numericExpression.value
						: undefined,
					numericExpression,
				)
			: getComputedStatus(propValue, ast, videoConfigValues);
	}

	const propStatus = extractStaticValue(propValue, staticValueOptions);
	if (!validateStyleValue(childKey, propStatus)) {
		return computedStatus();
	}

	return staticStatus(propStatus, null);
};

const computeEffectsForJsx = ({
	ast,
	jsxElement,
	effects,
	videoConfigValues,
}: {
	ast: File;
	jsxElement: JSXOpeningElement;
	effects: string[][];
	videoConfigValues: VideoConfigIdentifierValues;
}) => {
	return effects.map((effect, effectIndex) =>
		computeEffectPropStatus({
			ast,
			jsx: jsxElement,
			effectIndex,
			keys: effect,
			videoConfigValues,
		}),
	);
};

const computeSequenceOnlyPropsRecord = ({
	jsxElement,
	jsxElementNode,
	ast,
	keys,
	assetKeys,
	videoConfigValues,
}: {
	jsxElement: JSXOpeningElement;
	jsxElementNode: JSXElement;
	ast: File;
	keys: string[];
	assetKeys: string[];
	videoConfigValues: VideoConfigIdentifierValues;
}): Record<string, CanUpdatePropStatus> => {
	// A JSX spread attribute ({...props}) is invisible to the parser and may
	// set or override every prop that is not explicitly written after it.
	// Affected props are treated as computed so the runtime values pass
	// through untouched and Visual Mode does not offer to edit them.
	// Attributes written after the last spread win at runtime and can be
	// parsed as usual.
	const lastSpreadIndex = jsxElement.attributes.reduce(
		(highest, attr, index) =>
			attr.type === 'JSXSpreadAttribute' ? index : highest,
		-1,
	);
	const allProps = getPropsStatus(
		jsxElement,
		ast,
		videoConfigValues,
		assetKeys,
	);
	const filteredProps: Record<string, CanUpdatePropStatus> = {};
	const mixedBorderRadius = hasMixedBorderRadiusRepresentation(jsxElement);
	for (const key of keys) {
		if (
			mixedBorderRadius &&
			key.startsWith('style.') &&
			BORDER_RADIUS_PROPERTIES.has(key.slice('style.'.length))
		) {
			filteredProps[key] = computedStatus();
			continue;
		}

		if (key === 'children') {
			const childrenAttrIndex = jsxElement.attributes.findIndex(
				(attr) =>
					attr.type === 'JSXAttribute' &&
					attr.name.type === 'JSXIdentifier' &&
					attr.name.name === 'children',
			);
			if (childrenAttrIndex !== -1 && childrenAttrIndex < lastSpreadIndex) {
				// A later spread may override the children attribute
				filteredProps[key] = computedStatus();
				continue;
			}

			const staticChildrenAttribute = getStaticJsxChildrenAttribute(jsxElement);
			if (staticChildrenAttribute) {
				filteredProps[key] = staticStatus(staticChildrenAttribute.value, null);
				continue;
			}

			if (hasJsxChildrenAttribute(jsxElement)) {
				filteredProps[key] = computedStatus();
				continue;
			}

			// JSX element children are compiled after any spread and win over
			// it. Only if the element body is empty may the spread provide the
			// children.
			const hasMeaningfulJsxChildren = jsxElementNode.children.some(
				(candidate) =>
					!(candidate.type === 'JSXText' && candidate.value.trim() === ''),
			);
			if (!hasMeaningfulJsxChildren && lastSpreadIndex !== -1) {
				filteredProps[key] = computedStatus();
				continue;
			}

			const staticTextContent = getStaticJsxTextContent(jsxElementNode);
			filteredProps[key] = staticTextContent
				? staticStatus(staticTextContent.value, null)
				: computedStatus();
			continue;
		}

		const dotIndex = key.indexOf('.');
		if (dotIndex !== -1) {
			const status = getNestedPropStatus({
				jsxElement,
				ast,
				parentKey: key.slice(0, dotIndex),
				childKey: key.slice(dotIndex + 1),
				videoConfigValues,
				allowSpecialValues: assetKeys.includes(key),
				lastSpreadIndex,
			});
			filteredProps[key] = status;
		} else if (key in allProps) {
			filteredProps[key] = allProps[key];
		} else if (lastSpreadIndex !== -1) {
			// The spread may provide this prop
			filteredProps[key] = computedStatus();
		} else {
			filteredProps[key] = staticStatus(undefined, null);
		}
	}

	return filteredProps;
};

const computeSequencePropsStatusFromAstAndIdentifiers = ({
	ast,
	sourceForLocation,
	nodePath,
	componentIdentity,
	keys,
	assetKeys,
	effects,
	videoConfigIdentifierValues,
}: {
	ast: File;
	sourceForLocation: string | null;
	nodePath: SequenceNodePath;
	componentIdentity: JsxComponentIdentity | null;
	keys: string[];
	assetKeys: string[];
	effects: string[][];
	videoConfigIdentifierValues: VideoConfigIdentifierValues;
}): CanUpdateSequencePropsResponseTrue => {
	const jsxPath = findJsxElementPathAtNodePath(ast, nodePath);
	const jsxElementNode = jsxPath ? getJsxElementNodeFromJsxPath(jsxPath) : null;
	const jsxElement = jsxElementNode?.openingElement ?? null;

	if (!jsxPath || !jsxElement || !jsxElementNode) {
		throw new JsxElementNotFoundAtLocationError();
	}

	const actualIdentity = getJsxComponentIdentity({ast, jsxElement});
	if (
		!jsxComponentIdentitiesMatch({
			expected: componentIdentity,
			actual: actualIdentity,
		})
	) {
		throw new JsxElementIdentityMismatchError();
	}

	const filteredProps = computeSequenceOnlyPropsRecord({
		jsxElement,
		jsxElementNode,
		ast,
		keys,
		assetKeys,
		videoConfigValues: videoConfigIdentifierValues,
	});
	if (
		actualIdentity === transitionComponentIdentity &&
		keys.includes('durationInFrames')
	) {
		const duration = getLinearTimingDurationLiteral(jsxPath);
		filteredProps.durationInFrames = duration
			? staticStatus(duration.value, null)
			: computedStatus();
	}

	if (
		actualIdentity === transitionComponentIdentity &&
		keys.includes('easing')
	) {
		const option = getLinearTimingEasing(jsxPath);
		filteredProps.easing = option
			? staticStatus(option.easing, null)
			: computedStatus();
	}

	const effectsStatuses = computeEffectsForJsx({
		ast,
		jsxElement,
		effects,
		videoConfigValues: videoConfigIdentifierValues,
	});
	const defaultKeyframeDisplayOffsetAdjustment =
		getDefaultFrameDisplayOffsetAdjustment({
			jsxPath,
			ast,
			videoConfigValues: videoConfigIdentifierValues,
		});
	const addDefaultKeyframeDisplayOffsetAdjustment = (
		status: CanUpdateSequencePropSource,
	): CanUpdateSequencePropSource => {
		if (status.status !== 'static') {
			return status;
		}

		if (defaultKeyframeDisplayOffsetAdjustment === null) {
			return computedStatus();
		}

		if (!defaultKeyframeDisplayOffsetAdjustment.canKeyframe) {
			return defaultKeyframeDisplayOffsetAdjustment.keyframeUnavailableReason ===
				null
				? {...status, canKeyframe: false}
				: {
						...status,
						canKeyframe: false,
						keyframeUnavailableReason:
							defaultKeyframeDisplayOffsetAdjustment.keyframeUnavailableReason,
					};
		}

		if (
			defaultKeyframeDisplayOffsetAdjustment.adjustment === 0 &&
			defaultKeyframeDisplayOffsetAdjustment.playbackRateAdjustment === 1
		) {
			return status;
		}

		return {
			...status,
			keyframeDisplayOffsetAdjustment:
				defaultKeyframeDisplayOffsetAdjustment.adjustment,
			...(defaultKeyframeDisplayOffsetAdjustment.playbackRateAdjustment === 1
				? {}
				: {
						keyframePlaybackRateAdjustment:
							defaultKeyframeDisplayOffsetAdjustment.playbackRateAdjustment,
					}),
		};
	};

	return {
		canUpdate: true as const,
		...(sourceForLocation === null
			? {}
			: {
					sourceLocation: jsxElement.loc
						? getJsxSourceLocation(sourceForLocation, jsxElement.loc.start)
						: null,
				}),
		durationDependentKeyframes: null,
		props: Object.fromEntries(
			Object.entries(filteredProps).map(([key, status]) => [
				key,
				addDefaultKeyframeDisplayOffsetAdjustment(status),
			]),
		),
		effects: effectsStatuses.map((effectStatus) =>
			effectStatus.canUpdate
				? {
						...effectStatus,
						props: Object.fromEntries(
							Object.entries(effectStatus.props).map(([key, status]) => [
								key,
								addDefaultKeyframeDisplayOffsetAdjustment(status),
							]),
						),
					}
				: effectStatus,
		),
		effectsSource: getEffectsSource(jsxElement.attributes),
	};
};

export const computeSequencePropsStatusFromContent = ({
	fileContents,
	includeSourceLocation,
	nodePath,
	componentIdentity,
	keys,
	assetKeys = [],
	effects,
}: {
	fileContents: string;
	includeSourceLocation: boolean;
	nodePath: SequenceNodePath;
	componentIdentity: JsxComponentIdentity | null;
	keys: string[];
	assetKeys?: string[];
	effects: string[][];
}): CanUpdateSequencePropsResponseTrue => {
	const cachedAst = getReadOnlySourceSnapshot(fileContents);
	const {ast} = cachedAst;
	const videoConfigIdentifierValues =
		cachedAst.videoConfigIdentifierValues ?? getVideoConfigIdentifiers({ast});
	cachedAst.videoConfigIdentifierValues = videoConfigIdentifierValues;

	return computeSequencePropsStatusFromAstAndIdentifiers({
		ast,
		sourceForLocation: includeSourceLocation ? fileContents : null,
		nodePath,
		componentIdentity,
		keys,
		assetKeys,
		effects,
		videoConfigIdentifierValues,
	});
};

export const computeSequencePropsSubscriptionFromContent = ({
	fileContents,
	absolutePath,
	line,
	column,
	preferredNodePath,
	componentIdentity,
	keys,
	assetKeys = [],
	effects,
}: {
	fileContents: string;
	absolutePath: string;
	line: number;
	column: number;
	preferredNodePath: SequenceNodePath | null;
	componentIdentity: JsxComponentIdentity | null;
	keys: string[];
	assetKeys?: string[];
	effects: string[][];
}): SubscribeToSequencePropsResponse => {
	if (preferredNodePath) {
		try {
			return {
				success: true,
				status: computeSequencePropsStatusFromContent({
					fileContents,
					includeSourceLocation: true,
					nodePath: preferredNodePath,
					componentIdentity,
					keys,
					assetKeys,
					effects,
				}),
				nodePath: {
					absolutePath,
					nodePath: preferredNodePath,
					sequenceKeys: keys,
					effectKeys: effects,
					videoConfigValues: null,
				},
			};
		} catch (error) {
			if (
				!(
					error instanceof JsxElementIdentityMismatchError ||
					error instanceof JsxElementNotFoundAtLocationError
				)
			) {
				return {
					success: false,
					status: {canUpdate: false, reason: 'error'},
				};
			}
		}
	}

	try {
		const {ast} = getReadOnlySourceSnapshot(fileContents);
		const resolvedNodePath = lineColumnToNodePath(
			ast,
			line,
			column,
			fileContents,
		);
		if (!resolvedNodePath) {
			return {
				success: false,
				status: {canUpdate: false, reason: 'not-found'},
			};
		}

		return {
			success: true,
			status: computeSequencePropsStatusFromContent({
				fileContents,
				includeSourceLocation: true,
				nodePath: resolvedNodePath,
				componentIdentity,
				keys,
				assetKeys,
				effects,
			}),
			nodePath: {
				absolutePath,
				nodePath: resolvedNodePath,
				sequenceKeys: keys,
				effectKeys: effects,
				videoConfigValues: null,
			},
		};
	} catch {
		return {
			success: false,
			status: {canUpdate: false, reason: 'error'},
		};
	}
};
