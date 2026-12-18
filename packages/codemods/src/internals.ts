import {parse} from '@babel/parser';
import type {Node} from '@babel/types';
import type {
	CanUpdateDefaultPropsResponse,
	CompositionComponentInfoRequest,
	SymbolicatedStackFrame,
} from '@remotion/studio-shared';
import {NoReactInternals} from 'remotion/no-react';
import type {CodemodProject} from './codemod-project';
import {resolveCompositionComponentInProject} from './resolve-composition-component-location';
import {extractStaticValue} from './sequence-props';
import {getStaticStringValue} from './sequence-props/static-string-value';

type AstNode = Node & Record<string, unknown>;

const isAstNode = (value: unknown): value is AstNode => {
	return (
		typeof value === 'object' &&
		value !== null &&
		'type' in value &&
		typeof value.type === 'string'
	);
};

const getNode = (node: AstNode, key: string): AstNode | null => {
	const value = node[key];
	return isAstNode(value) ? value : null;
};

const getNodes = (node: AstNode, key: string): AstNode[] => {
	const value = node[key];
	return Array.isArray(value) ? value.filter(isAstNode) : [];
};

const getString = (node: AstNode | null, key: string): string | null => {
	if (!node) {
		return null;
	}

	const value = node[key];
	return typeof value === 'string' ? value : null;
};

const visit = (
	value: unknown,
	visitor: (node: AstNode) => boolean | void,
): boolean => {
	if (Array.isArray(value)) {
		for (const item of value) {
			if (visit(item, visitor)) {
				return true;
			}
		}

		return false;
	}

	if (!isAstNode(value)) {
		return false;
	}

	if (visitor(value)) {
		return true;
	}

	for (const [key, child] of Object.entries(value)) {
		if (
			key === 'loc' ||
			key === 'start' ||
			key === 'end' ||
			key === 'extra' ||
			key === 'comments'
		) {
			continue;
		}

		if (visit(child, visitor)) {
			return true;
		}
	}

	return false;
};

const parseSource = (source: string): AstNode => {
	return parse(source, {
		errorRecovery: false,
		plugins: ['decorators-legacy', 'jsx', 'typescript', 'importAttributes'],
		sourceType: 'module',
	}) as unknown as AstNode;
};

const normalizePath = (input: string) => {
	const hasLeadingSlash = input.startsWith('/');
	const parts: string[] = [];

	for (const part of input.replaceAll('\\', '/').split('/')) {
		if (!part || part === '.') {
			continue;
		}

		if (part === '..') {
			parts.pop();
			continue;
		}

		parts.push(part);
	}

	return `${hasLeadingSlash ? '/' : ''}${parts.join('/')}`;
};

const dirname = (filePath: string) => {
	const normalized = normalizePath(filePath);
	const lastSlash = normalized.lastIndexOf('/');
	return lastSlash === -1 ? '' : normalized.slice(0, lastSlash);
};

