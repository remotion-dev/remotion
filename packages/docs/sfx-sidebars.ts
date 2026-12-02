// @ts-expect-error
import type {SidebarsConfig} from '@docusaurus/plugin-content-docs';
import {catalogSidebarRoots} from './catalog-sidebar-roots';

const sidebars: SidebarsConfig = {
	sfxSidebar: catalogSidebarRoots('sfx', {
		type: 'category',
		label: 'SFX',
		className: 'catalog-sidebar-root',
		link: {type: 'doc', id: 'index'},
		collapsible: false,
		items: [{type: 'link', label: 'API reference', href: '/docs/sfx'}],
	}),
};

export default sidebars;
