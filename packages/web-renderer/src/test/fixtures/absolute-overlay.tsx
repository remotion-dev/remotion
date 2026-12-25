import {AbsoluteFill, useCurrentFrame} from 'remotion';

const Overlay = () => {
	const frame = useCurrentFrame();
	const className = 'generated-overlay-' + frame;
	if (frame >= 13) {
		return (
			<AbsoluteFill style={{backgroundColor: 'white'}}>
				<style>{`.${className}::after{content:"";position:absolute;inset:60px 24px;background:blue}`}</style>
				<div
					className={className}
					style={{
						position: 'absolute',
						inset: 0,
						clipPath: frame === 13 ? 'inset(0 round 16px)' : 'none',
						filter: frame === 14 ? 'opacity(0.4)' : 'none',
						textAlign: 'center',
						lineHeight: '240px',
					}}
				>
					{frame === 13 ? (
						<div
							style={{
								position: 'absolute',
								left: 40,
								top: 20,
								width: 260,
								height: 200,
								backgroundColor: 'lime',
							}}
						/>
					) : (
						'Title'
					)}
				</div>
			</AbsoluteFill>
		);
	}

	if (frame >= 9) {
		// The ordinary child must paint below ::before, even when the transformed
		// child comes first in the tree.
		const raised = (
			<div
				style={{
					width: 100,
					height: 200,
					backgroundColor: 'lime',
					transform: 'translateX(10px)',
				}}
			/>
		);
		return (
			<AbsoluteFill style={{backgroundColor: 'white'}}>
				<style>{`.${className}::${frame === 11 ? 'after' : 'before'}{content:"";position:absolute;inset:60px 24px;background:blue}`}</style>
				<div
					className={className}
					style={{
						position: 'absolute',
						inset: 0,
						display: 'flex',
						opacity: frame === 12 ? 0.4 : 1,
					}}
				>
					{frame === 10 ? raised : null}
					<div style={{width: 160, height: 200, backgroundColor: 'red'}} />
					{/* A skipped child must not consume the pending decoration. */}
					{frame === 12 ? (
						<div style={{position: 'relative', display: 'none'}} />
					) : null}
					{frame !== 10 ? raised : null}
					{frame === 12 ? (
						<div
							style={{
								position: 'relative',
								width: 70,
								height: 200,
								backgroundColor: 'red',
							}}
						/>
					) : null}
				</div>
			</AbsoluteFill>
		);
	}

	if (frame >= 6) {
		return (
			<AbsoluteFill style={{backgroundColor: 'white'}}>
				<style>{`.${className}::${frame === 8 ? 'before' : 'after'}{content:"";position:absolute;inset:60px 24px;background:blue}`}</style>
				<div
					style={{
						position: 'relative',
						width: frame === 7 ? 200 : 360,
						height: 240,
						overflow: frame === 7 ? 'clip' : 'visible',
					}}
				>
					<div
						className={className}
						style={{
							position: 'absolute',
							width: 360,
							height: 240,
							backgroundColor: 'white',
							...(frame === 6
								? {
										overflow: 'hidden',
										borderRadius: 16,
										boxShadow: '2px 2px white',
									}
								: {}),
							textAlign: 'center',
							lineHeight: '240px',
						}}
					>
						{frame === 8 ? (
							<span style={{display: 'contents', position: 'relative'}}>
								Title
							</span>
						) : (
							<div
								style={{
									position: frame === 7 ? 'fixed' : 'absolute',
									left: 40,
									top: 20,
									width: 260,
									height: 200,
									backgroundColor: 'lime',
								}}
							/>
						)}
					</div>
				</div>
			</AbsoluteFill>
		);
	}

	return (
		<AbsoluteFill style={{backgroundColor: 'white'}}>
			<style>{`.${className}::${frame === 2 || frame === 5 ? 'after' : 'before'}{content:"";position:absolute;inset:60px 24px;background:blue}`}</style>
			<div
				className={className}
				style={{
					position: 'absolute',
					inset: 0,
					display: frame >= 4 ? 'flex' : 'block',
					flexDirection: frame === 5 ? 'column' : 'row',
					opacity: frame === 3 ? 0.4 : 1,
				}}
			>
				<div
					style={{
						width: 180,
						height: 200,
						backgroundColor: 'lime',
						position:
							frame === 1 || frame === 2 || frame === 4 || frame === 5
								? 'relative'
								: 'static',
					}}
				/>
			</div>
		</AbsoluteFill>
	);
};

export const generatedOverlay = {
	id: 'generated-overlay',
	component: Overlay,
	width: 360,
	height: 240,
	fps: 30,
	durationInFrames: 15,
} as const;
