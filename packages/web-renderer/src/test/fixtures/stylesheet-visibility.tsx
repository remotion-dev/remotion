import {AbsoluteFill, useCurrentFrame} from 'remotion';

const box = {
	position: 'absolute',
	width: 80,
	height: 80,
	top: 8,
	backgroundColor: 'red',
} as const;

const VisibilityScene = () => {
	const hidden = useCurrentFrame() === 0 ? 'hide-plane' : '';
	return (
		<AbsoluteFill style={{backgroundColor: 'white'}}>
			<style>
				{
					'.hide-plane { visibility: hidden !important } .reveal-plane { visibility: visible }'
				}
			</style>
			<div
				style={{
					position: 'absolute',
					left: 0,
					top: 0,
					width: 96,
					height: 96,
					transformStyle: 'preserve-3d',
				}}
			>
				<div
					className={hidden}
					style={{...box, left: 8, transform: 'translateZ(10px)'}}
				/>
			</div>
			<div
				className={hidden}
				style={{...box, left: 104, visibility: 'visible'}}
			/>
			<div className={hidden} style={{...box, left: 200}}>
				<div style={{height: 56, background: 'green'}}>
					<div
						className="reveal-plane"
						style={{width: 32, height: 32, background: 'blue'}}
					/>
				</div>
			</div>
			<svg
				className={hidden}
				style={{
					position: 'absolute',
					left: 296,
					top: 8,
					backgroundColor: 'yellow',
				}}
				width={80}
				height={80}
			>
				<rect width={80} height={80} fill="red" />
				<rect className="reveal-plane" width={36} height={36} fill="blue" />
			</svg>
			<div className="hide-plane" style={{...box, left: 392}}>
				Hidden text
			</div>
		</AbsoluteFill>
	);
};

export const stylesheetVisibility = {
	id: 'stylesheet-visibility',
	width: 480,
	height: 96,
	fps: 30,
	durationInFrames: 2,
	component: VisibilityScene,
} as const;

export const hiddenOpacityGroup = {
	id: 'hidden-opacity-group',
	width: 96,
	height: 96,
	fps: 30,
	durationInFrames: 1,
	component: () => (
		<AbsoluteFill style={{backgroundColor: 'white'}}>
			<style>
				{
					'.hide-plane { visibility:hidden } .reveal-plane { visibility:visible }'
				}
			</style>
			<div className="hide-plane" style={{...box, left: 8, opacity: 0.4}}>
				<div style={{height: 56, background: 'green'}}>
					<div
						className="reveal-plane"
						style={{width: 32, height: 32, background: 'blue'}}
					/>
				</div>
			</div>
		</AbsoluteFill>
	),
} as const;

const InstanceVisibility = () => (
	<AbsoluteFill style={{backgroundColor: 'white'}}>
		<style>
			{
				'.instance-reveal { visibility:visible } .instance-hide {visibility:hidden}'
			}
		</style>
		<svg
			width={96}
			height={96}
			visibility={useCurrentFrame() === 1 ? 'hidden' : 'visible'}
		>
			<style>
				{
					'.order-group {--attribute:var(--missing,hidden)} .order-group {--attribute:var(--missing,visible)} #specific-group {--attribute:var(--missing,visible)} .specific-group {--attribute:var(--missing,hidden)} .winning-alias { --attribute:var(--missing,visible)!important } .instance-var { visibility:var(--show, hidden) } @media not all { rect {visibility:hidden} } @supports (display: invalid-display) { rect {visibility:hidden} }'
				}
			</style>
			<defs>
				<rect
					id="reveal-square"
					className="instance-reveal"
					width={24}
					height={24}
					fill="green"
				/>
				<rect
					id="hidden-square"
					className="instance-hide"
					width={24}
					height={24}
					fill="red"
				/>
				<rect
					id="attribute-square"
					width={16}
					height={8}
					visibility="var(--attribute,hidden)"
					fill="cyan"
				/>
				<rect
					id="attribute-hidden"
					width={16}
					height={8}
					visibility="var(--attribute,visible)"
					fill="red"
				/>
				<g
					id="alias-paint"
					style={
						{'--reveal': 'var(--gate,var(--paint))'} as React.CSSProperties
					}
				>
					<rect
						visibility="var(--reveal,hidden)"
						fill="var(--paint,red)"
						width={16}
						height={8}
					/>
				</g>
				<g id="important-instance">
					<use
						className="winning-alias"
						href="#attribute-square"
						style={
							{'--attribute': 'var(--missing,hidden)'} as React.CSSProperties
						}
					/>
				</g>
				<g
					id="alias-owner"
					style={{'--attribute': 'var(--source,hidden)'} as React.CSSProperties}
				>
					<g>
						<use
							href="#attribute-square"
							style={{'--source': 'hidden'} as React.CSSProperties}
						/>
					</g>
				</g>
				<g id="order-group" className="order-group">
					<use href="#attribute-square" />
				</g>
				<g id="specific-group" className="specific-group">
					<use href="#attribute-square" />
				</g>
				<g id="inline-instance">
					<use
						href="#attribute-square"
						style={
							{'--attribute': 'var(--outer,hidden)'} as React.CSSProperties
						}
					/>
				</g>
				<g id="instance-square">
					<rect
						className="instance-var"
						x={32}
						width={8}
						height={32}
						fill="purple"
					/>
					<rect
						width={32}
						height={32}
						fill="blue"
						style={{
							visibility:
								'var(--show, hidden)' as React.CSSProperties['visibility'],
						}}
					/>
				</g>
			</defs>
			<use
				href="#instance-square"
				x={8}
				y={8}
				style={{'--show': 'visible'} as React.CSSProperties}
			/>
			<use
				href="#attribute-square"
				x={8}
				y={44}
				style={{'--attribute': 'VISIBLE'} as React.CSSProperties}
			/>
			<use
				href="#attribute-hidden"
				x={56}
				y={44}
				style={{'--attribute': 'HiDdEn'} as React.CSSProperties}
			/>
			<use
				href="#inline-instance"
				x={32}
				y={44}
				style={{'--outer': 'visible'} as React.CSSProperties}
			/>
			<use
				href="#inline-instance"
				x={32}
				y={56}
				style={{'--outer': 'hidden'} as React.CSSProperties}
			/>
			<use
				href="#alias-paint"
				x={32}
				y={72}
				style={{'--gate': 'visible', '--paint': 'blue'} as React.CSSProperties}
			/>
			<use
				href="#alias-paint"
				x={32}
				y={80}
				style={{'--gate': 'visible'} as React.CSSProperties}
			/>
			<use href="#order-group" x={56} y={32} />
			<use href="#specific-group" x={72} y={32} />
			<use href="#important-instance" x={8} y={84} />
			<use
				href="#alias-owner"
				x={32}
				y={88}
				style={{'--source': 'visible'} as React.CSSProperties}
			/>
			<use href="#instance-square" x={56} y={56} />
			<use href="#reveal-square" x={56} y={8} />
			<use href="#hidden-square" x={8} y={56} />
		</svg>
	</AbsoluteFill>
);

