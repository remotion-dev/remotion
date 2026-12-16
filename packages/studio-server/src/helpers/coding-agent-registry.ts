import {execFile, spawn} from 'node:child_process';
import {existsSync, realpathSync} from 'node:fs';
import {homedir} from 'node:os';
import path from 'node:path';
import {promisify} from 'node:util';
import type {DefaultCodingAgent, LogLevel} from '@remotion/renderer';
import {defaultCodingAgentIds, RenderInternals} from '@remotion/renderer';
import {getAntigravityDeepLink} from './antigravity';
import {getRunningProcesses, isAppRunning} from './running-processes';

const execFilePromise = promisify(execFile);

export type InstalledCodingAgent = {
	id: DefaultCodingAgent;
	name: string;
	nameWithType: string;
	applicationPath: string;
	platform: SupportedCodingAgentPlatform;
	launchMode: 'direct' | 'terminal';
	terminal: InstalledTerminal | null;
};

type SupportedCodingAgentPlatform = 'darwin' | 'linux' | 'win32';

type LinuxTerminalId =
	| 'x-terminal-emulator'
	| 'gnome-terminal'
	| 'konsole'
	| 'kitty'
	| 'alacritty'
	| 'wezterm'
	| 'xterm';

type InstalledTerminal = {
	id: LinuxTerminalId | 'cmd';
	path: string;
};

type DarwinCodingAgentVariant = {
	bundleIdentifiers: readonly string[];
	applicationNames: readonly string[];
};

type ExecutableCodingAgentVariant = {
	paths: (context: CodingAgentDiscoveryContext) => readonly string[];
	commands: readonly string[];
	launchMode: 'direct' | 'terminal';
};

type CodingAgentDefinition = {
	name: string;
	nameWithType: string;
	darwin: DarwinCodingAgentVariant;
	linux: readonly ExecutableCodingAgentVariant[];
	win32: readonly ExecutableCodingAgentVariant[];
};

type LinuxTerminalDefinition = {
	id: LinuxTerminalId;
	paths: readonly string[];
	commands: readonly string[];
};

export type CodingAgentDiscoveryContext = {
	platform: NodeJS.Platform;
	env: NodeJS.ProcessEnv;
	homeDirectory: string;
	pathExists: (filePath: string) => boolean;
	findMacApplications: (bundleIdentifier: string) => Promise<readonly string[]>;
};

const getLinuxCommandPaths = (
	context: CodingAgentDiscoveryContext,
	command: string,
) => [
	path.posix.join('/usr/local/bin', command),
	path.posix.join('/usr/bin', command),
	path.posix.join(context.homeDirectory, '.local/bin', command),
];

const getWindowsCommandPaths = (
	context: CodingAgentDiscoveryContext,
	command: string,
) => [
	path.win32.join(context.homeDirectory, '.local', 'bin', `${command}.exe`),
	path.win32.join(context.homeDirectory, '.local', 'bin', `${command}.cmd`),
];

const getWindowsEnvironmentPaths = (
	context: CodingAgentDiscoveryContext,
	segments: readonly string[],
) => {
	const paths: string[] = [];
	if (context.env.LOCALAPPDATA) {
		paths.push(
			path.win32.join(context.env.LOCALAPPDATA, 'Programs', ...segments),
		);
	}

	for (const directory of [
		context.env.ProgramFiles,
		context.env['ProgramFiles(x86)'],
	]) {
		if (directory) {
			paths.push(path.win32.join(directory, ...segments));
		}
	}

	return paths;
};

