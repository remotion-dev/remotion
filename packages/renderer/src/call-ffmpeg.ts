import type {ChildProcess, SpawnOptionsWithoutStdio} from 'node:child_process';
import {spawn} from 'node:child_process';
import path from 'path';
import execa from 'execa';
import {getExecutablePath} from './compositor/get-executable-path';
import {getExplicitEnv} from './compositor/get-explicit-env';
import {makeFileExecutableIfItIsNot} from './compositor/make-file-executable';
import type {LogLevel} from './log-level';
import {Log} from './logger';
import type {CancelSignal} from './make-cancel-signal';
import {truthy} from './truthy';

export const callFf = ({
	args,
	bin,
	indent,
	logLevel,
	options,
	binariesDirectory,
	cancelSignal,
}: {
	bin: 'ffmpeg' | 'ffprobe';
	args: (string | null)[];
	indent: boolean;
	logLevel: LogLevel;
	binariesDirectory: string | null;
	cancelSignal: CancelSignal | undefined;
	options?: execa.Options<string>;
}) => {
	const executablePath = getExecutablePath({
		type: bin,
		indent,
		logLevel,
		binariesDirectory,
	});
	makeFileExecutableIfItIsNot(executablePath);

	const cwd = path.dirname(executablePath);

	const task = execa(executablePath, args.filter(truthy), {
		cwd,
		env: getExplicitEnv(cwd),
		...options,
	});

	cancelSignal?.(() => {
		task.kill();
	});

	return task;
};

export const stopFfmpeg = (
	task: ChildProcess,
	{indent, logLevel}: {indent: boolean; logLevel: LogLevel},
) => {
	if (!task.pid || task.exitCode !== null || task.signalCode !== null) {
		return;
	}

	try {
		// A cancelled encode is discarded. FFmpeg may be blocked on stdin.
		task.kill('SIGKILL');
	} catch (error) {
		Log.verbose({indent, logLevel}, 'Could not stop FFmpeg', error);
	}
};

export const callFfNative = ({
	args,
	bin,
	indent,
	logLevel,
	options,
	binariesDirectory,
	cancelSignal,
}: {
	bin: 'ffmpeg' | 'ffprobe';
	args: (string | null)[];
	indent: boolean;
	logLevel: LogLevel;
	binariesDirectory: string | null;
	cancelSignal: CancelSignal | undefined;
	options?: SpawnOptionsWithoutStdio;
}) => {
	const executablePath = getExecutablePath({
		type: bin,
		indent,
		logLevel,
		binariesDirectory,
	});
	makeFileExecutableIfItIsNot(executablePath);

	const cwd = path.dirname(executablePath);

	const task = spawn(executablePath, args.filter(truthy), {
		cwd,
		env: getExplicitEnv(cwd),
		...options,
	});

	cancelSignal?.(() => stopFfmpeg(task, {indent, logLevel}));

	return task;
};
