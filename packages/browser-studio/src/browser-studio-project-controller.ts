import {CodemodsInternals} from '@remotion/codemods';
import type {
	BrowserStudioOperations,
	EventSourceEvent,
	SequenceNodePathMutation,
	SequenceNodePathRemapping,
	SourceHistoryEntry,
	SourceHistorySnapshot,
	UndoRedoNavigation,
	WriteStaticFileRequest,
} from '@remotion/studio-shared';
import {
	collectBrowserStudioProjectStorageGarbage,
	createBrowserStudioProjectStorage,
	getBrowserStudioStoredPublicFile,
	writeBrowserStudioStoredPublicFile,
} from './opfs-public-files';
import type {
	BrowserStudioProjectStorage,
	BrowserStudioStoredPublicFile,
	VirtualProject,
	VirtualProjectPublicFile,
} from './types';

const {findSearchPosition} = CodemodsInternals;

type ProjectNodePathMutationFiles = SequenceNodePathMutation['files'];

type HistoryEntry = SourceHistoryEntry & {
	before: VirtualProject;
	after: VirtualProject;
	publicFilePaths: string[];
	nodePathMutationFiles: ProjectNodePathMutationFiles | null;
	undoRedoNavigation: UndoRedoNavigation | null;
};

type ProjectMutation = {
	mutate: (project: VirtualProject) => VirtualProject;
	nodePathMutationFiles: ProjectNodePathMutationFiles | null;
	timelineSelection: SequenceNodePathMutation['timelineSelection'];
	undoRedoNavigation: UndoRedoNavigation | null;
};

const MAX_HISTORY_ENTRIES = 100;

const imageMimeTypes = new Map([
	['.apng', 'image/png'],
	['.avif', 'image/avif'],
	['.gif', 'image/gif'],
	['.png', 'image/png'],
	['.svg', 'image/svg+xml'],
	['.webp', 'image/webp'],
]);

const onlySourceLocationsChanged = (files: ProjectNodePathMutationFiles) => {
	return (
		files.length > 0 &&
		files.every(
			({remappings}) =>
				remappings.length > 0 &&
				remappings.every(
					({oldNodePath, newNodePath, sourceLocations}) =>
						sourceLocations &&
						JSON.stringify(oldNodePath) === JSON.stringify(newNodePath),
				),
		)
	);
};

const isStoredPublicFile = (
	contents: VirtualProjectPublicFile,
): contents is BrowserStudioStoredPublicFile =>
	typeof contents === 'object' &&
	!(contents instanceof Uint8Array) &&
	contents.type === 'stored';

const normalizePublicFilePath = (path: string) => {
	const withoutLeadingSlash = path.startsWith('/') ? path.slice(1) : path;

	if (
		withoutLeadingSlash.length === 0 ||
		withoutLeadingSlash.includes('\\') ||
		withoutLeadingSlash.includes('\0') ||
		withoutLeadingSlash
			.split('/')
			.some((segment) => segment === '' || segment === '.' || segment === '..')
	) {
		throw new Error(`Invalid public file path: ${path}`);
	}

	return withoutLeadingSlash;
};

export const getCanonicalPublicFiles = (project: VirtualProject) => {
	const canonicalFiles: Record<string, VirtualProjectPublicFile> =
		Object.create(null);

	for (const [path, contents] of Object.entries(project.publicFiles ?? {})) {
		const canonicalPath = normalizePublicFilePath(path);
		if (Object.hasOwn(canonicalFiles, canonicalPath)) {
			throw new Error(`Multiple public files resolve to ${canonicalPath}`);
		}

		canonicalFiles[canonicalPath] = contents;
	}

	return canonicalFiles;
};

export const getProjectPackageJsonPath = (project: VirtualProject) => {
	const root = project.rootDir.replaceAll('\\', '/').replace(/\/$/, '');
	const path = `${root}/package.json`;
	return (
		Object.keys(project.files).find(
			(file) => file.replaceAll('\\', '/') === path,
		) ?? path
	);
};

