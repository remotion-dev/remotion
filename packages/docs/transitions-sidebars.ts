// @ts-expect-error
import type {SidebarsConfig} from '@docusaurus/plugin-content-docs';

const sidebars: SidebarsConfig = {
	transitionsSidebar: [
		{
			type: 'link',
			label: 'Elements',
			href: '/elements/',
			className: 'catalog-sidebar-root',
		},
		{
			type: 'link',
			label: 'Effects',
			href: '/effects/',
			className: 'catalog-sidebar-root',
		},
		{
			type: 'doc',
			id: 'index',
			label: 'Transitions',
			className: 'catalog-sidebar-root',
		},
		{
			type: 'link',
			label: 'Templates',
			href: '/templates',
			className: 'catalog-sidebar-root',
		},
		{
			type: 'link',
			label: 'SFX',
			href: '/docs/sfx',
			className: 'catalog-sidebar-root',
		},
	],
};

export default sidebars;