const codingAgentDefinitions = {
	codex: {
		name: 'Codex',
		nameWithType: 'Codex',
		darwin: {
			bundleIdentifiers: ['com.openai.codex'],
			applicationNames: ['ChatGPT.app'],
		},
		linux: [
			{
				paths: (context) => getLinuxCommandPaths(context, 'codex'),
				commands: ['codex'],
				launchMode: 'terminal',
			},
		],
		win32: [
			{
				paths: (context) => [
					...getWindowsCommandPaths(context, 'codex'),
					...(context.env.LOCALAPPDATA
						? [
								path.win32.join(
									context.env.LOCALAPPDATA,
									'OpenAI',
									'Codex',
									'bin',
									'codex.exe',
								),
								path.win32.join(
									context.env.LOCALAPPDATA,
									'Packages',
									'OpenAI.Codex_2p2nqsd0c76g0',
									'LocalCache',
									'Local',
									'OpenAI',
									'Codex',
									'bin',
									'codex.exe',
								),
							]
						: []),
				],
				commands: ['codex.exe', 'codex.cmd'],
				launchMode: 'terminal',
			},
		],
	},
	cursor: {
		name: 'Grok Build',
		nameWithType: 'Grok Build Agent',
		darwin: {
			bundleIdentifiers: ['com.todesktop.230313mzl4w4u92'],
			applicationNames: ['Grok Build.app', 'Cursor.app'],
		},
		linux: [
			{
				paths: (context) => getLinuxCommandPaths(context, 'cursor'),
				commands: ['grok-build', 'cursor'],
				launchMode: 'direct',
			},
			{
				paths: (context) => [
					...getLinuxCommandPaths(context, 'cursor-agent'),
					path.posix.join(context.homeDirectory, '.cursor/bin/cursor-agent'),
				],
				commands: ['cursor-agent'],
				launchMode: 'terminal',
			},
		],
		win32: [
			{
				paths: (context) =>
					getWindowsEnvironmentPaths(context, ['cursor', 'Cursor.exe']),
				commands: [
					'grok-build.exe',
					'grok-build.cmd',
					'Cursor.exe',
					'cursor.cmd',
				],
				launchMode: 'direct',
			},
			{
				paths: (context) => getWindowsCommandPaths(context, 'cursor-agent'),
				commands: ['cursor-agent.exe', 'cursor-agent.cmd'],
				launchMode: 'terminal',
			},
		],
	},
	copilot: {
		name: 'GitHub Copilot',
		nameWithType: 'GitHub Copilot',
		darwin: {
			bundleIdentifiers: ['com.github.githubapp'],
			applicationNames: ['GitHub Copilot.app'],
		},
		linux: [
			{
				paths: (context) => getLinuxCommandPaths(context, 'copilot'),
				commands: ['copilot'],
				launchMode: 'terminal',
			},
		],
		win32: [
			{
				paths: (context) => getWindowsCommandPaths(context, 'copilot'),
				commands: ['copilot.exe', 'copilot.cmd'],
				launchMode: 'terminal',
			},
		],
	},
	'claude-code': {
		name: 'Claude Code',
		nameWithType: 'Claude Code',
		darwin: {
			bundleIdentifiers: ['com.anthropic.claudefordesktop'],
			applicationNames: ['Claude.app'],
		},
		linux: [
			{
				paths: (context) => [
					...getLinuxCommandPaths(context, 'claude'),
					path.posix.join(context.homeDirectory, '.claude/local/claude'),
				],
				commands: ['claude'],
				launchMode: 'terminal',
			},
		],
		win32: [
			{
				paths: (context) => getWindowsCommandPaths(context, 'claude'),
				commands: ['claude.exe', 'claude.cmd'],
				launchMode: 'terminal',
			},
		],
	},
	antigravity: {
		name: 'Antigravity',
		nameWithType: 'Antigravity',
		darwin: {
			bundleIdentifiers: ['com.google.antigravity'],
			applicationNames: ['Antigravity.app'],
		},
		linux: [
			{
				paths: (context) => [
					'/opt/antigravity/antigravity',
					...getLinuxCommandPaths(context, 'antigravity'),
				],
				commands: ['antigravity'],
				launchMode: 'direct',
			},
			{
				paths: (context) => getLinuxCommandPaths(context, 'agy'),
				commands: ['agy'],
				launchMode: 'terminal',
			},
		],
		win32: [
			{
				paths: (context) =>
					getWindowsEnvironmentPaths(context, [
						'antigravity',
						'Antigravity.exe',
					]),
				commands: ['Antigravity.exe'],
				launchMode: 'direct',
			},
			{
				paths: (context) => [
					path.win32.join(
						context.env.LOCALAPPDATA ??
							path.win32.join(context.homeDirectory, 'AppData', 'Local'),
						'agy',
						'bin',
						'agy.exe',
					),
					...getWindowsCommandPaths(context, 'agy'),
				],
				commands: ['agy.exe', 'agy.cmd'],
				launchMode: 'terminal',
			},
		],
	},
} satisfies Record<DefaultCodingAgent, CodingAgentDefinition>;

