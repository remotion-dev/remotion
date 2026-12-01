import {existsSync, readdirSync, readFileSync} from 'node:fs';
import {homedir} from 'node:os';
import path from 'node:path';
import type {LogLevel} from '@remotion/renderer';
import {BrowserSafeApis} from '@remotion/renderer/client';
import {StudioServerInternals} from '@remotion/studio-server';
import type {
	SourceFileVersion,
	StudioRuntimeConfig,
} from '@remotion/studio-shared';
import {getConfigFileChangeMessage} from '@remotion/studio-shared';
import {chalk} from './chalk';
import {ConfigInternals} from './config';
import {
	classifyConfigFileChange,
	makeConfigFileFingerprints,
	type ConfigFileFingerprints,
} from './config-file-change';
import {
	type ConfigReloadPending,
	watchConfigFileForReloads,
} from './config-reload';
import {convertEntryPointToServeUrl} from './convert-entry-point-to-serve-url';
import {parseRemotionSkillVersion} from './detect-outdated-remotion-skills';
import {findEntryPoint} from './entry-point';
import {
	getLoadedConfigFile,
	getLoadedConfigFileCode,
	reloadConfig,
} from './get-config-file-name';
import {getEnvironmentVariables} from './get-env';
import {getGitSource} from './get-github-repository';
import {getInputProps} from './get-input-props';
import {getRenderDefaults} from './get-render-defaults';
import {Log} from './log';
import {getParsedCli} from './parsed-cli';
import {
	addJob,
	cancelJob,
	getRenderQueue,
	removeJob,
} from './render-queue/queue';
import {
	getRestartStudioProcessArgs,
	restartStudioProcess,
} from './restart-studio-process';

const {
	binariesDirectoryOption,
	publicDirOption,
	disableGitSourceOption,
	enableCrossSiteIsolationOption,
	askAIOption,
	interactivityOption,
	keyboardShortcutsOption,
	canvasTabsOption,
	forceNewStudioOption,
	experimentalKeepAudioContextAliveOption,
	sequenceActivityLimitOption,
	numberOfSharedAudioTagsOption,
	audioLatencyHintOption,
	ipv4Option,
	rspackOption,
	webpackPollOption,
	noOpenOption,
	portOption,
	browserArgsOption,
	browserOption,
	previewSampleRateOption,
	defaultCodingAgentOption,
	doubleClickActionOption,
	defaultEditorOption,
	defaultPremountInSecondsOption,
	showDiagnosticsOption,
	showLayerFrameNumbersOption,
	preservePitchOnPlaybackOption,
	highContrastOption,
	showPremountingOption,
	publicLicenseKeyOption,
	beepOnFinishOption,
	logLevelOption,
} = BrowserSafeApis.options;