export const instanceVisibility = {
	id: 'instance-visibility',
	width: 96,
	height: 96,
	fps: 30,
	durationInFrames: 2,
	component: InstanceVisibility,
} as const;

export const collapsedRow = {
	id: 'collapsed-row',
	width: 96,
	height: 96,
	fps: 30,
	durationInFrames: 1,
	component: () => (
		<AbsoluteFill style={{backgroundColor: 'white'}}>
			<svg width={96} height={96}>
				<foreignObject width={96} height={96}>
					<table style={{borderSpacing: 0}}>
						<tbody>
							<tr style={{visibility: 'collapse'}}>
								<td
									style={{width: 48, height: 32, background: 'red', padding: 0}}
								/>
							</tr>
							<tr>
								<td
									style={{
										width: 48,
										height: 32,
										background: 'blue',
										padding: 0,
									}}
								/>
							</tr>
						</tbody>
					</table>
				</foreignObject>
			</svg>
		</AbsoluteFill>
	),
} as const;

export const inheritedBackground = {
	id: 'inherited-svg-background',
	width: 96,
	height: 96,
	fps: 30,
	durationInFrames: 1,
	component: () => (
		<AbsoluteFill style={{backgroundColor: 'white'}}>
			<svg
				width={96}
				height={96}
				style={{visibility: 'hidden', background: 'red'}}
			>
				<rect width={96} height={96} fill="blue" />
				<foreignObject
					x={8}
					y={8}
					width={64}
					height={64}
					style={{visibility: 'visible', background: 'inherit'}}
				>
					<div style={{width: 40, height: 40, background: 'inherit'}} />
				</foreignObject>
			</svg>
		</AbsoluteFill>
	),
} as const;

export const templateVisibility = {
	...instanceVisibility,
	id: 'template-visibility',
	durationInFrames: 1,
	component: () => (
		<AbsoluteFill style={{backgroundColor: 'white'}}>
			<style>
				{'.hidden-icon {visibility:hidden} .reveal-icon {visibility:visible}'}
			</style>
			<svg className="hidden-icon" width={96} height={96}>
				<defs visibility="visible">
					<rect
						id="shown-by-class"
						className="reveal-icon"
						width={24}
						height={24}
						fill="green"
					/>
					<rect id="hidden-by-use" width={24} height={24} fill="red" />
				</defs>
				<use href="#shown-by-class" />
				<use href="#hidden-by-use" x={48} />
			</svg>
		</AbsoluteFill>
	),
} as const;

export const importedVisibility = {
	...templateVisibility,
	id: 'imported-visibility',
	component: () => (
		<AbsoluteFill style={{background: 'white'}}>
			<svg width={96} height={96} visibility="hidden">
				<defs visibility="visible">
					<rect id="import-on" width={24} height={24} fill="green" />
					<rect id="import-off" width={24} height={24} fill="red" />
				</defs>
				<use href="#import-on" />
				<use href="#import-off" x={48} />
			</svg>
		</AbsoluteFill>
	),
} as const;

