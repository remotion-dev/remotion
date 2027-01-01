import type {SidebarsConfig} from '@docusaurus/plugin-content-docs';

const sidebars: SidebarsConfig = {
	catalogSidebar: [
		{
			customProps: {catalogRoot: 'luts'},
			type: 'doc',
			id: 'luts',
			label: 'LUTs',
			className: 'catalog-sidebar-root',
		},
	],
};

export default sidebars;
