import {remotionFlatConfig} from '@remotion/eslint-config-internal';

const config = remotionFlatConfig({react: false});

export default {
	...config,
	ignores: [...(config.ignores ?? []), 'src/generated/**'],
};