const arePublicFileContentsEqual = (
	left: VirtualProjectPublicFile | undefined,
	right: VirtualProjectPublicFile | undefined,
) => {
	if (left === right) {
		return true;
	}

	if (left && right && isStoredPublicFile(left) && isStoredPublicFile(right)) {
		return (
			left.key === right.key &&
			left.lastModified === right.lastModified &&
			left.sizeInBytes === right.sizeInBytes
		);
	}

	if (
		typeof left === 'string' ||
		typeof right === 'string' ||
		!(left instanceof Uint8Array) ||
		!(right instanceof Uint8Array)
	) {
		return false;
	}

	if (!left || !right || left.length !== right.length) {
		return false;
	}

	return left.every((value, index) => value === right[index]);
};

const areStringRecordsEqual = (
	left: Record<string, string>,
	right: Record<string, string>,
) => {
	const leftEntries = Object.entries(left);
	if (leftEntries.length !== Object.keys(right).length) {
		return false;
	}

	return leftEntries.every(([path, contents]) => right[path] === contents);
};

const arePublicFileRecordsEqual = (
	left: Record<string, VirtualProjectPublicFile> | undefined,
	right: Record<string, VirtualProjectPublicFile> | undefined,
) => {
	const leftEntries = Object.entries(left ?? {});
	if (leftEntries.length !== Object.keys(right ?? {}).length) {
		return false;
	}

	return leftEntries.every(([path, contents]) =>
		arePublicFileContentsEqual(contents, right?.[path]),
	);
};

export const areBrowserStudioProjectsEqual = (
	left: VirtualProject,
	right: VirtualProject,
) => {
	if (left === right) {
		return true;
	}

	return (
		left.entryPoint === right.entryPoint &&
		left.rootDir === right.rootDir &&
		left.publicFileStorage?.directoryName ===
			right.publicFileStorage?.directoryName &&
		areStringRecordsEqual(left.files, right.files) &&
		arePublicFileRecordsEqual(left.publicFiles, right.publicFiles)
	);
};

const getChangedPublicFilePaths = (
	previousProject: VirtualProject,
	nextProject: VirtualProject,
) => {
	const previous = getCanonicalPublicFiles(previousProject);
	const next = getCanonicalPublicFiles(nextProject);
	const paths = new Set([...Object.keys(previous), ...Object.keys(next)]);

	return [...paths].filter(
		(path) => !arePublicFileContentsEqual(previous[path], next[path]),
	);
};

const encodePublicFilePath = (path: string) =>
	path
		.split('/')
		.map((segment) => encodeURIComponent(segment))
		.join('/');

export const getBrowserStudioStaticFiles = ({
	getSrc,
	lastModifiedByPath,
	project,
}: {
	getSrc:
		| ((
				name: string,
				contents: VirtualProjectPublicFile,
				project: VirtualProject,
		  ) => Promise<string> | string)
		| null;
	lastModifiedByPath: ReadonlyMap<string, number> | null;
	project: VirtualProject;
}) => {
	return Promise.all(
		Object.entries(getCanonicalPublicFiles(project)).map(
			async ([name, contents]) => ({
				lastModified:
					lastModifiedByPath === null
						? isStoredPublicFile(contents)
							? contents.lastModified
							: 0
						: (lastModifiedByPath.get(name) ?? 0),
				name,
				sizeInBytes:
					typeof contents === 'string'
						? new TextEncoder().encode(contents).byteLength
						: contents instanceof Uint8Array
							? contents.byteLength
							: contents.sizeInBytes,
				src:
					getSrc === null
						? `/${encodePublicFilePath(name)}`
						: await getSrc(name, contents, project),
			}),
		),
	);
};

