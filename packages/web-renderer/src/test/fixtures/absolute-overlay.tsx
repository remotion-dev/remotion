import {AbsoluteFill, useCurrentFrame} from 'remotion';

const Overlay = () => {
	const frame = useCurrentFrame();
	const className = 'generated-overlay-' + frame;
	if (frame === 25 || frame === 29 || frame === 30) {
		return (
			<AbsoluteFill style={{backgroundColor: 'white'}}>
				<style>{`.${className}::after{content:"";display:block;position:relative;width:120px;height:120px;background:lime}`}</style>
				<style>{`.${className}-shown::before {content:"";position:absolute;top:140px;left:60px;width:40px;height:40px;background:blue} .${className}-hidden::before {content:"";position:absolute;display:none}`}</style>
				<div
					className={
						frame === 30
							? className + '-shown'
							: frame === 29
								? className + '-hidden'
								: undefined
					}
					style={{position: 'absolute', inset: 0}}
				>
					<div
						style={{
							position: 'relative',
							width: 120,
							height: 120,
							marginBottom: -120,
							backgroundColor: 'red',
						}}
					/>
					<div
						className={className}
						style={{
							float: 'left',
							width: 120,
							height: frame === 30 ? 240 : 120,
							backgroundColor: frame === 30 ? 'orange' : undefined,
							outline: frame === 30 ? '1px solid black' : 'none',
						}}
					/>
				</div>
			</AbsoluteFill>
		);
	}

	if (frame === 26 || frame === 27) {
		const paint = {
			position: 'absolute',
			inset: 0,
			backgroundImage: 'repeating-radial-gradient(blue 0 10px,red 10px 20px)',
		} as const;
		return (
			<AbsoluteFill style={{backgroundColor: 'white'}}>
				<style>{`.${className}::after{content:"";position:absolute;width:80px;height:80px;top:0;left:0;background:lime}`}</style>
				<div className={frame === 26 ? className : undefined} style={paint}>
					<div style={{width: 120, height: 120, backgroundColor: 'magenta'}} />
					{frame === 27 ? (
						<div
							style={{
								position: 'absolute',
								left: 0,
								top: 0,
								width: 80,
								height: 80,
								backgroundColor: 'lime',
							}}
						/>
					) : null}
				</div>
			</AbsoluteFill>
		);
	}

	if (frame === 22) {
		return (
			<AbsoluteFill style={{backgroundColor: 'white'}}>
				<style>{`.${className}::before{content:"";position:absolute;inset:60px 24px;background:blue}`}</style>
				<div className={className} style={{position: 'absolute', inset: 0}}>
					<div
						style={{
							position: 'relative',
							width: 120,
							height: 120,
							marginBottom: -120,
							backgroundColor: 'lime',
						}}
					/>
					<div
						style={{
							float: 'left',
							width: 200,
							height: 200,
							backgroundColor: 'red',
						}}
					/>
				</div>
			</AbsoluteFill>
		);
	}

	if (
		(frame >= 20 && frame < 25) ||
		frame === 31 ||
		frame === 32 ||
		frame === 34 ||
		frame === 35
	) {
		const sibling = (
			<div
				style={{
					position: 'relative',
					width: 80,
					height: 100,
					marginBottom: -100,
					backgroundColor: 'magenta',
				}}
			/>
		);
		return (
			<AbsoluteFill style={{backgroundColor: 'white'}}>
				<style>{`.${className}::before{content:"";position:absolute;inset:60px 24px;background:blue}
 .${className} > .leaf::after{content:"";display:block;position:${frame === 21 || frame >= 31 ? 'static' : 'relative'};transform:${frame === 31 ? 'translateX(0)' : 'none'};opacity:${frame === 32 ? 0.5 : 1};z-index:${frame >= 34 ? 0 : 'auto'};width:120px;height:120px;background:lime}`}</style>
				<div className={className} style={{position: 'absolute', inset: 0}}>
					{frame === 23 ? sibling : null}
					<div
						className="leaf"
						style={{
							display: frame === 34 ? 'flex' : frame === 35 ? 'grid' : 'block',
							width: 200,
							height: 200,
							marginBottom: -200,
							backgroundColor: 'red',
						}}
					/>
					{frame === 24 ? sibling : null}
				</div>
			</AbsoluteFill>
		);
	}

	if (frame === 18 || frame === 19 || frame === 33) {
		const projected = frame !== 18;
		return (
			<AbsoluteFill style={{backgroundColor: 'white'}}>
				<style>{`.${className}::after{content:"";position:absolute;left:${projected ? 160 : 0}px;top:${projected ? 40 : 150}px;width:120px;height:50px;background:blue}`}</style>
				<div
					style={{
						position: 'absolute',
						// Keep the wrapper fractional but project the decoration onto
						// integral edges. With rotateY(60deg), x = 0.5 + 82/4 + 160/2.
						width: projected ? 82 : 80,
						height: 100,
						left: projected ? 0.5 : 0,
						transform: projected ? 'rotateY(60deg)' : 'none',
					}}
				>
					<div
						className={frame === 33 ? undefined : className}
						style={{
							position: 'relative',
							width: 320,
							height: 100,
							display: projected ? 'block' : 'flex',
							maxHeight: 100,
							opacity: 0.4,
						}}
					>
						<div style={{width: 40, height: 20, backgroundColor: 'lime'}} />
						{frame === 33 ? (
							<div
								style={{
									position: 'absolute',
									left: 160,
									top: 40,
									width: 120,
									height: 50,
									backgroundColor: 'blue',
								}}
							/>
						) : null}
					</div>
				</div>
			</AbsoluteFill>
		);
	}

	if (frame === 17 || frame === 28) {
		// The projected leaf lies entirely behind the decoration.
		return (
			<AbsoluteFill style={{backgroundColor: 'white'}}>
				<style>{`.${className}::after{content:"";position:absolute;inset:60px 24px;background:blue}`}</style>
				<div
					className={frame === 17 ? className : undefined}
					style={{position: 'absolute', inset: 0, transform: 'rotateY(60deg)'}}
				>
					<div
						style={{
							position: 'absolute',
							inset: '80px',
							backgroundColor: 'lime',
							transform: 'rotateY(60deg)',
						}}
					/>
					{frame === 28 ? (
						<div
							style={{
								position: 'absolute',
								inset: '60px 24px',
								backgroundColor: 'blue',
							}}
						/>
					) : null}
				</div>
			</AbsoluteFill>
		);
	}

	if (frame === 16) {
		return (
			<AbsoluteFill style={{backgroundColor: 'white'}}>
				<svg width={0} height={0}>
					<defs>
						<filter id="visible-decoration">
							<feOffset dx="0" dy="0" />
						</filter>
					</defs>
				</svg>
				<style>{`.${className}::after{content:"";position:absolute;inset:60px 24px;background:blue;visibility:visible}`}</style>
				<div
					className={className}
					style={{
						position: 'absolute',
						inset: 0,
						visibility: 'hidden',
						filter: 'url(#visible-decoration)',
					}}
				>
					Hidden
				</div>
			</AbsoluteFill>
		);
	}

	if (frame === 13 || frame === 14) {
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

	if (frame >= 9 && frame <= 12) {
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
		const clipped = frame === 7 || frame === 15;
		return (
			<AbsoluteFill style={{backgroundColor: 'white'}}>
				<style>{`.${className}::${frame === 8 || frame === 15 ? 'before' : 'after'}{content:"";position:absolute;inset:60px 24px;background:blue}`}</style>
				<div
					style={{
						position: 'relative',
						width: clipped ? 200 : 360,
						height: 240,
						overflow: clipped ? 'clip' : 'visible',
					}}
				>
					<div
						className={className}
						style={{
							position: 'absolute',
							width: 360,
							height: 240,
							backgroundColor: 'white',
							boxShadow: frame === 15 ? '2px 2px white' : 'none',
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
									position: clipped ? 'fixed' : 'absolute',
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
	durationInFrames: 36,
} as const;
