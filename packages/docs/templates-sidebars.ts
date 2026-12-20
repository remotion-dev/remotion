import type {SidebarsConfig} from '@docusaurus/plugin-content-docs';

const sidebars: SidebarsConfig = {
	catalogSidebar: [
		{
			customProps: {catalogRoot: 'templates'},
			type: 'doc',
			id: 'templates',
			label: 'Templates',
			className: 'catalog-sidebar-root',
		},
	],
};

export default sidebars;
