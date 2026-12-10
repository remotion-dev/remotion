import Link from '@docusaurus/Link';
import React from 'react';
import {elementLibraries} from './element-libraries-data';
import styles from './ElementsOverview.module.css';

export const ElementLibraryStrip: React.FC = () => {
	return (
		<div className={styles.strip}>
			{elementLibraries.map(({bannerUrl, browseUrl, displayName}) => (
				<Link key={displayName} to={browseUrl} className={styles.card}>
					{bannerUrl ? (
						<img alt="" className={styles.banner} src={bannerUrl} />
					) : null}
					<div className={styles.label}>{displayName}</div>
				</Link>
			))}
		</div>
	);
};