export const referencedShape = {
	...templateVisibility,
	id: 'referenced-shape',
	component: () => (
		<AbsoluteFill style={{backgroundColor: 'white'}}>
			<svg
				x={12}
				y={8}
				width={96}
				height={96}
				visibility="hidden"
				style={{x: '20px'}}
			>
				<style>
					{'svg { y: 10px !important } svg > #source-group { fill: green }'}
				</style>
				<g id="source-group">
					<rect width={24} height={24} />
				</g>
				<rect id="source-rect" y={32} width={24} height={24} fill="blue" />
				<foreignObject y={64} width={32} height={24} visibility="visible">
					<div style={{background: 'red', width: 32, height: 24}} />
				</foreignObject>
				<use href="#source-group" x={48} visibility="visible" />
				<use href="#source-rect" x={48} visibility="visible" />
			</svg>
		</AbsoluteFill>
	),
} as const;

const RelativeViewport = () => {
	const css = useCurrentFrame() === 1;
	return (
		<AbsoluteFill style={{backgroundColor: 'white'}}>
			<svg
				width={css ? undefined : '50%'}
				height={css ? undefined : '50%'}
				style={css ? {width: '50%', height: '50%'} : undefined}
				viewBox="0 0 100 100"
				visibility="hidden"
			>
				<rect width={100} height={100} visibility="visible" fill="green" />
				<foreignObject width={8} height={8} />
			</svg>
		</AbsoluteFill>
	);
};

export const relativeViewport = {
	...templateVisibility,
	id: 'relative-viewport',
	width: 200,
	height: 200,
	durationInFrames: 2,
	component: RelativeViewport,
} as const;

export const viewportOpacity = {
	...templateVisibility,
	id: 'viewport-opacity',
	component: () => (
		<AbsoluteFill style={{backgroundColor: 'white'}}>
			<svg width={96} height={96} visibility="hidden">
				<style>{'svg { opacity: .4 }'}</style>
				<rect width={80} height={80} visibility="visible" fill="blue" />
				<foreignObject width={8} height={8} />
			</svg>
		</AbsoluteFill>
	),
} as const;

export const symbolVisibility = {
	...templateVisibility,
	id: 'symbol-visibility',
	component: () => (
		<AbsoluteFill style={{backgroundColor: 'white'}}>
			<style>{'.hidden-symbol-root {visibility:hidden}'}</style>
			<svg className="hidden-symbol-root" width={96} height={96}>
				<symbol id="direct-symbol">
					<rect width={32} height={32} fill="green" />
				</symbol>
				<foreignObject width={8} height={8} />
				<use href="#direct-symbol" visibility="visible" />
				<use href="#direct-symbol" x={48} />
			</svg>
		</AbsoluteFill>
	),
} as const;

export const winningVisibility = {
	...templateVisibility,
	id: 'winning-visibility',
	component: () => (
		<AbsoluteFill style={{background: 'white'}}>
			<style>
				{
					'.losing-hide {visibility:hidden} .winning-root {visibility:hidden} .winning-reveal {visibility:visible !important}'
				}
			</style>
			<svg className="winning-root" width={96} height={96}>
				<style>{'.winning-reveal {visibility:inherit}'}</style>
				<defs>
					<rect
						id="winning-box"
						className="winning-reveal"
						width={32}
						height={32}
						fill="green"
					/>
				</defs>
				<use href="#winning-box" />
				<defs>
					<rect
						id="inline-box"
						className="losing-hide"
						width={24}
						height={24}
						fill="purple"
						style={{
							visibility:
								'var(--show, hidden)' as React.CSSProperties['visibility'],
						}}
					/>
				</defs>
				<use
					x={48}
					href="#inline-box"
					style={{'--show': 'visible'} as React.CSSProperties}
				/>
				<use y={48} href="#inline-box" />
			</svg>
		</AbsoluteFill>
	),
} as const;

export const viewportSelectors = {
	...templateVisibility,
	id: 'viewport-selectors',
	component: () => (
		<AbsoluteFill style={{background: 'white'}}>
			<style>{'.selector-root {visibility:hidden}'}</style>
			<svg className="selector-root" width={96} height={96}>
				<style>
					{
						'@scope (.unused) {} svg[width="96"][height="96"] > .dimension-box {fill: purple} svg > svg > rect { fill: red } svg svg > circle {fill: red}'
					}
				</style>
				<rect width={32} height={32} visibility="visible" fill="green" />
				<rect
					className="dimension-box"
					y={48}
					width={32}
					height={32}
					visibility="visible"
					fill="green"
				/>
				<circle cx={64} cy={64} r={16} fill="blue" visibility="visible" />
				<svg x={32} width={32} height={32}>
					<rect width={32} height={32} visibility="visible" fill="green" />
				</svg>
				<foreignObject width={8} height={8} />
			</svg>
		</AbsoluteFill>
	),
} as const;

