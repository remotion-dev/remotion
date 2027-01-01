import {readdir, readFile} from 'node:fs/promises';
import {homedir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {RenderInternals} from '@remotion/renderer';

// Antigravity's project parameter requires a saved project ID.
const findAntigravityProject = async (projectPath: string) => {
	const directory = path.join(homedir(), '.gemini', 'config', 'projects');
	const entries = await readdir(directory, {withFileTypes: true}).catch(
		() => [],
	);
	let closestFolderLength = 0;
	let projectId: string | null = null;
	let includePath = true;

	for (const entry of entries) {
		if (!entry.isFile() || !entry.name.endsWith('.json')) {
			continue;
		}

		const project = await readFile(path.join(directory, entry.name), 'utf8')
			.then(JSON.parse)
			.catch(() => null);
		if (
			typeof project?.id !== 'string' ||
			!project.id ||
			!Array.isArray(project.projectResources?.resources)
		) {
			continue;
		}

		const {resources} = project.projectResources;
		for (const resource of resources) {
			const uri = resource?.gitFolder?.folderUri ?? resource?.folderUri;
			if (typeof uri !== 'string' || !uri.startsWith('file:')) {
				continue;
			}

			let folder: string;
			try {
				folder = path.resolve(fileURLToPath(uri));
			} catch {
				continue;
			}

			if (!RenderInternals.isPathInside(projectPath, folder)) {
				continue;
			}

			if (folder.length > closestFolderLength) {
				closestFolderLength = folder.length;
				projectId = project.id;
				includePath =
					resources.length > 1 || path.relative(folder, projectPath) !== '';
			} else if (
				folder.length === closestFolderLength &&
				projectId !== project.id
			) {
				projectId = null;
				includePath = true;
			}
		}
	}

	return {projectId, includePath};
};

export const getAntigravityDeepLink = async (
	projectPath: string,
	prompt: string | null,
) => {
	const {projectId, includePath} = await findAntigravityProject(projectPath);
	const deepLink = new URL('antigravity://open');
	deepLink.searchParams.set('project', projectId ?? 'outside-of-project');
	const context = includePath ? `Remotion project: ${projectPath}` : null;
	const text = [prompt, context].filter(Boolean).join('\n\n');
	if (text) {
		deepLink.searchParams.set('prompt', text);
	}

	return deepLink.toString();
};
