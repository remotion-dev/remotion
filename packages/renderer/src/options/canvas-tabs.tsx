import type {AnyRemotionOption} from './option';

const cliFlag = 'disable-canvas-tabs' as const;

export const canvasTabsOption = {
	name: 'Disable or enable Studio canvas tabs',
	addedIn: '4.0.530',
	cliFlag,
	description: () => (
		<>Studio always shows canvas tabs. This flag has no effect.</>
	),
	ssrName: null,
	docLink: 'https://www.remotion.dev/docs/options/disable-canvas-tabs',
	type: false as boolean,
	getValue: () => ({value: true, source: 'default'}),
	setConfig: () => undefined,
	id: cliFlag,
} satisfies AnyRemotionOption<boolean>;
