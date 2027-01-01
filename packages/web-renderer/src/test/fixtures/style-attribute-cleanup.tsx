import {AbsoluteFill} from 'remotion';

export const styleAttributeCleanupFixture = (literal: boolean) => {
	const Component = () => (
		<AbsoluteFill style={{backgroundColor: 'white'}}>
			<style>{`.cleanup-subject{display:block}.cleanup-marker{width:20px;height:20px;background:#1373ab}${literal ? '' : '.cleanup-subject:not([style])+.cleanup-marker{background:#1373ab}.cleanup-subject[style]+.cleanup-marker{background:#a72854}'}`}</style>
			<style>{'.sheet-motion{transform:translateX(8px)!important}'}</style>
			<svg className="cleanup-subject" width={0} height={0} />
			<div className="cleanup-marker" />
			{[
				'duration: 3s',
				'timing-function: ease-in',
				'timing-function: linear',
			].map((override, index) => (
				<div
					key={override}
					style={{position: 'absolute', left: index * 48, top: 40}}
				>
					<svg
						ref={(node) => {
							if (node)
								node.style.cssText = literal
									? 'transform:translateX(8px)'
									: `${index === 2 ? '' : 'transform:translateX(8px) !important;'}--motion: transform 2s linear;transition:var(--motion) !important;transition-${override} !important`;
						}}
						className={!literal && index === 2 ? 'sheet-motion' : undefined}
						width={28}
						height={20}
					>
						<rect width={28} height={20} fill="green" />
					</svg>
				</div>
			))}
		</AbsoluteFill>
	);
	return {
		component: Component,
		id: `style-attribute-cleanup${literal ? '-literal' : ''}`,
		width: 160,
		height: 80,
		fps: 30,
		durationInFrames: 2,
	} as const;
};
