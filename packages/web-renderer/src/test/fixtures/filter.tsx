import {AbsoluteFill} from 'remotion';

const FilterBox: React.FC<{label: string; filterValue: string}> = ({
	label,
	filterValue,
}) => (
	<div style={{display: 'flex', flexDirection: 'column', alignItems: 'center'}}>
		<span style={{fontSize: 14, marginBottom: 6, color: '#333'}}>{label}</span>
		<div
			style={{
				backgroundColor: 'red',
				width: 80,
				height: 80,
				filter: filterValue,
			}}
		/>
	</div>
);

const Component: React.FC = () => {
	return (
		<AbsoluteFill
			style={{
				backgroundColor: '#f0f0f0',
				padding: 20,
				display: 'flex',
				flexDirection: 'row',
				flexWrap: 'wrap',
				gap: 20,
				alignContent: 'flex-start',
			}}
		>
			<FilterBox label="blur(5px)" filterValue="blur(5px)" />
			<FilterBox label="brightness(1.5)" filterValue="brightness(1.5)" />
			<FilterBox label="contrast(200%)" filterValue="contrast(200%)" />
			<FilterBox
				label="drop-shadow"
				filterValue="drop-shadow(5px 5px 3px rgba(0,0,0,0.5))"
			/>
			<FilterBox label="grayscale(100%)" filterValue="grayscale(100%)" />
			<FilterBox label="hue-rotate(90deg)" filterValue="hue-rotate(90deg)" />
			<FilterBox label="invert(100%)" filterValue="invert(100%)" />
			<FilterBox label="opacity(50%)" filterValue="opacity(50%)" />
			<FilterBox label="saturate(200%)" filterValue="saturate(200%)" />
			<FilterBox label="sepia(100%)" filterValue="sepia(100%)" />
			<FilterBox
				label="combined"
				filterValue="blur(2px) brightness(1.2) contrast(150%)"
			/>
			<FilterBox label="none" filterValue="none" />
		</AbsoluteFill>
	);
};

export const filter = {
	component: Component,
	id: 'filter',
	width: 600,
	height: 500,
	fps: 25,
	durationInFrames: 1,
} as const;
const filters = [
	'blur(4px)',
	'brightness(0.6)',
	'contrast(1.5)',
	'drop-shadow(-12px 10px 3px rgba(0,0,0,0.6))',
	'grayscale(1)',
	'hue-rotate(90deg)',
	'invert(1)',
	'opacity(0.5)',
	'saturate(2)',
	'sepia(1)',
	'blur(2px) brightness(1.2) contrast(1.5)',
	'none',
	'drop-shadow(16px -10px 0 royalblue)',
	'opacity(0.4) invert(1)',
	'invert(1) blur(3px)',
	'brightness(0.7) sepia(0.6)',
];
export const cssFilterGrid = {
	id: 'css-filter-grid',
	width: 720,
	height: 720,
	durationInFrames: 1,
	fps: 30,
	component: () => (
		<AbsoluteFill style={{backgroundColor: 'white'}}>
			{filters.map((value, i) => (
				<div
					key={value}
					style={{
						position: 'absolute',
						top: Math.floor(i / 4) * 180 + 40,
						left: (i % 4) * 180 + 40,
						width: 100,
						height: 100,
						backgroundColor: '#ec416b',
						filter: value,
					}}
				>
					<div
						style={{
							position: 'absolute',
							left: 20,
							top: 20,
							width: 60,
							height: 60,
							backgroundColor: '#258ad9',
						}}
					/>
				</div>
			))}
		</AbsoluteFill>
	),
};

export const filteredGroup = {
	id: 'filtered-group',
	width: 800,
	height: 500,
	durationInFrames: 1,
	fps: 30,
	component: () => (
		<AbsoluteFill style={{backgroundColor: 'white'}}>
			<div
				style={{
					position: 'absolute',
					left: 100,
					top: 190,
					width: 600,
					height: 120,
					backgroundColor: '#edf7ff',
					filter: 'drop-shadow(0px 14px 20px rgba(18,45,58,0.28))',
				}}
			>
				<div
					style={{
						position: 'absolute',
						left: 80,
						top: 20,
						width: 140,
						height: 80,
						backgroundColor: 'red',
						filter: 'blur(4px)',
					}}
				/>
				<div
					style={{
						position: 'absolute',
						left: 350,
						top: 20,
						width: 100,
						height: 80,
						backgroundColor: 'blue',
						filter: 'invert(1)',
					}}
				/>
			</div>
		</AbsoluteFill>
	),
};

export const nestedBlur = {
	id: 'nested-blur',
	width: 180,
	height: 180,
	fps: 30,
	durationInFrames: 1,
	component: () => (
		<AbsoluteFill style={{backgroundColor: 'white'}}>
			<div
				style={{
					position: 'absolute',
					left: 40,
					top: 40,
					width: 100,
					height: 100,
					filter: 'invert(1)',
				}}
			>
				<AbsoluteFill style={{backgroundColor: 'red', filter: 'blur(10px)'}} />
			</div>
		</AbsoluteFill>
	),
};
