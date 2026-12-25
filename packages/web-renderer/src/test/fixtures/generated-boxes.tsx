import {AbsoluteFill, useCurrentFrame} from 'remotion';
const Component = () => {
	const frame = useCurrentFrame();
	if (frame === 170) {
		return (
			<AbsoluteFill style={{background: 'white'}}>
				<style>{`
.generated-auto::before{content:"";display:block;overflow:scroll;padding:10px;background:linear-gradient(red,red)}
.generated-auto::after{content:"";display:block;height:20px;background:lime}
`}</style>
				<div
					className="generated-auto"
					style={{position: 'absolute', inset: 20}}
				/>
			</AbsoluteFill>
		);
	}

	if (frame >= 168) {
		return (
			<AbsoluteFill style={{background: 'white'}}>
				{frame === 169 ? (
					<style>{'::-webkit-scrollbar {width:22px;height:12px}'}</style>
				) : null}
				<style>{`.generated-reserved::before {content:"";position:absolute;inset:0;box-sizing:${frame === 169 ? 'content-box' : 'border-box'};width:320px;height:200px;direction:rtl;overflow:scroll;scrollbar-width:auto !important;scrollbar-gutter:stable;background:linear-gradient(to right,red 50%,blue 0) content-box;}`}</style>
				<div
					className="generated-reserved"
					style={{position: 'absolute', inset: 20}}
				/>
			</AbsoluteFill>
		);
	}

	if (frame >= 165) {
		return (
			<AbsoluteFill style={{background: 'white'}}>
				<style>{`.generated-local::before {content:"";position:absolute;inset:0;border:20px solid transparent;overflow:${frame === 165 ? 'hidden' : 'scroll'};scrollbar-width:none;color:${frame === 167 ? 'red' : 'blue'};background:linear-gradient(currentColor,currentColor) 0 0 / 120px 80px no-repeat local border-box;}`}</style>
				<div
					className="generated-local"
					style={{position: 'absolute', inset: 20}}
				/>
			</AbsoluteFill>
		);
	}

	if (frame === 163 || frame === 164) {
		return (
			<AbsoluteFill style={{background: 'white'}}>
				<style>{`
					.generated-bands::before, .generated-bands::after {
						content: "";
						position: absolute;
						inset: 0;
					}
					.generated-bands::before {
						background: linear-gradient(90deg, red ${frame === 163 ? 25 : 75}%, blue 0) center top / 320px 140px no-repeat;
					}
					.generated-bands::after {
						background: repeating-linear-gradient(90deg, lime 0 20px, transparent 20px 40px),
							linear-gradient(black,black);
						background-size: 320px 40px;
						background-position: center bottom;
						background-repeat: no-repeat;
					}
				`}</style>
				<div
					className="generated-bands"
					style={{position: 'absolute', inset: 20}}
				/>
			</AbsoluteFill>
		);
	}

	if (frame === 155) {
		return (
			<AbsoluteFill style={{background: 'white', padding: 50}}>
				<style>
					{
						'.generated-contained::before{content:"";position:absolute;inset:10px;background:blue;transform:translateZ(100px);backface-visibility:hidden}'
					}
				</style>
				<div
					className="generated-contained"
					style={{
						position: 'relative',
						width: 100,
						height: 100,
						contain: 'paint',
						perspective: 200,
						transformStyle: 'preserve-3d',
					}}
				/>
			</AbsoluteFill>
		);
	}

	if (frame === 156 || frame === 157) {
		const distant = frame === 157;
		return (
			<AbsoluteFill style={{background: 'white'}}>
				<style>{`.generated-offset::before{content:"";position:absolute;background:blue;${distant ? 'inset:0;transform:translateZ(-310px)' : 'left:20px;top:20px;width:40px;height:40px;transform:translateZ(50px)'}}`}</style>
				<div
					style={{
						position: 'relative',
						perspective: 100,
						perspectiveOrigin: '0 0',
						transformStyle: 'preserve-3d',
						width: 300,
						height: 200,
					}}
				>
					<div
						className="generated-offset"
						style={{
							position: 'absolute',
							left: distant ? 400 : 0,
							top: 0,
							width: distant ? 100 : 200,
							height: distant ? 100 : 200,
							transformStyle: 'preserve-3d',
							transform: distant ? 'translateZ(10px)' : 'none',
						}}
					/>
				</div>
			</AbsoluteFill>
		);
	}

	if (frame === 139 || frame === 161 || frame === 162) {
		return (
			<AbsoluteFill style={{background: 'white'}}>
				<style>{`
.generated-narrow::before,.generated-narrow::after{content:"";position:absolute;top:0;height:8px;overflow:hidden;scrollbar-gutter:stable;background:linear-gradient(transparent,transparent) red border-box}
.generated-narrow::before{left:0;width:0}
.generated-narrow::after{left:36px;width:6px}
.generated-wrap-scroll::before{content:"";width:0;height:24px}
.generated-wrap-scroll::after{content:"";width:110px;height:24px;overflow:hidden;scrollbar-gutter:stable;background:linear-gradient(transparent,transparent) lime content-box}
.generated-gutter[data-frame="161"]::-webkit-scrollbar{width:15px}
.generated-gutter[data-frame="162"]::-webkit-scrollbar{width:22px}
.generated-gutter::before,.generated-gutter::after{content:"";width:40px;height:40px;background:blue}
.generated-gutter[data-frame="139"]::before{overflow:hidden;direction:rtl;scrollbar-gutter:stable;background:linear-gradient(transparent,transparent) blue content-box}
`}</style>
				<div
					className="generated-gutter"
					data-frame={frame}
					style={{
						width: 100,
						height: 100,
						display: 'flex',
						justifyContent: 'space-between',
						overflow: 'auto',
						scrollbarGutter: 'stable',
					}}
				/>
				{frame === 139 ? (
					<div
						className="generated-wrap-scroll"
						style={{
							position: 'absolute',
							top: 48,
							width: 100,
							display: 'flex',
							flexWrap: 'wrap',
						}}
					/>
				) : null}
				{frame === 139 ? (
					<div
						className="generated-narrow"
						style={{
							position: 'absolute',
							top: 40,
							left: 0,
							width: 100,
							height: 8,
						}}
					/>
				) : null}
			</AbsoluteFill>
		);
	}

	if (frame >= 143) {
		const flex = frame === 146 || frame === 147 || frame >= 152;
		const height =
			frame === 147 || frame === 160
				? 100
				: (['min-content', 'max-content', 'fit-content'][frame - 152] ??
					'auto');
		const outline = frame === 145 || frame >= 148;
		return (
			<AbsoluteFill style={{background: 'white', padding: 20}}>
				<style>{`
.generated-inline{width:100px;overflow:hidden}
.generated-inline::before,.generated-inline::after{content:"";display:inline-block;vertical-align:top;width:60px;height:40px;background:blue}
.generated-inline::after{background:lime}
.generated-inset-outline{width:100px;height:100px;outline:10px solid red;outline-offset:${frame >= 150 ? -5 : -10}px;position:relative}
.generated-inset-outline::before{content:"";display:block;width:100px;height:100px;background:blue;position:${frame === 148 || frame === 150 ? 'absolute' : 'static'};inset:0}
.generated-inset-outline::after{content:${frame === 149 || frame === 151 ? '""' : 'none'};position:absolute;inset:0;width:50px;height:100px;background:lime}
.generated-percent{display:flex;flex-direction:column;width:100px;gap:10%}
.generated-percent::before,.generated-percent::after{content:"";height:40px;flex:none;background:blue}
.generated-percent::after{background:lime}
`}</style>
				<div>
					{flex ? (
						<div
							className="generated-percent"
							style={{
								height,
								minHeight: frame === 158 || frame === 160 ? 100 : undefined,
								maxHeight: frame === 159 ? 70 : undefined,
							}}
						/>
					) : outline ? (
						<div className="generated-inset-outline" />
					) : (
						<div
							className="generated-inline"
							style={{whiteSpace: frame === 143 ? 'nowrap' : 'normal'}}
						/>
					)}
				</div>
			</AbsoluteFill>
		);
	}

	if (frame >= 140) {
		return (
			<AbsoluteFill style={{background: 'white'}}>
				<style>{`.generated-depth::before{content:"";position:absolute;left:0;top:0;width:40px;height:40px;background:blue;transform:translateZ(${frame === 141 ? -40 : 40}px)}`}</style>
				<div
					style={{
						position: 'relative',
						width: 200,
						height: 200,
						perspective: 100,
						perspectiveOrigin: '0 0',
						transformStyle: 'preserve-3d',
					}}
				>
					<div
						className="generated-depth"
						style={{
							position: 'absolute',
							width: 80,
							height: 80,
							transformStyle: 'preserve-3d',
							transform: 'translateZ(10px)',
						}}
					/>
					<div
						style={{
							position: 'absolute',
							background: 'red',
							width: 64,
							height: 64,
							transform:
								frame === 142 ? 'translateZ(60px)' : 'translateZ(20px)',
						}}
					/>
				</div>
			</AbsoluteFill>
		);
	}

	if (frame >= 137) {
		return (
			<AbsoluteFill style={{background: 'white'}}>
				<style>{`.generated-shape::before,.generated-shape::after{content:"";width:100px;height:100px}
.generated-shape::before{float:left;shape-outside:inset(0 80px 0 0);shape-margin:${frame === 138 ? 10 : 0}px;background:red}
.generated-shape::after{display:inline-block;background:blue}`}</style>
				<div
					className="generated-shape"
					style={{width: 200, height: 100, fontSize: 0, lineHeight: 0}}
				/>
			</AbsoluteFill>
		);
	}

	if (frame >= 133) {
		const column = frame === 135;
		return (
			<AbsoluteFill style={{backgroundColor: 'white', padding: 20}}>
				<style>{`
.generated-wrap{width:100px;height:100px;display:flex;flex-direction:${column ? 'column' : 'row'};flex-wrap:${frame === 136 ? 'wrap-reverse' : 'wrap'};align-content:flex-start}
.generated-wrap::before,.generated-wrap::after{content:"";width:${column ? 40 : 0}px;height:${column ? 0 : 40}px}
.generated-wrap::after{background:blue;${column ? 'height' : 'width'}:${frame === 134 ? 100 : 200}px}
`}</style>
				<div className="generated-wrap" />
			</AbsoluteFill>
		);
	}

	if (frame >= 129) {
		const display = ['flow-root', 'flex', 'grid', 'block'][frame - 129];
		return (
			<AbsoluteFill style={{backgroundColor: 'white', padding: 20}}>
				<style>{`
.generated-chain::before{content:"";display:${display};height:0;margin-bottom:20px;overflow:${frame === 132 ? 'hidden' : 'visible'}}
.generated-chain::after{content:"";display:block;height:60px;background:blue}
`}</style>
				<div>
					<div className="generated-chain" style={{width: 100, height: 100}} />
				</div>
			</AbsoluteFill>
		);
	}

	if (frame === 123 || frame === 124 || frame === 127)
		return (
			<AbsoluteFill style={{backgroundColor: 'white'}}>
				<style>
					{
						'.generated-stack::before{content:"";position:absolute;inset:0;background:blue;z-index:1}'
					}
				</style>
				<div style={{display: frame === 127 ? 'block' : 'contents'}}>
					<div
						className="generated-stack"
						style={{
							position: 'relative',
							zIndex: frame === 124 ? 0 : 'auto',
							width: 100,
							height: 100,
						}}
					/>
				</div>
				<div
					style={{
						position: 'absolute',
						left: 20,
						top: 20,
						width: 100,
						height: 100,
						backgroundColor: 'red',
					}}
				/>
			</AbsoluteFill>
		);
	if (frame === 122 || frame === 125 || frame === 128)
		return (
			<AbsoluteFill style={{backgroundColor: 'white', padding: 20}}>
				<style>{`
.generated-layers{position:relative;width:100px;height:100px;overflow:hidden}
.generated-layers::before{content:"";position:absolute;top:40px;left:25px;width:50px;height:50px;background:blue}
.generated-layers::after{content:"";display:block;width:100px;height:180px;background:red}
`}</style>
				<div
					ref={(node) => {
						if (node) node.scrollTop = 20;
					}}
					className="generated-layers"
					style={
						frame === 125
							? {border: '4px solid black', padding: 6}
							: frame === 128
								? {contain: 'paint'}
								: undefined
					}
				/>
			</AbsoluteFill>
		);
	if (frame >= 120)
		return (
			<AbsoluteFill style={{backgroundColor: 'white', padding: 20}}>
				<style>{`
.generated-empty::before{content:"";display:block;height:0;margin-bottom:20px}
.generated-empty::after{content:"";display:block;height:60px;background:blue;margin-top:${frame === 120 ? 0 : 30}px}
`}</style>
				<div>
					<div
						className="generated-empty"
						style={{width: 100, height: 100, paddingTop: frame === 126 ? 5 : 0}}
					/>
				</div>
			</AbsoluteFill>
		);
	if (frame >= 111 && frame <= 115) {
		return (
			<AbsoluteFill style={{backgroundColor: 'white', padding: 20}}>
				<style>{`
.generated-scroll{width:120px;height:100px;overflow:${frame >= 113 ? 'auto' : 'hidden'};position:relative}
${frame === 114 ? '' : '.generated-scroll::-webkit-scrollbar{display:none}'}
.generated-scroll::before{content:"";display:block;width:200px;height:180px;background:blue}
.generated-scroll::after{content:"";position:absolute;top:50px;left:60px;width:60px;height:60px;background:red;translate:10% 20%}
`}</style>
				<div
					ref={(node) => {
						if (node) {
							node.scrollLeft = (frame - 110) * 15;
							node.scrollTop = (frame - 110) * 20;
						}
					}}
					className="generated-scroll"
				/>
			</AbsoluteFill>
		);
	}

	if (frame === 110 || frame >= 118)
		return (
			<AbsoluteFill style={{backgroundColor: 'white', padding: 20}}>
				<style>{`.generated-flow::before{content:"";display:${frame === 110 ? 'flow-root' : frame === 118 ? 'grid' : 'flex'};height:60px;margin-top:20px;background:blue}`}</style>
				<div>
					<div className="generated-flow" style={{width: 100, height: 100}} />
				</div>
			</AbsoluteFill>
		);
	if (frame >= 108)
		return (
			<AbsoluteFill style={{backgroundColor: 'white', padding: 20}}>
				<style>{`
.generated-grow {width:100px;display:flex;flex-direction:column;flex:1 1 auto;gap:10%}
.generated-grow::before,.generated-grow::after {content:"";height:40px;background:blue}
.generated-grow::after {background:red}
`}</style>
				<div>
					<div
						style={{
							display: 'flex',
							flexDirection: 'column',
							height: frame === 109 || frame === 117 ? 150 : 'auto',
						}}
					>
						{frame >= 116 ? (
							<div style={{display: 'contents'}}>
								<div className="generated-grow" />
							</div>
						) : (
							<div className="generated-grow" />
						)}
					</div>
				</div>
			</AbsoluteFill>
		);
	if (frame === 104 || frame === 105) {
		return (
			<AbsoluteFill style={{backgroundColor: 'white', padding: 20}}>
				<style>{`
.generated-clip {position:relative;width:100px;height:100px;overflow:hidden;border-radius:50%;corner-shape:${frame === 104 ? 'bevel' : 'squircle'}}
.generated-clip::before {content:"";position:absolute;inset:0;background:blue}
`}</style>
				<div className="generated-clip" />
			</AbsoluteFill>
		);
	}

	if (frame >= 102) {
		return (
			<AbsoluteFill style={{backgroundColor: 'white'}}>
				<style>{`
.generated-offset {position:relative;width:200px;height:200px;transform-style:preserve-3d;perspective:500px}
.generated-offset::before {content:"";position:absolute;left:80px;top:80px;width:40px;height:40px;background:blue;transform:rotateY(${frame === 102 ? 0 : 30}deg);backface-visibility:hidden}
`}</style>
				<div
					style={{
						position: 'absolute',
						left: 100,
						top: 32,
						opacity: frame === 106 ? 0.25 : frame === 107 ? 0.75 : 0.5,
					}}
				>
					<div className="generated-offset" />
				</div>
			</AbsoluteFill>
		);
	}

	if (frame >= 98) {
		return (
			<AbsoluteFill style={{backgroundColor: 'white', padding: 20}}>
				<style>{`
.generated-shear {width:200px;height:200px;position:relative;transform-style:preserve-3d;transform:rotate${frame < 100 ? 'Y' : 'X'}(60deg)}
.generated-shear::before {content:"";position:absolute;left:80px;top:80px;width:40px;height:40px;background:blue;border-radius:2px;transform:translateZ(20px);transform-origin:50% 50% ${frame % 2 ? -10 : 10}px}
`}</style>
				<div className="generated-shear" />
			</AbsoluteFill>
		);
	}

	if (frame >= 96) {
		return (
			<AbsoluteFill style={{backgroundColor: 'white', padding: 20}}>
				<style>
					{
						'.generated-margin::before {content:"";display:block;background:blue;height:60px;margin-top:20px}'
					}
				</style>
				<div style={{display: frame === 96 ? 'flex' : 'grid'}}>
					<div style={{display: 'contents'}}>
						<div style={{display: 'contents'}}>
							<div
								className="generated-margin"
								style={{width: 100, height: 100}}
							/>
						</div>
					</div>
				</div>
			</AbsoluteFill>
		);
	}

	if (frame >= 72) {
		const index = frame - 72;
		const angle = [15, 30, 45, 55, 60, 75][index % 6];
		const vertical = index >= 12;
		const origin = index % 12 < 6 ? '50% 50%' : '100% 0%';
		return (
			<AbsoluteFill style={{backgroundColor: 'white', padding: 20}}>
				<style>{`
.generated-turn {width:320px;height:200px;position:relative;transform-style:preserve-3d;perspective:100px;perspective-origin:${origin}}
.generated-turn::before {content:"";position:absolute;left:${vertical ? 140 : 240}px;top:${vertical ? 20 : 80}px;width:40px;height:40px;background:blue;transform:rotate${vertical ? 'X' : 'Y'}(${angle}deg);backface-visibility:hidden}
`}</style>
				<div className="generated-turn" />
			</AbsoluteFill>
		);
	}

	if (frame >= 67) {
		return (
			<AbsoluteFill style={{backgroundColor: 'white', padding: 20}}>
				<style>{`
.generated-face {width:320px;height:200px;position:relative;transform-style:preserve-3d;perspective:500px}
.generated-face::before,.generated-face::after {content:"";position:absolute;left:140px;top:80px;width:40px;height:40px;background:blue}
.generated-face::after {content:none;background:red}
.generated-face-67::before {border-radius:50%;corner-shape:bevel}
.generated-face-68,.generated-face-69 {perspective:100px}
:is(.generated-face-68,.generated-face-69)::before {left:240px;transform:rotateY(60deg);backface-visibility:hidden}
.generated-face-69 {perspective-origin:100% 50%}
:is(.generated-face-70,.generated-face-71)::before {transform:translateZ(5px) scaleZ(2);transform-origin:50% 50% 10px}
.generated-face-71::before {transform-origin:50% 50% -10px}
:is(.generated-face-70,.generated-face-71)::after {content:""}
`}</style>
				<div className={`generated-face generated-face-${frame}`} />
			</AbsoluteFill>
		);
	}

	if (frame >= 60) {
		return (
			<AbsoluteFill style={{backgroundColor: 'white', padding: 20}}>
				<style>{`
.generated-layout {width:200px;position:relative;display:flex;flex-direction:column;gap:10%}
.generated-layout::before,.generated-layout::after {content:"";width:100px;height:40px;background:blue}
.generated-layout::after {background:red}
.generated-layout-61 {height:100px}
.generated-layout-66 {align-self:start}
.generated-layout-62 {gap:calc(10% + 8px)}
:is(.generated-layout-63,.generated-layout-64) {display:block;height:100px}
:is(.generated-layout-63,.generated-layout-64)::before {position:absolute;top:0;left:0;width:20px;height:20px;offset-path:path('M 20 20 L 60 20');offset-distance:${frame === 63 ? '50%' : '100%'}}
:is(.generated-layout-63,.generated-layout-64)::after {content:none}
 `}</style>
				<div style={frame >= 65 ? {display: 'flex', height: 120} : undefined}>
					<div className={`generated-layout generated-layout-${frame}`} />
				</div>
			</AbsoluteFill>
		);
	}

	if (frame >= 49) {
		return (
			<AbsoluteFill style={{backgroundColor: 'white', padding: 20}}>
				<style>{`
.depth-host {width:200px;height:200px;position:relative;transform-style:preserve-3d;transform:rotateY(180deg)}
.depth-host::before,.depth-host::after {content:"";position:absolute;inset:80px;width:40px;height:40px;background:blue;transform:translateZ(20px)}
.depth-host::after {background:red;transform:translateZ(0)}
.depth-host-50 {transform:rotateX(180deg)}
.depth-host-51 {transform:rotateY(60deg)}
.depth-host-52 {transform:rotateX(30deg)}
.depth-host-53 {transform:rotateY(60deg)}
:is(.depth-host-51,.depth-host-52,.depth-host-53)::after {content:none}
:is(.depth-host-51,.depth-host-52)::before {transform:none;translate:0 0 20px}
.depth-host-53::before {transform:translateZ(10px);translate:0 0 10px}
.depth-host-55 {transform:matrix3d(1,0,0,0,0,1,0,0,1,0,1,0,0,0,0,1)}
.depth-host-55::before {transform:none;translate:50% 0 20px}
.depth-host-56 {transform:rotateY(60deg)}
.depth-host-56::before {transform:none;translate:25% 0 20px}
.depth-host-56::after {content:none}
.depth-host-57,.depth-host-58 {transform:rotateY(60deg)}
.depth-host-57::before {scale:2}
.depth-host-58::before {scale:2;transform-origin:0 0}
.depth-host-57::after,.depth-host-58::after {content:none}
.depth-host-59 {transform:matrix3d(1,0,0,0,0,1,0,0,1,0,1,0,0,0,0,1)}
.depth-host-59::before {scale:2}
.depth-parent-54 {transform-style:preserve-3d;transform:rotateY(180deg);width:200px}
`}</style>
				<div className={`depth-parent-${frame}`}>
					<div className={`depth-host depth-host-${frame}`} />
				</div>
			</AbsoluteFill>
		);
	}

	if (frame >= 41) {
		return (
			<AbsoluteFill style={{backgroundColor: 'white', padding: 20}}>
				<style>{`
.generated-constraint {width:200px;position:relative}
.generated-constraint::before {content:"";background:blue;display:block;height:100px;max-height:50%}
.generated-constraint-42 {height:120px}
:is(.generated-constraint-45,.generated-constraint-46,.generated-constraint-47) {height:200px}
:is(.generated-constraint-45,.generated-constraint-46,.generated-constraint-47)::before {position:absolute;left:20px;top:20px;width:100px;clip:rect(20px,80px,80px,20px)}
.generated-constraint-46::before {clip:rect(0,0,0,0)}
.generated-constraint-47::before {clip:auto;width:40px;height:40px;box-sizing:content-box;padding:10px;transform-box:content-box;translate:50% 0}
.generated-constraint-48::before {float:left;width:40px;height:40px}
.generated-constraint-48::after {content:"";display:block;margin-top:20px;background:red;height:100px}
.generated-constraint-43 {height:200px;transform-style:preserve-3d;transform:rotateY(60deg)}
.generated-constraint-43::before {position:absolute;inset:80px;width:40px;height:40px;transform:translateZ(20px)}
.generated-constraint-44 {height:200px;transform-style:preserve-3d;transform:rotateX(30deg)}
.generated-constraint-44::before {position:absolute;inset:80px;width:40px;height:40px;transform:translateZ(20px)}
`}</style>
				<div>
					<div
						className={`generated-constraint generated-constraint-${frame}`}
					/>
				</div>
			</AbsoluteFill>
		);
	}

	if (frame >= 29) {
		return (
			<AbsoluteFill style={{backgroundColor: 'white', padding: 20}}>
				<style>{`
.generated-paint {width:120px;height:120px;position:relative;background:#eee;box-sizing:border-box}
.generated-paint::before {content:"";position:absolute;inset:0;background:blue}
.generated-paint-35 {width:200px;height:100px;column-count:2;column-gap:0}
.generated-paint-35::before,.generated-paint-35::after {content:"";position:static;display:block;height:100px}
.generated-paint-35::after {background:red}
:is(.generated-paint-36,.generated-paint-37,.generated-paint-38,.generated-paint-39,.generated-paint-40) {transform-style:preserve-3d;transform:rotateY(180deg)}
:is(.generated-paint-36,.generated-paint-37,.generated-paint-38,.generated-paint-39,.generated-paint-40)::before {inset:20px;backface-visibility:hidden}
:is(.generated-paint-36,.generated-paint-38,.generated-paint-39,.generated-paint-40)::before {transform:rotateY(180deg)}
.generated-paint-38 {overflow:hidden}
.generated-paint-40 {contain:paint}
.generated-paint-39 {transform:none}
.generated-paint-29 {position:static;transform:translateX(10px)}
:is(.generated-paint-30,.generated-paint-33,.generated-paint-34) {perspective:500px;transform-style:preserve-3d}
:is(.generated-paint-30,.generated-paint-33,.generated-paint-34)::before {inset:20px;transform:translateZ(100px)}
:is(.generated-paint-30,.generated-paint-33,.generated-paint-34)::after {content:"";position:absolute;inset:10px;background:red}
.generated-paint-33 {overflow:hidden}
.generated-paint-34::before {transform:none;z-index:2}
.generated-paint-34::after {inset:28px;translate:0 0 100px}
.generated-paint-31 {contain:paint;border:20px solid green}
.generated-paint-31::before {inset:-10px}
.generated-paint-32::before {background:transparent;outline:4px solid blue;outline-offset:-4px}
`}</style>
				{frame === 39 ? (
					<div
						style={{
							transform: 'rotateY(180deg)',
							transformStyle: 'preserve-3d',
							width: 120,
						}}
					>
						<div className="generated-paint generated-paint-39" />
					</div>
				) : (
					<div className={`generated-paint generated-paint-${frame}`} />
				)}
			</AbsoluteFill>
		);
	}

	if (frame >= 24) {
		return (
			<AbsoluteFill style={{backgroundColor: 'white', padding: 20}}>
				<style>{`
.generated-layout {position:relative; width:100px;height:100px;background:#eee;font-size:20px}
.generated-layout::before {content:"";display:block;width:80px;height:60px;background:blue}
.generated-layout-24 {zoom:2}
.generated-layout-25 {position:absolute;top:0;left:0}
.generated-layout-25::before {margin-top:20px}
.generated-layout-25::after {content:"";position:absolute;top:0;right:0;width:20px;height:20px;background:lime}
.generated-layout-26::before {display:inline;font-size:0;line-height:0;padding:10px}
.generated-layout-27 {zoom:0.75}
.generated-layout-28::before {zoom:0.5}
`}</style>
				<div style={{position: 'relative', zoom: frame === 27 ? 2 : 1}}>
					<div className={`generated-layout generated-layout-${frame}`} />
				</div>
			</AbsoluteFill>
		);
	}

	if (frame >= 15) {
		return (
			<AbsoluteFill
				style={{backgroundColor: 'white', display: 'block', padding: 20}}
			>
				<style>{`
    .generated-offset {position:relative; width:200px; height:160px; background:#ddd}
    .generated-offset::before {content:"";display:block;background:blue;width:80px;height:80px;margin-top:20px}
    .generated-16 {overflow:clip;overflow-clip-margin:content-box;padding:20px}
    .generated-16::before {position:absolute;inset:0;width:auto;height:auto;margin:0}
    .generated-17 {perspective:500px;perspective-origin:60px 60px}
    .generated-17::before {position:absolute;left:60px;top:40px;margin:0;transform:translateZ(100px)}
    .generated-18 {display:flow-root}
    .generated-19 {content-visibility:hidden}
    .generated-20::before,.generated-21::before {transform:rotateY(180deg)}
    .generated-20::before {backface-visibility:hidden}
    .generated-22::before,.generated-23::before {rotate:x 180deg;backface-visibility:hidden}
    .generated-23::before {transform:rotateX(180deg)}
    .generated-22::after {content:"";display:block;background:lime;width:80px;height:40px}
   `}</style>
				<div className={`generated-offset generated-${frame}`} />
			</AbsoluteFill>
		);
	}

	if (frame >= 12) {
		return (
			<AbsoluteFill style={{backgroundColor: 'white', padding: 20}}>
				<style>{`
.generated-flex::before, .generated-sizing::after{content:"";display:block;background:blue;width:100%;height:100%}
.generated-sizing::before{width:100px;flex:1 1 auto}
.generated-sizing::after{background:lime;flex:1 1 0%}
`}</style>
				<div
					className={
						frame === 12 ? 'generated-flex generated-sizing' : 'generated-flex'
					}
					style={{
						display: frame === 12 ? 'flex' : 'block',
						width: frame === 14 ? 100 : 300,
						height: 40,
						backgroundColor: 'rgba(255,0,0,0.5)',
						clipPath: frame === 13 ? 'inset(4px round 10px)' : 'none',
						transform:
							frame === 14
								? 'matrix3d(1,0,0.02,0,0,1,0,0,0,0,1,0,0,0,0,1)'
								: 'none',
					}}
				/>
			</AbsoluteFill>
		);
	}

	if (frame >= 8) {
		return (
			<AbsoluteFill style={{backgroundColor: 'white', padding: 20}}>
				<style>{`
.generated-inline::before,.generated-inline::after{content:"";display:inline-block;width:80px;height:40px;background:blue}
.generated-inline::after{background:lime;visibility:visible}
`}</style>
				<div style={{visibility: frame === 10 ? 'hidden' : 'visible'}}>
					<div
						className="generated-inline"
						style={{
							height: 180,
							backgroundColor: 'red',
							textAlign: frame === 8 ? 'center' : 'right',
							visibility: frame === 9 ? 'hidden' : 'inherit',
						}}
					/>
				</div>
			</AbsoluteFill>
		);
	}

	if (frame === 6) {
		return (
			<AbsoluteFill style={{backgroundColor: 'white', padding: 20}}>
				<style>
					{
						'.generated-float::before,.generated-float::after{content:"";float:right;width:90px;height:60px;background:blue}.generated-float::after{clear:right;background:green}'
					}
				</style>
				<div
					className="generated-float"
					style={{height: 180, backgroundColor: 'red'}}
				/>
			</AbsoluteFill>
		);
	}

	if (frame >= 2) {
		return (
			<AbsoluteFill style={{backgroundColor: 'white', padding: 20}}>
				<style>
					{
						'.generated-cover::before {content:""; display:block; width:100%;height:100%;background:blue}'
					}
				</style>
				<div style={{position: 'relative'}}>
					<div
						className="generated-cover"
						style={{
							backgroundColor: 'red',
							width: 320,
							height: 200,
							filter: frame === 4 ? 'opacity(0.5)' : 'none',
							boxShadow: frame === 5 || frame === 7 ? '0 0 4px black' : 'none',
							opacity: frame === 2 || frame === 7 ? 0.5 : 1,
							clipPath: frame === 3 ? 'inset(20px)' : 'none',
						}}
					/>
				</div>
			</AbsoluteFill>
		);
	}

	return (
		<AbsoluteFill style={{backgroundColor: '#122036', padding: 20, gap: 20}}>
			<style>{`
 .generated-rule::before{content:"";display:block;background:#d54;width:120px;height:50px}
 .generated-meter {height:36px;background:#314567;position:relative}
 .generated-meter::before,.generated-meter::after {content:"";position:absolute}
 .generated-meter::before{inset:0 auto 0 0;width:var(--progress);background:#3ccdb3}
 .generated-meter::after{width:8px;top:0;bottom:0;left:calc(var(--progress) - 4px);background:white}
 .generated-dots {display:flex;justify-content:space-between;align-items:center;height:60px;background:#244065;padding:0 16px}
 .generated-dots::before,.generated-dots::after{content:"";height:32px;width:32px;border-radius:50%;background:#ffbd47}
 .generated-dots::after{border-radius:0;transform:rotate(45deg)}
 `}</style>
			<div className="generated-rule" />
			<div
				className="generated-meter"
				style={{'--progress': frame ? '75%' : '40%'} as React.CSSProperties}
			/>
			<div className="generated-dots" />
		</AbsoluteFill>
	);
};

export const generatedBoxes = {
	id: 'generated-boxes',
	component: Component,
	width: 360,
	height: 240,
	fps: 30,
	durationInFrames: 171,
} as const;
