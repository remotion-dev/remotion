import Link from '@docusaurus/Link';
import * as sfx from '@remotion/sfx';
import {StudioProtocolInternals} from '@remotion/studio-protocol';
import React, {useMemo, useState} from 'react';
import {setSfxDragData} from '../../../components/sfx-demos/sfx-drag-data';
import {
	getWaveformSamples,
	makeWaveformBars,
	PlayButton,
} from '../../../docs/sfx/PlayButton';
import {CatalogHero} from '../Catalog/CatalogHero';
import styles from '../Elements/ElementLibrary.module.css';
import sfxStyles from './SfxLibrary.module.css';

const SfxCard: React.FC<{
	readonly name: string;
	readonly src: string;
}> = ({name, src}) => {
	const [progress, setProgress] = useState<number | null>(null);
	const bars = useMemo(() => {
		const samples = getWaveformSamples(src);
		return samples ? makeWaveformBars(samples) : null;
	}, [src]);

	return (
		<li className={styles.cardItem}>
			<div className={styles.card}>
				<div
					className={`${styles.preview} ${sfxStyles.preview}`}
					draggable
					title={`Drag ${name} into Remotion Studio`}
					onDragStart={(event) => {
						setSfxDragData({
							dataTransfer: event.dataTransfer,
							dragData: StudioProtocolInternals.makeDragData({
								type: 'sfx',
								name,
								url: src,
							}),
						});
					}}
				>
					<div className={sfxStyles.playButton} draggable={false}>
						<PlayButton
							src={src}
							size={40}
							depth={0.5}
							showDragTarget={false}
							onProgress={setProgress}
						/>
					</div>
					{bars ? (
						<div className={sfxStyles.bars} aria-hidden="true">
							{bars.map((bar, index) => (
								<div
									// eslint-disable-next-line react/no-array-index-key
									key={index}
									className={
										progress !== null && progress > index / bars.length
											? `${sfxStyles.bar} ${sfxStyles.barPlayed}`
											: sfxStyles.bar
									}
									style={{height: `${Math.max(8, bar * 100)}%`}}
								/>
							))}
						</div>
					) : null}
				</div>
				<div className={styles.content}>
					<Link
						className={`${styles.title} ${sfxStyles.titleLink}`}
						to={`/docs/sfx/${name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`}
					>
						{name}
					</Link>
				</div>
			</div>
		</li>
	);
};

export const SfxLibrary: React.FC = () => {
	return (
		<>
			<CatalogHero title="Remotion SFX">
				Drag a sound effect into Studio or{' '}
				<Link to="/docs/sfx">use it in code</Link>.
			</CatalogHero>
			<div className={styles.library}>
				<ul className={styles.grid} role="list">
					{Object.entries(sfx).map(([name, src]) => (
						<SfxCard key={name} name={name} src={src} />
					))}
				</ul>
			</div>
		</>
	);
};
