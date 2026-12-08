export type CatalogRoot =
	| 'elements'
	| 'effects'
	| 'transitions'
	| 'templates'
	| 'sfx'
	| 'luts';

const roots: {id: CatalogRoot; label: string; href: string}[] = [
	{id: 'elements', label: 'Elements', href: '/elements/'},
	{id: 'effects', label: 'Effects', href: '/effects/'},
	{id: 'transitions', label: 'Transitions', href: '/transitions/'},
	{id: 'templates', label: 'Templates', href: '/templates/'},
	{id: 'sfx', label: 'SFX', href: '/sfx/'},
	{id: 'luts', label: 'LUTs', href: '/luts/'},
];

export const catalogSidebarRoots = <T extends {className: string}>(
	current: CatalogRoot,
	currentItem: T,
) =>
	roots.map(({id, label, href}) =>
		id === current
			? {...currentItem, customProps: {catalogRoot: id}}
			: {
					type: 'link' as const,
					label,
					href,
					className: 'catalog-sidebar-root',
					customProps: {catalogRoot: id},
				},
	);