export const createBrowserStudioPublicFileManager = ({
	createObjectUrl,
	revokeObjectUrl,
}: {
	createObjectUrl: ((blob: Blob) => string) | null;
	revokeObjectUrl: ((url: string) => void) | null;
}) => {
	const resolvedCreateObjectUrl =
		createObjectUrl === null
			? (blob: Blob) => URL.createObjectURL(blob)
			: createObjectUrl;
	const resolvedRevokeObjectUrl =
		revokeObjectUrl === null
			? (url: string) => URL.revokeObjectURL(url)
			: revokeObjectUrl;
	const objectUrls = new Map<
		string,
		{contents: VirtualProjectPublicFile; url: string}
	>();

	const getObjectUrl = async (
		name: string,
		contents: VirtualProjectPublicFile,
		project: VirtualProject,
	) => {
		const existing = objectUrls.get(name);
		if (arePublicFileContentsEqual(existing?.contents, contents)) {
			return existing!.url;
		}

		if (existing) {
			resolvedRevokeObjectUrl(existing.url);
		}

		const blob = isStoredPublicFile(contents)
			? await getBrowserStudioStoredPublicFile({
					file: contents,
					storage:
						project.publicFileStorage ??
						(() => {
							throw new Error(
								`Stored public file ${name} has no project storage`,
							);
						})(),
				})
			: new Blob([
					typeof contents === 'string' ? contents : contents.slice().buffer,
				]);
		const extension = name.slice(name.lastIndexOf('.')).toLowerCase();
		const mimeType = imageMimeTypes.get(extension);
		const url = resolvedCreateObjectUrl(
			mimeType ? blob.slice(0, blob.size, mimeType) : blob,
		);
		objectUrls.set(name, {
			contents:
				typeof contents === 'string' || isStoredPublicFile(contents)
					? contents
					: contents.slice(),
			url,
		});
		return url;
	};

	const getStaticFiles = ({
		lastModifiedByPath,
		project,
	}: {
		lastModifiedByPath: ReadonlyMap<string, number> | null;
		project: VirtualProject;
	}) => {
		const currentNames = new Set(Object.keys(getCanonicalPublicFiles(project)));
		for (const [name, entry] of objectUrls) {
			if (!currentNames.has(name)) {
				resolvedRevokeObjectUrl(entry.url);
				objectUrls.delete(name);
			}
		}

		return getBrowserStudioStaticFiles({
			getSrc: getObjectUrl,
			lastModifiedByPath,
			project,
		});
	};

	return {
		dispose: () => {
			for (const {url} of objectUrls.values()) {
				resolvedRevokeObjectUrl(url);
			}

			objectUrls.clear();
		},
		getStaticFiles,
	};
};