export const queriedVisibility = {
	...templateVisibility,
	id: 'queried-visibility',
	component: () => (
		<AbsoluteFill
			style={{
				backgroundColor: 'white',
				containerType: 'inline-size',
				containerName: 'icons',
			}}
		>
			<style>
				{
					'.query-root {visibility:hidden} @container icons (min-width: 1000px) { .query-inactive {visibility:hidden !important} } @container icons (min-width: 60px) { .query-active {visibility:hidden !important} }'
				}
			</style>
			<svg width={96} height={96} className="query-root">
				<defs visibility="visible">
					{['active', 'inactive'].map((name) => (
						<rect
							key={name}
							id={'query-' + name}
							className={'query-' + name}
							width={24}
							height={24}
							fill="green"
							style={{
								visibility:
									'var(--show,hidden)' as React.CSSProperties['visibility'],
							}}
						/>
					))}
				</defs>
				<use
					href="#query-inactive"
					style={{'--show': 'visible'} as React.CSSProperties}
				/>
				<use
					href="#query-active"
					x={48}
					style={{'--show': 'visible'} as React.CSSProperties}
				/>
			</svg>
		</AbsoluteFill>
	),
} as const;

export const liveVisibility = {
	...templateVisibility,
	id: 'live-visibility',
	component: () => (
		<AbsoluteFill style={{backgroundColor: 'white'}}>
			<style>{'.live-root {visibility:hidden}'}</style>
			<svg width={96} height={96} className="live-root">
				<style
					ref={(node) => {
						if (node?.sheet && node.sheet.cssRules.length === 0)
							node.sheet.insertRule('.live-reveal {visibility:visible}');
					}}
				/>
				<defs visibility="visible">
					<rect
						id="live-box"
						className="live-reveal"
						width={24}
						height={24}
						fill="blue"
					/>
				</defs>
				<use href="#live-box" />
			</svg>
		</AbsoluteFill>
	),
} as const;

export const scopedVisibility = {
	...templateVisibility,
	id: 'scoped-visibility',
	component: () => (
		<AbsoluteFill className="scoped-wrap" style={{backgroundColor: 'white'}}>
			<style>
				{
					'@scope (.scoped-wrap) { .only-source {visibility:hidden} } .scoped-root {visibility:hidden} @scope (.unrelated) { .scope-out {visibility:hidden !important} } @scope (.scoped-wrap) { .scope-above {visibility:hidden !important} } @scope (.scope-root) to (.scope-limit) { .scope-in, .scope-below {visibility:hidden !important} }'
				}
			</style>
			<svg width={96} height={96} className="scoped-root">
				<defs visibility="visible">
					<rect
						className="only-source"
						id="source-scope"
						width={21}
						height={22}
						fill="blue"
					/>
				</defs>
				<use href="#source-scope" y={34} visibility="visible" />
				<defs>
					{['out', 'in', 'below', 'above'].map((name) => (
						<g key={name} id={'scope-' + name} className="scope-root">
							<g className={name === 'below' ? 'scope-limit' : undefined}>
								<rect
									className={'scope-' + name}
									width={20}
									height={24}
									fill="green"
									style={{
										visibility:
											'var(--show,hidden)' as React.CSSProperties['visibility'],
									}}
								/>
							</g>
						</g>
					))}
				</defs>
				{['out', 'in', 'below', 'above'].map((name, index) => (
					<use
						key={name}
						href={'#scope-' + name}
						x={index * 24}
						style={{'--show': 'visible'} as React.CSSProperties}
					/>
				))}
			</svg>
		</AbsoluteFill>
	),
} as const;
export const mediaVisibility = {
	...templateVisibility,
	id: 'media-visibility',
	component: () => (
		<AbsoluteFill style={{backgroundColor: 'white'}}>
			<style>{'.media-root {visibility:hidden}'}</style>
			<svg width={96} height={96} className="media-root">
				<style media="(min-width: 300px)">
					{'.media-on {visibility:visible}'}
				</style>
				<style media="(max-width: 200px)">
					{'.media-off {visibility:visible}'}
				</style>
				<defs visibility="visible">
					<rect
						id="media-on"
						className="media-on"
						width={24}
						height={24}
						fill="blue"
					/>
					<rect
						id="media-off"
						className="media-off"
						width={24}
						height={24}
						fill="red"
					/>
				</defs>
				<use href="#media-on" />
				<use href="#media-off" x={48} />
			</svg>
		</AbsoluteFill>
	),
} as const;

export const scopedChild = {
	...templateVisibility,
	id: 'scoped-child',
	component: () => (
		<AbsoluteFill style={{backgroundColor: 'white'}}>
			<style>
				{
					'.child-hidden { visibility: hidden } @scope (.child-scope) { :scope > rect { visibility: visible } }'
				}
			</style>
			<svg width={96} height={96} className="child-hidden">
				<defs visibility="visible">
					<g id="scoped-child-template" className="child-scope">
						<rect width={28} height={28} fill="green" />
						<g>
							<rect x={40} width={28} height={28} fill="red" />
						</g>
					</g>
				</defs>
				<use href="#scoped-child-template" />
			</svg>
		</AbsoluteFill>
	),
} as const;

