import {AbsoluteFill, Sequence} from 'remotion';
import {ThreeDCheck} from '../3DCheck';

const backends = ['Canvas 2D', 'WebGL', 'WebGPU'];

export const EffectsBackendsSlide = () => {
	return (
		<AbsoluteFill
			data-theme="dark"
			style={{
				display: 'grid',
				placeItems: 'center',
				boxSizing: 'border-box',
				padding: '48px 7% 132px 14%',
				backgroundColor: 'var(--background, #18191A)',
				color: 'var(--text-color, #FFFFFF)',
				colorScheme: 'dark',
				fontFamily: 'Effects GT Planar, sans-serif',
				fontFeatureSettings: '"ss03" on',
				fontWeight: 700,
			}}
		>
			<div style={{width: '100%'}}>
				<h2
					style={{
						margin: '0 0 60px',
						fontSize: 100,
						lineHeight: 1.02,
						letterSpacing: '-0.045em',
						fontWeight: 'inherit',
					}}
				>
					It&apos;s just...
				</h2>
				<ul
					style={{
						display: 'grid',
						gap: 32,
						margin: 0,
						padding: 0,
						listStyle: 'none',
					}}
				>
					{backends.map((backend, index) => (
						<li
							key={backend}
							style={{
								display: 'flex',
								alignItems: 'center',
								gap: 36,
								fontSize: 100,
								lineHeight: 1.1,
								letterSpacing: '-0.025em',
							}}
						>
							<div
								aria-hidden
								style={{
									position: 'relative',
									width: 120,
									height: 120,
									scale: 0.435,
								}}
							>
								<Sequence
									layout="none"
									name={backend}
									trimBefore={30 - index * 3}
								>
									<ThreeDCheck backFace={null} />
								</Sequence>
							</div>
							{backend}
						</li>
					))}
				</ul>
			</div>
		</AbsoluteFill>
	);
};
