import Link from '@docusaurus/Link';
import React from 'react';
import {
	getLutPreview,
	getLutSlug,
	lutList,
} from '../../../docs/luts/lut-list';
import {CatalogHero} from '../Catalog/CatalogHero';
import styles from '../Elements/ElementLibrary.module.css';
import lutStyles from './LutLibrary.module.css';

export const LutLibrary: React.FC = () => {
	return (
		<>
			<CatalogHero title="Remotion LUTs">
				A LUT is a color grade preset that maps every color of a video to a new
				one. <Link to="/docs/luts">Use one in code</Link> or preview it below.
			</CatalogHero>
			<div className={styles.library}>
				<ul className={styles.grid} role="list">
					{lutList.map(({name, title}) => (
						<li key={name} className={styles.cardItem}>
							<Link
								className={styles.card}
								to={`/docs/luts/${getLutSlug(name)}`}
								title={`Open the ${title} LUT`}
							>
								<div className={styles.preview}>
									<img
										alt={`${title} LUT preview`}
										className={styles.previewMedia}
										style={{objectFit: 'cover'}}
										draggable={false}
										loading="lazy"
										decoding="async"
										src={getLutPreview(name, 'street')}
									/>
									<img
										alt=""
										className={`${styles.previewMedia} ${lutStyles.original}`}
										style={{objectFit: 'cover'}}
										draggable={false}
										loading="lazy"
										decoding="async"
										src={getLutPreview(null, 'street')}
									/>
									<span className={lutStyles.divider} aria-hidden />
								</div>
								<div className={styles.content}>
									<span className={styles.title}>{title}</span>
								</div>
							</Link>
						</li>
					))}
				</ul>
			</div>
		</>
	);
};
