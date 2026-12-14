// @ts-expect-error
import type {SidebarsConfig} from '@docusaurus/plugin-content-docs';
import {catalogSidebarRoots} from './catalog-sidebar-roots';

const sidebars: SidebarsConfig = {
	templatesSidebar: catalogSidebarRoots('templates', {
		type: 'doc',
		id: 'index',
		label: 'Templates',
		className: 'catalog-sidebar-root',
	}),
};

export default sidebars;
