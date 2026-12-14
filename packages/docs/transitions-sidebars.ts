// @ts-expect-error
import type {SidebarsConfig} from '@docusaurus/plugin-content-docs';
import {catalogSidebarRoots} from './catalog-sidebar-roots';

const sidebars: SidebarsConfig = {
	transitionsSidebar: catalogSidebarRoots('transitions', {
		type: 'doc',
		id: 'index',
		label: 'Transitions',
		className: 'catalog-sidebar-root',
	}),
};

export default sidebars;