const getFileSource = ({
	fileName,
	project,
}: {
	fileName: string;
	project: VirtualProject;
}) => {
	const withoutQuery = fileName.split(/[?#]/)[0];
	const normalizedFileName = withoutQuery.replace(/\\/g, '/');
	const rootDir = project.rootDir.replace(/\/$/, '');

	const directCandidates = [
		normalizedFileName,
		normalizedFileName.startsWith('/')
			? normalizedFileName
			: `${rootDir}/${normalizedFileName.replace(/^\.\//, '')}`,
	];

	for (const candidate of directCandidates) {
		const contents = project.files[candidate];
		if (contents !== undefined) {
			return contents;
		}
	}

	const matchingEntries = Object.entries(project.files).filter(([path]) => {
		const relativePath = path.startsWith(`${rootDir}/`)
			? path.slice(rootDir.length + 1)
			: path.replace(/^\//, '');
		return (
			normalizedFileName === relativePath ||
			normalizedFileName.endsWith(`/${relativePath}`)
		);
	});

	return matchingEntries.length === 1 ? matchingEntries[0][1] : null;
};

type HistoryMutation<
	Operation extends
		| 'deleteStaticFile'
		| 'renameStaticFile'
		| 'writeStaticFile'
		| 'undo'
		| 'redo',
> = (
	request: Parameters<BrowserStudioOperations[Operation]>[0],
	historyId: string | null,
) => ReturnType<BrowserStudioOperations[Operation]>;

export type StagedBrowserStudioStaticFiles = {
	publicFiles: Record<string, VirtualProjectPublicFile>;
	publicFileStorage: BrowserStudioProjectStorage | undefined;
	cleanupUnusedStorage: () => void;
};

export type BrowserStudioProjectController = {
	applyMutation: (
		mutation: ProjectMutation,
		historyId: string | null,
	) => SequenceNodePathMutation | null;
	applyPackageInstallation: (project: VirtualProject) => void;
	clearPendingHmrEvent: () => void;
	deleteStaticFile: HistoryMutation<'deleteStaticFile'>;
	emitEvent: (event: EventSourceEvent) => void;
	findInFile: BrowserStudioOperations['findInFile'];
	getFileSource: BrowserStudioOperations['getFileSource'];
	getSourceHistory: BrowserStudioOperations['getSourceHistory'];
	redo: HistoryMutation<'redo'>;
	discardRedoHistory: BrowserStudioOperations['discardRedoHistory'];
	resetHistory: () => void;
	renameStaticFile: HistoryMutation<'renameStaticFile'>;
	stageStaticFiles: (
		files: readonly WriteStaticFileRequest[],
	) => Promise<StagedBrowserStudioStaticFiles>;
	subscribeToEvent: BrowserStudioOperations['subscribeToEvent'];
	undo: HistoryMutation<'undo'>;
	writeStaticFile: HistoryMutation<'writeStaticFile'>;
};

export type BrowserStudioStaticFilesGetter = (input: {
	lastModifiedByPath: ReadonlyMap<string, number> | null;
	project: VirtualProject;
}) => Promise<Awaited<ReturnType<typeof getBrowserStudioStaticFiles>>>;

export const createBrowserStudioProjectController = ({
	getStaticFiles,
	getProject,
	onProjectChange,
	sourceVersionSessionId,
}: {
	getStaticFiles: BrowserStudioStaticFilesGetter | null;
	getProject: () => VirtualProject;
	sourceVersionSessionId: string | null;
	onProjectChange: (
		project: VirtualProject,
		metadata: {
			skipSequencePropsUpdate: boolean;
			sourceMutationId: string | null;
		},
	) => void;
}): BrowserStudioProjectController => {
	const resolvedGetStaticFiles: BrowserStudioStaticFilesGetter =
		getStaticFiles === null
			? ({lastModifiedByPath: revisionByPath, project}) =>
					getBrowserStudioStaticFiles({
						getSrc: null,
						lastModifiedByPath: revisionByPath,
						project,
					})
			: getStaticFiles;
	const undoStack: HistoryEntry[] = [];
	const redoStack: HistoryEntry[] = [];
	let historyRevision = 0;
	let lastEditRevision = 0;
	let lastEditId: string | null = null;
	const listeners = new Set<(event: EventSourceEvent) => void>();
	const lastModifiedByPath = new Map<string, number>();
	const pendingHmrEvents: Extract<EventSourceEvent, {type: 'hmr'}>[] = [];
	let publicFileRevision = 0;
	const nodePathMutationSessionId = `${Date.now()}:${Math.random()}`;
	let nodePathMutationCounter = 0;
	const reportAsyncError = (error: unknown) => {
		setTimeout(() => {
			throw error;
		}, 0);
	};

	let garbageCollection = Promise.resolve();
	const queueGarbageCollection = (storage: BrowserStudioProjectStorage) => {
		garbageCollection = garbageCollection
			.then(() => {
				const referencedKeys = new Set<string>();
				const projects = [
					getProject(),
					...undoStack.flatMap((entry) => [entry.before, entry.after]),
					...redoStack.flatMap((entry) => [entry.before, entry.after]),
				];
				for (const project of projects) {
					if (
						project.publicFileStorage?.directoryName !== storage.directoryName
					) {
						continue;
					}

					for (const contents of Object.values(project.publicFiles ?? {})) {
						if (isStoredPublicFile(contents)) {
							referencedKeys.add(contents.key);
						}
					}
				}

				return collectBrowserStudioProjectStorageGarbage({
					referencedKeys,
					storage,
				});
			})
			.catch(reportAsyncError);
	};

	const queueProjectGarbageCollections = (projects: VirtualProject[]) => {
		const storages = new Map<string, BrowserStudioProjectStorage>();
		for (const project of projects) {
			if (project.publicFileStorage) {
				storages.set(
					project.publicFileStorage.directoryName,
					project.publicFileStorage,
				);
			}
		}

		for (const storage of storages.values()) {
			queueGarbageCollection(storage);
		}
	};

	const getSourceHistory = (): SourceHistorySnapshot => ({
		sessionId: sourceVersionSessionId,
		revision: historyRevision,
		lastEditRevision,
		lastEditId,
		undo: undoStack.map(({id, order, operationId}) => ({
			id,
			order,
			operationId,
		})),
		redo: redoStack.map(({id, order, operationId}) => ({
			id,
			order,
			operationId,
		})),
	});

	const getUndoRedoEvent = (): EventSourceEvent => ({
		type: 'undo-redo-stack-changed',
		history: getSourceHistory(),
	});

	const getPublicFilesEvent = async (): Promise<EventSourceEvent> => ({
		type: 'new-public-folder',
		files: await resolvedGetStaticFiles({
			lastModifiedByPath,
			project: getProject(),
		}),
		folderExists: '/public',
	});

	const emit = (event: EventSourceEvent) => {
		if (event.type === 'hmr' && listeners.size === 0) {
			pendingHmrEvents.push(event);
		}

		for (const listener of listeners) {
			listener(event);
		}
	};

	const updatePublicFileRevisions = (
		previousProject: VirtualProject,
		nextProject: VirtualProject,
	) => {
		const changedPaths = getChangedPublicFilePaths(
			previousProject,
			nextProject,
		);
		for (const path of changedPaths) {
			publicFileRevision++;
			lastModifiedByPath.set(path, publicFileRevision);
		}

		return changedPaths.length > 0;
	};

	const commitProject = ({
		previousProject,
		nextProject,
		nodePathMutationFiles,
		timelineSelection,
	}: {
		previousProject: VirtualProject;
		nextProject: VirtualProject;
		nodePathMutationFiles: ProjectNodePathMutationFiles | null;
		timelineSelection: SequenceNodePathMutation['timelineSelection'];
	}): SequenceNodePathMutation | null => {
		const publicFilesChanged = updatePublicFileRevisions(
			previousProject,
			nextProject,
		);
		const nodePathMutation = nodePathMutationFiles
			? {
					mutationId: `${nodePathMutationSessionId}:${++nodePathMutationCounter}`,
					files: nodePathMutationFiles,
					timelineSelection,
				}
			: null;
		if (nodePathMutation) {
			emit({type: 'sequence-node-paths-remapped', mutation: nodePathMutation});
		}

		onProjectChange(nextProject, {
			sourceMutationId: nodePathMutation?.mutationId ?? null,
			skipSequencePropsUpdate:
				nodePathMutationFiles !== null &&
				!onlySourceLocationsChanged(nodePathMutationFiles),
		});
		if (publicFilesChanged) {
			getPublicFilesEvent().then(emit).catch(reportAsyncError);
		}

		emit(getUndoRedoEvent());
		return nodePathMutation;
	};

	const applyProjectMutation = (
		{
			mutate,
			nodePathMutationFiles,
			timelineSelection,
			undoRedoNavigation,
		}: ProjectMutation,
		trackPublicFiles: boolean,
		historyId: string | null,
	) => {
		const before = getProject();
		const after = mutate(before);

		if (after === before) {
			return null;
		}

		const discardedProjects: VirtualProject[] = [];
		lastEditRevision = ++historyRevision;
		const id = historyId ?? `${sourceVersionSessionId}/${historyRevision}`;
		lastEditId = id;
		undoStack.push({
			id,
			operationId: id,
			order: historyRevision,
			before,
			after,
			publicFilePaths: trackPublicFiles
				? getChangedPublicFilePaths(before, after)
				: [],
			nodePathMutationFiles,
			undoRedoNavigation,
		});
		if (undoStack.length > MAX_HISTORY_ENTRIES) {
			const discarded = undoStack.shift();
			if (discarded) {
				discardedProjects.push(discarded.before, discarded.after);
			}
		}

		for (const entry of redoStack) {
			discardedProjects.push(entry.before, entry.after);
		}

		redoStack.length = 0;
		const nodePathMutation = commitProject({
			previousProject: before,
			nextProject: after,
			nodePathMutationFiles,
			timelineSelection,
		});
		queueProjectGarbageCollections(discardedProjects);

		return nodePathMutation;
	};

	const restoreProject = (
		snapshot: VirtualProject,
		publicFilePaths: string[],
	) => {
		const current = getProject();
		const files = {...snapshot.files};
		const packageJsonPath = getProjectPackageJsonPath(current);
		if (Object.hasOwn(current.files, packageJsonPath)) {
			files[packageJsonPath] = current.files[packageJsonPath];
		} else {
			delete files[packageJsonPath];
		}

		const publicFiles = getCanonicalPublicFiles(current);
		const previousFiles = getCanonicalPublicFiles(snapshot);
		// Replay only explicit public-file edits, not stale whole-project snapshots.
		for (const filePath of publicFilePaths) {
			if (Object.hasOwn(previousFiles, filePath)) {
				publicFiles[filePath] = previousFiles[filePath];
			} else {
				delete publicFiles[filePath];
			}
		}

		return {
			...snapshot,
			files,
			publicFiles,
			publicFileStorage: current.publicFileStorage,
		};
	};

	const undo: HistoryMutation<'undo'> = ({expectedEntryId}, historyId) => {
		const entry = undoStack.at(-1);
		if (!entry) {
			return Promise.resolve({success: false, reason: 'Nothing to undo'});
		}

		if (entry.id !== expectedEntryId) {
			return Promise.resolve({
				success: false,
				reason: 'Source history changed',
			});
		}

		undoStack.pop();
		entry.order = ++historyRevision;
		entry.operationId =
			historyId ?? `${sourceVersionSessionId}/${historyRevision}`;
		redoStack.push(entry);
		const files = entry.nodePathMutationFiles?.map((file) => ({
			absolutePath: file.absolutePath,
			remappings: file.remappings.map(
				(remapping): SequenceNodePathRemapping => ({
					oldNodePath: remapping.newNodePath,
					newNodePath: remapping.oldNodePath,
					...(remapping.sourceLocations
						? {
								sourceLocations: {
									before: remapping.sourceLocations.after,
									after: remapping.sourceLocations.before,
								},
							}
						: {}),
					...(remapping.newJsxName === undefined
						? {}
						: {oldJsxName: remapping.newJsxName}),
					...(remapping.oldJsxName === undefined
						? {}
						: {newJsxName: remapping.oldJsxName}),
				}),
			),
		}));
		const nodePathMutation = commitProject({
			previousProject: getProject(),
			nextProject: restoreProject(entry.before, entry.publicFilePaths),
			nodePathMutationFiles: files ?? null,
			timelineSelection: null,
		});
		return Promise.resolve({
			success: true,
			nodePathMutation,
			route: entry.undoRedoNavigation?.undoRoute ?? null,
		});
	};

	const redo: HistoryMutation<'redo'> = ({expectedEntryId}, historyId) => {
		const entry = redoStack.at(-1);
		if (!entry) {
			return Promise.resolve({success: false, reason: 'Nothing to redo'});
		}

		if (entry.id !== expectedEntryId) {
			return Promise.resolve({
				success: false,
				reason: 'Source history changed',
			});
		}

		redoStack.pop();
		entry.order = ++historyRevision;
		entry.operationId =
			historyId ?? `${sourceVersionSessionId}/${historyRevision}`;
		undoStack.push(entry);
		const nodePathMutation = commitProject({
			previousProject: getProject(),
			nextProject: restoreProject(entry.after, entry.publicFilePaths),
			nodePathMutationFiles: entry.nodePathMutationFiles,
			timelineSelection: null,
		});
		return Promise.resolve({
			success: true,
			nodePathMutation,
			route: entry.undoRedoNavigation?.redoRoute ?? null,
		});
	};

	const stageStaticFiles = async (
		files: readonly WriteStaticFileRequest[],
	): Promise<StagedBrowserStudioStaticFiles> => {
		const publicFiles: Record<string, VirtualProjectPublicFile> =
			Object.create(null);
		if (files.length === 0) {
			return {
				publicFiles,
				publicFileStorage: undefined,
				cleanupUnusedStorage: () => undefined,
			};
		}

		const normalized = files.map((file) => ({
			canonicalPath: normalizePublicFilePath(file.filePath),
			contents: file.contents,
		}));
		const currentProject = getProject();
		const storage =
			currentProject.publicFileStorage ??
			(await createBrowserStudioProjectStorage());
		for (const {canonicalPath, contents} of normalized) {
			publicFiles[canonicalPath] = storage
				? await writeBrowserStudioStoredPublicFile({contents, storage})
				: typeof contents === 'string'
					? contents
					: new Uint8Array(contents.slice(0));
		}

		return {
			publicFiles,
			publicFileStorage: storage ?? undefined,
			cleanupUnusedStorage: () => {
				if (storage) {
					queueGarbageCollection(storage);
				}
			},
		};
	};

	return {
		// Source mutations retain assets, just like source-file undo in desktop Studio.
		applyMutation: (mutation, historyId) =>
			applyProjectMutation(mutation, false, historyId),
		applyPackageInstallation: (project) => {
			if (project !== getProject()) {
				onProjectChange(project, {
					sourceMutationId: null,
					skipSequencePropsUpdate: false,
				});
			}
		},
		deleteStaticFile: ({relativePath}, historyId) => {
			try {
				const canonicalPath = normalizePublicFilePath(relativePath);
				const publicFiles = getCanonicalPublicFiles(getProject());
				const existed = publicFiles[canonicalPath] !== undefined;
				if (!existed) {
					return Promise.resolve({success: true, existed: false});
				}

				applyProjectMutation(
					{
						nodePathMutationFiles: null,
						timelineSelection: null,
						undoRedoNavigation: null,
						mutate: (project) => {
							const nextPublicFiles = getCanonicalPublicFiles(project);
							delete nextPublicFiles[canonicalPath];
							return {...project, publicFiles: nextPublicFiles};
						},
					},
					true,
					historyId,
				);
				return Promise.resolve({success: true, existed: true});
			} catch (error) {
				return Promise.reject(error);
			}
		},
		clearPendingHmrEvent: () => {
			pendingHmrEvents.length = 0;
		},
		emitEvent: emit,
		findInFile: (request) => {
			const contents = getFileSource({
				fileName: request.fileName,
				project: getProject(),
			});
			if (contents === null) {
				return Promise.reject(new Error(`Could not find ${request.fileName}`));
			}

			return Promise.resolve(findSearchPosition({...request, contents}));
		},
		getFileSource: (fileName) =>
			Promise.resolve(getFileSource({fileName, project: getProject()})),
		getSourceHistory,
		redo,
		discardRedoHistory: ({sessionId, expectedRevision}) => {
			if (
				sourceVersionSessionId === sessionId &&
				historyRevision === expectedRevision &&
				redoStack.length > 0
			) {
				historyRevision++;
				const discarded = redoStack.splice(0);
				emit(getUndoRedoEvent());
				queueProjectGarbageCollections(
					discarded.flatMap((entry) => [entry.before, entry.after]),
				);
			}

			return Promise.resolve();
		},
		resetHistory: () => {
			if (undoStack.length === 0 && redoStack.length === 0) return;
			historyRevision++;
			const discardedProjects = [
				...undoStack.flatMap((entry) => [entry.before, entry.after]),
				...redoStack.flatMap((entry) => [entry.before, entry.after]),
			];
			undoStack.length = 0;
			redoStack.length = 0;
			emit(getUndoRedoEvent());
			queueProjectGarbageCollections(discardedProjects);
		},
		renameStaticFile: ({oldRelativePath, newRelativePath}, historyId) => {
			try {
				const oldPath = normalizePublicFilePath(oldRelativePath);
				const newPath = normalizePublicFilePath(newRelativePath);
				if (oldPath === newPath) {
					return Promise.resolve({success: true});
				}

				const publicFiles = getCanonicalPublicFiles(getProject());
				if (publicFiles[oldPath] === undefined) {
					throw new Error(`${oldRelativePath} does not exist`);
				}

				if (publicFiles[newPath] !== undefined) {
					throw new Error(`${newRelativePath} already exists`);
				}

				applyProjectMutation(
					{
						nodePathMutationFiles: null,
						timelineSelection: null,
						undoRedoNavigation: null,
						mutate: (project) => {
							const nextPublicFiles = getCanonicalPublicFiles(project);
							nextPublicFiles[newPath] = nextPublicFiles[oldPath];
							delete nextPublicFiles[oldPath];
							return {...project, publicFiles: nextPublicFiles};
						},
					},
					true,
					historyId,
				);
				return Promise.resolve({success: true});
			} catch (error) {
				return Promise.reject(error);
			}
		},
		subscribeToEvent: (listener) => {
			listeners.add(listener);
			listener({
				type: 'init',
				clientId: 'browser-studio',
				history: getSourceHistory(),
				sourceVersionSessionId,
			});
			getPublicFilesEvent()
				.then((event) => {
					if (listeners.has(listener)) {
						listener(event);
					}
				})
				.catch(reportAsyncError);
			for (const event of pendingHmrEvents.splice(0)) {
				listener(event);
			}

			return () => {
				listeners.delete(listener);
			};
		},
		stageStaticFiles,
		undo,
		writeStaticFile: ({contents, filePath}, historyId) => {
			return (async () => {
				const staged = await stageStaticFiles([{contents, filePath}]);
				try {
					applyProjectMutation(
						{
							nodePathMutationFiles: null,
							timelineSelection: null,
							undoRedoNavigation: null,
							mutate: (project) => ({
								...project,
								publicFileStorage:
									staged.publicFileStorage ?? project.publicFileStorage,
								publicFiles: {
									...getCanonicalPublicFiles(project),
									...staged.publicFiles,
								},
							}),
						},
						true,
						historyId,
					);
				} finally {
					staged.cleanupUnusedStorage();
				}
			})();
		},
	};
};