export const mediaSelector = {
	...templateVisibility,
	id: 'media-selector',
	component: () => (
		<AbsoluteFill style={{backgroundColor: 'white'}}>
			<svg width={96} height={96}>
				<style media="screen">
					{'style[media="screen"] + rect {fill: green}'}
				</style>
				<rect width={32} height={32} fill="red" />
				<defs>
					<rect id="media-ref" width={32} height={32} fill="blue" />
				</defs>
				<use href="#media-ref" x={48} />
			</svg>
		</AbsoluteFill>
	),
} as const;

export const opaqueStylesheet = {
	...templateVisibility,
	id: 'opaque-stylesheet',
	component: () => (
		<AbsoluteFill style={{backgroundColor: 'white'}}>
			<svg width={96} height={96} className="opaque-hidden">
				<defs visibility="visible">
					<rect id="opaque-show" width={24} height={24} fill="green" />
					<rect id="opaque-inherit" width={24} height={24} fill="red" />
					<rect
						id="opaque-var"
						width={24}
						height={24}
						fill="blue"
						style={{
							visibility:
								'var(--show,hidden)' as React.CSSProperties['visibility'],
						}}
					/>
				</defs>
				<defs
					ref={(node) => {
						node?.style.setProperty('visibility', 'visible', 'important');
					}}
				>
					<rect id="locked-parent" width={24} height={24} fill="red" />
				</defs>
				<use href="#locked-parent" y={32} />
				<use href="#opaque-show" />
				<use href="#opaque-inherit" x={32} />
				<use
					href="#opaque-var"
					x={64}
					style={{'--show': 'visible'} as React.CSSProperties}
				/>
			</svg>
		</AbsoluteFill>
	),
} as const;

export const nestedVisibility = {
	...templateVisibility,
	id: 'nested-visibility',
	component: () => (
		<AbsoluteFill style={{backgroundColor: 'white'}}>
			<style>
				{
					'@starting-style { .enter-icon { visibility:hidden !important } } .nested-root {visibility:hidden} .reset-icon {all:initial} .nested-icon { & > rect {visibility:visible} }'
				}
			</style>
			<svg width={96} height={96} className="nested-root">
				<defs visibility="visible">
					<g id="reset-shape" className="reset-icon">
						<rect width={18} height={24} fill="blue" />
					</g>
					<g id="nested-shape" className="nested-icon">
						<rect width={24} height={24} fill="green" />
					</g>
					<g id="hidden-shape">
						<rect width={24} height={24} fill="red" />
					</g>
				</defs>
				<defs>
					<rect
						className="enter-icon"
						id="enter-icon"
						width={24}
						height={24}
						fill="green"
						style={{
							visibility:
								'var(--show,hidden)' as React.CSSProperties['visibility'],
						}}
					/>
				</defs>
				<use
					href="#enter-icon"
					y={70}
					style={{'--show': 'visible'} as React.CSSProperties}
				/>
				<use href="#reset-shape" />
				<use href="#nested-shape" x={32} />
				<use href="#hidden-shape" x={64} />
			</svg>
		</AbsoluteFill>
	),
} as const;

export const visibilityCascade = {
	...templateVisibility,
	id: 'visibility-cascade',
	component: () => (
		<AbsoluteFill style={{backgroundColor: 'white'}}>
			<style>
				{
					'@namespace s url(http://www.w3.org/2000/svg); .cascade-root {visibility:hidden} .inherit-icon {visibility:inherit} s|rect.show-icon {visibility:visible} .external-use {--state:visible} .variable-icon {visibility:var(--state,hidden)} .reset-visibility {visibility:hidden} #fixed-visibility {visibility:hidden !important} .cascade-root defs {--state:hidden}'
				}
			</style>
			<style title="Primary">{'.named-icon {fill:green}'}</style>
			<style title="Alternate">
				{'.named-icon {visibility:hidden !important}'}
			</style>
			<svg width={96} height={96} className="cascade-root">
				<defs visibility="visible">
					<g id="nested-icon">
						<use href="#variable" />
					</g>
					<rect
						id="inherits"
						className="inherit-icon"
						width={20}
						height={20}
						fill="red"
					/>
					<rect
						id="qualified"
						className="show-icon"
						width={22}
						height={22}
						fill="blue"
					/>
					<rect
						id="titled"
						className="named-icon"
						width={24}
						height={24}
						fill="green"
						style={{
							visibility:
								'var(--show,hidden)' as React.CSSProperties['visibility'],
						}}
					/>
				</defs>
				<defs visibility="hidden">
					<rect
						id="variable"
						className="variable-icon"
						width={18}
						height={18}
						fill="blue"
					/>
					<rect
						id="fixed-visibility"
						className="variable-icon"
						width={18}
						height={18}
						fill="red"
					/>
					<g
						id="inline-reset"
						className="reset-visibility"
						style={{all: 'inherit'}}
					>
						<rect width={16} height={16} fill="green" />
					</g>
				</defs>

				<use href="#nested-icon" x={0} y={21} className="external-use" />
				<use href="#variable" y={68} className="external-use" />
				<use
					href="#variable"
					x={32}
					y={40}
					style={{'--state': 'visible'} as React.CSSProperties}
				/>
				<use href="#variable" x={32} y={68} visibility="visible" />
				<use
					href="#fixed-visibility"
					x={64}
					y={68}
					style={{'--state': 'visible'} as React.CSSProperties}
				/>
				<use href="#inline-reset" x={64} y={40} visibility="visible" />
				<use href="#inherits" />
				<use href="#inherits" y={40} visibility="visible" />
				<use href="#qualified" x={32} />
				<use
					href="#titled"
					x={64}
					style={{'--show': 'visible'} as React.CSSProperties}
				/>
			</svg>
		</AbsoluteFill>
	),
} as const;

