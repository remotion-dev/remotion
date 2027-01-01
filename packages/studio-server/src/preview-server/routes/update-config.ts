import {readFileSync} from 'node:fs';
import {CodemodsInternals} from '@remotion/codemods';
import {defaultCodingAgentIds, defaultEditorIds} from '@remotion/renderer';
import {doubleClickActions} from '@remotion/renderer/client';
import type {
	StudioRuntimeConfig,
	UpdateConfigRequest,
	UpdateConfigResponse,
} from '@remotion/studio-shared';
import {writeFileAndNotifyFileWatchers} from '../../file-watcher';
import {getAvailableEditors} from '../../helpers/editor-registry';
import type {ApiHandler} from '../api-types';

export const {updateConfigFile}: typeof CodemodsInternals = CodemodsInternals;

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

	const validationError = CodemodsInternals.validateConfigUpdates(
		input.updates,
	);
	if (validationError !== null) {
		return {success: false, reason: validationError};
	}

	for (const update of input.updates) {
		if (update.type !== 'set') {
			continue;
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