const stripSourceProtocol = (filePath: string) => {
	return filePath
		.replace(/^webpack:\/\/\/?/, '/')
		.replace(/^file:\/\//, '')
		.split(/[?#]/, 1)[0];
};

export const findProjectFile = ({
	filePath,
	project,
}: {
	filePath: string;
	project: CodemodProject;
}) => {
	const normalizedInput = normalizePath(stripSourceProtocol(filePath));
	const rootDir = normalizePath(project.rootDir);
	const candidates = [
		normalizedInput,
		...(normalizedInput.startsWith(`${rootDir}/`)
			? [normalizedInput.slice(rootDir.length + 1)]
			: []),
		normalizePath(normalizedInput.replace(/^\/+/, '')),
		normalizePath(`/${normalizedInput}`),
		normalizePath(`${rootDir}/${normalizedInput.replace(/^\//, '')}`),
	];
	const normalizedFiles = new Map(
		Object.keys(project.files).map((key) => [normalizePath(key), key]),
	);

	for (const candidate of candidates) {
		const match = normalizedFiles.get(candidate);
		if (match) {
			return match;
		}
	}

	const suffix = `/${normalizedInput.replace(/^\//, '')}`;
	const suffixMatches = [...normalizedFiles.entries()].filter(([key]) =>
		key.endsWith(suffix),
	);
	if (suffixMatches.length === 1) {
		return suffixMatches[0][1];
	}

	throw new Error(`Could not find source file "${filePath}"`);
};

const resolveImportFile = ({
	fromFile,
	importPath,
	project,
}: {
	fromFile: string;
	importPath: string;
	project: CodemodProject;
}) => {
	if (!importPath.startsWith('.')) {
		throw new Error(`Cannot resolve package import "${importPath}"`);
	}

	const basePath = normalizePath(`${dirname(fromFile)}/${importPath}`);
	const candidates = [
		basePath,
		...['.tsx', '.ts', '.jsx', '.js'].map(
			(extension) => `${basePath}${extension}`,
		),
		...['.tsx', '.ts', '.jsx', '.js'].map(
			(extension) => `${basePath}/index${extension}`,
		),
	];
	const normalizedFiles = new Map(
		Object.keys(project.files).map((key) => [normalizePath(key), key]),
	);

	for (const candidate of candidates) {
		const match = normalizedFiles.get(candidate);
		if (match) {
			return match;
		}
	}

	throw new Error(`Could not find imported component file "${importPath}"`);
};

const jsxName = (name: AstNode | null): string | null => {
	if (!name) {
		return null;
	}

	if (name.type === 'JSXIdentifier') {
		return getString(name, 'name');
	}

	if (name.type === 'JSXMemberExpression') {
		const object = jsxName(getNode(name, 'object'));
		const property = jsxName(getNode(name, 'property'));
		return object && property ? `${object}.${property}` : null;
	}

	return null;
};

const getJsxAttribute = (openingElement: AstNode, name: string) => {
	return (
		getNodes(openingElement, 'attributes').find((attribute) => {
			return (
				attribute.type === 'JSXAttribute' &&
				jsxName(getNode(attribute, 'name')) === name
			);
		}) ?? null
	);
};

const jsxAttributeString = (attribute: AstNode | null) => {
	const value = attribute ? getNode(attribute, 'value') : null;
	return getStaticStringValue(
		value?.type === 'JSXExpressionContainer' ? value.expression : value,
	);
};

const findCompositionElement = ({
	ast,
	compositionId,
	symbolicatedStack,
}: {
	ast: AstNode;
	compositionId: string;
	symbolicatedStack: SymbolicatedStackFrame | null;
}): AstNode | null => {
	let result: AstNode | null = null;
	let dynamicRegistration: AstNode | null = null;
	let closestDistance = Infinity;
	visit(ast, (node) => {
		if (node.type !== 'JSXOpeningElement') {
			return false;
		}

		const name = jsxName(getNode(node, 'name'));
		if (
			name !== 'Composition' &&
			name !== 'Still' &&
			!name?.endsWith('.Composition') &&
			!name?.endsWith('.Still')
		) {
			return false;
		}

		const id = jsxAttributeString(getJsxAttribute(node, 'id'));
		if (id === compositionId) {
			result = node;
			return true;
		}

		if (
			id === null &&
			node.loc &&
			node.loc.start.line === symbolicatedStack?.originalLineNumber
		) {
			const distance = Math.abs(
				node.loc.start.column - (symbolicatedStack.originalColumnNumber ?? 0),
			);
			if (distance < closestDistance) {
				dynamicRegistration = node;
				closestDistance = distance;
			}
		}

		return false;
	});

	return result ?? dynamicRegistration;
};

const relativeToRoot = (filePath: string, rootDir: string) => {
	const normalizedFile = normalizePath(filePath);
	const normalizedRoot = normalizePath(rootDir).replace(/\/$/, '');
	if (normalizedFile.startsWith(`${normalizedRoot}/`)) {
		return normalizedFile.slice(normalizedRoot.length + 1);
	}

	return normalizedFile.replace(/^\//, '');
};

export const getCompositionComponentInfo = ({
	project,
	request,
}: {
	project: CodemodProject;
	request: CompositionComponentInfoRequest;
}) => {
	const resolved = resolveCompositionComponentInProject({
		compositionFile: request.compositionFile,
		compositionId: request.compositionId,
		project,
	});

	return {
		canAddSequence: resolved.canAddSequence,
		location: resolved.location,
	};
};

export const getCompositionFile = ({
	compositionId,
	project,
}: {
	compositionId: string;
	project: CodemodProject;
}) => {
	for (const [filePath, source] of Object.entries(project.files)) {
		if (typeof source !== 'string') {
			continue;
		}

		try {
			const ast = parseSource(source);
			if (
				findCompositionElement({ast, compositionId, symbolicatedStack: null})
			) {
				return relativeToRoot(filePath, project.rootDir);
			}
		} catch {
			// Ignore files that are not parseable source modules.
		}
	}

	return null;
};

const jsxAttributeNumber = (attribute: AstNode | null) => {
	const value = attribute ? getNode(attribute, 'value') : null;
	const expression =
		value?.type === 'JSXExpressionContainer'
			? getNode(value, 'expression')
			: null;
	const number =
		expression?.type === 'NumericLiteral' ? expression.value : null;
	return typeof number === 'number' ? number : null;
};

// Compositions and stills whose `id` is a string literal, in source order.
export const getCompositionsInSource = (source: string) => {
	const compositions: Array<{
		id: string;
		width: number | null;
		height: number | null;
	}> = [];
	visit(parseSource(source), (node) => {
		if (node.type !== 'JSXOpeningElement') {
			return false;
		}

		const name = jsxName(getNode(node, 'name'));
		if (
			name !== 'Composition' &&
			name !== 'Still' &&
			!name?.endsWith('.Composition') &&
			!name?.endsWith('.Still')
		) {
			return false;
		}

		const id = jsxAttributeString(getJsxAttribute(node, 'id'));
		if (id !== null) {
			compositions.push({
				id,
				width: jsxAttributeNumber(getJsxAttribute(node, 'width')),
				height: jsxAttributeNumber(getJsxAttribute(node, 'height')),
			});
		}

		return false;
	});

	return compositions;
};

export const getFolderFile = ({
	folderName,
	project,
}: {
	folderName: string;
	project: CodemodProject;
}) => {
	for (const [filePath, source] of Object.entries(project.files)) {
		if (typeof source !== 'string') {
			continue;
		}

		try {
			const ast = parseSource(source);
			let found = false;
			visit(ast, (node) => {
				if (node.type !== 'JSXElement') {
					return false;
				}

				const openingElement = getNode(node, 'openingElement');
				if (
					!openingElement ||
					jsxName(getNode(openingElement, 'name')) !== 'Folder'
				) {
					return false;
				}

				if (
					jsxAttributeString(getJsxAttribute(openingElement, 'name')) !==
					folderName
				) {
					return false;
				}

				found = true;
				return true;
			});
			if (found) {
				return relativeToRoot(filePath, project.rootDir);
			}
		} catch {
			// Ignore files that are not parseable source modules.
		}
	}

	return null;
};

export const getRootFileForProject = ({
	entryPoint,
	project,
}: {
	entryPoint: string;
	project: CodemodProject;
}): string | null => {
	let entryFile: string;
	try {
		entryFile = findProjectFile({filePath: entryPoint, project});
	} catch {
		return null;
	}

	try {
		const ast = parseSource(project.files[entryFile]);
		let rootComponentName: string | null = null;
		visit(ast, (node) => {
			if (node.type !== 'CallExpression') {
				return false;
			}

			const callee = getNode(node, 'callee');
			if (
				callee?.type !== 'Identifier' ||
				getString(callee, 'name') !== 'registerRoot'
			) {
				return false;
			}

			const [argument] = getNodes(node, 'arguments');
			if (argument?.type === 'Identifier') {
				rootComponentName = getString(argument, 'name');
			}

			return true;
		});
		if (rootComponentName === null) {
			return null;
		}

		let importPath: string | null = null;
		visit(ast, (node) => {
			if (node.type !== 'ImportDeclaration') {
				return false;
			}

			for (const specifier of getNodes(node, 'specifiers')) {
				const local = getNode(specifier, 'local');
				if (local && getString(local, 'name') === rootComponentName) {
					importPath = getString(getNode(node, 'source'), 'value');
					return true;
				}
			}

			return false;
		});
		if (importPath === null) {
			// The root component is defined in the entry file itself.
			return relativeToRoot(entryFile, project.rootDir);
		}

		return relativeToRoot(
			resolveImportFile({fromFile: entryFile, importPath, project}),
			project.rootDir,
		);
	} catch {
		return null;
	}
};

const missingCompositionReason = (compositionId: string) =>
	`Studio couldn’t find a registration with the literal ID “${compositionId}”. Give each composition or still its own string ID.`;

export const computeCanUpdateDefaultPropsFromContent = (
	content: string,
	compositionId: string,
	symbolicatedStack: SymbolicatedStackFrame | null,
): CanUpdateDefaultPropsResponse => {
	try {
		const ast = parseSource(content);
		const composition = findCompositionElement({
			ast,
			compositionId,
			symbolicatedStack,
		});
		if (!composition) {
			return {
				canUpdate: false,
				reason: missingCompositionReason(compositionId),
			};
		}

		const reasons: string[] = [];
		const id = getJsxAttribute(composition, 'id');
		const dynamicId = jsxAttributeString(id) === null;
		const describe = (node: Node) => {
			const source = content.slice(node.start!, node.end!).replace(/\s+/g, ' ');
			return source.length > 80 ? `${source.slice(0, 79)}…` : source;
		};

		if (dynamicId) {
			const value = id ? getNode(id, 'value') : null;
			reasons.push(
				value?.type === 'JSXExpressionContainer'
					? `The ID is computed from “${describe(value.expression)}”.`
					: 'The registration has no explicit ID.',
			);
		}

		const extract = (node: Node, path: string): unknown => {
			switch (node.type) {
				case 'Identifier':
				case 'MemberExpression':
					if (node.type === 'Identifier' && node.name === 'undefined') {
						return NoReactInternals.UNDEFINED_TOKEN;
					}

					reasons.push(`${path} references “${describe(node)}”.`);
					return;
				case 'StringLiteral':
				case 'TemplateLiteral': {
					const value = getStaticStringValue(node);
					if (value === null) {
						reasons.push(
							`${path} contains a template string with interpolated values.`,
						);
						return;
					}

					return value.startsWith(NoReactInternals.UNDEFINED_TOKEN)
						? NoReactInternals.UNDEFINED_TOKEN + value
						: value;
				}

				case 'NumericLiteral':
				case 'BooleanLiteral':
					return node.value;
				case 'NullLiteral':
					return null;
				case 'UnaryExpression':
					if (
						node.argument.type === 'NumericLiteral' &&
						(node.operator === '-' || node.operator === '+')
					) {
						return node.operator === '-'
							? -node.argument.value
							: node.argument.value;
					}

					break;
				case 'TSAsExpression':
					return extract(node.expression, path);
				case 'CallExpression':
				case 'NewExpression': {
					const special = extractStaticValue(node, {allowSpecialValues: true});
					if (special !== undefined) {
						return special;
					}

					if (
						node.type === 'CallExpression' &&
						node.callee.type === 'Identifier' &&
						node.callee.name === 'staticFile'
					) {
						reasons.push(
							`${path} must pass a single string literal to staticFile().`,
						);
						return;
					}

					if (
						node.type === 'NewExpression' &&
						node.callee.type === 'Identifier' &&
						node.callee.name === 'Date'
					) {
						reasons.push(
							`${path} must pass a single string literal to new Date().`,
						);
						return;
					}

					reasons.push(
						node.type === 'NewExpression'
							? `${path} creates an instance of “${describe(node.callee)}”.`
							: `${path} calls ${describe(node.callee)}().`,
					);
					return;
				}

				case 'ArrayExpression':
					return node.elements.map((element, index) => {
						if (element === null) {
							reasons.push(`${path}[${index}] is an empty array slot.`);
							return;
						}

						return extract(element, `${path}[${index}]`);
					});
				case 'ObjectExpression': {
					const result: Record<string, unknown> = {};
					for (const property of node.properties) {
						if (property.type !== 'ObjectProperty') {
							extract(property, path);
							continue;
						}

						const {key} = property;
						const name =
							key.type === 'Identifier'
								? key.name
								: key.type === 'StringLiteral' || key.type === 'NumericLiteral'
									? String(key.value)
									: null;
						if (
							name === null ||
							(property.computed && key.type === 'Identifier')
						) {
							reasons.push(`${path} uses the computed key [${describe(key)}].`);
							continue;
						}

						const field = /^[a-zA-Z_$][\w$]*$/.test(name)
							? `.${name}`
							: `[${JSON.stringify(name)}]`;
						result[name] = extract(property.value, path + field);
					}

					return result;
				}

				case 'SpreadElement':
					reasons.push(`${path} uses the spread “${describe(node)}”.`);
					return;
				case 'ObjectMethod':
					reasons.push(
						`${path} defines a method named “${describe(node.key)}”.`,
					);
					return;
				default:
					break;
			}

			reasons.push(`${path} is computed from “${describe(node)}”.`);
		};

		const defaultProps = getJsxAttribute(composition, 'defaultProps');
		const attributeValue = defaultProps ? getNode(defaultProps, 'value') : null;
		const expression =
			attributeValue?.type === 'JSXExpressionContainer'
				? attributeValue.expression
				: null;
		const extracted = expression ? extract(expression, 'defaultProps') : null;
		if (!defaultProps) {
			reasons.push('The registration has no defaultProps attribute.');
		}

		if (reasons.length > 0) {
			const advice = dynamicId
				? 'Give each registration a literal ID and inline defaults.'
				: !defaultProps || expression?.type === 'Identifier'
					? 'Define the object inline on the registration.'
					: 'Pass plain values inline and move calculations into the component.';
			return {
				canUpdate: false,
				reason: [...reasons.slice(0, 3), advice].join(' '),
			};
		}

		if (
			extracted === null ||
			typeof extracted !== 'object' ||
			Array.isArray(extracted)
		) {
			return {
				canUpdate: false,
				reason: 'The defaultProps attribute must contain an inline object.',
			};
		}

		return {
			canUpdate: true,
			currentDefaultProps: extracted as Record<string, unknown>,
		};
	} catch (error) {
		return {
			canUpdate: false,
			reason: error instanceof Error ? error.message : String(error),
		};
	}
};

export const getCanUpdateDefaultPropsForProject = ({
	compositionId,
	project,
	symbolicatedStack,
}: {
	compositionId: string;
	project: CodemodProject;
	symbolicatedStack: SymbolicatedStackFrame | null;
}): CanUpdateDefaultPropsResponse => {
	const compositionFile =
		getCompositionFile({compositionId, project}) ??
		symbolicatedStack?.originalFileName;
	if (!compositionFile) {
		return {canUpdate: false, reason: missingCompositionReason(compositionId)};
	}

	if (
		!compositionFile.endsWith('.tsx') &&
		!compositionFile.endsWith('.ts') &&
		!compositionFile.endsWith('.mtsx') &&
		!compositionFile.endsWith('.mts')
	) {
		return {
			canUpdate: false,
			reason: 'Cannot update Root file if not using TypeScript',
		};
	}

	try {
		const filePath = findProjectFile({filePath: compositionFile, project});
		return computeCanUpdateDefaultPropsFromContent(
			project.files[filePath],
			compositionId,
			symbolicatedStack,
		);
	} catch {
		return {canUpdate: false, reason: missingCompositionReason(compositionId)};
	}
};