const linuxTerminalDefinitions: readonly LinuxTerminalDefinition[] = [
	{
		id: 'x-terminal-emulator',
		paths: ['/usr/bin/x-terminal-emulator'],
		commands: ['x-terminal-emulator'],
	},
	{
		id: 'gnome-terminal',
		paths: ['/usr/bin/gnome-terminal'],
		commands: ['gnome-terminal'],
	},
	{
		id: 'konsole',
		paths: ['/usr/bin/konsole'],
		commands: ['konsole'],
	},
	{id: 'kitty', paths: ['/usr/bin/kitty'], commands: ['kitty']},
	{id: 'alacritty', paths: ['/usr/bin/alacritty'], commands: ['alacritty']},
	{id: 'wezterm', paths: ['/usr/bin/wezterm'], commands: ['wezterm']},
	{id: 'xterm', paths: ['/usr/bin/xterm'], commands: ['xterm']},
];

const findMacApplications = async (
	bundleIdentifier: string,
): Promise<readonly string[]> => {
	try {
		const {stdout} = await execFilePromise('mdfind', [
			`kMDItemCFBundleIdentifier == '${bundleIdentifier}'`,
		]);
		return stdout
			.split('\n')
			.map((line) => line.trim())
			.filter(Boolean);
	} catch {
		return [];
	}
};

const defaultDiscoveryContext: CodingAgentDiscoveryContext = {
	platform: process.platform,
	env: process.env,
	homeDirectory: homedir(),
	pathExists: (filePath) => {
		if (
			process.platform === 'linux' &&
			path.basename(filePath) === 'antigravity'
		) {
			// The legacy Antigravity IDE installs a command with the same name.
			try {
				const directory = path.dirname(realpathSync(filePath));
				return existsSync(path.join(directory, 'resources', 'app.asar'));
			} catch {
				return false;
			}
		}

		return existsSync(filePath);
	},
	findMacApplications,
};

const getPathDirectories = (context: CodingAgentDiscoveryContext) => {
	const value = context.env.PATH ?? context.env.Path ?? '';
	return value.split(context.platform === 'win32' ? ';' : ':').filter(Boolean);
};

const findExecutable = ({
	paths,
	commands,
	context,
}: {
	paths: readonly string[];
	commands: readonly string[];
	context: CodingAgentDiscoveryContext;
}) => {
	for (const executablePath of paths) {
		if (context.pathExists(executablePath)) {
			return executablePath;
		}
	}

	const pathImplementation =
		context.platform === 'win32' ? path.win32 : path.posix;
	for (const directory of getPathDirectories(context)) {
		for (const command of commands) {
			const executablePath = pathImplementation.join(directory, command);
			if (context.pathExists(executablePath)) {
				return executablePath;
			}
		}
	}

	return null;
};

const findLinuxTerminal = (
	context: CodingAgentDiscoveryContext,
): InstalledTerminal | null => {
	for (const definition of linuxTerminalDefinitions) {
		const terminalPath = findExecutable({
			paths: definition.paths,
			commands: definition.commands,
			context,
		});
		if (terminalPath) {
			return {id: definition.id, path: terminalPath};
		}
	}

	return null;
};

export const discoverAvailableCodingAgents = async (
	context: CodingAgentDiscoveryContext,
): Promise<readonly InstalledCodingAgent[]> => {
	if (
		context.platform !== 'darwin' &&
		context.platform !== 'linux' &&
		context.platform !== 'win32'
	) {
		return [];
	}

	const {platform} = context;
	const terminal: InstalledTerminal | null =
		platform === 'linux'
			? findLinuxTerminal(context)
			: platform === 'win32'
				? {
						id: 'cmd',
						path: context.env.ComSpec ?? context.env.COMSPEC ?? 'cmd.exe',
					}
				: null;
	const installedCodingAgents: InstalledCodingAgent[] = [];
	for (const id of defaultCodingAgentIds) {
		const definition = codingAgentDefinitions[id];
		if (platform === 'darwin') {
			const discoveredApplications = (
				await Promise.all(
					definition.darwin.bundleIdentifiers.map((bundleIdentifier) =>
						context.findMacApplications(bundleIdentifier),
					),
				)
			).flat();
			const knownApplications = definition.darwin.applicationNames.flatMap(
				(name) => [
					path.posix.join('/Applications', name),
					path.posix.join(context.homeDirectory, 'Applications', name),
				],
			);

			const appBundle = [...discoveredApplications, ...knownApplications].find(
				(bundle) => context.pathExists(bundle),
			);
			const applicationPath =
				appBundle ??
				(id === 'cursor'
					? findExecutable({
							paths: [],
							commands: ['grok-build', 'cursor'],
							context,
						})
					: null);
			if (applicationPath) {
				installedCodingAgents.push({
					applicationPath,
					id,
					launchMode: 'direct',
					name: id === 'codex' ? 'ChatGPT' : definition.name,
					nameWithType: id === 'codex' ? 'ChatGPT' : definition.nameWithType,
					platform,
					terminal: null,
				});
			}

			continue;
		}

		for (const variant of definition[platform]) {
			if (variant.launchMode === 'terminal' && terminal === null) {
				continue;
			}

			const applicationPath = findExecutable({
				paths: variant.paths(context),
				commands: variant.commands,
				context,
			});
			if (applicationPath) {
				installedCodingAgents.push({
					applicationPath,
					id,
					launchMode: variant.launchMode,
					name: definition.name,
					nameWithType: definition.nameWithType,
					platform,
					terminal: variant.launchMode === 'terminal' ? terminal : null,
				});
				break;
			}
		}
	}

	return installedCodingAgents;
};

