import type {File, ImportDeclaration, Node, Statement} from '@babel/types';
import type {NodePath, namedTypes} from 'ast-types';
import * as recast from 'recast';
import {isReferenced} from '../is-referenced';
import {
	getGoogleFontBinding,
	getGoogleFontLoadsFromAst,
	googleFontPrefix,
} from './google-font-loads';
import {getImportedName} from './imports';

const digits = 'zero one two three four five six seven eight nine'.split(' ');
const normalizeFamily = (family: string) =>
	family
		.toLowerCase()
		.replace(/[^a-z0-9]/g, '')
		.replace(/\d/g, (digit) => digits[Number(digit)]);

const getPropertyName = (
	node: namedTypes.MemberExpression | namedTypes.ObjectProperty,
) => {
	const key = node.type === 'ObjectProperty' ? node.key : node.property;
	if (key.type === 'Identifier' && !node.computed) return key.name;
	return key.type === 'StringLiteral' ? key.value : null;
};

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
		const declaration = getGoogleFontBinding(path);
		if (declaration?.node.type === 'ImportSpecifier') return declaration;
		if (
			declaration?.node.type !== 'VariableDeclarator' ||
			declaration.parent?.node.kind !== 'const'
		)
			return null;
		const {id} = declaration.node as namedTypes.VariableDeclarator;
		if (id.type !== 'Identifier') {
			if (
				id.type === 'ObjectPattern' &&
				id.properties.some(
					(property) =>
						property.type === 'ObjectProperty' &&
						getPropertyName(property) === 'fontFamily' &&
						property.value.type === 'Identifier' &&
						property.value.name === node.name,
				)
			)
				return declaration;
			return null;
		}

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

		return value;
	}

	const fromCall =
		node.type === 'VariableDeclarator' ||
		(node.type === 'MemberExpression' &&
			getPropertyName(resolved.node) === 'fontFamily');
	let source = resolved;
	if (fromCall) {
		const result = resolveConstant(
			resolved.get(node.type === 'VariableDeclarator' ? 'init' : 'object'),
		);
		if (result?.node.type !== 'CallExpression') return null;
		const loader = resolveConstant(result.get('callee'));
		if (!loader) return null;
		source = loader;
	}

	const specifier = source.node as Node;
	if (specifier.type !== 'ImportSpecifier') return null;
	const expectedExports = fromCall
		? ['loadFont', 'loadVariableFont', 'getInfo']
		: ['fontFamily'];
	if (!expectedExports.includes(getImportedName(specifier))) return null;
	const declaration = source.parent.node as Node;
	if (
		declaration.type !== 'ImportDeclaration' ||
		!declaration.source.value.startsWith(googleFontPrefix)
	)
		return null;

	return declaration.source.value.slice(googleFontPrefix.length);
};

const cssFontDeclaration = /\bfont(?:-family)?\s*:/i;

const getUsedFamilies = (ast: File, candidates: string[]) => {
	const used = new Set<string>();
	let dynamic = false;
	const addText = (value: string) => {
		const text = normalizeFamily(value);
		for (const family of candidates) {
			if (text.includes(family)) used.add(family);
		}
	};

	const add = (name: string | null, path: NodePath) => {
		if (name === 'font') dynamic = true;
		if (name !== 'fontFamily' && name !== 'font-family') return false;
		const value = getFamilyValue(path, new Set());
		if (value === null || /[()\\]/.test(value) || value.includes('/*')) {
			dynamic = true;
			return true;
		}

		for (const family of value.split(',')) {
			used.add(normalizeFamily(family));
		}

		return true;
	};

	recast.types.visit(ast, {
		visitImportDeclaration(path) {
			const {source, specifiers} = path.node as ImportDeclaration;
			if (
				source.value.startsWith(googleFontPrefix) &&
				specifiers.some(
					(specifier) =>
						specifier.type === 'ImportSpecifier' &&
						getImportedName(specifier) === 'fontFamily',
				)
			) {
				used.add(normalizeFamily(source.value.slice(googleFontPrefix.length)));
			}

			return false;
		},
		visitMemberExpression(path) {
			if (getPropertyName(path.node) === 'fontFamily') add('fontFamily', path);
			return this.traverse(path);
		},
		visitObjectProperty(path) {
			if (
				path.parent.node.type === 'ObjectExpression' &&
				add(getPropertyName(path.node), path.get('value'))
			)
				return false;
			return this.traverse(path);
		},
		visitJSXAttribute(path) {
			const {name, value} = path.node;
			if (name.type !== 'JSXIdentifier' || !value) return this.traverse(path);
			const prop =
				value.type === 'JSXExpressionContainer'
					? path.get('value', 'expression')
					: path.get('value');
			if (add(name.name, prop)) return false;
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
			if (
				left.type === 'MemberExpression' &&
				add(getPropertyName(left), path.get('right'))
			)
				return false;

			return this.traverse(path);
		},
		visitStringLiteral(path) {
			if (cssFontDeclaration.test(path.node.value)) dynamic = true;
			addText(path.node.value);
			return false;
		},
		visitTemplateElement(path) {
			if (cssFontDeclaration.test(path.node.value.raw)) dynamic = true;
			addText(path.node.value.cooked ?? path.node.value.raw);
			return false;
		},
		visitJSXText(path) {
			addText(path.node.value);
			return false;
		},
		visitCallExpression(path) {
			const {callee, arguments: args} = path.node;
			if (callee.type !== 'MemberExpression') return this.traverse(path);
			const method = getPropertyName(callee);
			if (
				method === 'setProperty' &&
				args[0]?.type === 'StringLiteral' &&
				args[1]
			) {
				add(args[0].value, path.get('arguments', 1));
			}

			const {object} = callee;
			if (
				object.type === 'MemberExpression' &&
				getPropertyName(object) === 'fonts' &&
				(method === 'check' || method === 'load')
			) {
				dynamic = true;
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

export const removeUnusedGoogleFontLoadsFromAst = (ast: File) => {
	const candidates = getGoogleFontLoadsFromAst(ast).flatMap(
		({statement, call, importName, localName}) =>
			statement && call.arguments.every(isLiteralArgument)
				? [{statement, family: normalizeFamily(importName), localName}]
				: [],
	);
	if (candidates.length === 0) return;
	const used = getUsedFamilies(
		ast,
		candidates.map(({family}) => family),
	);
	if (!used) return;

	const removed = new Set<string>();
	const statements = new Set<Statement>();
	for (const {statement, family, localName} of candidates) {
		if (used.has(family)) continue;
		statements.add(statement);
		removed.add(localName);
	}

	if (removed.size === 0) return;
	ast.program.body = ast.program.body.filter(
		(statement) => !statements.has(statement),
	);
	recast.types.visit(ast, {
		visitIdentifier(path) {
			if (
				removed.has(path.node.name) &&
				isReferenced(
					path.node as Node,
					path.parent.node,
					path.parent.parent?.node,
				)
			) {
				const binding = getGoogleFontBinding(path);
				if (!binding || binding.node.type === 'ImportSpecifier')
					removed.delete(path.node.name);
			}

			return this.traverse(path);
		},
	});
	ast.program.body = ast.program.body.filter((statement) => {
		if (
			statement.type !== 'ImportDeclaration' ||
			statement.specifiers.length === 0
		)
			return true;
		statement.specifiers = statement.specifiers.filter(
			({local}) => !removed.has(local.name),
		);
		return statement.specifiers.length > 0;
	});
};
