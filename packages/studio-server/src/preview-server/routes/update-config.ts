import {readFileSync} from 'node:fs';
import * as t from '@babel/types';
import {defaultCodingAgentIds, defaultEditorIds} from '@remotion/renderer';
import {doubleClickActions} from '@remotion/renderer/client';
import {
	configMethodLifecycles,
	type ConfigUpdate,
	type ConfigValue,
	normalizeHttpUrl,
	type StudioRuntimeConfig,
	validateStudioKeyboardShortcuts,
	type UpdateConfigRequest,
	type UpdateConfigResponse,
} from '@remotion/studio-shared';
import * as recast from 'recast';
import {parseAst} from '../../codemods/parse-ast';
import {reorderElementLibraries} from '../../codemods/reorder-element-libraries';
import {updateElementLibrary} from '../../codemods/update-element-library';
import {writeFileAndNotifyFileWatchers} from '../../file-watcher';
import {getCommonJsConfigBinding} from '../../helpers/common-js-config-binding';
import {getAvailableEditors} from '../../helpers/editor-registry';
import {insertImportDeclaration} from '../../helpers/imports';
import type {ApiHandler} from '../api-types';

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

const validateUpdates = (updates: unknown): string | null => {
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

				try {
					const parsedUrl = new URL(update.value);
					if (
						parsedUrl.protocol !== 'http:' &&
						parsedUrl.protocol !== 'https:'
					) {
						return 'Deleting an Element Library requires an HTTP or HTTPS URL.';
					}
				} catch {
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
			if (typeof url !== 'string') {
				return 'Config.addElementLibrary() expects an HTTP or HTTPS URL.';
			}

			try {
				const parsedUrl = new URL(url);
				if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
					return 'Config.addElementLibrary() expects an HTTP or HTTPS URL.';
				}
			} catch {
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
	const edit = updates.find((update) => update.type === 'update');
	if (edit?.type === 'update') {
		return updateElementLibrary({
			configContents,
			previousUrl: edit.previousUrl,
			...edit.value,
			existingUrls: existingElementLibraryUrls,
		});
	}

	const reorder = updates.find((update) => update.type === 'reorder');
	if (reorder?.type === 'reorder') {
		return reorderElementLibraries(configContents, reorder.value);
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
		try {
			elementLibraryUrls.add(new URL(url).href);
		} catch {
			// Runtime config only contains validated URLs.
		}
	}

	let changed = false;
	const ast = parseAst(configContents);
	const lineTerminator = configContents.includes('\r\n') ? '\r\n' : '\n';
	const layoutUpdate = updates.find(
		(update) => update.setter === 'setExperimentalNewLayout',
	);
	const layoutBindings = new Set<string>();
	let configBinding: string | null = null;
	let commonJsBinding: string | null = null;
	for (const statement of ast.program.body) {
		if (layoutUpdate && t.isVariableDeclaration(statement)) {
			for (const declaration of statement.declarations) {
				const name = getCommonJsConfigBinding(declaration);
				if (name !== null) {
					commonJsBinding ??= name;
					layoutBindings.add(name);
				}
			}
		}

		if (
			statement.type !== 'ImportDeclaration' ||
			(layoutUpdate && statement.importKind === 'type') ||
			statement.source.value !== '@remotion/cli/config'
		) {
			continue;
		}

		for (const specifier of statement.specifiers) {
			if (
				specifier.type === 'ImportSpecifier' &&
				(!layoutUpdate || specifier.importKind !== 'type') &&
				specifier.imported.type === 'Identifier' &&
				specifier.imported.name === 'Config'
			) {
				configBinding = specifier.local.name;
				layoutBindings.add(configBinding);
			}
		}
	}

	configBinding ??= commonJsBinding;
	if (configBinding === null && layoutUpdate?.type === 'set') {
		const {scope} = new recast.types.NodePath(ast.program);
		let name = 'Config';
		let suffix = 2;
		while (scope.declares(name) || scope.declaresType(name)) {
			name = `Config${suffix++}`;
		}

		insertImportDeclaration(
			ast,
			t.importDeclaration(
				[t.importSpecifier(t.identifier(name), t.identifier('Config'))],
				t.stringLiteral('@remotion/cli/config'),
			),
		);
		configBinding = name;
	}

	configBinding ??= 'Config';

	recast.types.visit(ast.program, {
		visitExpressionStatement(path) {
			const {expression} = path.node;
			if (
				expression.type !== 'CallExpression' ||
				expression.callee.type !== 'MemberExpression' ||
				expression.callee.computed ||
				expression.callee.object.type !== 'Identifier' ||
				expression.callee.property.type !== 'Identifier'
			) {
				this.traverse(path);
				return;
			}

			const setter = expression.callee.property.name;
			const binding = expression.callee.object.name;
			const deletesLayout =
				layoutUpdate?.type === 'delete' && setter === layoutUpdate.setter;
			if (deletesLayout) {
				const scope = path.scope.lookup(binding);
				if (
					!layoutBindings.has(binding) ||
					scope?.path.node !== ast.program ||
					(path.parent.node.type !== 'Program' &&
						scope.getBindings()[binding].length !== 1)
				) {
					this.traverse(path);
					return;
				}
			} else if (binding !== configBinding) {
				this.traverse(path);
				return;
			}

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
						try {
							const parsedUrl = new URL(urlProperty.value.value);
							if (
								deletedElementLibraryUrl !== null &&
								parsedUrl.href === deletedElementLibraryUrl
							) {
								path.prune();
								changed = true;
								return false;
							}

							if (
								parsedUrl.protocol === 'http:' ||
								parsedUrl.protocol === 'https:'
							) {
								elementLibraryUrls.add(parsedUrl.href);
							}
						} catch {
							// Preserve invalid existing config without treating it as a match.
						}
					}
				}

				this.traverse(path);
				return;
			}

			if (
				setters.has(setter) &&
				(setter !== 'setExperimentalNewLayout' ||
					deletesLayout ||
					path.parent.node.type === 'Program')
			) {
				if (deletesLayout && !Array.isArray(path.parentPath.value)) {
					// Preserve the surrounding condition or loop body.
					path.replace(t.blockStatement([]));
				} else {
					path.prune();
				}

				changed = true;
				return false;
			}

			this.traverse(path);
		},
	});

	let updatedConfig = recast.print(ast, {lineTerminator}).code;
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
		const statement = parseAst(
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

type UpdateConfigHandlerParams = Parameters<
	ApiHandler<UpdateConfigRequest, UpdateConfigResponse>
>[0] & {
	readonly getStudioRuntimeConfig: () => StudioRuntimeConfig;
};

export const updateConfigHandler = async ({
	input,
	configFile,
	getStudioRuntimeConfig,
}: UpdateConfigHandlerParams): Promise<UpdateConfigResponse> => {
	if (configFile === null || configFile === undefined) {
		return {
			success: false,
			reason: 'No Remotion config file was loaded.',
		};
	}

	const validationError = validateUpdates(input.updates);
	if (validationError !== null) {
		return {success: false, reason: validationError};
	}

	for (const update of input.updates) {
		if (update.type !== 'set') {
			continue;
		}

		if (
			update.setter === 'setExperimentalNewLayout' &&
			typeof update.value !== 'boolean'
		) {
			return {
				success: false,
				reason: 'Config.setExperimentalNewLayout() expects a boolean.',
			};
		}

		if (update.setter === 'setKeyboardShortcuts') {
			const keyboardShortcutsError = validateStudioKeyboardShortcuts(
				update.value,
			);
			if (keyboardShortcutsError !== null) {
				return {success: false, reason: keyboardShortcutsError};
			}
		}

		if (
			update.setter === 'setDefaultCodingAgent' &&
			(typeof update.value !== 'string' ||
				!defaultCodingAgentIds.includes(
					update.value as (typeof defaultCodingAgentIds)[number],
				))
		) {
			return {
				success: false,
				reason: `Unknown coding agent: ${JSON.stringify(update.value)}`,
			};
		}

		if (
			update.setter === 'setDoubleClickAction' &&
			!doubleClickActions.some(({value}) => value === update.value)
		) {
			return {
				success: false,
				reason: `Unknown double-click action: ${JSON.stringify(update.value)}`,
			};
		}

		if (update.setter === 'setDefaultEditor') {
			if (
				typeof update.value !== 'string' ||
				!defaultEditorIds.includes(
					update.value as (typeof defaultEditorIds)[number],
				)
			) {
				return {
					success: false,
					reason: `Unknown editor: ${JSON.stringify(update.value)}`,
				};
			}

			const installedEditors = await getAvailableEditors();
			if (!installedEditors.some(({id}) => id === update.value)) {
				return {
					success: false,
					reason: 'The selected editor is not installed.',
				};
			}
		}

		if (
			update.setter === 'setPublicLicenseKey' &&
			(typeof update.value !== 'string' ||
				(update.value !== 'free-license' &&
					!update.value.startsWith('rm_pub_')))
		) {
			return {
				success: false,
				reason:
					'The public license key must start with "rm_pub_" or be "free-license".',
			};
		}
	}

	const configContents = readFileSync(configFile, 'utf8');
	const updatedConfig = updateConfigFile({
		configContents,
		existingElementLibraryUrls: getStudioRuntimeConfig().elementLibraries.map(
			({url}) => url,
		),
		updates: input.updates,
	});
	if (updatedConfig === configContents) {
		if (
			input.updates.some(
				(update) =>
					update.setter === 'addElementLibrary' && update.type === 'delete',
			)
		) {
			return {
				success: false,
				reason:
					'Could not find a matching literal Element Library URL in the config file.',
			};
		}

		return {success: true, sourceVersion: null};
	}

	const sourceVersion = writeFileAndNotifyFileWatchers({
		file: configFile,
		content: updatedConfig,
		originatorClientId: input.clientId,
		metadata: null,
	});

	return {success: true, sourceVersion};
};