let availableCodingAgents: Promise<readonly InstalledCodingAgent[]> | null =
	null;

export const getAvailableCodingAgents = () => {
	availableCodingAgents ??= discoverAvailableCodingAgents(
		defaultDiscoveryContext,
	);
	return availableCodingAgents;
};

export const getRunningCodingAgents = async (
	installedCodingAgents: readonly InstalledCodingAgent[],
): Promise<readonly DefaultCodingAgent[]> => {
	if (installedCodingAgents.length === 0) {
		return [];
	}

	const processes = await getRunningProcesses();
	if (processes === null) {
		return [];
	}

	return installedCodingAgents
		.filter((agent) =>
			isAppRunning({
				processes,
				executablePath: agent.applicationPath,
				commands:
					agent.platform === 'darwin'
						? []
						: codingAgentDefinitions[agent.id][agent.platform].flatMap(
								(variant) => variant.commands,
							),
				platform: agent.platform,
			}),
		)
		.map((agent) => agent.id);
};

export const getCodingAgentLaunchCommand = async ({
	codingAgent,
	projectPath,
	prompt,
}: {
	codingAgent: InstalledCodingAgent;
	projectPath: string;
	prompt: string | null;
}): Promise<{command: string; args: string[]; cwd: string | null}> => {
	if (codingAgent.platform === 'darwin') {
		switch (codingAgent.id) {
			case 'antigravity':
				return {
					command: 'open',
					args: [
						'-a',
						codingAgent.applicationPath,
						await getAntigravityDeepLink(projectPath, prompt),
					],
					cwd: null,
				};
			case 'codex': {
				const deepLink = new URL('codex://new');
				deepLink.searchParams.set('path', projectPath);
				if (prompt !== null) {
					deepLink.searchParams.set('prompt', prompt);
				}

				return {
					command: 'open',
					args: [deepLink.toString()],
					cwd: null,
				};
			}

			case 'cursor':
				return {
					command: codingAgent.applicationPath.endsWith('.app')
						? path.posix.join(
								codingAgent.applicationPath,
								'Contents/Resources/app/bin/cursor',
							)
						: codingAgent.applicationPath,
					args: ['--glass', '--suppress-popups-on-startup', projectPath],
					cwd: null,
				};
			case 'copilot':
			case 'claude-code': {
				if (codingAgent.id === 'claude-code' && prompt !== null) {
					const deepLink = new URL('claude://code/new');
					deepLink.searchParams.set('folder', projectPath);
					deepLink.searchParams.set('q', prompt);
					return {command: 'open', args: [deepLink.toString()], cwd: null};
				}

				return {
					command: 'open',
					args: ['-a', codingAgent.applicationPath, projectPath],
					cwd: null,
				};
			}

			default: {
				const invalidId: never = codingAgent.id;
				throw new Error(`Unknown coding agent: ${invalidId}`);
			}
		}
	}

	if (codingAgent.launchMode === 'direct') {
		if (codingAgent.id === 'antigravity') {
			return {
				command: codingAgent.applicationPath,
				args: [await getAntigravityDeepLink(projectPath, prompt)],
				cwd: null,
			};
		}

		return {
			command: codingAgent.applicationPath,
			args:
				codingAgent.id === 'cursor'
					? ['--glass', '--suppress-popups-on-startup', projectPath]
					: [projectPath],
			cwd: null,
		};
	}

	if (codingAgent.terminal === null) {
		throw new Error(`No terminal found for coding agent ${codingAgent.name}`);
	}

	if (codingAgent.terminal.id === 'cmd') {
		return {
			command: codingAgent.terminal.path,
			args: [
				'/d',
				'/s',
				'/c',
				'start',
				'',
				'/d',
				projectPath,
				codingAgent.terminal.path,
				'/k',
				codingAgent.applicationPath,
			],
			cwd: null,
		};
	}

	const command = codingAgent.applicationPath;
	switch (codingAgent.terminal.id) {
		case 'gnome-terminal':
			return {
				command: codingAgent.terminal.path,
				args: [`--working-directory=${projectPath}`, '--', command],
				cwd: projectPath,
			};
		case 'konsole':
			return {
				command: codingAgent.terminal.path,
				args: ['--workdir', projectPath, '-e', command],
				cwd: projectPath,
			};
		case 'kitty':
			return {
				command: codingAgent.terminal.path,
				args: ['--directory', projectPath, command],
				cwd: projectPath,
			};
		case 'alacritty':
			return {
				command: codingAgent.terminal.path,
				args: ['--working-directory', projectPath, '-e', command],
				cwd: projectPath,
			};
		case 'wezterm':
			return {
				command: codingAgent.terminal.path,
				args: ['start', '--cwd', projectPath, '--', command],
				cwd: projectPath,
			};
		case 'x-terminal-emulator':
		case 'xterm':
			return {
				command: codingAgent.terminal.path,
				args: ['-e', command],
				cwd: projectPath,
			};
		default: {
			const invalidTerminal: never = codingAgent.terminal.id;
			throw new Error(`Unknown terminal: ${invalidTerminal}`);
		}
	}
};

