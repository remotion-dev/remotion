import type {LambdaCommandLine} from '../args';
import {yesOrNo} from './yes-or-no';

export const forceFlagProvided = (commandLine: LambdaCommandLine) =>
	commandLine.f || commandLine.force || commandLine.yes || commandLine.y;

export const confirmCli = async ({
	delMessage,
	commandLine,
}: {
	delMessage: string;
	commandLine: LambdaCommandLine;
}): Promise<boolean> => {
	if (forceFlagProvided(commandLine)) {
		return true;
	}

	const result = await yesOrNo({question: delMessage, defaultValue: true});

	return result;
};
