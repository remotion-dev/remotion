import type {SidebarsConfig} from '@docusaurus/plugin-content-docs';

const sidebars: SidebarsConfig = {
	catalogSidebar: [
		{
			customProps: {catalogRoot: 'sfx'},
			type: 'doc',
			id: 'sfx',
			label: 'SFX',
			className: 'catalog-sidebar-root',
		},
	],
};

export default sidebars;
