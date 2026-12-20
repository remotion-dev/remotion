import type {SidebarsConfig} from '@docusaurus/plugin-content-docs';

const sidebars: SidebarsConfig = {
	catalogSidebar: [
		{
			customProps: {catalogRoot: 'transitions'},
			type: 'doc',
			id: 'transitions',
			label: 'Transitions',
			className: 'catalog-sidebar-root',
		},
	],
};

export default sidebars;
