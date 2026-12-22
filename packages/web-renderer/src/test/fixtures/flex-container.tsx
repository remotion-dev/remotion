const Component: React.FC = () => {
	return (
		<div
			style={{
				borderRadius: 50,
				background: 'rgb(230, 225, 252)',
				display: 'inline-flex',
				flexDirection: 'row',
				alignItems: 'center',
			}}
		>
			<div
				style={{
					height: 160,
					width: 160,
				}}
			/>
		</div>
	);
};

export const flexContainer = {
	component: Component,
	id: 'flex-container',
	width: 400,
	height: 400,
	fps: 30,
	durationInFrames: 100,
} as const;

export const anonymousItem = {
	...flexContainer,
	id: 'anonymous-item',
	width: 240,
	height: 128,
	component: ({split}: {split: boolean | null}) => {
		const index = 3;
		return (
			<div
				style={{
					font: 'bold 32px/64px Arial',
					color: 'white',
					background: 'black',
					width: '100%',
				}}
			>
				{(['flex', 'grid'] as const).map((display) => (
					<div
						key={display}
						style={{
							display,
							gridAutoFlow: 'column',
							justifyContent: 'center',
							alignItems: 'center',
							gap: 16,
						}}
					>
						{(split ?? true) ? <>Part {index}</> : 'Part ' + index}
						<div style={{width: 16, height: 16, background: 'red'}} />
					</div>
				))}
			</div>
		);
	},
};
