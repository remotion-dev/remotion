import chalk from 'chalk';
import {makeHyperlink} from './hyperlinks/make-link';
import minimist from './minimist';
import {selectAsync} from './prompts';
import type {Template} from './templates';
import {FEATURED_TEMPLATES, PAID_TEMPLATES} from './templates';

const ALL_TEMPLATES = [...FEATURED_TEMPLATES, ...PAID_TEMPLATES];

type Options = {
	tmp: boolean;
	yes: boolean;
	tailwind: boolean;
	help: boolean;
};

const args = process.argv.slice(2);
for (const [index, arg] of args.entries()) {
	if (arg === '--') {
		break;
	}

	if (arg === '--no-tailwind' || arg.startsWith('--no-tailwind=')) {
		args[index] =
			arg === '--no-tailwind=false' ? '--tailwind=true' : '--tailwind=false';
	}
}

const parsed = minimist<Options>(args, {
	boolean: [
		...ALL_TEMPLATES.map((f) => f.cliId),
		'tmp',
		'yes',
		'tailwind',
		'skills',
		'help',
	],
	string: ['_'],
	alias: {y: 'yes', h: 'help'},
});

export const isTmpFlagSelected = () => parsed.tmp;

export const isYesFlagSelected = () => parsed.yes;

export const isTailwindFlagSelected = () => parsed.tailwind;

export const isSkillsFlagSelected = () => parsed.skills;

export const isHelpFlagSelected = () => parsed.help;

export const getPositionalArguments = () => parsed._;

export const getDirectoryArgument = (): string | null => {
	const positionalArgs = getPositionalArguments();
	return positionalArgs.length > 0 ? positionalArgs[0] || null : null;
};

export const isFlagSelected = ALL_TEMPLATES.find((f) => {
	return parsed[f.cliId];
});

export const selectTemplate = async () => {
	if (isFlagSelected) {
		return isFlagSelected;
	}

	if (isYesFlagSelected()) {
		throw new Error(
			'A template must be specified when using --yes. Example: --yes --blank',
		);
	}

	return (await selectAsync({
		message: 'Choose a template:',
		optionsPerPage: 20,
		choices: ALL_TEMPLATES.map((template) => {
			return {
				value: template,
				title: `${chalk.blue(template.shortName)}${
					template.cliId === 'editor-starter'
						? ' ' + chalk.yellow('(Paid)')
						: ''
				}${chalk.reset(
					` ${chalk.gray(template.description.trim())} ${chalk.gray(
						makeHyperlink({
							text: '(?)',
							url:
								template.cliId === 'editor-starter'
									? `${template.previewURL}`
									: `https://remotion.dev/templates/${template.cliId}`,
							fallback: '',
						}),
					)}`,
				)}`,
			};
		}),
	})) as Template;
};
