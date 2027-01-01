import type {TSESLint, TSESTree} from '@typescript-eslint/utils';
import {ASTUtils, ESLintUtils} from '@typescript-eslint/utils';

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

		const resolveExpression = (node: TSESTree.Node) => {
			const followed = new Set<TSESTree.Node>();
			while (!followed.has(node)) {
				followed.add(node);
				if (
					node.type === 'TSAsExpression' ||
					node.type === 'TSNonNullExpression' ||
					node.type === 'TSTypeAssertion' ||
					(node.type as string) === 'TSSatisfiesExpression'
				) {
					node = (node as TSESTree.TSAsExpression).expression;
					continue;
				}

				if (node.type !== 'Identifier') {
					break;
				}
				const variable = getVariable(node);
				const def = variable?.defs[0];
				if (
					def?.type === 'FunctionName' &&
					def.node.type === 'FunctionDeclaration'
				) {
					return def.node;
				}
				if (
					def?.type !== 'Variable' ||
					def.node.id.type !== 'Identifier' ||
					!def.node.init ||
					variable?.references.some((ref) => ref.isWrite() && !ref.init)
				) {
					break;
				}
				node = def.node.init;
			}
			return node;
		};

		// Compare expressions in their lexical scope so a shadowed identifier
		// cannot acquire the identity of a key in an outer scope.
		const sameExpression = (left: TSESTree.Node, right: TSESTree.Node) => {
			const a = resolveExpression(left);
			const b = resolveExpression(right);
			if (a === b) {
				return true;
			}
			if (a.type !== b.type) {
				return false;
			}
			if (a.type === 'Identifier' && b.type === 'Identifier') {
				return getVariable(a) !== null && getVariable(a) === getVariable(b);
			}

			const scope = sourceCode.scopeManager?.globalScope;
			return Boolean(
				scope &&
				ASTUtils.getInnermostScope(scope, a) ===
					ASTUtils.getInnermostScope(scope, b) &&
				sourceCode
					.getTokens(a)
					.map((t) => t.value)
					.join(' ') ===
					sourceCode
						.getTokens(b)
						.map((t) => t.value)
						.join(' '),
			);
		};

		const dependsOnFrame = (
			node: TSESTree.Node,
			seen: Set<TSESLint.Scope.Variable>,
			clipKeys: readonly TSESTree.Node[],
		): boolean => {
			if (clipKeys.some((key) => sameExpression(node, key))) {
				return false;
			}

			// Distinct React keys mount separate clips. The branch which selects
			// the key stays fixed within that clip, but either pitch may still ramp.
			if (
				node.type === 'ConditionalExpression' &&
				clipKeys.some((key) => {
					if (
						key.type !== 'ConditionalExpression' ||
						!sameExpression(key.test, node.test)
					) {
						return false;
					}
					const first = resolveExpression(key.consequent);
					const second = resolveExpression(key.alternate);
					const firstKey = ASTUtils.getStringIfConstant(first);
					const secondKey = ASTUtils.getStringIfConstant(second);
					if (firstKey !== null && secondKey !== null) {
						return firstKey !== secondKey;
					}
					// The key values may come from props or imports. Defer to the
					// mounted clip when we cannot establish they are the same key.
					return !sameExpression(first, second);
				})
			) {
				return (
					dependsOnFrame(node.consequent, seen, clipKeys) ||
					dependsOnFrame(node.alternate, seen, clipKeys)
				);
			}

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
							dependsOnFrame(reference.writeExpr, seen, clipKeys)
						);
					}) ||
					variable.defs.some(
						(definition) =>
							definition.node.type === 'FunctionDeclaration' &&
							dependsOnFrame(definition.node, seen, clipKeys),
					)
				);
			}

			// For the same reason, the object of a property is not followed.
			if (node.type === 'MemberExpression') {
				return node.computed && dependsOnFrame(node.property, seen, clipKeys);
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
						dependsOnFrame(item as TSESTree.Node, seen, clipKeys),
				);
			});
		};

		return {
			JSXAttribute: (node) => {
				if (node.name.name !== 'toneFrequency') {
					return;
				}

				const {parent, value} = node;
				if (!parent || parent.type !== 'JSXOpeningElement') {
					return;
				}

				const scope = sourceCode.scopeManager?.globalScope;
				const tag = parent.name;
				const binding = tag.type === 'JSXMemberExpression' ? tag.object : tag;
				if (!scope || binding.type !== 'JSXIdentifier') {
					return;
				}

				const variable = ASTUtils.findVariable(
					ASTUtils.getInnermostScope(scope, parent),
					binding.name,
				);
				const definition = variable?.defs[0];
				if (
					definition?.type !== 'ImportBinding' ||
					definition.parent.type !== 'ImportDeclaration' ||
					(definition.parent.source.value !== 'remotion' &&
						definition.parent.source.value !== '@remotion/media')
				) {
					return;
				}
				const imported = definition.node;
				const name =
					imported.type === 'ImportSpecifier' && tag.type === 'JSXIdentifier'
						? imported.imported.name
						: imported.type === 'ImportNamespaceSpecifier' &&
							  tag.type === 'JSXMemberExpression'
							? tag.property.name
							: null;
				if (name === null || !mediaTags.has(name)) {
					return;
				}

				const clipKeys: TSESTree.Node[] = [];
				for (
					let ancestor: TSESTree.Node | undefined = parent.parent;
					ancestor;
					ancestor = ancestor.parent
				) {
					if (ancestor.type !== 'JSXElement') {
						continue;
					}
					const key = ancestor.openingElement.attributes.find(
						(attr) => attr.type === 'JSXAttribute' && attr.name.name === 'key',
					);
					if (
						key?.type !== 'JSXAttribute' ||
						key.value?.type !== 'JSXExpressionContainer'
					) {
						continue;
					}
					clipKeys.push(resolveExpression(key.value.expression));
				}

				if (
					!value ||
					value.type !== 'JSXExpressionContainer' ||
					value.expression.type === 'JSXEmptyExpression' ||
					!dependsOnFrame(value.expression, new Set(), clipKeys)
				) {
					return;
				}

				const expression = resolveExpression(value.expression);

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
