import * as fs from 'node:fs';
import * as path from 'node:path';

type SymlinkErrorContext = 'bundle' | 'site';

const formatRelativePath = (rootDir: string, entryPath: string): string => {
	return path.relative(rootDir, entryPath).split(path.sep).join('/');
};

const getContextPhrases = (context: SymlinkErrorContext) => {
	if (context === 'bundle') {
		return {
			subject: 'The bundle directory',
			operation: 'by `deploySiteFromBundle()`',
		};
	}

	return {
		subject: 'The directory',
		operation: 'when deploying a site',
	};
};

const createDirectorySymlinkError = ({
	context,
	relative,
	rootDir,
}: {
	context: SymlinkErrorContext;
	relative: string;
	rootDir: string;
}): Error => {
	const {subject, operation} = getContextPhrases(context);
	return new Error(
		`${subject} ${rootDir} contains a symbolic link to a directory at ${relative}. Directory symbolic links are not supported ${operation}.`,
	);
};

const mapSymlinkStatError = ({
	context,
	error,
	relative,
	rootDir,
}: {
	context: SymlinkErrorContext;
	error: unknown;
	relative: string;
	rootDir: string;
}): unknown => {
	const code = (error as NodeJS.ErrnoException | null)?.code;
	const {subject, operation} = getContextPhrases(context);
	if (code === 'ENOENT' || code === 'ENOTDIR') {
		return new Error(
			`${subject} ${rootDir} contains a broken symbolic link at ${relative}. Broken symbolic links are not supported ${operation}.`,
			{cause: error},
		);
	}

	if (code === 'ELOOP') {
		return new Error(
			`${subject} ${rootDir} contains a symbolic link cycle at ${relative}. Symbolic link cycles are not supported ${operation}.`,
			{cause: error},
		);
	}

	return error;
};

export const statSiteSymlinkSync = ({
	context,
	entryPath,
	rootDir,
}: {
	context: SymlinkErrorContext;
	entryPath: string;
	rootDir: string;
}): fs.Stats => {
	const relative = formatRelativePath(rootDir, entryPath);
	let stats: fs.Stats;
	try {
		stats = fs.statSync(entryPath);
	} catch (error) {
		throw mapSymlinkStatError({context, error, relative, rootDir});
	}

	if (stats.isDirectory()) {
		throw createDirectorySymlinkError({context, relative, rootDir});
	}

	return stats;
};

export const statSiteSymlink = async ({
	context,
	entryPath,
	rootDir,
}: {
	context: SymlinkErrorContext;
	entryPath: string;
	rootDir: string;
}): Promise<fs.Stats> => {
	const relative = formatRelativePath(rootDir, entryPath);
	let stats: fs.Stats;
	try {
		stats = await fs.promises.stat(entryPath);
	} catch (error) {
		throw mapSymlinkStatError({context, error, relative, rootDir});
	}

	if (stats.isDirectory()) {
		throw createDirectorySymlinkError({context, relative, rootDir});
	}

	return stats;
};
