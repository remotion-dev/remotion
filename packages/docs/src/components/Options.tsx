import type {AnyRemotionOption} from '@remotion/renderer';
import type React from 'react';
import type {JSX} from 'react';
import {documentedOptions} from '../documented-options';

const getOption = (id: string): AnyRemotionOption<unknown> => {
	const option = documentedOptions.find((o) => o.id === id);

	if (!option) {
		throw new Error(
			`Unknown option "${id}". Available: ${documentedOptions
				.map((o) => o.id)
				.join(', ')}`,
		);
	}

	return option;
};

export const Options: React.FC<{
	id: string;
	cli?: boolean;
}> = ({id, cli}) => {
	const option = getOption(id);

	return option.description(cli ? 'cli' : 'ssr') as JSX.Element;
};
