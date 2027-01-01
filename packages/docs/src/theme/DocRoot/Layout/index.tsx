import {useDocsSidebar} from '@docusaurus/plugin-content-docs/client';
import {useLocation} from '@docusaurus/router';
import {HtmlClassNameProvider} from '@docusaurus/theme-common';
import DocRootLayout from '@theme-original/DocRoot/Layout';
import type {Props} from '@theme/DocRoot/Layout';
import clsx from 'clsx';
import React, {useEffect, type ReactNode} from 'react';
import '../../../css/catalog.css';

export default function DocRootLayoutWrapper(props: Props): ReactNode {
	const sidebar = useDocsSidebar();
	const {pathname} = useLocation();
	const isCatalog = sidebar?.name === 'catalogSidebar';

	useEffect(() => {
		// On a direct load the browser can look for the anchor before MDX mounts.
		if (isCatalog && window.location.hash && window.scrollY === 0) {
			const target = document.getElementById(window.location.hash.slice(1));
			if (target?.hasAttribute('data-catalog-category')) {
				target.scrollIntoView();
			}
		}
	}, [isCatalog]);

	if (!isCatalog && pathname.replace(/\/$/, '') !== '/elements/libraries') {
		return <DocRootLayout {...props} />;
	}

	return (
		<HtmlClassNameProvider
			className={clsx('catalog-layout', {
				'elements-layout':
					pathname === '/elements' || pathname.startsWith('/elements/'),
			})}
		>
			<DocRootLayout {...props} />
		</HtmlClassNameProvider>
	);
}