export const trailingVisibility = {
	...templateVisibility,
	id: 'trailing-visibility',
	component: () => (
		<AbsoluteFill style={{backgroundColor: 'white'}}>
			<style>
				{
					'.trailing-root {visibility:hidden} .trailing { @media all {color:red} visibility:visible; }'
				}
			</style>
			<svg width={96} height={96} className="trailing-root">
				<defs visibility="visible">
					<rect
						id="trailing"
						className="trailing"
						width={32}
						height={32}
						fill="orange"
					/>
				</defs>
				<use href="#trailing" />
			</svg>
		</AbsoluteFill>
	),
} as const;

export const variablePriority = {
	...templateVisibility,
	id: 'variable-priority',
	component: () => (
		<AbsoluteFill style={{backgroundColor: 'white'}}>
			<style>
				{
					'.priority-root {visibility:hidden} .priority-shape {visibility:var(--show,hidden)} #winner {visibility:var(--show,visible)} #instance {--show:visible !important} #local-show {--show:visible}'
				}
			</style>
			<svg className="priority-root" width={96} height={96}>
				<style>{'use.priority-use {--show:hidden !important}'}</style>
				<use href="#local-show" x={65} />
				<defs>
					<rect
						className="priority-shape"
						id="local-show"
						width={21}
						height={21}
						fill="purple"
					/>
					<rect
						id="winner"
						className="priority-shape"
						width={22}
						height={22}
						fill="blue"
					/>
					<rect
						id="important"
						className="priority-shape"
						width={18}
						height={18}
						fill="green"
					/>
				</defs>
				<use href="#winner" visibility="visible" />
				<use
					id="instance"
					className="priority-use"
					href="#important"
					x={35}
					visibility="visible"
				/>
			</svg>
		</AbsoluteFill>
	),
} as const;

// Keep the embedded type selector in a separate document from other icons.
export const namespaceVisibility = {
	...templateVisibility,
	id: 'namespace-visibility',
	component: () => (
		<AbsoluteFill style={{backgroundColor: 'white'}}>
			<svg
				style={{position: 'absolute', top: 35, left: 0}}
				width={32}
				height={32}
				visibility="hidden"
			>
				<style>
					{
						'@namespace svg url(http://www.w3.org/2000/svg); svg|rect {fill:green}'
					}
				</style>
				<rect width={16} height={16} visibility="visible" />
				<foreignObject width={8} height={8} />
			</svg>
		</AbsoluteFill>
	),
} as const;

export const visibilityDependencies = {
	...templateVisibility,
	id: 'visibility-dependencies',
	component: () => (
		<AbsoluteFill style={{backgroundColor: 'white'}}>
			<style>
				{
					'.fallback-icon {visibility:var(--primary,var(--secondary,hidden))} .carried-instance {--show:visible} .fallback-instance {--secondary:visible} .alias {--show:var(--upstream,hidden);visibility:var(--show,hidden)} #nested-visible {--show:visible} #nested-template {visibility:var(--show,hidden)}'
				}
			</style>
			<svg width={96} height={96}>
				<style title="Primary">
					{'.carried-icon {visibility:var(--show,hidden)}'}
				</style>
				<defs>
					<rect
						id="carried"
						className="carried-icon"
						width={12}
						height={12}
						fill="blue"
					/>
					<rect
						id="fallback"
						className="fallback-icon"
						width={14}
						height={14}
						fill="red"
					/>
					<rect
						id="alias"
						className="alias"
						width={16}
						height={16}
						fill="green"
					/>
					<rect id="nested-template" width={18} height={18} fill="purple" />
					<g id="nested-group">
						<use id="nested-visible" href="#nested-template" />
					</g>
				</defs>
				<use
					href="#carried"
					style={{'--show': 'visible'} as React.CSSProperties}
				/>
				<use href="#fallback" className="fallback-instance" x={22} />
				<use
					href="#alias"
					style={{'--upstream': 'visible'} as React.CSSProperties}
					x={44}
				/>
				<use href="#nested-group" x={66} />
				<use href="#carried" className="carried-instance" y={60} />
				<use href="#alias" y={30} />
				<use href="#fallback" y={30} x={22} />
				<use href="#carried" y={30} x={44} />
				<use href="#nested-template" y={30} x={66} />
			</svg>
		</AbsoluteFill>
	),
} as const;

