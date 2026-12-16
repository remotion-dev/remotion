import path from 'node:path';
import docsPlugin, {validateOptions} from '@docusaurus/plugin-content-docs';

const catalogs = [
	{id: 'elements', directory: 'elements'},
	{id: 'effects', directory: 'effects'},
	{id: 'transitions', directory: 'transitions-catalog'},
	{id: 'templates', directory: 'templates-catalog'},
	{id: 'sfx', directory: 'sfx-catalog'},
	{id: 'luts', directory: 'luts-catalog'},
];

// Match only catalog URLs so other paths still reach the site's 404 page.
export const catalogRouteBasePath = `/:catalog(${catalogs.map(({id}) => id).join('|')})`;

export default async function catalogDocs(context, options) {
	const plugin = await docsPlugin(context, options);
	// Keep category discovery, file watching and pagination local to each
	// catalog. Using "." for discovery would also walk all of node_modules.
	const sources = await Promise.all(
		catalogs.map(({id, directory}) =>
			docsPlugin(context, {
				...options,
				id,
				path: directory,
				routeBasePath: id,
				sidebarPath: `./${id}-sidebars.ts`,
			}),
		),
	);

	return {
		...plugin,
		getPathsToWatch() {
			return sources.flatMap((source) => source.getPathsToWatch());
		},
		async loadContent() {
			const versions = await Promise.all(
				sources.map(
					async (source) => (await source.loadContent()).loadedVersions[0],
				),
			);
			const docs = versions.flatMap((version) => version.docs);
			const ids = new Set();
			for (const doc of docs) {
				if (ids.has(doc.id)) {
					throw new Error(
						`Duplicate catalog doc ID "${doc.id}" in ${doc.source}`,
					);
				}

				ids.add(doc.id);
			}

			// One version and one sidebar keep both Docusaurus layouts mounted.
			return {
				loadedVersions: [
					{
						...versions[0],
						path: context.baseUrl,
						contentPath: context.siteDir,
						docs,
						drafts: versions.flatMap((version) => version.drafts),
						sidebars: {
							catalogSidebar: versions.flatMap(
								(version) => version.sidebars.catalogSidebar,
							),
						},
					},
				],
			};
		},
		configureWebpack(...args) {
			const config = plugin.configureWebpack(...args);
			// Only compile catalog MDX with this instance's metadata.
			for (const rule of config.module.rules) {
				rule.include = catalogs.map(
					({directory}) => path.join(context.siteDir, directory) + path.sep,
				);
			}

			return config;
		},
	};
}

catalogDocs.validateOptions = validateOptions;
