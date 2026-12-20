import type {File, JSXElement, Node} from '@babel/types';
import type {EnumPath} from '@remotion/studio-shared';

export const getDefaultPropEnumType = (ast: File, element: JSXElement) => {
	const schema = element.openingElement.attributes.find(
		(attr) => attr.type === 'JSXAttribute' && attr.name.name === 'schema',
	);
	if (
		schema?.type !== 'JSXAttribute' ||
		schema.value?.type !== 'JSXExpressionContainer'
	) {
		return null;
	}

	const bindings = new Map<string, Node>();
	for (const statement of ast.program.body) {
		const declaration =
			statement.type === 'ExportNamedDeclaration'
				? statement.declaration
				: statement;
		if (declaration?.type === 'ImportDeclaration') {
			for (const specifier of declaration.specifiers) {
				bindings.set(specifier.local.name, specifier);
			}
		}

		if (declaration?.type === 'TSEnumDeclaration') {
			bindings.set(declaration.id.name, declaration);
		}

		if (
			declaration?.type === 'VariableDeclaration' &&
			declaration.kind === 'const'
		) {
			for (const {id, init} of declaration.declarations) {
				if (id.type === 'Identifier' && init) bindings.set(id.name, init);
			}
		}
	}

	const root = schema.value.expression;
	return (path: EnumPath, value: string): string | null => {
		let node: Node | undefined = root;
		let index = 0;
		const seen = new Set<Node>();
		while (node && !seen.has(node)) {
			seen.add(node);
			if (node.type === 'Identifier') {
				node = bindings.get(node.name);
				continue;
			}

			if (
				node.type !== 'CallExpression' ||
				node.callee.type !== 'MemberExpression' ||
				node.callee.property.type !== 'Identifier'
			) {
				return null;
			}

			const {name} = node.callee.property;
			const argument: Node | undefined = node.arguments[0];
			if (name === 'enum' || name === 'nativeEnum') {
				if (index !== path.length || argument?.type !== 'Identifier')
					return null;
				const declaration = bindings.get(argument.name);
				if (
					declaration?.type === 'ImportSpecifier' ||
					declaration?.type === 'ImportDefaultSpecifier'
				) {
					const type = `typeof ${argument.name}`;
					return `Extract<${type}[keyof ${type}], ${JSON.stringify(value)}>`;
				}

				if (declaration?.type !== 'TSEnumDeclaration') return null;
				const member = declaration.members.find(
					(item) =>
						item.initializer?.type === 'StringLiteral' &&
						item.initializer.value === value,
				);
				return member?.id.type === 'Identifier'
					? `${argument.name}.${member.id.name}`
					: null;
			}

			if (name === 'object' && argument?.type === 'ObjectExpression') {
				const key = path[index++];
				const field = argument.properties.find(
					(prop) =>
						prop.type === 'ObjectProperty' &&
						!prop.computed &&
						((prop.key.type === 'Identifier' && prop.key.name === key) ||
							(prop.key.type === 'StringLiteral' && prop.key.value === key)),
				);
				node = field?.type === 'ObjectProperty' ? field.value : undefined;
				continue;
			}

			if (name === 'array') {
				index++;
				node = argument ?? node.callee.object;
				continue;
			}

			node = node.callee.object;
		}

		return null;
	};
};
