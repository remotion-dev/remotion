/**
 * Copyright 2020 Google Inc. All rights reserved.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import * as childProcess from 'node:child_process';
import {join} from 'node:path';
import {deleteDirectory} from '../delete-directory';
import {wrapExecutableWithSetprivIfAvailable} from '../linux/wrap-with-setpriv';
import type {LogLevel} from '../log-level';
import {isEqualOrBelowLogLevel} from '../log-level';
import {Log} from '../logger';
import {truthy} from '../truthy';
import {assert} from './assert';
import {Connection} from './Connection';
import {TimeoutError} from './Errors';
import {NodeWebSocketTransport} from './NodeWebSocketTransport';
import {
	formatChromeMessage,
	shouldLogBrowserMessage,
} from './should-log-message';
import {
	addEventListener,
	isErrnoException,
	isErrorLike,
	removeEventListeners,
} from './util';

const PROCESS_ERROR_EXPLANATION = `Puppeteer was unable to kill the process which ran the browser binary.
 This means that, on future Puppeteer launches, Puppeteer might not be able to launch the browser.
 Please check your open processes and ensure that the browser processes that Puppeteer launched have been killed.
 If you think this is a bug, please report it on the Puppeteer issue tracker.`;

type TerminationSignal = 'SIGTERM' | 'SIGHUP';

// Listening to a signal disables the default behavior of Node.js, which is to
// terminate the process.
type SignalState = {
	ownListeners: Set<unknown>;
	receivedSignal: {
		signal: TerminationSignal;
		userHandlesSignal: boolean;
	} | null;
	browsersLaunching: number;
	removedUserListener: Set<TerminationSignal>;
};

const signalState: SignalState = ((
	process as unknown as Record<symbol, SignalState>
)[Symbol.for('remotion.signalState')] ??= (() => {
	const state: SignalState = {
		ownListeners: new Set(),
		receivedSignal: null,
		browsersLaunching: 0,
		removedUserListener: new Set(),
	};
	// Node.js removes a process.once() listener before it calls it, so it is
	// no longer in process.listeners() when a later listener runs.
	process.on('removeListener', (event, listener) => {
		if (
			(event === 'SIGTERM' || event === 'SIGHUP') &&
			!state.ownListeners.has(listener)
		) {
			state.removedUserListener.add(event);
			setImmediate(() => state.removedUserListener.delete(event));
		}
	});
	return state;
})());

const userHasSignalListener = (signal: TerminationSignal) => {
	// execa listens to signals through `signal-exit` while a child process is
	// running. It only terminates the process if it is the only listener.
	// Each loaded copy of `signal-exit` registers one listener per signal and
	// increments `count` on its emitter. v3 stores the emitter on `process`,
	// v4 on `globalThis`.
	const signalExitListeners = [
		(process as unknown as Record<string, {count: number} | undefined>)
			.__signal_exit_emitter__,
		(globalThis as unknown as Record<symbol, {count: number} | undefined>)[
			Symbol.for('signal-exit emitter')
		],
	].reduce((acc, e) => acc + (e?.count ?? 0), 0);

	return (
		signalState.removedUserListener.has(signal) ||
		process.listeners(signal).filter((l) => !signalState.ownListeners.has(l))
			.length > signalExitListeners
	);
};

const reraiseSignalIfReady = () => {
	if (
		signalState.receivedSignal === null ||
		signalState.receivedSignal.userHandlesSignal
	) {
		return;
	}

	const {signal} = signalState.receivedSignal;
	if (
		signalState.browsersLaunching > 0 ||
		process.listeners(signal).some((l) => signalState.ownListeners.has(l))
	) {
		return;
	}

	signalState.receivedSignal = null;
	try {
		process.kill(process.pid, signal);
	} catch {
		// Windows cannot raise SIGHUP
		process.exit(signal === 'SIGHUP' ? 129 : 143);
	}
};

export const registerTerminationSignalHandler = (
	signal: TerminationSignal,
	cleanup: () => void,
) => {
	const onSignal = () => {
		signalState.receivedSignal = {
			signal,
			userHandlesSignal: userHasSignalListener(signal),
		};
		cleanup();
	};

	signalState.ownListeners.add(onSignal);
	process.prependListener(signal, onSignal);
	return {
		alreadyReceived:
			signalState.receivedSignal?.signal === signal &&
			!signalState.receivedSignal.userHandlesSignal,
		unregister: () => {
			process.off(signal, onSignal);
			signalState.ownListeners.delete(onSignal);
			if (signalState.receivedSignal?.signal === signal) {
				reraiseSignalIfReady();
			}
		},
	};
};

export const makeBrowserRunner = async ({
	executablePath,
	processArguments,
	userDataDir,
	logLevel,
	indent,
	timeout,
}: {
	executablePath: string;
	processArguments: string[];
	userDataDir: string;
	logLevel: LogLevel;
	indent: boolean;
	timeout: number;
}) => {
	const dumpio = isEqualOrBelowLogLevel(logLevel, 'verbose');
	const stdio: ('ignore' | 'pipe')[] = dumpio
		? ['ignore', 'pipe', 'pipe']
		: ['pipe', 'pipe', 'pipe'];

	const launch = wrapExecutableWithSetprivIfAvailable({
		executablePath,
		args: processArguments,
	});
	if (launch.executablePath !== executablePath) {
		Log.verbose(
			{indent, logLevel},
			'Using setpriv --pdeathsig SIGKILL so the browser is killed if the Node parent process dies (Linux).',
		);
	}

	signalState.browsersLaunching++;
	const proc = childProcess.spawn(launch.executablePath, launch.args, {
		// On non-windows platforms, `detached: true` makes child process a
		// leader of a new process group, making it possible to kill child
		// process tree with `.kill(-pid)` command. @see
		// https://nodejs.org/api/child_process.html#child_process_options_detached
		detached: process.platform !== 'win32',
		env: process.env,
		stdio,
	});

	let connection: Connection | null = null;
	let closed = false;
	const processClosing = new Promise<void>((fulfill, reject) => {
		(proc as childProcess.ChildProcess).once('exit', () => {
			closed = true;
			// Cleanup as processes exit.
			try {
				fulfill();
			} catch (error) {
				reject(error);
			}
		});
	});

	const killProcess = (): void => {
		// If the process failed to launch (for example if the browser executable path
		// is invalid), then the process does not get a pid assigned. A call to
		// `proc.kill` would error, as the `pid` to-be-killed can not be found.
		if (!closed && proc.pid && pidExists(proc.pid)) {
			try {
				if (process.platform === 'win32') {
					childProcess.exec(`taskkill /pid ${proc.pid} /T /F`, (error) => {
						if (error) {
							// taskkill can fail to kill the process e.g. due to missing permissions.
							// Let's kill the process via Node API. This delays killing of all child
							// processes of `this.proc` until the main Node.js process dies.
							proc.kill();
						}
					});
				} else {
					// on linux the process group can be killed with the group id prefixed with
					// a minus sign. The process group id is the group leader's pid.
					const processGroupId = -proc.pid;

					Log.verbose(
						{indent, logLevel},
						`Trying to kill browser process group ${processGroupId}`,
					);
					try {
						process.kill(processGroupId, 'SIGKILL');
					} catch (error) {
						// Killing the process group can fail due e.g. to missing permissions.
						// Let's kill the process via Node API. This delays killing of all child
						// processes of `this.proc` until the main Node.js process dies.
						Log.verbose(
							{indent, logLevel},
							`Could not kill browser process group ${processGroupId}. Killing process via Node.js API`,
						);
						proc.kill('SIGKILL');
					}
				}
			} catch (error) {
				throw new Error(
					`${PROCESS_ERROR_EXPLANATION}\nError cause: ${
						isErrorLike(error) ? error.stack : error
					}`,
				);
			}
		}

		deleteDirectory(userDataDir);
	};

	let closePromise: Promise<void> | null = null;
	const closeProcess = (): Promise<void> => {
		if (closePromise) {
			return closePromise;
		}

		closePromise = (async () => {
			let timeoutId: ReturnType<typeof setTimeout> | null = null;
			try {
				if (!closed) {
					if (connection) {
						// Let Chrome run its shutdown cleanup, including macOS code-sign
						// clone removal. The CDP response can be lost as Chrome exits.
						try {
							void connection.send('Browser.close').catch(() => undefined);
						} catch {}

						await Promise.race([
							processClosing,
							new Promise<void>((resolve) => {
								timeoutId = setTimeout(resolve, 2000);
							}),
						]);
					}

					if (!closed) {
						Log.verbose(
							{indent, logLevel},
							connection
								? 'Browser did not exit gracefully. Killing browser process'
								: 'Killing browser process',
						);
						killProcess();
					}

					if (connection) {
						await processClosing;
					} else if (proc.pid && !closed) {
						await Promise.race([
							processClosing,
							new Promise<void>((resolve) => {
								timeoutId = setTimeout(resolve, 2000);
							}),
						]);
					}
				}
			} finally {
				if (timeoutId !== null) {
					clearTimeout(timeoutId);
				}

				deleteDirectory(userDataDir);
				removeEventListeners(listeners);
			}
		})();
		return closePromise;
	};

	const closeOnSignal = () => {
		void closeProcess().catch((cleanupErr) => {
			Log.verbose(
				{indent, logLevel},
				'Failed to clean up browser process after termination signal',
				cleanupErr,
			);
		});
	};
	const cleanupOnExit = () => {
		killProcess();
		removeEventListeners(listeners);
	};
	const listeners: Array<() => void> = [
		addEventListener(process, 'exit', cleanupOnExit),
	];
	listeners.push(
		addEventListener(process, 'SIGINT', () => {
			cleanupOnExit();
			process.exit(130);
		}),
	);

	const sigterm = registerTerminationSignalHandler('SIGTERM', closeOnSignal);
	const sighup = registerTerminationSignalHandler('SIGHUP', closeOnSignal);
	listeners.push(sigterm.unregister, sighup.unregister);
	if (sigterm.alreadyReceived || sighup.alreadyReceived) {
		closeOnSignal();
	}

	let transport: NodeWebSocketTransport;
	try {
		const browserWSEndpoint = await waitForWSEndpoint({
			browserProcess: proc,
			timeout,
			indent,
			logLevel,
		});
		transport = await NodeWebSocketTransport.create(browserWSEndpoint);
		if (closePromise !== null) {
			transport.close();
			throw new Error(
				'Failed to launch the browser process! Launch was interrupted by a termination signal.',
			);
		}
	} catch (err) {
		try {
			await closeProcess();
		} catch (cleanupErr) {
			Log.verbose(
				{indent, logLevel},
				'Failed to clean up browser process after launch error',
				cleanupErr,
			);
		} finally {
			signalState.browsersLaunching--;
			reraiseSignalIfReady();
		}

		throw err;
	}

	connection = new Connection(transport);
	signalState.browsersLaunching--;

	if (dumpio) {
		proc.stdout?.on('data', (d) => {
			const message = d.toString('utf8').trim();
			if (shouldLogBrowserMessage(message)) {
				const formatted = formatChromeMessage(message);
				if (!formatted) {
					return;
				}

				const {output, tag} = formatted;
				Log.verbose({indent, logLevel, tag}, output);
			}
		});
		proc.stderr?.on('data', (d) => {
			const message = d.toString('utf8').trim();
			if (shouldLogBrowserMessage(message)) {
				const formatted = formatChromeMessage(message);
				if (!formatted) {
					return;
				}

				const {output, tag} = formatted;
				Log.error({indent, logLevel, tag}, output);
			}
		});
	}

	const deleteBrowserCaches = () => {
		// We leave some data:
		// Default/Cookies
		// Default/Local Storage
		// Default/Session Storage
		// DevToolsActivePort

		// Because not sure if it is bad to delete them while Chrome is running.
		const cachePaths = [
			join(userDataDir, 'Default', 'Cache', 'Cache_Data'),
			join(userDataDir, 'Default', 'Code Cache'),
			join(userDataDir, 'Default', 'DawnCache'),
			join(userDataDir, 'Default', 'GPUCache'),
		];

		for (const p of cachePaths) {
			deleteDirectory(p);
		}
	};

	const rememberEventLoop = (): void => {
		proc.ref();
		// @ts-expect-error
		proc.stdout?.ref();
		// @ts-expect-error
		proc.stderr?.ref();
		assert(connection, 'BrowserRunner not connected.');
		connection.transport.rememberEventLoop();
	};

	const forgetEventLoop = (): void => {
		proc.unref();
		// @ts-expect-error
		proc.stdout?.unref();
		// @ts-expect-error
		proc.stderr?.unref();
		assert(connection, 'BrowserRunner not connected.');
		connection.transport.forgetEventLoop();
	};

	return {
		listeners,
		deleteBrowserCaches,
		forgetEventLoop,
		rememberEventLoop,
		connection,
		closeProcess,
	};
};

function waitForWSEndpoint({
	browserProcess,
	timeout,
	logLevel,
	indent,
}: {
	browserProcess: childProcess.ChildProcess;
	timeout: number;
	logLevel: LogLevel;
	indent: boolean;
}): Promise<string> {
	const browserStderr = browserProcess.stderr;
	const browserStdout = browserProcess.stdout;
	assert(browserStderr, '`browserProcess` does not have stderr.');
	assert(browserStdout, '`browserProcess` does not have stdout.');

	let stdioString = '';

	return new Promise((resolve, reject) => {
		browserStderr.addListener('data', onStdIoData);
		browserStdout.addListener('data', onStdIoData);
		browserStderr.addListener('close', onClose);
		const listeners = [
			() => browserStderr.removeListener('data', onStdIoData),
			() => browserStdout.removeListener('data', onStdIoData),
			() => browserStderr.removeListener('close', onClose),
			addEventListener(browserProcess, 'exit', (code, signal) => {
				Log.verbose(
					{indent, logLevel},
					'Browser process exited with code',
					code,
					'signal',
					signal,
				);
				return onClose(new Error(`Closed with ${code} signal: ${signal}`));
			}),
			addEventListener(browserProcess, 'error', (error) => {
				return onClose(error);
			}),
		];
		const timeoutId = timeout ? setTimeout(onTimeout, timeout) : 0;

		function onClose(error?: Error) {
			cleanup();
			reject(
				new Error(
					[
						'Failed to launch the browser process!',
						error ? error.stack : null,
						stdioString,
						'Troubleshooting: https://remotion.dev/docs/troubleshooting/browser-launch',
					]
						.filter(truthy)
						.join('\n'),
				),
			);
		}

		function onTimeout() {
			cleanup();
			reject(
				new TimeoutError(
					`Timed out after ${timeout} ms while trying to connect to the browser! Chrome logged the following: ${stdioString}`,
				),
			);
		}

		function onStdIoData(data: Buffer) {
			stdioString += data.toString('utf8');
			const match = stdioString.match(/DevTools listening on (ws:\/\/.*)/);
			if (!match) {
				return;
			}

			cleanup();
			resolve(match[1]);
		}

		function cleanup(): void {
			if (timeoutId) {
				clearTimeout(timeoutId);
			}

			removeEventListeners(listeners);
		}
	});
}

function pidExists(pid: number): boolean {
	try {
		return process.kill(pid, 0);
	} catch (error) {
		if (isErrnoException(error)) {
			if (error.code && error.code === 'ESRCH') {
				return false;
			}
		}

		throw error;
	}
}

export type BrowserRunner = Awaited<ReturnType<typeof makeBrowserRunner>>;