export const studioCommand = async (
	remotionRoot: string,
	args: string[],
	logLevel: LogLevel,
) => {
	const parsedCli = getParsedCli();
	const {file, reason} = findEntryPoint({
		args,
		remotionRoot,
		logLevel,
		allowDirectory: false,
		firstArgCanBeCompositionId: false,
	});

	Log.verbose(
		{indent: false, logLevel},
		'Entry point:',
		file,
		'reason:',
		reason,
	);

	if (!file) {
		Log.error(
			{indent: false, logLevel},
			'No Remotion entrypoint was found. Specify an additional argument manually:',
		);
		Log.error({indent: false, logLevel}, '  npx remotion studio src/index.ts');
		Log.error(
			{indent: false, logLevel},
			'See https://www.remotion.dev/docs/register-root for more information.',
		);
		process.exit(1);
	}

	const projectSkills = path.join(remotionRoot, '.claude', 'skills');
	const globalSkills = path.join(
		process.env.CLAUDE_CONFIG_DIR || path.join(homedir(), '.claude'),
		'skills',
	);
	try {
		if (projectSkills !== globalSkills && existsSync(projectSkills)) {
			const shadowedSkills = readdirSync(projectSkills).filter((name) => {
				const projectSkill = path.join(projectSkills, name, 'SKILL.md');
				const globalSkill = path.join(globalSkills, name, 'SKILL.md');
				if (
					!name.startsWith('remotion-') ||
					!existsSync(projectSkill) ||
					!existsSync(globalSkill)
				) {
					return false;
				}

				const projectVersion = parseRemotionSkillVersion(
					readFileSync(projectSkill, 'utf8'),
				);
				return (
					projectVersion === null ||
					projectVersion !==
						parseRemotionSkillVersion(readFileSync(globalSkill, 'utf8'))
				);
			});
			if (shadowedSkills.length > 0) {
				const plural = shadowedSkills.length > 1;
				Log.warn(
					{indent: false, logLevel},
					`Claude Code uses the global skill${plural ? 's' : ''} ${shadowedSkills.join(', ')} from ${globalSkills} and ignores this project's ${plural ? 'copies' : 'copy'}. Update or remove the global ${plural ? 'copies' : 'copy'}. If installed with "npx skills add -g", ${plural ? 'they are symlinks' : 'it is a symlink'} to ${path.join(homedir(), '.agents', 'skills')}.`,
				);
			}
		}
	} catch {
		// Never block Studio startup because of an unreadable skills directory.
	}

	const desiredPort =
		portOption.getValue({commandLine: parsedCli}).value ??
		ConfigInternals.getStudioPort() ??
		null;

	const fullEntryPath = convertEntryPointToServeUrl(file);

	StudioServerInternals.setFileWatcherRegistry(
		StudioServerInternals.createFileWatcherRegistry(),
	);

	const configFile = getLoadedConfigFile();
	let inputProps = getInputProps(
		(newProps) => {
			StudioServerInternals.waitForLiveEventsListener().then((listener) => {
				inputProps = newProps;
				listener.sendEventToClient({
					type: 'new-input-props',
					newProps,
				});
			});
		},
		logLevel,
		parsedCli,
	);
	let envVariables = getEnvironmentVariables(
		(newEnvVariables) => {
			StudioServerInternals.waitForLiveEventsListener().then((listener) => {
				envVariables = newEnvVariables;
				listener.sendEventToClient({
					type: 'new-env-variables',
					newEnvVariables,
				});
			});
		},
		logLevel,
		false,
		parsedCli,
	);

	const binariesDirectory = binariesDirectoryOption.getValue({
		commandLine: parsedCli,
	}).value;

	const disableGitSource = disableGitSourceOption.getValue({
		commandLine: parsedCli,
	}).value;

	const relativePublicDir = publicDirOption.getValue({
		commandLine: parsedCli,
	}).value;
	const rendererPort = ConfigInternals.getRendererPortFromConfigFile();

	const enableCrossSiteIsolation = enableCrossSiteIsolationOption.getValue({
		commandLine: parsedCli,
	}).value;

	const gitSource = getGitSource({remotionRoot, disableGitSource, logLevel});

	const useRspack = rspackOption.getValue({commandLine: parsedCli}).value;
	const bundlerOverride = ConfigInternals.getBundlerOverrideFn();
	const rspackOverride = ConfigInternals.getRspackOverrideFn();
	const webpackOverride = ConfigInternals.getWebpackOverrideFn();

	Log.verbose(
		{indent: false, logLevel},
		`Using ${useRspack ? 'Rspack' : 'Webpack'} bundler.`,
	);

	const getStudioRuntimeConfig = (): StudioRuntimeConfig => {
		const configuredEditor = defaultEditorOption.getValue({
			commandLine: parsedCli,
		}).value;

		const sequenceActivityLimit = sequenceActivityLimitOption.getValue({
			commandLine: parsedCli,
		}).value;
		const configuredSequenceActivityLimit =
			sequenceActivityLimitOption.getConfigValue();

		return {
			preferredEffectBackend:
				BrowserSafeApis.options.preferredEffectBackendOption.getValue({
					commandLine: parsedCli,
				}).value,
			maxTimelineTracks: ConfigInternals.getMaxTimelineTracks(),
			defaultPremountInSeconds: defaultPremountInSecondsOption.getValue({
				commandLine: parsedCli,
			}).value,
			highContrast: highContrastOption.getValue({commandLine: parsedCli}),
			doubleClickAction: doubleClickActionOption.getValue({
				commandLine: parsedCli,
			}),
			showPremounting: showPremountingOption.getValue({
				commandLine: parsedCli,
			}).value,
			preservePitchOnPlayback: preservePitchOnPlaybackOption.getValue({
				commandLine: parsedCli,
			}).value,
			showDiagnostics: showDiagnosticsOption.getValue({commandLine: parsedCli}),
			showLayerFrameNumbers: showLayerFrameNumbersOption.getValue({
				commandLine: parsedCli,
			}).value,
			keyboardShortcuts: ConfigInternals.getKeyboardShortcuts(),
			askAIEnabled: askAIOption.getValue({
				commandLine: parsedCli,
			}).value,
			elementLibraries: ConfigInternals.getElementLibraries(),
			sequenceActivityLimit:
				sequenceActivityLimit === Infinity ? null : sequenceActivityLimit,
			interactivityEnabled: interactivityOption.getValue({
				commandLine: parsedCli,
			}).value,
			keyboardShortcutsEnabled: keyboardShortcutsOption.getValue({
				commandLine: parsedCli,
			}).value,
			bufferStateDelayInMilliseconds:
				ConfigInternals.getBufferStateDelayInMilliseconds(),
			defaultCodingAgent: defaultCodingAgentOption.getValue({
				commandLine: parsedCli,
			}).value,
			defaultEditor:
				typeof configuredEditor === 'object' ? 'custom' : configuredEditor,
			publicLicenseKey: publicLicenseKeyOption.getValue({
				commandLine: parsedCli,
			}).value,
			canvasTabsEnabled: canvasTabsOption.getValue({
				commandLine: parsedCli,
			}).value,
			configFileStudioSettings:
				configFile === null
					? null
					: {
							showDiagnostics: showDiagnosticsOption.getConfigValue(),
							highContrast: highContrastOption.getConfigValue(),
							doubleClickAction: doubleClickActionOption.getConfigValue(),
							preservePitchOnPlayback:
								preservePitchOnPlaybackOption.getConfigValue(),
							showLayerFrameNumbers:
								showLayerFrameNumbersOption.getConfigValue(),
							showPremounting: showPremountingOption.getConfigValue(),
							defaultPremountInSeconds:
								defaultPremountInSecondsOption.getConfigValue(),
							askAIEnabled: askAIOption.getConfigValue(),
							audioLatencyHint: audioLatencyHintOption.getConfigValue(),
							beepOnFinish: beepOnFinishOption.getConfigValue(),
							enableCrossSiteIsolation:
								enableCrossSiteIsolationOption.getConfigValue(),
							sequenceActivityLimit:
								configuredSequenceActivityLimit === Infinity
									? null
									: configuredSequenceActivityLimit,
							interactivityEnabled: interactivityOption.getConfigValue(),
							keyboardShortcutsEnabled:
								keyboardShortcutsOption.getConfigValue(),
							logLevel: logLevelOption.getConfigValue(),
							maxTimelineTracks:
								StudioServerInternals.getConfiguredMaxTimelineTracks(),
							numberOfSharedAudioTags:
								numberOfSharedAudioTagsOption.getConfigValue(),
							rspack: rspackOption.getConfigValue(),
							canvasTabsEnabled: canvasTabsOption.getConfigValue(),
						},
		};
	};

	const getNumberOfAudioTags = () =>
		numberOfSharedAudioTagsOption.getValue({commandLine: parsedCli}).value;
	const getAudioLatencyHint = () =>
		audioLatencyHintOption.getValue({commandLine: parsedCli}).value;
	const getExperimentalKeepAudioContextAlive = () =>
		experimentalKeepAudioContextAliveOption.getValue({
			commandLine: parsedCli,
		}).value;
	const getPreviewSampleRate = () =>
		previewSampleRateOption.getValue({commandLine: parsedCli}).value;
	const getDefaultCodingAgent = () =>
		defaultCodingAgentOption.getValue({commandLine: parsedCli}).value;
	const getDefaultEditor = () =>
		defaultEditorOption.getValue({commandLine: parsedCli}).value;

	const startupConfigCode = getLoadedConfigFileCode();
	if (configFile && startupConfigCode !== null) {
		let startupConfigFingerprints: ConfigFileFingerprints | null = null;
		const sendConfigFileReloadError = (
			errorMessage: string,
			sourceVersion: SourceFileVersion | null,
		) => {
			StudioServerInternals.waitForLiveEventsListener().then((listener) => {
				listener.sendEventToClient({
					type: 'config-file-reload-failed',
					errorMessage,
					sourceVersion,
				});
			});
		};

		const runReload = async ({
			originatorClientId,
			sourceVersion,
		}: ConfigReloadPending) => {
			try {
				const reloadResult = await reloadConfig({
					resetConfigOptions: ConfigInternals.resetConfigOptions,
					getConfigSnapshot: async (currentConfigCode) => {
						startupConfigFingerprints ??=
							makeConfigFileFingerprints(startupConfigCode);
						const configFileChangeType = classifyConfigFileChange({
							currentCode: currentConfigCode,
							startupFingerprints: startupConfigFingerprints,
						});

						return {
							changeType: configFileChangeType,
							renderDefaults: getRenderDefaults(logLevel, parsedCli, 'both'),
							studioRuntimeConfig: getStudioRuntimeConfig(),
							editorName: await StudioServerInternals.getEditorName({
								getDefaultEditor,
								logLevel,
							}),
						};
					},
				});
				if (reloadResult.type === 'no-config') {
					return;
				}

				if (reloadResult.type === 'error') {
					sendConfigFileReloadError(reloadResult.errorMessage, sourceVersion);
					return;
				}

				const {changeType, renderDefaults, studioRuntimeConfig, editorName} =
					reloadResult.value;
				const message = getConfigFileChangeMessage(changeType);

				Log.info({indent: false, logLevel}, chalk.blue(message));
				StudioServerInternals.waitForLiveEventsListener().then((listener) => {
					listener.sendEventToClient({
						type: 'config-file-changed',
						changeType,
						originatorClientId,
						sourceVersion,
						renderDefaults,
						studioRuntimeConfig,
						editorName,
					});
				});
			} catch (error) {
				const errorMessage =
					error instanceof Error ? error.message : String(error);
				Log.error({indent: false, logLevel: 'error'}, errorMessage);
				sendConfigFileReloadError(errorMessage, sourceVersion);
			}
		};

		watchConfigFileForReloads({configFile, reload: runReload});
	}

	const result = await StudioServerInternals.startStudio({
		previewEntry: require.resolve('@remotion/studio/previewEntry'),
		browserArgs:
			browserArgsOption.getValue({commandLine: parsedCli}).value ?? '',
		browserFlag: browserOption.getValue({commandLine: parsedCli}).value ?? '',
		logLevel,
		shouldOpenBrowser: !noOpenOption.getValue({commandLine: parsedCli}).value,
		fullEntryPath,
		getCurrentInputProps: () => inputProps,
		getEnvVariables: () => envVariables,
		desiredPort,
		remotionRoot,
		relativePublicDir,
		bundlerOverride,
		rspackOverride,
		webpackOverride,
		poll: webpackPollOption.getValue({commandLine: parsedCli}).value,
		getRenderDefaults: () => getRenderDefaults(logLevel, parsedCli, 'both'),
		getRenderQueue,
		getNumberOfAudioTags,
		queueMethods: {
			addJob: (options) =>
				addJob({
					...options,
					fixedConfig: {
						bundlerOverride,
						publicDir: relativePublicDir,
						rendererPort,
						rspackOverride,
						rspack: useRspack,
						webpackOverride,
					},
				}),
			cancelJob,
			removeJob,
		},
		gitSource,
		binariesDirectory,
		forceIPv4: ipv4Option.getValue({commandLine: parsedCli}).value,
		getAudioLatencyHint,
		getExperimentalKeepAudioContextAlive,
		getPreviewSampleRate,
		getDefaultCodingAgent,
		getDefaultEditor,
		enableCrossSiteIsolation,
		forceNew: forceNewStudioOption.getValue({commandLine: parsedCli}).value,
		rspack: useRspack,
		getStudioRuntimeConfig,
		configFile,
	});

	if (result.type !== 'restarted') {
		return;
	}

	await restartStudioProcess({
		command: process.execPath,
		args: getRestartStudioProcessArgs({
			argv: process.argv,
			execArgv: process.execArgv,
			port: result.port,
		}),
	});
};
