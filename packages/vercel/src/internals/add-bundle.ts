export const REMOTION_SANDBOX_BUNDLE_DIR = 'remotion-bundle';

export const toPosixPath = (filePath: string): string => {
	return filePath.split(/[/\\]/).join('/');
};

export const toSandboxBundlePath = (relativePath: string): string => {
	return `${REMOTION_SANDBOX_BUNDLE_DIR}/${toPosixPath(relativePath)}`;
};