type CodingAgentLaunchCommand = Awaited<
	ReturnType<typeof getCodingAgentLaunchCommand>
> & {
	waitForExit: boolean;
};

export const getCodingAgentLaunchCommands = async ({
	codingAgent,
	projectPath,
	prompt,
}: {
	codingAgent: InstalledCodingAgent;
	projectPath: string;
	prompt: string | null;
}): Promise<readonly CodingAgentLaunchCommand[]> => {
	const defaultCommand = {
		...(await getCodingAgentLaunchCommand({codingAgent, projectPath, prompt})),
		waitForExit: false,
	};

	if (
		prompt === null ||
		codingAgent.platform !== 'darwin' ||
		codingAgent.id !== 'cursor'
	) {
		return [defaultCommand];
	}

	const deepLink = new URL('cursor://anysphere.cursor-deeplink/prompt');
	deepLink.searchParams.set('text', prompt);
	return [
		{...defaultCommand, waitForExit: true},
		{
			command: 'open',
			args: [deepLink.toString()],
			cwd: null,
			waitForExit: false,
		},
	];
};

export const launchCodingAgent = async ({
	codingAgent,
	projectPath,
	logLevel,
	prompt,
}: {
	codingAgent: InstalledCodingAgent;
	projectPath: string;
	logLevel: LogLevel;
	prompt: string | null;
}): Promise<boolean> => {
	const commands = await getCodingAgentLaunchCommands({
		codingAgent,
		projectPath,
		prompt,
	});

	for (const {command, args, cwd, waitForExit} of commands) {
		const success = await new Promise<boolean>((resolve) => {
			try {
				const options = {
					cwd: cwd ?? undefined,
					detached: !waitForExit,
					shell: false,
					stdio: 'ignore' as const,
				};
				const child =
					process.platform === 'win32' && command.toLowerCase().endsWith('.cmd')
						? RenderInternals.execa(command, args, {
								...options,
								cleanup: false,
								reject: false,
							})
						: spawn(command, args, options);
				child.once('error', (error) => {
					RenderInternals.Log.error(
						{indent: false, logLevel},
						`Could not launch coding agent ${codingAgent.name}:`,
						error,
					);
					resolve(false);
				});
				if (waitForExit) {
					child.once('exit', (code) => {
						if (code !== 0) {
							RenderInternals.Log.error(
								{indent: false, logLevel},
								`Could not launch coding agent ${codingAgent.name}: Process exited with code ${code}`,
							);
						}

						resolve(code === 0);
					});
				} else {
					child.once('spawn', () => {
						child.unref();
						resolve(true);
					});
				}
			} catch (error) {
				RenderInternals.Log.error(
					{indent: false, logLevel},
					`Could not launch coding agent ${codingAgent.name}:`,
					error,
				);
				resolve(false);
			}
		});

		if (!success) {
			return false;
		}
	}

	return true;
};
