import {
	configMethodLifecycles,
	type ConfigUpdate,
	type ConfigValue,
	normalizeHttpUrl,
	validateStudioKeyboardShortcuts,
} from '@remotion/studio-shared';
import * as recast from 'recast';
import {reorderElementLibraries} from './reorder-element-libraries';
import {ensureOfficialNamedImport} from './sequence-props/imports';
import {parseConfigAst} from './sequence-props/parse-ast';
import {updateElementLibrary} from './update-element-library';

const validSetterName = /^set[A-Z][A-Za-z0-9]*$/;

const isConfigValue = (value: unknown): value is ConfigValue => {
	if (
		value === null ||
		typeof value === 'string' ||
		typeof value === 'boolean'
	) {
		return true;
	}

	if (typeof value === 'number') {
		return Number.isFinite(value);
	}

	if (Array.isArray(value)) {
		return value.every(isConfigValue);
	}

	if (typeof value === 'object') {
		if (
			Object.getPrototypeOf(value) !== Object.prototype &&
			Object.getPrototypeOf(value) !== null
		) {
			return false;
		}

		return Object.values(value).every(isConfigValue);
	}

	return false;
};

export const validateConfigUpdates = (updates: unknown): string | null => {
	if (!Array.isArray(updates) || updates.length === 0) {
		return 'At least one config update is required.';
	}

	const setters = new Set<string>();
	for (const update of updates) {
		if (typeof update !== 'object' || update === null) {
			return 'Each config update must be an object.';
		}

		const {setter, type} = update as Partial<ConfigUpdate>;
		if (
			typeof setter !== 'string' ||
			(!validSetterName.test(setter) && setter !== 'addElementLibrary') ||
			!(setter in configMethodLifecycles)
		) {
			return `Invalid config setter: ${JSON.stringify(setter)}.`;
		}

		if (setters.has(setter)) {
			return `The config setter ${setter} was specified more than once.`;
		}

		setters.add(setter);
		if (type === 'update') {
			if (
				setter !== 'addElementLibrary' ||
				updates.length !== 1 ||
				normalizeHttpUrl(update.previousUrl) === null ||
				typeof update.value !== 'object' ||
				update.value === null ||
				Array.isArray(update.value) ||
				normalizeHttpUrl(update.value.url) === null ||
				(update.value.displayName !== null &&
					(typeof update.value.displayName !== 'string' ||
						update.value.displayName.trim() === ''))
			) {
				return 'Updating an Element Library requires its previous URL, an HTTP or HTTPS URL, and a name or null.';
			}

			continue;
		}

		if (type === 'reorder') {
			if (
				setter !== 'addElementLibrary' ||
				updates.length !== 1 ||
				!Array.isArray(update.value) ||
				update.value.some((url: unknown) => normalizeHttpUrl(url) === null)
			) {
				return 'Reordering Element Libraries requires a list of HTTP or HTTPS URLs.';
			}

			continue;
		}

		if (setter === 'addElementLibrary') {
			if (type === 'delete') {
				if (typeof update.value !== 'string') {
					return 'Deleting an Element Library requires its URL.';
				}

				if (normalizeHttpUrl(update.value) === null) {
					return 'Deleting an Element Library requires an HTTP or HTTPS URL.';
				}

				continue;
			}

			if (
				type !== 'set' ||
				!('value' in update) ||
				typeof update.value !== 'object' ||
				update.value === null ||
				Array.isArray(update.value)
			) {
				return 'Config.addElementLibrary() expects an object value.';
			}

			const elementLibrary = update.value as Record<string, unknown>;
			const {displayName, url} = elementLibrary;
			if (normalizeHttpUrl(url) === null) {
				return 'Config.addElementLibrary() expects an HTTP or HTTPS URL.';
			}

			if (
				elementLibrary.captionStylesUrl !== undefined &&
				normalizeHttpUrl(elementLibrary.captionStylesUrl) === null
			) {
				return 'Config.addElementLibrary() expects "captionStylesUrl" to be an absolute HTTP or HTTPS URL.';
			}

			if (
				displayName !== undefined &&
				(typeof displayName !== 'string' || displayName.trim() === '')
			) {
				return 'Config.addElementLibrary() expects a non-empty display name.';
			}

			continue;
		}

		if (type === 'delete') {
			if (update.value !== undefined) {
				return `Config.${setter}() does not accept a value when deleting.`;
			}

			continue;
		}

		if (
			type !== 'set' ||
			!('value' in update) ||
			!isConfigValue(update.value)
		) {
			return `Invalid value for Config.${setter}().`;
		}

		if (setter === 'setKeyboardShortcuts') {
			const error = validateStudioKeyboardShortcuts(update.value);
			if (error !== null) {
				return error;
			}
		}
	}

	return null;
};