export const visibilitySnapshot = {
	...templateVisibility,
	id: 'visibility-snapshot',
	component: () => (
		<AbsoluteFill style={{backgroundColor: 'white'}}>
			<style>
				{
					'.snapshot-root {visibility:hidden} .carried-winner {visibility:hidden} #initial-icon {visibility:var(--initial,visible)} svg[style] use {--initial:hidden} .reset-group {all:inherit !important;visibility:hidden} #inner-instance {--show:var(--upstream,hidden)} #inner-icon {visibility:var(--show,hidden)} .outer-use {--upstream:visible}'
				}
			</style>
			<svg className="snapshot-root" width={96} height={96}>
				<style>
					{
						'@import url("data:text/css,%23imported-icon%7Bvisibility%3Avisible%7D"); .carried-winner {visibility:var(--show,hidden) !important} .corner-icon {border-radius:16px;corner-shape:bevel;background:green;width:32px;height:32px}'
					}
				</style>
				<defs visibility="visible">
					<rect
						id="winner-icon"
						className="carried-winner"
						width={18}
						height={18}
						fill="green"
					/>
					<rect id="imported-icon" width={20} height={20} fill="orange" />
				</defs>
				<use
					href="#winner-icon"
					x={2}
					y={64}
					className="outer-use"
					style={{'--show': 'visible'} as React.CSSProperties}
				/>
				<use href="#imported-icon" x={26} y={64} />
				<foreignObject
					x={56}
					y={60}
					width={32}
					height={32}
					visibility="visible"
				>
					<div className="corner-icon" />
				</foreignObject>
				<defs visibility="visible">
					<rect id="initial-icon" width={18} height={18} fill="blue" />
					<g id="reset-group" className="reset-group">
						<rect width={20} height={20} fill="red" />
					</g>
					<rect id="inner-icon" width={22} height={22} fill="green" />
					<g id="nested">
						<use id="inner-instance" href="#inner-icon" />
					</g>
				</defs>
				<use href="#initial-icon" />
				<use href="#reset-group" x={26} />
				<use href="#reset-group" x={26} y={30} visibility="visible" />
				<use href="#nested" x={55} className="outer-use" />
				<use href="#nested" x={55} y={30} />
			</svg>
		</AbsoluteFill>
	),
} as const;

export const inheritedIconVariables = {
	...templateVisibility,
	id: 'inherited-icon-variables',
	component: () => (
		<AbsoluteFill style={{backgroundColor: 'white'}}>
			<style>
				{
					'#reset-square {visibility:var(--show,visible)} #reset-use {--show:initial} #local-template {--show:visible} #inherited-square {visibility:var(--show,hidden)}'
				}
			</style>
			<svg width={96} height={96}>
				<style>{'.blocked-use {--show:hidden}'}</style>
				<defs style={{'--show': 'hidden'} as React.CSSProperties}>
					<rect id="reset-square" width={24} height={24} fill="blue" />
					<rect id="inherited-square" width={24} height={24} fill="green" />
					<g id="local-template">
						<use href="#inherited-square" />
					</g>
					<g
						ref={(node) => {
							node?.style.setProperty('--show', 'inherit', 'important');
						}}
						id="inherit-template"
					>
						<use href="#inherited-square" />
					</g>
				</defs>
				<use id="reset-use" className="blocked-use" href="#reset-square" />
				<use href="#local-template" x={32} />
				<use
					href="#inherit-template"
					x={64}
					style={{'--show': 'visible'} as React.CSSProperties}
				/>
				<use
					href="#inherit-template"
					y={32}
					style={{'--show': 'hidden'} as React.CSSProperties}
				/>
			</svg>
		</AbsoluteFill>
	),
} as const;

const ScaffoldVisibility = () => {
	const frame = useCurrentFrame();
	return (
		<AbsoluteFill style={{backgroundColor: 'white'}}>
			<style>
				{'.snapshot-hidden{visibility:hidden}.snapshot-show{--show:visible}'}
			</style>
			{frame === 0 ? (
				<div
					ref={(node) => {
						node?.getBoundingClientRect();
					}}
					style={{
						width: 40,
						height: 40,
						background: 'green',
						transition: 'visibility 1s 1s',
					}}
				/>
			) : null}
			{frame === 1 ? (
				<svg width="96" height="96" className="snapshot-hidden">
					<defs>
						<rect
							id="inline-shape"
							width="40"
							height="40"
							fill="green"
							style={{
								visibility:
									'var(--show,inherit)' as React.CSSProperties['visibility'],
							}}
						/>
					</defs>
					<use href="#inline-shape" className="snapshot-show" />
				</svg>
			) : null}
			{frame === 2 ? (
				<svg width="96" height="96" className="snapshot-hidden">
					<style>
						{'@media (min-width:300px) { .wide-icon {visibility:visible} }'}
					</style>
					<defs>
						<rect
							id="wide-shape"
							className="wide-icon"
							width="40"
							height="40"
							fill="green"
						/>
					</defs>
					<use href="#wide-shape" />
				</svg>
			) : null}
			{frame === 3 ? (
				<svg width="96" height="96" className="snapshot-hidden">
					<style>{'@scope (svg) { :scope > svg > rect { fill:red } }'}</style>
					<rect visibility="visible" width="40" height="40" fill="green" />
					<foreignObject width="10" height="10" />
				</svg>
			) : null}
		</AbsoluteFill>
	);
};

