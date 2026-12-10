import type {File, ObjectExpression, ObjectProperty} from '@babel/types';
import type {
	EffectClipboardKeyframedParam,
	EffectClipboardParam,
} from '@remotion/studio-shared';
import type {ExpressionKind} from 'ast-types/lib/gen/kinds';
import * as recast from 'recast';
import {parseValueExpression} from '../update-nested-prop';
import {ensureOfficialNamedImport} from './imports';
import {makeEasingExpression} from './make-easing-expression';

const b = recast.types.builders;

export type ClipboardParamRemotionImportName =
	| 'Easing'
	| 'interpolate'
	| 'interpolateColors'
	| 'interpolatePaths'
	| 'useCurrentFrame';

export type ClipboardParamRemotionLocalNames = Partial<
	Record<ClipboardParamRemotionImportName, string>
> & {frameName: string | null};

export const getRequiredRemotionImportsForClipboardParams = (
	params: Iterable<EffectClipboardParam>,
): Set<ClipboardParamRemotionImportName> => {
	const requiredImports = new Set<ClipboardParamRemotionImportName>();
	for (const param of params) {
		if (param.type !== 'keyframed') {
			continue;
		}

		if (param.keyframeSyntax !== 'frame-callback')
			requiredImports.add('useCurrentFrame');
		requiredImports.add(param.interpolationFunction);
		if (param.easing.some((easing) => easing.type !== 'linear')) {
			requiredImports.add('Easing');
		}
	}

	return requiredImports;
};

export const ensureClipboardParamRemotionImports = ({
	ast,
	requiredImports,
}: {
	ast: File;
	requiredImports: Set<ClipboardParamRemotionImportName>;
}): ClipboardParamRemotionLocalNames => {
	const localNames: ClipboardParamRemotionLocalNames = {frameName: null};
	for (const importedName of requiredImports) {
		localNames[importedName] = ensureOfficialNamedImport({
			ast,
			importedName,
			sourcePath:
				importedName === 'interpolatePaths' ? '@remotion/paths' : 'remotion',
			preferredLocalName: importedName,
		});
	}

	return localNames;
};

const makeOptionsExpression = ({
	param,
	localNames,
}: {
	param: EffectClipboardKeyframedParam;
	localNames: ClipboardParamRemotionLocalNames;
}): ObjectExpression | null => {
	const properties: ObjectProperty[] = [];
	if (param.interpolationFunction !== 'interpolateColors') {
		if (param.clamping.left !== 'extend') {
			properties.push(
				b.objectProperty(
					b.identifier('extrapolateLeft'),
					b.stringLiteral(param.clamping.left),
				) as ObjectProperty,
			);
		}

		if (param.clamping.right !== 'extend') {
			properties.push(
				b.objectProperty(
					b.identifier('extrapolateRight'),
					b.stringLiteral(param.clamping.right),
				) as ObjectProperty,
			);
		}

		if (
			param.interpolationFunction === 'interpolate' &&
			param.output === 'perceptual-scale'
		) {
			properties.push(
				b.objectProperty(
					b.identifier('output'),
					b.stringLiteral(param.output),
				) as ObjectProperty,
			);
		}
	}

	if (param.easing.some((easing) => easing.type !== 'linear')) {
		properties.push(
			b.objectProperty(
				b.identifier('easing'),
				b.arrayExpression(
					param.easing.map((easing) =>
						makeEasingExpression({
							easing,
							easingLocalName: localNames.Easing ?? 'Easing',
						}),
					) as never,
				),
			) as ObjectProperty,
		);
	}

	if (param.posterize !== undefined) {
		properties.push(
			b.objectProperty(
				b.identifier('posterize'),
				parseValueExpression(param.posterize) as never,
			) as ObjectProperty,
		);
	}

	return properties.length === 0
		? null
		: (b.objectExpression(properties as never) as ObjectExpression);
};

export const makeClipboardParamExpression = ({
	param,
	localNames,
}: {
	param: EffectClipboardParam;
	localNames: ClipboardParamRemotionLocalNames;
}): ExpressionKind => {
	if (param.type === 'static') {
		return parseValueExpression(param.value);
	}

	if (param.easing.length !== Math.max(0, param.keyframes.length - 1)) {
		throw new Error('Cannot paste property: invalid easing metadata');
	}

	let frameName = localNames.frameName ?? 'frame';
	if (param.keyframeSyntax === 'frame-callback') {
		frameName = 'f';
		while (Object.values(localNames).includes(frameName)) frameName += '_';
	}

	const args: ExpressionKind[] = [
		b.identifier(frameName) as ExpressionKind,
		b.arrayExpression(
			param.keyframes.map((keyframe) =>
				parseValueExpression(keyframe.frame),
			) as never,
		) as ExpressionKind,
		b.arrayExpression(
			param.keyframes.map((keyframe) =>
				parseValueExpression(keyframe.value),
			) as never,
		) as ExpressionKind,
	];
	const options = makeOptionsExpression({param, localNames});
	if (options) {
		args.push(options as ExpressionKind);
	}

	const call = b.callExpression(
		b.identifier(
			localNames[param.interpolationFunction] ?? param.interpolationFunction,
		),
		args as never,
	);
	return param.keyframeSyntax === 'frame-callback'
		? (b.arrowFunctionExpression(
				[b.identifier(frameName)],
				call,
			) as ExpressionKind)
		: (call as ExpressionKind);
};
