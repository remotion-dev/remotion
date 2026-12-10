import type {TSESLint, TSESTree} from '@typescript-eslint/utils';
import {ESLintUtils} from '@typescript-eslint/utils';

const createRule = ESLintUtils.RuleCreator(() => {
	return 'https://www.remotion.dev/docs/audio/pitch';
});

type Options = [];
type MessageIds = 'ChangesOverTime' | 'CallbackDependsOnFrame';

const ChangesOverTime = [
	'`toneFrequency` must not change over time, but this value depends on `useCurrentFrame()`.',
	'See: https://www.remotion.dev/docs/audio/pitch',
].join('\n');

const CallbackDependsOnFrame = [
	'A `toneFrequency` callback must only depend on the frame that it receives, but this one depends on `useCurrentFrame()`.',
	'See: https://www.remotion.dev/docs/audio/pitch',
].join('\n');

const mediaTags = new Set([
	'Audio',
	'Video',
	'Html5Audio',
	'Html5Video',
	'OffthreadVideo',
]);

export default createRule<Options, MessageIds>({
	name: 'valid-tone-frequency',
	meta: {
		type: 'problem',
		docs: {
			description: ChangesOverTime,
			recommended: 'error',
		},
		fixable: undefined,
		schema: [],
		messages: {
			ChangesOverTime,
			CallbackDependsOnFrame,
		},
	},
	defaultOptions: [],
	create: (context) => {
		const sourceCode =
			'sourceCode' in context
				? (context.sourceCode as ReturnType<typeof context.getSourceCode>)
				: context.getSourceCode();
		let variables: Map<TSESTree.Node, TSESLint.Scope.Variable> | null = null;

		// `context.getScope()` is gone in ESLint 9, the scope manager works in all versions.
		const getVariable = (identifier: TSESTree.Identifier) => {
			if (variables === null) {
				variables = new Map();
				for (const scope of sourceCode.scopeManager?.scopes ?? []) {
					for (const reference of scope.references) {
						if (reference.resolved) {
							variables.set(reference.identifier, reference.resolved);
						}
					}
				}
			}

			return variables.get(identifier) ?? null;
		};

		const dependsOnFrame = (
			node: TSESTree.Node,
			seen: Set<TSESLint.Scope.Variable>,
		): boolean => {
			if (
				node.type === 'CallExpression' &&
				((node.callee.type === 'Identifier' &&
					node.callee.name === 'useCurrentFrame') ||
					(node.callee.type === 'MemberExpression' &&
						node.callee.property.type === 'Identifier' &&
						node.callee.property.name === 'useCurrentFrame'))
			) {
				return true;
			}

			if (node.type === 'Identifier') {
				const variable = getVariable(node);
				if (variable === null || seen.has(variable)) {
					return false;
				}

				seen.add(variable);
				// Only a value that is assigned as a whole is followed. A destructured
				// value is a part of an object, of which only another part may depend
				// on the frame. Parameters and imports have no value to follow.
				return (
					variable.references.some((reference) => {
						const {parent} = reference.identifier;
						return (
							reference.writeExpr &&
							((parent?.type === 'VariableDeclarator' &&
								parent.init === reference.writeExpr) ||
								(parent?.type === 'AssignmentExpression' &&
									parent.left === reference.identifier)) &&
							dependsOnFrame(reference.writeExpr, seen)
						);
					}) ||
					variable.defs.some(
						(definition) =>
							definition.node.type === 'FunctionDeclaration' &&
							dependsOnFrame(definition.node, seen),
					)
				);
			}

			// For the same reason, the object of a property is not followed.
			if (node.type === 'MemberExpression') {
				return node.computed && dependsOnFrame(node.property, seen);
			}

			return (sourceCode.visitorKeys[node.type] ?? []).some((key) => {
				// A function may use the frame for something else than its return value.
				if (
					node.type === 'CallExpression' &&
					key === 'callee' &&
					node.callee.type === 'Identifier'
				) {
					return false;
				}

				const child = (node as unknown as Record<string, unknown>)[key];
				return (Array.isArray(child) ? child : [child]).some(
					(item) =>
						item !== null &&
						typeof item === 'object' &&
						dependsOnFrame(item as TSESTree.Node, seen),
				);
			});
		};

		return {
			JSXAttribute: (node) => {
				if (node.name.name !== 'toneFrequency') {
					return;
				}

				const {parent, value} = node;
				if (
					!parent ||
					parent.type !== 'JSXOpeningElement' ||
					parent.name.type !== 'JSXIdentifier' ||
					!mediaTags.has(parent.name.name)
				) {
					return;
				}

				if (
					!value ||
					value.type !== 'JSXExpressionContainer' ||
					value.expression.type === 'JSXEmptyExpression' ||
					!dependsOnFrame(value.expression, new Set())
				) {
					return;
				}

				// Follow references to tell a callback from a value.
				let expression: TSESTree.Node = value.expression;
				const followed = new Set<TSESTree.Node>();
				while (!followed.has(expression)) {
					followed.add(expression);
					if (
						expression.type === 'TSAsExpression' ||
						expression.type === 'TSNonNullExpression' ||
						expression.type === 'TSTypeAssertion' ||
						(expression.type as string) === 'TSSatisfiesExpression'
					) {
						expression = (expression as TSESTree.TSAsExpression).expression;
					} else if (expression.type === 'Identifier') {
						const definitions: TSESLint.Scope.Definition[] =
							getVariable(expression)?.defs ?? [];
						const definition = definitions.length === 1 ? definitions[0] : null;
						if (definition?.node.type === 'FunctionDeclaration') {
							expression = definition.node;
						} else if (
							definition?.node.type === 'VariableDeclarator' &&
							definition.node.id.type === 'Identifier' &&
							definition.node.init
						) {
							expression = definition.node.init;
						}
					}
				}

				context.report({
					messageId:
						expression.type === 'ArrowFunctionExpression' ||
						expression.type === 'FunctionExpression' ||
						expression.type === 'FunctionDeclaration' ||
						(expression.type === 'CallExpression' &&
							((expression.callee.type === 'Identifier' &&
								expression.callee.name === 'useCallback') ||
								(expression.callee.type === 'MemberExpression' &&
									expression.callee.property.type === 'Identifier' &&
									expression.callee.property.name === 'useCallback')))
							? 'CallbackDependsOnFrame'
							: 'ChangesOverTime',
					node,
				});
			},
		};
	},
});
