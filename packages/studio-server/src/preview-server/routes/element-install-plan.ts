import {createHash} from 'node:crypto';
import {existsSync, readFileSync} from 'node:fs';
import path from 'node:path';
import {
	isIdentifier,
	matchesPattern,
	traverseFast,
	type Node,
} from '@babel/types';
import {StudioProtocolInternals} from '@remotion/studio-protocol';
import type {
	ElementInstallExpectedFileState,
	InsertElementRequest,
	InstallableElement,
	PrepareElementInstallRequest,
} from '@remotion/studio-shared';
import {parseAstForReadOnly} from '../../codemods/parse-ast';
import {resolveCompositionComponentWithFile} from '../../helpers/resolve-composition-component';
import {getProjectInfo} from '../project-info';
import {getSafeElementInstallPaths} from './safe-element-install-path';

export const getElementSourceHash = (source: string) => {
	return createHash('sha256').update(source).digest('hex');
};

export const validateElementInstallPosition = (
	position: InsertElementRequest['position'],
) => {
	if (position === null) {
		return;
	}

	if (!Number.isFinite(position.x) || !Number.isFinite(position.y)) {
		throw new Error('Position must be finite');
	}
};

const validateDimensions = (
	dimensions: InsertElementRequest['element']['dimensions'],
) => {
	if (dimensions === null) {
		return;
	}

	if (
		!Number.isFinite(dimensions.width) ||
		!Number.isFinite(dimensions.height) ||
		dimensions.width <= 0 ||
		dimensions.height <= 0
	) {
		throw new Error('Element dimensions must be positive finite numbers');
	}
};

const validateElementImports = (sourceCode: string) => {
	const checkRequest = (source: Node | undefined) => {
		const request =
			source?.type === 'StringLiteral'
				? source.value
				: source?.type === 'TemplateLiteral' && source.expressions.length === 0
					? source.quasis[0].value.cooked
					: null;

		if (typeof request !== 'string') {
			throw new Error('Element imports must use literal module paths');
		}

		if (request.includes('!')) {
			throw new Error('Element imports must not use inline loaders');
		}
	};

	traverseFast(parseAstForReadOnly(sourceCode), (node) => {
		if (
			node.type === 'ImportDeclaration' ||
			node.type === 'ImportExpression' ||
			node.type === 'ExportAllDeclaration' ||
			node.type === 'ExportNamedDeclaration'
		) {
			if (node.source) {
				checkRequest(node.source);
			}
		} else if (node.type === 'TSExternalModuleReference') {
			checkRequest(node.expression);
		} else if (
			node.type === 'CallExpression' &&
			(node.callee.type === 'Import' ||
				isIdentifier(node.callee, {name: 'require'}) ||
				matchesPattern(node.callee, 'require.resolve') ||
				matchesPattern(node.callee, 'require.resolveWeak') ||
				matchesPattern(node.callee, 'require.context') ||
				matchesPattern(node.callee, 'module.require'))
		) {
			checkRequest(node.arguments[0]);
		}
	});
};

export type ValidatedElement = InstallableElement & {componentName: string};

export const validateElementForInstallation = (
	element: InstallableElement,
): ValidatedElement => {
	if (
		StudioProtocolInternals.makeElementFileNameFromSlug(element.slug) === null
	) {
		throw new Error(
			'Element slug must produce a safe lowercase .tsx file name',
		);
	}

	if (
		typeof element.sourceCode !== 'string' ||
		element.sourceCode.trim().length === 0 ||
		element.sourceCode.length >= 200_000
	) {
		throw new Error('Unsupported Element source code');
	}

	const componentName =
		StudioProtocolInternals.getElementComponentNameFromSourceCode(
			element.sourceCode,
		);
	if (componentName === null) {
		throw new Error('Element source must export exactly one named component');
	}

	validateDimensions(element.dimensions);
	validateElementImports(element.sourceCode);

	return {...element, componentName};
};

export const makeRelativeElementImportPath = ({
	fromFile,
	toFile,
}: {
	fromFile: string;
	toFile: string;
}) => {
	const withoutExtension = toFile.replace(/\.tsx$/, '');
	let relative = path
		.relative(path.dirname(fromFile), withoutExtension)
		.split(path.sep)
		.join('/');

	if (!relative.startsWith('.')) {
		relative = `./${relative}`;
	}

	return relative;
};

const getExpectedFileState = (
	existingSource: string | null,
): ElementInstallExpectedFileState => {
	if (existingSource === null) {
		return {exists: false};
	}

	return {
		exists: true,
		sourceHash: getElementSourceHash(existingSource),
	};
};

type ElementInstallPlanOptions = PrepareElementInstallRequest & {
	entryPoint: string;
	remotionRoot: string;
};

export const getElementInstallPlan = async (
	options: ElementInstallPlanOptions,
) => {
	const plan = await getValidatedElementInstallPlan({
		...options,
		element: validateElementForInstallation(options.element),
	});

	return plan;
};

export const getValidatedElementInstallPlan = async ({
	destination,
	element,
	installationName,
	entryPoint,
	remotionRoot,
}: ElementInstallPlanOptions & {
	element: ValidatedElement;
}) => {
	if (
		destination.type === 'selected-media' &&
		(element.isCaptionStyle !== true ||
			element.installationMode !== 'component-owned-sequence')
	) {
		throw new Error('The Element must be a component-owned caption style');
	}

	const location =
		destination.type === 'current-composition'
			? resolveCompositionComponentWithFile({
					remotionRoot,
					compositionFile: destination.compositionFile,
					compositionId: destination.compositionId,
				})
			: null;
	if (location !== null && !location.canAddSequence) {
		throw new Error('Cannot insert Element into this composition component');
	}

	const derivedElementFileName =
		StudioProtocolInternals.makeElementFileNameFromSlug(
			installationName ?? element.slug,
		);
	if (
		derivedElementFileName === null ||
		(typeof installationName === 'string' &&
			derivedElementFileName !== `${installationName}.element.tsx`)
	) {
		throw new Error(
			'Use a lowercase installation name with letters, numbers and hyphens, without a file extension.',
		);
	}

	const destinationCompositionFile = destination.compositionFile;
	const destinationCompositionFileName =
		destinationCompositionFile === null
			? (await getProjectInfo(remotionRoot, entryPoint)).rootFile
			: path.resolve(remotionRoot, destinationCompositionFile);
	if (destinationCompositionFileName === null) {
		throw new Error('Could not find the root file of the project');
	}

	const compositionFileName =
		location?.fileName ?? destinationCompositionFileName;

	const safePaths = await getSafeElementInstallPaths({
		compositionFileName,
		elementFileName: path.resolve(
			path.dirname(compositionFileName),
			derivedElementFileName,
		),
		remotionRoot,
	});
	const elementFileExists = existsSync(safePaths.elementFileName);
	const existingElementSource = elementFileExists
		? readFileSync(safePaths.elementFileName, 'utf-8')
		: null;

	return {
		componentName: element.componentName,
		destinationCompositionFileName,
		elementFileExists,
		elementFileName: safePaths.elementFileName,
		existingElementSource,
		expectedFileState: getExpectedFileState(existingElementSource),
		filePath: path
			.relative(safePaths.remotionRoot, safePaths.elementFileName)
			.split(path.sep)
			.join('/'),
		importPath: makeRelativeElementImportPath({
			fromFile: safePaths.compositionFileName,
			toFile: safePaths.elementFileName,
		}),
		location,
		safePaths,
	};
};
