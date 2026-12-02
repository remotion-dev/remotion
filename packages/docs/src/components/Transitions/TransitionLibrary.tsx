import Link from '@docusaurus/Link';
import React from 'react';
import {presentations} from '../../../components/TableOfContents/transitions/presentations';
import {CatalogHero} from '../Catalog/CatalogHero';
import styles from '../Elements/ElementLibrary.module.css';
import transitionStyles from './TransitionLibrary.module.css';

export const TransitionLibrary: React.FC = () => {
	return (
		<>
			<CatalogHero title="Remotion Transitions">
				Animate between scenes with{' '}
				<Link to="/docs/transitioning">{'<TransitionSeries>'}</Link>.
			</CatalogHero>
			<div className={styles.library}>
				<ul className={styles.grid} role="list">
					{presentations.map(({slug, name, htmlInCanvas, preview}) => (
						<li key={slug} className={styles.cardItem}>
							<Link
								className={styles.card}
								to={`/docs/transitions/presentations/${slug}`}
							>
								<div
									className={`${styles.preview} ${transitionStyles.preview}`}
								>
									{preview()}
								</div>
								<div className={styles.content}>
									<span className={styles.title}>{name}</span>
									{htmlInCanvas ? (
										<span className={styles.loopable}>HTML-in-canvas</span>
									) : null}
								</div>
							</Link>
						</li>
					))}
				</ul>
			</div>
		</>
	);
};
