import React, {useEffect, useRef} from 'react';
import type {StudioHandoffTitleState} from './studio-handoff/animation';

const creationModes = [
	'programmatically',
	'interactively',
	'agentically',
] as const;

export const StudioHandoffTitle: React.FC<{
	readonly onFrameRef: React.RefObject<
		((state: StudioHandoffTitleState) => void) | null
	>;
	readonly sectionLabelsRef: React.RefObject<HTMLDivElement | null> | null;
}> = ({onFrameRef, sectionLabelsRef}) => {
	const wordRef = useRef<HTMLSpanElement>(null);

	useEffect(() => {
		const word = wordRef.current;
		if (!word) {
			return;
		}

		const highlights = creationModes.map(
			(mode) =>
				sectionLabelsRef?.current?.querySelector<HTMLElement>(
					`[data-handoff-highlight="${mode}"]`,
				) ?? null,
		);
		let previousLabelState = '';
		const update = ({mode: text, opacity, offset}: StudioHandoffTitleState) => {
			const content = `${text}.`;
			if (word.textContent !== content) {
				word.textContent = content;
			}

			const labelState = `${text}:${opacity}`;
			if (labelState !== previousLabelState) {
				for (const [index, mode] of creationModes.entries()) {
					const highlight = highlights[index];
					if (highlight) {
						highlight.style.opacity = String(mode === text ? opacity : 0);
					}
				}

				previousLabelState = labelState;
			}

			word.style.opacity = String(opacity);
			word.style.transform = `translateX(${offset}px)`;
		};

		onFrameRef.current = update;
		update({mode: 'programmatically', opacity: 1, offset: 0});
		return () => {
			onFrameRef.current = null;
			for (const highlight of highlights) {
				if (highlight) {
					highlight.style.opacity = '0';
				}
			}
		};
	}, [onFrameRef, sectionLabelsRef]);

	return (
		<>
			Make videos{' '}
			<span style={{display: 'inline-grid', whiteSpace: 'nowrap'}}>
				<span aria-hidden style={{gridArea: '1 / 1', visibility: 'hidden'}}>
					programmatically.
				</span>
				<span
					ref={wordRef}
					// Without its own layer, browsers repaint the word on every frame.
					style={{gridArea: '1 / 1', willChange: 'transform, opacity'}}
				>
					programmatically.
				</span>
			</span>
		</>
	);
};
