import type {File, Node} from '@babel/types';
import type {NodePath} from 'ast-types';
import * as recast from 'recast';
import {collectReferencedNames} from '../unused-imports';
import {getImportedName} from './imports';

const prefix = '@remotion/google-fonts/';

const digits = 'zero one two three four five six seven eight nine'.split(' ');
const normalizeFamily = (family: string) =>
	family
		.toLowerCase()
		.replace(/[^a-z0-9]/g, '')
		.replace(/\d/g, (digit) => digits[Number(digit)]);

const resolveConstant = (path: NodePath): NodePath | null => {
	const seen = new Set<Node>();
	while (path.value && !seen.has(path.node)) {
		const node = path.node as Node;
		seen.add(node);
		if (
			node.type === 'TSAsExpression' ||
			node.type === 'TSSatisfiesExpression' ||
			node.type === 'TSNonNullExpression'
		) {
			path = path.get('expression');
			continue;
		}

		if (node.type !== 'Identifier') return path;
		const bindings = path.scope.lookup(node.name)?.getBindings()[node.name];
		if (bindings?.length !== 1) return null;
		const declaration = bindings[0].parent;
		if (declaration?.node.type === 'ImportSpecifier') return declaration;
		if (
			declaration?.node.type !== 'VariableDeclarator' ||
			declaration.node.id !== bindings[0].node ||
			declaration.parent?.node.kind !== 'const'
		)
			return null;
		path = declaration.get('init');
	}

	return null;
};

const getFamilyValue = (path: NodePath, seen: Set<Node>): string | null => {
	const resolved = resolveConstant(path);
	if (!resolved) return null;
	const node = resolved.node as Node;
	if (node.type === 'StringLiteral') return node.value;
	if (node.type === 'TemplateLiteral') {
		if (seen.has(node)) return null;
		seen.add(node);
		let value = node.quasis[0].value.cooked ?? node.quasis[0].value.raw;
		for (const [index] of node.expressions.entries()) {
			const part = getFamilyValue(resolved.get('expressions', index), seen);
			const suffix = node.quasis[index + 1].value;
			if (part === null) return null;
			value += part + (suffix.cooked ?? suffix.raw);
		}

		seen.delete(node);
		return value;
	}

	if (
		node.type === 'ImportSpecifier' &&
		getImportedName(node) === 'fontFamily'
	) {
		const declaration = resolved.parent?.node as Node;
		if (
			declaration.type === 'ImportDeclaration' &&
			declaration.source.value.startsWith(prefix)
		) {
			return declaration.source.value.slice(prefix.length);
		}
	}

	return null;
};

const getUsedFamilies = (ast: File) => {
	const used = new Set<string>();
	let dynamic = false;
	const add = (name: string | null, path: NodePath) => {
		if (name === 'font') dynamic = true;
		if (name !== 'fontFamily' && name !== 'font-family') return;
		const value = getFamilyValue(path, new Set());
		if (value === null || /[()\\]/.test(value)) {
			dynamic = true;
			return;
		}

		for (const family of value.split(',')) {
			used.add(normalizeFamily(family));
		}
	};

	recast.types.visit(ast, {
		visitObjectProperty(path) {
			if (path.parent.node.type !== 'ObjectExpression')
				return this.traverse(path);
			const {key, computed} = path.node;
			const name =
				key.type === 'Identifier' && !computed
					? key.name
					: key.type === 'StringLiteral'
						? key.value
						: null;
			add(name, path.get('value'));
			return this.traverse(path);
		},
		visitJSXAttribute(path) {
			const {name, value} = path.node;
			if (name.type !== 'JSXIdentifier' || !value) return this.traverse(path);
			const prop =
				value.type === 'JSXExpressionContainer'
					? path.get('value', 'expression')
					: path.get('value');
			add(name.name, prop);
			if (name.name === 'style') {
				const style = resolveConstant(prop)?.node as Node | undefined;
				if (
					style?.type !== 'ObjectExpression' ||
					style.properties.some(
						(property) =>
							property.type !== 'ObjectProperty' ||
							(property.computed && property.key.type !== 'StringLiteral'),
					)
				) {
					dynamic = true;
				}
			}

			return this.traverse(path);
		},
		visitJSXSpreadAttribute() {
			dynamic = true;
			return false;
		},
		visitJSXOpeningElement(path) {
			const {name} = path.node;
			if (name.type === 'JSXIdentifier' && name.name === 'style')
				dynamic = true;
			return this.traverse(path);
		},
		visitAssignmentExpression(path) {
			const {left} = path.node;
			if (left.type === 'MemberExpression') {
				const name =
					left.property.type === 'Identifier' && !left.computed
						? left.property.name
						: left.property.type === 'StringLiteral'
							? left.property.value
							: null;
				add(name, path.get('right'));
			}

			return this.traverse(path);
		},
	});
	return dynamic ? null : used;
};

