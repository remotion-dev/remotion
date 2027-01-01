import type {
	CallExpression,
	ExpressionStatement,
	Node,
	File,
	Statement,
} from '@babel/types';
import type {NodePath} from 'ast-types';
import * as recast from 'recast';
import {ensureNamedImport, getImportedName} from './imports';

export const googleFontPrefix = '@remotion/google-fonts/';

export const getGoogleFontImports = (ast: File) => {
	const imports = new Map<string, string>();
	for (const statement of ast.program.body) {
		if (
			statement.type !== 'ImportDeclaration' ||
			statement.importKind === 'type' ||
			!statement.source.value.startsWith(googleFontPrefix)
		)
			continue;

		const name = statement.source.value.slice(googleFontPrefix.length);
		for (const specifier of statement.specifiers) {
			if (
				specifier.type === 'ImportSpecifier' &&
				specifier.importKind !== 'type' &&
				getImportedName(specifier) === 'loadFont'
			)
				imports.set(specifier.local.name, name);
		}
	}

	return imports;
};

export const getGoogleFontBinding = (path: NodePath): NodePath | null => {
	const {name} = path.node;
	let scope = path.scope.lookup(name);
	while (scope) {
		const declarations = new Map<Node, NodePath>();
		for (let binding of scope.getBindings()[name] as NodePath[]) {
			while (
				binding.parent.node.type === 'ObjectProperty' ||
				recast.types.namedTypes.Pattern.check(binding.parent.node)
			)
				binding = binding.parent;
			const declaration = binding.parent;
			let owner = scope.path.node;
			if (
				declaration.node.type === 'VariableDeclarator' &&
				declaration.node.id === binding.node
			) {
				if (declaration.parent.node.kind !== 'var') {
					owner = declaration.parent.parent.node;
					if (owner.type === 'ExportNamedDeclaration') owner = scope.path.node;
				}
			} else if (
				(declaration.node.type === 'ClassDeclaration' ||
					declaration.node.type === 'FunctionDeclaration') &&
				declaration.node.id === binding.node
			) {
				owner = declaration.parent.node;
			} else if (
				declaration.node.type !== 'ImportSpecifier' &&
				!(
					recast.types.namedTypes.Function.check(declaration.node) &&
					declaration.node.params.includes(binding.node)
				)
			)
				return null;

			if (owner.type === 'SwitchCase' || declarations.has(owner)) return null;
			declarations.set(owner, declaration);
		}

		let {parent} = path;
		while (parent) {
			const match = declarations.get(parent.node);
			if (match) return match;
			parent = parent.parent;
		}

		scope = scope.parent?.lookup(name);
	}

	return null;
};

export type GoogleFontSelection = {
	importName: string;
	style: string;
	weights: readonly string[];
	subsets: readonly string[];
};

export type GoogleFontLoadInfo = {
	importName: string;
	localName: string;
	style: string | null;
	weights: readonly string[] | null;
	subsets: readonly string[] | null;
};

type GoogleFontLoad = GoogleFontLoadInfo & {
	call: CallExpression;
	statement: ExpressionStatement | null;
	canReuse: boolean;
};

const unwrapType = (value: Node | null | undefined) => {
	while (
		value?.type === 'TSAsExpression' ||
		value?.type === 'TSSatisfiesExpression' ||
		value?.type === 'TSNonNullExpression'
	) {
		value = value.expression;
	}

	return value;
};

const getOption = (options: Node | null | undefined, key: string) => {
	if (options === undefined) return undefined;
	if (options?.type !== 'ObjectExpression') return null;
	for (let i = options.properties.length - 1; i >= 0; i--) {
		const property = options.properties[i];
		if (property.type !== 'ObjectProperty' || property.computed) return null;
		const name =
			property.key.type === 'Identifier'
				? property.key.name
				: property.key.type === 'StringLiteral'
					? property.key.value
					: null;
		if (name === key) return unwrapType(property.value);
	}

	return undefined;
};

const getLiteralArray = (value: Node | null | undefined) => {
	if (value?.type !== 'ArrayExpression') return null;
	const values: string[] = [];
	for (const item of value.elements) {
		const element = unwrapType(item);
		if (element?.type !== 'StringLiteral') return null;
		values.push(element.value);
	}

	return values;
};

