import {lambdaCliOptions} from '@remotion/lambda/internal/cli-metadata';
import type {AnyRemotionOption} from '@remotion/renderer';
import {BrowserSafeApis} from '@remotion/renderer/client';

export const documentedOptions: AnyRemotionOption<unknown>[] = [
	...Object.values(BrowserSafeApis.options),
	...Object.values(lambdaCliOptions),
];
