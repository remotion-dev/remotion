import React from 'react';
import type {StudioHandoffMode} from './studio-handoff/animation';

export const StudioHandoffSectionTitle: React.FC<{
	readonly mode: StudioHandoffMode;
	readonly selectModeRef: React.RefObject<
		((mode: StudioHandoffMode) => void) | null
	>;
}> = ({mode, selectModeRef}) => {
	return (
		<button
			type="button"
			onClick={() => selectModeRef.current?.(mode)}
			className="cursor-pointer border-0 bg-transparent p-0 text-left focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-current"
			style={{font: 'inherit', color: 'inherit'}}
		>
			<span className="inline-grid min-[900px]:text-[var(--subtitle)]">
				<span style={{gridArea: '1 / 1'}}>Make videos</span>
				{/* Browsers repaint text on every frame of a color animation, but
				    not while a layer's opacity animates. */}
				<span
					aria-hidden
					data-handoff-highlight={mode}
					className="hidden min-[900px]:block text-[var(--text-color)]"
					style={{
						gridArea: '1 / 1',
						opacity: 0,
						willChange: 'opacity',
					}}
				>
					Make videos
				</span>
			</span>{' '}
			<br className="hidden min-[900px]:block" />
			{mode}
		</button>
	);
};