export const getGoogleFontLoadsFromAst = (ast: File) => {
	const imports = getGoogleFontImports(ast);
	const loads: GoogleFontLoad[] = [];
	if (imports.size === 0) return loads;

	recast.types.visit(ast, {
		visitCallExpression(path) {
			const call = path.node as CallExpression;
			if (call.callee.type !== 'Identifier') return this.traverse(path);
			const localName = call.callee.name;
			const importName = imports.get(localName);
			if (!importName) return this.traverse(path);
			const {parent} = path;
			const statement =
				parent.node.type === 'ExpressionStatement' &&
				parent.parent.node.type === 'Program'
					? (parent.node as ExpressionStatement)
					: null;
			const declaration =
				parent.node.type === 'VariableDeclarator' &&
				parent.node.init === path.node
					? parent.parent
					: null;
			const topLevelResult =
				declaration?.node.type === 'VariableDeclaration' &&
				(declaration.parent.node.type === 'Program' ||
					(declaration.parent.node.type === 'ExportNamedDeclaration' &&
						declaration.parent.parent.node.type === 'Program'));
			const topLevel = statement !== null || topLevelResult;
			if (
				!topLevel &&
				getGoogleFontBinding(path.get('callee'))?.node.type !==
					'ImportSpecifier'
			) {
				return this.traverse(path);
			}

			const style = unwrapType(call.arguments[0]);
			const options = unwrapType(call.arguments[1]);
			const weightOption = getOption(options, 'weights');
			const subsetOption = getOption(options, 'subsets');
			const weights = getLiteralArray(weightOption);
			const subsets = getLiteralArray(subsetOption);
			loads.push({
				importName,
				localName,
				call,
				statement,
				style: style?.type === 'StringLiteral' ? style.value : null,
				weights,
				subsets,
				canReuse:
					topLevel &&
					(style === undefined || style?.type === 'StringLiteral') &&
					(weightOption === undefined || weights !== null) &&
					(subsetOption === undefined || subsets !== null) &&
					getOption(options, 'document') === undefined,
			});
			return this.traverse(path);
		},
	});
	return loads;
};

const includesAll = (
	loaded: readonly string[] | null,
	requested: readonly string[],
) => loaded === null || requested.every((value) => loaded.includes(value));

export const addGoogleFontLoadsToAst = (
	ast: File,
	fonts: readonly GoogleFontSelection[],
) => {
	if (fonts.length === 0) return;
	const existing: Pick<GoogleFontLoad, keyof GoogleFontSelection>[] =
		getGoogleFontLoadsFromAst(ast).filter((load) => load.canReuse);
	const usedNames = new Set<string>();
	recast.types.visit(ast, {
		visitIdentifier(path) {
			usedNames.add(path.node.name);
			return false;
		},
	});

	const b = recast.types.builders;
	for (const font of fonts) {
		if (
			typeof font.importName !== 'string' ||
			!/^[a-zA-Z0-9]+$/.test(font.importName)
		) {
			throw new Error('Expected a Google Font importName such as "OpenSans"');
		}

		if (typeof font.style !== 'string' || !font.style.trim()) {
			throw new Error('Expected a non-empty Google Font style');
		}

		for (const key of ['weights', 'subsets'] as const) {
			const values = font[key];
			if (
				!Array.isArray(values) ||
				values.length === 0 ||
				!values.every((value) => typeof value === 'string' && value.trim())
			) {
				throw new Error(
					`Expected Google Font ${key} to be a non-empty array of strings`,
				);
			}
		}

		if (
			existing.some(
				(load) =>
					load.importName === font.importName &&
					(load.style === null || load.style === font.style) &&
					includesAll(load.weights, font.weights) &&
					includesAll(load.subsets, font.subsets),
			)
		)
			continue;

		const base = `load${font.importName}`;
		let name = base;
		let suffix = 2;
		while (usedNames.has(name)) name = `${base}${suffix++}`;
		const localName = ensureNamedImport({
			ast,
			sourcePath: `${googleFontPrefix}${font.importName}`,
			importedName: 'loadFont',
			localName: name,
		});
		usedNames.add(localName);
		const call = b.expressionStatement(
			b.callExpression(b.identifier(localName), [
				b.stringLiteral(font.style),
				b.objectExpression(
					(['weights', 'subsets'] as const).map((key) =>
						b.objectProperty(
							b.identifier(key),
							b.arrayExpression(
								font[key].map((value) => b.stringLiteral(value)),
							),
						),
					),
				),
			]),
		);
		let index = ast.program.body.length;
		while (
			index > 0 &&
			ast.program.body[index - 1].type !== 'ImportDeclaration'
		)
			index--;
		ast.program.body.splice(index, 0, call as Statement);
		existing.push(font);
	}
};