export const updateConfigFile = ({
	configContents,
	existingElementLibraryUrls,
	updates,
}: {
	readonly configContents: string;
	readonly existingElementLibraryUrls: readonly string[];
	readonly updates: ConfigUpdate[];
}) => {
	const ast = parseConfigAst(configContents);
	const hasStatements = ast.program.body.length > 0;
	const lineTerminator = configContents.includes('\r\n') ? '\r\n' : '\n';
	let requiredConfig: string | null = null;
	for (const statement of ast.program.body) {
		if (statement.type !== 'VariableDeclaration') {
			continue;
		}

		for (const {id, init} of statement.declarations) {
			const call = init?.type === 'MemberExpression' ? init.object : init;
			if (
				call?.type !== 'CallExpression' ||
				call.callee.type !== 'Identifier' ||
				call.callee.name !== 'require' ||
				call.arguments[0]?.type !== 'StringLiteral' ||
				call.arguments[0].value !== '@remotion/cli/config'
			) {
				continue;
			}

			if (
				id.type === 'Identifier' &&
				init?.type === 'MemberExpression' &&
				!init.computed &&
				init.property.type === 'Identifier' &&
				init.property.name === 'Config'
			) {
				requiredConfig = id.name;
			} else if (id.type === 'ObjectPattern' && init === call) {
				for (const property of id.properties) {
					if (
						property.type === 'ObjectProperty' &&
						!property.computed &&
						property.key.type === 'Identifier' &&
						property.key.name === 'Config' &&
						property.value.type === 'Identifier'
					) {
						requiredConfig = property.value.name;
					}
				}
			}
		}
	}

	const configBinding =
		requiredConfig ??
		ensureOfficialNamedImport({
			ast,
			importedName: 'Config',
			sourcePath: '@remotion/cli/config',
			preferredLocalName: 'Config',
		});

	const edit = updates.find((update) => update.type === 'update');
	if (edit?.type === 'update') {
		return updateElementLibrary({
			ast,
			configBinding,
			lineTerminator,
			previousUrl: edit.previousUrl,
			url: edit.value.url,
			displayName: edit.value.displayName,
			existingUrls: existingElementLibraryUrls,
		});
	}

	const reorder = updates.find((update) => update.type === 'reorder');
	if (reorder?.type === 'reorder') {
		return reorderElementLibraries({
			ast,
			configBinding,
			configContents,
			lineTerminator,
			urls: reorder.value,
		});
	}

	const setters = new Set(updates.map(({setter}) => setter));
	const deletedElementLibraryValue = updates.find(
		(update) =>
			update.setter === 'addElementLibrary' && update.type === 'delete',
	)?.value;
	const deletedElementLibraryUrl =
		typeof deletedElementLibraryValue === 'string'
			? new URL(deletedElementLibraryValue).href
			: null;
	const elementLibraryUrls = new Set<string>();
	for (const url of existingElementLibraryUrls) {
		const normalizedUrl = normalizeHttpUrl(url);
		if (normalizedUrl !== null) {
			elementLibraryUrls.add(normalizedUrl);
		}
	}

	let changed = false;
	recast.types.visit(ast.program, {
		visitExpressionStatement(path) {
			const {expression} = path.node;
			if (
				expression.type !== 'CallExpression' ||
				expression.callee.type !== 'MemberExpression' ||
				expression.callee.computed ||
				expression.callee.object.type !== 'Identifier' ||
				expression.callee.object.name !== configBinding ||
				expression.callee.property.type !== 'Identifier'
			) {
				this.traverse(path);
				return;
			}

			const setter = expression.callee.property.name;
			if (setter === 'addElementLibrary') {
				const argument = expression.arguments[0];
				if (argument?.type === 'ObjectExpression') {
					const urlProperty = argument.properties.find((property) => {
						if (property.type !== 'ObjectProperty' || property.computed) {
							return false;
						}

						return (
							(property.key.type === 'Identifier' &&
								property.key.name === 'url') ||
							(property.key.type === 'StringLiteral' &&
								property.key.value === 'url')
						);
					});
					if (
						urlProperty?.type === 'ObjectProperty' &&
						urlProperty.value.type === 'StringLiteral'
					) {
						const url = normalizeHttpUrl(urlProperty.value.value);
						if (url !== null) {
							if (deletedElementLibraryUrl === url) {
								path.prune();
								changed = true;
								return false;
							}

							elementLibraryUrls.add(url);
						}
					}
				}

				this.traverse(path);
				return;
			}

			if (setters.has(setter)) {
				path.prune();
				changed = true;
				return false;
			}

			this.traverse(path);
		},
	});

	let updatedConfig = hasStatements
		? recast.print(ast, {lineTerminator}).code
		: [configContents.trimEnd(), recast.print(ast.program.body[0]).code]
				.filter(Boolean)
				.join(lineTerminator);
	for (const update of updates) {
		if (update.type !== 'set') {
			continue;
		}

		const {setter, value: initialValue} = update;
		let value = initialValue;
		if (setter === 'addElementLibrary') {
			const elementLibrary = initialValue as Record<string, ConfigValue>;
			const {
				displayName: rawDisplayName,
				url,
				captionStylesUrl,
			} = elementLibrary;
			const normalizedUrl = new URL(url as string).href;
			if (elementLibraryUrls.has(normalizedUrl)) {
				continue;
			}

			const displayName =
				typeof rawDisplayName === 'string' ? rawDisplayName.trim() : null;
			value = {
				url: normalizedUrl,
				...(displayName === null ? {} : {displayName}),
				...(captionStylesUrl === undefined
					? {}
					: {captionStylesUrl: new URL(captionStylesUrl as string).href}),
			};
			elementLibraryUrls.add(normalizedUrl);
		}

		const serializedValue = JSON.stringify(value)
			.replaceAll('\u2028', '\\u2028')
			.replaceAll('\u2029', '\\u2029');
		const statement = parseConfigAst(
			`${configBinding}.${setter}(${serializedValue});`,
		).program.body[0];
		const separator = updatedConfig.endsWith('\n') ? '' : lineTerminator;
		updatedConfig += `${separator}${
			recast.prettyPrint(statement, {
				lineTerminator,
				quote: 'single',
				useTabs: true,
			}).code
		}${lineTerminator}`;
		changed = true;
	}

	return changed ? updatedConfig : configContents;
};
