// @ts-expect-error
import type {SidebarsConfig} from '@docusaurus/plugin-content-docs';
import {catalogSidebarRoots} from './catalog-sidebar-roots';

const sidebars: SidebarsConfig = {
	lutsSidebar: catalogSidebarRoots('luts', {
		type: 'doc',
		id: 'index',
		label: 'LUTs',
		className: 'catalog-sidebar-root',
	}),
};

export default sidebars;
