import {CodemodsInternals} from '@remotion/codemods';
import {
	browserStudioConfigSetters,
	type BrowserStudioOperations,
	type EventSourceEvent,
	type SourceFileVersion,
} from '@remotion/studio-shared';
import {createBrowserStudioConfig} from './browser-studio-config';
import {getProjectConfigPath} from './browser-studio-project-controller';
import {evaluateBrowserStudioConfig} from './evaluate-browser-studio-config';
import type {VirtualProject} from './types';

type LoadedConfig = Awaited<ReturnType<typeof evaluateBrowserStudioConfig>>;

export const createBrowserStudioConfigController = ({
	getProject,
	writeConfig,
	emitEvent,
}: {
	getProject: () => VirtualProject;
	writeConfig: (path: string, contents: string) => SourceFileVersion | null;
	emitEvent: (event: EventSourceEvent) => void;
}) => {
	let current: {
		path: string;
		files: VirtualProject['files'];
		config: LoadedConfig | null;
		worker: Worker;
		readOnly: boolean;
	} | null = null;
	let generation = 0;

	const publish = (
		config: LoadedConfig,
		originatorClientId: string | null,
		sourceVersion: SourceFileVersion | null,
	) => {
		emitEvent({
			type: 'config-file-changed',
			changeType: 'runtime',
			editorName: null,
			originatorClientId,
			sourceVersion,
			renderDefaults: config.renderDefaults,
			studioRuntimeConfig: config.studioRuntimeConfig,
		});
	};

	const updateConfig: NonNullable<
		BrowserStudioOperations['updateConfig']
	> = async (input) => {
		const previous = current;
		if (!previous?.config || previous.readOnly) {
			return {
				success: false,
				reason: 'Cannot edit this project’s Remotion config.',
			};
		}

		try {
			const updates = structuredClone(input.updates);
			const error = CodemodsInternals.validateConfigUpdates(updates);
			if (error !== null) {
				return {success: false, reason: error};
			}

			const supported: readonly string[] = browserStudioConfigSetters;
			for (const {setter} of updates) {
				if (!supported.includes(setter)) {
					return {
						success: false,
						reason: `Config.${setter}() is unavailable in remotion.new.`,
					};
				}
			}

			const project = getProject();
			const path = getProjectConfigPath(project);
			const configContents = project.files[path] ?? '';
			const contents = CodemodsInternals.updateConfigFile({
				configContents,
				existingElementLibraryUrls:
					previous.config.studioRuntimeConfig.elementLibraries.map(
						({url}) => url,
					),
				updates,
			});

			if (contents === configContents) {
				if (
					updates.some(
						({setter, type}) =>
							setter === 'addElementLibrary' && type === 'delete',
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

			const config = await evaluateBrowserStudioConfig(
				previous.worker,
				contents,
			);
			const latest = getProject();
			if (
				current !== previous ||
				getProjectConfigPath(latest) !== path ||
				latest.files[path] !== project.files[path] ||
				config.dependencies.some(
					(file) => latest.files[file] !== project.files[file],
				)
			) {
				return {
					success: false,
					reason: 'The Remotion config changed while saving. Please try again.',
				};
			}

			const sourceVersion = writeConfig(path, contents);
			current = {...previous, config, path, files: getProject().files};
			publish(config, input.clientId, sourceVersion);
			return {success: true, sourceVersion};
		} catch (err) {
			return {
				success: false,
				reason: err instanceof Error ? err.message : String(err),
			};
		}
	};

	return {
		load: async (worker: Worker, readOnly: boolean) => {
			const project = getProject();
			const path = getProjectConfigPath(project);
			const session = {path, files: project.files, worker, readOnly};
			const id = ++generation;
			current = null;
			try {
				const config = await evaluateBrowserStudioConfig(
					worker,
					project.files[path],
				);
				if (generation === id) current = {...session, config};
				return {...config, error: null};
			} catch (err) {
				if (generation === id) current = {...session, config: null};
				const defaults = createBrowserStudioConfig({
					maxConcurrency: navigator.hardwareConcurrency || 1,
				}).getConfig();
				return {
					...defaults,
					error: `Could not load ${path}: ${err instanceof Error ? err.message : String(err)}`,
				};
			}
		},
		dispose: () => {
			generation++;
			current = null;
		},
		get updateConfig() {
			return current?.config && !current.readOnly ? updateConfig : null;
		},
		refresh: async (worker: Worker) => {
			const previous = current;
			if (!previous || worker !== previous.worker) return false;
			const project = getProject();
			const path = getProjectConfigPath(project);
			const {files} = project;
			const id = ++generation;
			if (
				path === previous.path &&
				(previous.config
					? [path, ...previous.config.dependencies].every(
							(file) => files[file] === previous.files[file],
						)
					: files === previous.files)
			) {
				return false;
			}

			try {
				const config = await evaluateBrowserStudioConfig(worker, files[path]);
				if (current !== previous || generation !== id) return false;
				current = {...previous, path, files, config};
				publish(config, null, null);
				return true;
			} catch (err) {
				if (current !== previous || generation !== id) return false;
				emitEvent({
					type: 'config-file-reload-failed',
					errorMessage: err instanceof Error ? err.message : String(err),
					sourceVersion: null,
				});
				return false;
			}
		},
	};
};
