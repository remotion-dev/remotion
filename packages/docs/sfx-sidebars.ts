// @ts-expect-error
import type {SidebarsConfig} from '@docusaurus/plugin-content-docs';
import {catalogSidebarRoots} from './catalog-sidebar-roots';

const sidebars: SidebarsConfig = {
	sfxSidebar: catalogSidebarRoots('sfx', {
		type: 'doc',
		id: 'index',
		label: 'SFX',
		className: 'catalog-sidebar-root',
	}),
};

export default sidebars;