const isLiteralArgument = (node: Node): boolean => {
	switch (node.type) {
		case 'StringLiteral':
		case 'NumericLiteral':
		case 'BooleanLiteral':
		case 'NullLiteral':
			return true;
		case 'TemplateLiteral':
			return node.expressions.length === 0;
		case 'TSAsExpression':
		case 'TSSatisfiesExpression':
			return isLiteralArgument(node.expression);
		case 'ArrayExpression':
			return node.elements.every(
				(item) => item === null || isLiteralArgument(item),
			);
		case 'ObjectExpression':
			return node.properties.every(
				(prop) =>
					prop.type === 'ObjectProperty' &&
					!prop.computed &&
					isLiteralArgument(prop.value),
			);
		default:
			return false;
	}
};

export const getGoogleFontImports = (ast: File) => {
	const imports = new Map<string, string[]>();
	for (const statement of ast.program.body) {
		if (
			statement.type !== 'ImportDeclaration' ||
			statement.importKind === 'type' ||
			!statement.source.value.startsWith(prefix)
		)
			continue;

		const name = statement.source.value.slice(prefix.length);
		for (const specifier of statement.specifiers) {
			if (
				specifier.type === 'ImportSpecifier' &&
				specifier.importKind !== 'type' &&
				getImportedName(specifier) === 'loadFont'
			) {
				const names = imports.get(name) ?? [];
				names.push(specifier.local.name);
				imports.set(name, names);
			}
		}
	}

	return imports;
};

export const removeUnusedGoogleFontLoads = ({
	ast,
	imports,
}: {
	ast: File;
	imports: Map<string, string[]>;
}) => {
	const used = getUsedFamilies(ast);
	if (!used) return;

	const unused = new Set<string>();
	for (const [name, aliases] of imports) {
		if (!used.has(normalizeFamily(name))) {
			for (const alias of aliases) unused.add(alias);
		}
	}

	if (unused.size === 0) return;

	const removed = new Set<string>();
	ast.program.body = ast.program.body.filter((statement) => {
		if (
			statement.type !== 'ExpressionStatement' ||
			statement.expression.type !== 'CallExpression'
		)
			return true;
		const call = statement.expression;
		if (
			call.callee.type !== 'Identifier' ||
			!unused.has(call.callee.name) ||
			!call.arguments.every(isLiteralArgument)
		)
			return true;

		removed.add(call.callee.name);
		return false;
	});

	if (removed.size === 0) return;
	const referenced = collectReferencedNames(ast);
	ast.program.body = ast.program.body.filter((statement) => {
		if (
			statement.type !== 'ImportDeclaration' ||
			statement.specifiers.length === 0
		)
			return true;
		statement.specifiers = statement.specifiers.filter(
			({local}) => !removed.has(local.name) || referenced.has(local.name),
		);
		return statement.specifiers.length > 0;
	});
};
