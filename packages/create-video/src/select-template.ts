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

const parsed = minimist<Options>(process.argv.slice(2), {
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
	negatedAliases: {'no-tailwind': 'tailwind'},
	unknown: (arg) => {
		if (arg.startsWith('--no-')) {
			throw new Error(`Unknown flag ${arg.split('=')[0]}.`);
		}

		return true;
	},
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
