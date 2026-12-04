import {expect, test} from 'bun:test';
import {stripVTControlCharacters} from 'node:util';
import path from 'path';
import execa from 'execa';

const cliTestTimeout = 20_000;

test.each([
	{group: [], subcommand: 'lambda functions'},
	{group: ['functions'], subcommand: 'functions deploy'},
	{group: ['sites'], subcommand: 'sites create'},
	{group: ['policies'], subcommand: 'policies user'},
])(
	'shows Lambda group help and warns once for an unsupported flag: $group',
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
			{cwd: path.join(process.cwd(), '..', 'example')},
		);
		expect(task.stdout).toContain(subcommand);
		const command = ['remotion', 'lambda', ...group].join(' ');
		const output = stripVTControlCharacters(
			[task.stdout, task.stderr].join('\n'),
		);
		expect(output.match(/Ignoring unknown flag[^\n]+/g)).toEqual([
			`Ignoring unknown flag --typo for ${command}. Run ${command} --help to see the available flags.`,
		]);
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
