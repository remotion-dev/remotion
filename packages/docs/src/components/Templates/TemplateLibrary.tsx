import Link from '@docusaurus/Link';
import {CreateVideoInternals} from 'create-video';
import React from 'react';
import {CatalogHero} from '../Catalog/CatalogHero';
import {EditorIcon} from '../icons/editor';
import {SkiaIcon} from '../icons/skia';
import {TimelineIcon} from '../icons/timeline';
import styles from '../Elements/ElementLibrary.module.css';
import templateStyles from './TemplateLibrary.module.css';

const paidTemplates = [
	{
		label: 'Editor Starter',
		description: 'A boilerplate for starting your own video editor',
		href: 'https://www.remotion.dev/store/editor-starter',
		icon: <EditorIcon />,
	},
	{
		label: 'Watercolor Map',
		description: 'A beautiful 2D map for travel videos',
		href: 'https://www.remotion.dev/store/watercolor-map',
		icon: <SkiaIcon />,
	},
	{
		label: '<Timeline />',
		description: 'A copy pasteable component for timeline-based editing',
		href: 'https://www.remotion.dev/store/timeline',
		icon: <TimelineIcon />,
	},
];

export const TemplateLibrary: React.FC = () => {
	return (
		<>
			<CatalogHero title="Remotion Templates">
				Jumpstart your project with a template that fits your use case.
			</CatalogHero>
			<div className={styles.library}>
				<section className={styles.section} aria-labelledby="free-templates">
					<h2 id="free-templates" className={`anchor ${styles.categoryTitle}`}>
						Free templates
					</h2>
					<ul className={styles.grid} role="list">
						{CreateVideoInternals.FEATURED_TEMPLATES.map((template) => (
							<li key={template.cliId} className={styles.cardItem}>
								<Link
									className={styles.card}
									to={`/templates/${template.cliId}`}
								>
									<div className={styles.preview}>
										<img
											alt=""
											className={styles.previewMedia}
											style={{objectFit: 'cover'}}
											loading="lazy"
											decoding="async"
											src={
												template.type === 'video'
													? `https://image.mux.com/${template.promoVideo.muxId}/thumbnail.jpg?width=640`
													: template.promoBanner.src
											}
										/>
									</div>
									<div className={styles.content}>
										<span className={styles.title}>
											{template.homePageLabel}
										</span>
										<span className={templateStyles.description}>
											{template.description}
										</span>
									</div>
								</Link>
							</li>
						))}
					</ul>
				</section>
				<section className={styles.section} aria-labelledby="paid-templates">
					<h2 id="paid-templates" className={`anchor ${styles.categoryTitle}`}>
						Paid templates
					</h2>
					<ul className={styles.grid} role="list">
						{paidTemplates.map(({label, description, href, icon}) => (
							<li key={href} className={styles.cardItem}>
								<Link className={styles.card} to={href}>
									<div
										className={`${styles.preview} ${templateStyles.iconPreview}`}
									>
										{icon}
									</div>
									<div className={styles.content}>
										<span className={styles.title}>{label}</span>
										<span className={templateStyles.description}>
											{description}
										</span>
									</div>
								</Link>
							</li>
						))}
					</ul>
				</section>
				<p className={templateStyles.more}>
					Find more in the list of <Link to="/docs/resources">Resources</Link>.
				</p>
			</div>
		</>
	);
};
