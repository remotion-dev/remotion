import path from 'path';
import type {Sandbox} from '@vercel/sandbox';

export const SANDBOX_DIR = '/vercel/sandbox';
export const REMOTION_SANDBOX_BUNDLE_DIR = `${SANDBOX_DIR}/remotion-bundle`;
export const PROGRESS_FILE = `${SANDBOX_DIR}/progress.json`;

export const getSandboxOutputPath = (sandbox: Sandbox, outputFile: string) => {
	if (
		path.posix.isAbsolute(outputFile) ||
		(sandbox.cwd ?? SANDBOX_DIR) === SANDBOX_DIR
	) {
		return outputFile;
	}

	return path.posix.resolve(SANDBOX_DIR, outputFile);
};