export const scaffoldVisibility = {
	...templateVisibility,
	width: 400,
	id: 'scaffold-visibility',
	durationInFrames: 4,
	component: ScaffoldVisibility,
} as const;

const SvgVisibilityIdentifiers = () => {
	const frame = useCurrentFrame();
	return (
		<AbsoluteFill style={{backgroundColor: 'white'}}>
			{frame === 0 ? (
				<svg width={96} height={96} style={{visibility: 'hidden'}}>
					<style>
						{
							':root {--ink:green} :root > svg > rect {fill:red} :root svg > .control {fill:var(--ink,red)}'
						}
					</style>
					<rect width={32} height={32} fill="green" visibility="visible" />
					<rect
						className="control"
						x={40}
						width={32}
						height={32}
						fill="red"
						visibility="visible"
					/>
					<foreignObject width={8} height={8} />
				</svg>
			) : (
				<>
					<style>
						{
							'#unicode-icon {visibility:var(--表示,hidden)} #escaped-icon {visibility:var(--flag\\:enabled,hidden)} #hex-icon {visibility:var(--\\66 lag,hidden)} .identifier-on {--表示:visible;--flag\\:enabled:visible;--flag:visible}'
						}
					</style>
					<svg width={96} height={96}>
						<defs>
							<rect id="unicode-icon" width={20} height={20} fill="green" />
							<rect id="escaped-icon" width={20} height={20} fill="blue" />
							<rect id="hex-icon" width={20} height={20} fill="orange" />
							<rect
								id="inline-unicode"
								width={20}
								height={20}
								fill="purple"
								style={{
									visibility:
										'var(--表示,hidden)' as React.CSSProperties['visibility'],
								}}
							/>
						</defs>
						{['unicode-icon', 'escaped-icon', 'hex-icon', 'inline-unicode'].map(
							(id, i) => (
								<g key={id}>
									<use href={'#' + id} x={24 * i} className="identifier-on" />
									<use href={'#' + id} x={24 * i} y={32} />
								</g>
							),
						)}
					</svg>
				</>
			)}
		</AbsoluteFill>
	);
};

export const svgVisibilityIdentifiers = {
	...templateVisibility,
	id: 'svg-visibility-identifiers',
	durationInFrames: 2,
	component: SvgVisibilityIdentifiers,
};

export const probeTransition = {
	...templateVisibility,
	id: 'probe-transition',
	component: () => (
		<AbsoluteFill style={{background: 'white'}}>
			<style>
				{
					'.probe-shape {visibility:var(--show,hidden);transition:visibility 1s 1s}'
				}
			</style>
			<svg width={64} height={32}>
				<defs>
					<rect
						id="probe-shape"
						className="probe-shape"
						width={32}
						height={32}
						fill="green"
					/>
				</defs>
				<use
					href="#probe-shape"
					style={{'--show': 'visible'} as React.CSSProperties}
				/>
				<use x={32} href="#probe-shape" />
			</svg>
		</AbsoluteFill>
	),
};
export const probeBackground = {
	...templateVisibility,
	id: 'probe-background',
	component: () => (
		<AbsoluteFill style={{background: 'white'}}>
			<style>
				{
					'.probe-bg{visibility:hidden} .probe-bg[style]>foreignObject{background:red!important}'
				}
			</style>
			<svg className="probe-bg" width={32} height={32}>
				<foreignObject
					width={32}
					height={32}
					style={{visibility: 'visible', background: 'green'}}
				>
					<div style={{width: 32, height: 32, background: 'inherit'}} />
				</foreignObject>
			</svg>
		</AbsoluteFill>
	),
};
export const probeRegistration = {
	...templateVisibility,
	id: 'probe-registration',
	component: () => (
		<AbsoluteFill style={{background: 'white'}}>
			<style>
				{
					'@property --probe-show {syntax:"<custom-ident>";inherits:false;initial-value:visible} .probe-off{--probe-show:hidden}'
				}
			</style>
			<svg width={64} height={32}>
				<style media="all">
					{
						'#probe-registered {visibility:var(--probe-show,visible)} use:last-child{opacity:0}'
					}
				</style>
				<defs>
					<rect id="probe-registered" width={32} height={32} fill="green" />
				</defs>
				<use className="probe-off" href="#probe-registered" />
				<use x={32} href="#probe-registered" />
			</svg>
		</AbsoluteFill>
	),
};
