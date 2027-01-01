import {expect, test} from 'bun:test';
import {stripVTControlCharacters} from 'node:util';
import path from 'path';
import execa from 'execa';
import {NoReactInternals} from 'remotion/no-react';

const cliTestTimeout = 20_000;

test.each([
	{group: [], subcommand: 'lambda functions'},
	{group: ['functions'], subcommand: 'functions deploy'},
	{group: ['sites'], subcommand: 'sites create'},
	{group: ['policies'], subcommand: 'policies user'},
])(
	'reports a repeated unsupported Lambda group flag once: $group',
	async ({group, subcommand}) => {
		const task = await execa(
			'bun',
			[
				'x',
				'remotion',
				'lambda',
				...group,
				'--typo=1',
				'--typo',
				'unused-value',
			],
			{cwd: path.join(process.cwd(), '..', 'example'), reject: false},
		);
		const command = ['remotion', 'lambda', ...group].join(' ');
		const output = stripVTControlCharacters(
			[task.stdout, task.stderr].join('\n'),
		);
		const diagnostics = output.match(/^.*unknown flag[^\n]+/gim);
		if (NoReactInternals.ENABLE_V5_BREAKING_CHANGES) {
			expect(task.exitCode).toBe(1);
			expect(task.stdout).not.toContain(subcommand);
			expect(diagnostics).toEqual([
				`Unknown flag --typo for ${command}. Run ${command} --help to see the available flags.`,
			]);
		} else {
			expect(task.exitCode).toBe(0);
			expect(task.stdout).toContain(subcommand);
			expect(diagnostics).toEqual([
				`Ignoring unknown flag --typo for ${command}. This will be an error in Remotion 5.0. Run ${command} --help to see the available flags.`,
			]);
		}
	},
	cliTestTimeout,
);

test(
	'Should be able to get user policy without authentication',
	async () => {
		const task = await execa(
			'bun',
			['x', 'remotion', 'lambda', 'policies', 'user'],
			{
				cwd: path.join(process.cwd(), '..', 'example'),
			},
		);
		expect(task.stdout).toContain('iam:SimulatePrincipalPolicy');
	},
	cliTestTimeout,
);

test(
	'A filter before the Lambda command limits the regions printed',
	async () => {
		const task = await execa(
			'bun',
			['x', 'remotion', '--default-only', 'lambda', 'regions'],
			{
				cwd: path.join(process.cwd(), '..', 'example'),
			},
		);
		expect(task.stdout).toContain('us-east-1');
		expect(task.stdout).not.toContain('cn-north-1');
	},
	cliTestTimeout,
);

test(
	'Should be able to get role policy without authentication',
	async () => {
		const task = await execa(
			'bun',
			['x', 'remotion', 'lambda', 'policies', 'role'],
			{
				cwd: path.join(process.cwd(), '..', 'example'),
			},
		);
		expect(task.stdout).toContain('s3:ListAllMyBuckets');
	},
	cliTestTimeout,
);
