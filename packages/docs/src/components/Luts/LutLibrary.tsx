import Link from '@docusaurus/Link';
import {StudioProtocolInternals} from '@remotion/studio-protocol';
import React from 'react';
import {
	setEffectDragData,
	setEffectDragImage,
} from '../../../components/effects-demos/effect-drag-data';
import {
	getLutPreview,
	getLutSlug,
	getLutSrc,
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
				one. Drag one into Studio or <Link to="/docs/luts">use it in code</Link>
				.
			</CatalogHero>
			<div className={styles.library}>
				<ul className={styles.grid} role="list">
					{lutList.map(({name, title, description}) => (
						<li key={name} className={styles.cardItem}>
							<Link
								className={styles.card}
								to={`/docs/luts/${getLutSlug(name)}`}
								title={`Drag ${title} onto a layer in Remotion Studio`}
								draggable
								onDragStart={(event) => {
									setEffectDragData({
										dataTransfer: event.dataTransfer,
										dragData: StudioProtocolInternals.makeDragData({
											type: 'effect',
											name: 'lut',
											importPath: '@remotion/effects/lut',
											config: {src: getLutSrc(name)},
										}),
									});
									setEffectDragImage(event.dataTransfer);
								}}
							>
								<div className={`${styles.preview} ${lutStyles.preview}`}>
									<img
										alt={`${title} LUT preview`}
										className={styles.previewMedia}
										style={{objectFit: 'cover'}}
										draggable={false}
										loading="lazy"
										decoding="async"
										src={getLutPreview(name, 'sunset')}
									/>
									<img
										alt=""
										className={`${styles.previewMedia} ${lutStyles.original}`}
										style={{objectFit: 'cover'}}
										draggable={false}
										loading="lazy"
										decoding="async"
										src={getLutPreview(null, 'sunset')}
									/>
									<span className={lutStyles.badge}>Original</span>
								</div>
								<div className={styles.content}>
									<span className={styles.title}>{title}</span>
									<span className={lutStyles.description}>{description}</span>
								</div>
							</Link>
						</li>
					))}
				</ul>
			</div>
		</>
	);
};
