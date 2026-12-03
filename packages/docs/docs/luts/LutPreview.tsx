import React, {useState} from 'react';
import {getLutPreview, lutList, lutSamples, type LutName} from './lut-list';
import styles from './LutPreview.module.css';

export const LutPreview: React.FC<{
	readonly name: LutName;
}> = ({name}) => {
	const [sample, setSample] = useState<(typeof lutSamples)[number]>('wildlife');
	const [split, setSplit] = useState(50);
	const {title} = lutList.find((lut) => lut.name === name)!;

	return (
		<div>
			<div className={styles.comparison}>
				<img
					className={styles.image}
					src={getLutPreview(null, sample)}
					alt={`${sample} footage without a LUT`}
					draggable={false}
				/>
				<img
					className={styles.image}
					style={{clipPath: `inset(0 0 0 ${split}%)`}}
					src={getLutPreview(name, sample)}
					alt={`${sample} footage with the ${title} LUT`}
					draggable={false}
				/>
				<div className={styles.divider} style={{left: `${split}%`}} />
				<span className={styles.label} style={{left: 8}}>
					Original
				</span>
				<span className={styles.label} style={{right: 8}}>
					{title}
				</span>
				<input
					className={styles.slider}
					type="range"
					min={0}
					max={100}
					value={split}
					aria-label="Position of the before and after divider"
					onChange={(event) => setSplit(Number(event.target.value))}
				/>
			</div>
			<div className={styles.samples}>
				{lutSamples.map((option) => (
					<button
						key={option}
						type="button"
						className={styles.sample}
						aria-pressed={option === sample}
						aria-label={`Preview on ${option} footage`}
						onClick={() => setSample(option)}
					>
						<img src={getLutPreview(name, option)} alt="" draggable={false} />
					</button>
				))}
			</div>
		</div>
	);
};
