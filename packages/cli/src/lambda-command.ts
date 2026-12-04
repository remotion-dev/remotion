import type {LogLevel} from '@remotion/renderer';
import {StudioServerInternals} from '@remotion/studio-server';
import {Log} from './log';
import type {CliCommandMetadata} from './parse-command-flags';

export const loadLambdaCliMetadata = (
	remotionRoot: string,
): CliCommandMetadata | null => {
	const paths = [remotionRoot];
	let metadataPath: string | null = null;
	try {
		metadataPath = require.resolve('@remotion/lambda/internal/cli-metadata', {
			paths,
		});
	} catch (err) {
		const {code} = err as NodeJS.ErrnoException;
		if (
			code !== 'MODULE_NOT_FOUND' &&
			code !== 'ERR_PACKAGE_PATH_NOT_EXPORTED'
		) {
			throw err;
		}
	}

	if (metadataPath) {
		const {lambdaCliMetadata} = require(metadataPath);
		if (lambdaCliMetadata) {
			return lambdaCliMetadata;
		}
	}

	try {
		require.resolve('@remotion/lambda', {paths});
	} catch (err) {
		if ((err as NodeJS.ErrnoException).code === 'MODULE_NOT_FOUND') {
			return null;
		}

		throw err;
	}

	throw new Error(
		`The installed @remotion/lambda package does not provide CLI flag definitions. Install @remotion/lambda@${StudioServerInternals.getRemotionVersion()} to match this CLI.`,
	);
};

export const lambdaCommand = async (
	remotionRoot: string,
	args: string[],
	logLevel: LogLevel,
	commandLine: Record<string, unknown>,
) => {
	let lambdaPath: string;
	try {
		lambdaPath = require.resolve('@remotion/lambda', {paths: [remotionRoot]});
	} catch (err) {
		const manager = StudioServerInternals.getPackageManager({
			remotionRoot,
			packageManager: undefined,
			dirUp: 0,
			logLevel,
		});
		const installCommand =
			manager === 'unknown' ? 'npm i' : manager.installCommand;
		Log.error({indent: false, logLevel}, err);
		Log.error({indent: false, logLevel}, 'Remotion Lambda is not installed.');
		Log.info({indent: false, logLevel}, '');
		Log.info({indent: false, logLevel}, 'You can install it using:');
		Log.info(
			{indent: false, logLevel},
			`${installCommand} @remotion/lambda@${StudioServerInternals.getRemotionVersion()}`,
		);
		process.exit(1);
	}

	const {LambdaInternals} = require(lambdaPath);
	await LambdaInternals.executeCommand(
		args,
		remotionRoot,
		logLevel,
		commandLine,
	);
	process.exit(0);
};
