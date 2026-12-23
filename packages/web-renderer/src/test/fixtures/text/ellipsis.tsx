import {AbsoluteFill, useCurrentFrame} from 'remotion';

const Ellipsis = () => {
	const frame = useCurrentFrame();
	const rows =
		frame < 4 ? ['flex', 'inline', 'plain'] : ['grid', 'inline-block', 'link'];
	const title = 'An introduction to motion design';
	return (
		<AbsoluteFill
			style={{
				backgroundColor: '#152344',
				color: 'white',
				justifyContent: 'center',
				alignItems: 'center',
				gap: frame < 4 ? 6 : 12,
			}}
		>
			{rows.map((kind) => (
				<div
					key={kind}
					style={{
						width: 360 + (frame % 4) * 10,
						display: kind === 'flex' || kind === 'grid' ? kind : 'block',
						justifyItems: kind === 'grid' ? 'start' : undefined,
						backgroundColor: '#3156aa',
					}}
				>
					<div
						style={{
							display: kind === 'inline-block' ? 'inline-block' : 'block',
							width:
								kind === 'link' || kind === 'inline-block' ? '100%' : undefined,
							maxWidth: kind === 'grid' ? '100%' : undefined,
							boxSizing: 'border-box',
							font: 'bold 34px/48px Arial',
							overflow: 'hidden',
							padding: '0 20px',
							whiteSpace: 'nowrap',
							textOverflow: 'ellipsis',
						}}
					>
						{kind === 'inline' || kind === 'inline-block' ? (
							<span
								style={
									kind === 'inline-block'
										? {
												backgroundColor: '#a93260',
												borderRadius: 10,
												...{cornerShape: 'bevel'},
												boxDecorationBreak: 'clone',
												padding: '0 8px',
											}
										: undefined
								}
							>
								{kind === 'inline-block' ? (
									<>
										Watch
										<br />
									</>
								) : null}
								{title}
							</span>
						) : kind === 'link' ? (
							<a href="#title" style={{color: 'white'}}>
								<span
									style={{isolation: 'isolate', backgroundColor: '#ab4079'}}
								>
									New
								</span>
								<span style={{marginLeft: -16, backgroundColor: '#167391'}}>
									{title}
								</span>
							</a>
						) : (
							title
						)}
					</div>
				</div>
			))}
			{frame < 4 ? (
				<div style={{display: 'flex', width: 346}}>
					<div style={{minWidth: 0}}>
						<div
							style={{
								font: 'bold 34px/42px Arial',
								whiteSpace: 'nowrap',
								overflow: 'hidden',
								textOverflow: 'ellipsis',
								textShadow: '1px 2px 3px #101632',
							}}
						>
							Final Cut with Alexander
						</div>
					</div>
				</div>
			) : null}
		</AbsoluteFill>
	);
};

export const ellipsis = {
	component: Ellipsis,
	id: 'Ellipsis',
	width: 448,
	height: 216,
	fps: 30,
	durationInFrames: 8,
} as const;
