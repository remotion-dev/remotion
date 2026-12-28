import React, {useLayoutEffect, useRef, useState} from 'react';
import {startSlideViewTransition} from '../../helpers/slide-view-transition';
import {EffectPicker} from '../EffectPicker';
import {VERTICAL_SCROLLBAR_CLASSNAME} from '../Menu/is-menu-item';
import {
	getTimelineSequenceSelectionKey,
	type TimelineSelection,
} from '../Timeline/TimelineSelection';
import {InspectorMessage} from './common';
import {EasingInspector} from './EasingInspector';
import {GuideInspector} from './GuideInspector';
import {isSequenceSectionSelection} from './inspector-selection';
import {KeyframeInspector} from './KeyframeInspector';
import {SequenceSelectionInspector} from './SequenceSelectionInspector';
import {container, scrollableContainer, selectedContainer} from './styles';

const SelectedInspectorContent: React.FC<{
	readonly selection: TimelineSelection;
	readonly readOnlyStudio: boolean;
}> = React.memo(({selection, readOnlyStudio}) => {
	if (selection.type === 'sequence-all-effects') {
		return <EffectPicker selection={selection} />;
	}

	if (isSequenceSectionSelection(selection) || selection.type === 'marker') {
		return (
			<SequenceSelectionInspector
				selection={selection}
				readOnlyStudio={readOnlyStudio}
			/>
		);
	}

	if (selection.type === 'keyframe') {
		return <KeyframeInspector selection={selection} />;
	}

	if (selection.type === 'easing') {
		return <EasingInspector selection={selection} />;
	}

	if (selection.type === 'guide') {
		return <GuideInspector selection={selection} />;
	}

	return <InspectorMessage>Inspector unavailable</InspectorMessage>;
});

export const SelectedInspector: React.FC<{
	readonly children: React.ReactNode;
	readonly heading: React.ReactElement;
	readonly selection: TimelineSelection | null;
	readonly readOnlyStudio: boolean;
}> = ({children, heading, selection, readOnlyStudio}) => {
	const panel = useRef<HTMLDivElement>(null);
	const scroller = useRef<HTMLDivElement>(null);
	const compositionScrollTop = useRef(0);
	const transition = useRef<(() => void) | null>(null);
	const [displayedSelection, setDisplayedSelection] = useState(selection);
	const displayedSelectionRef = useRef(selection);
	const latestSelection = useRef(selection);
	latestSelection.current = selection;
	const displayedHeading = useRef(heading);
	if (displayedSelection === selection) {
		displayedHeading.current = heading;
	}

	useLayoutEffect(() => {
		if (displayedSelection === null && scroller.current) {
			scroller.current.scrollTop = compositionScrollTop.current;
			compositionScrollTop.current = 0;
		}
	}, [displayedSelection]);

	useLayoutEffect(() => {
		return () => transition.current?.();
	}, []);

	useLayoutEffect(() => {
		transition.current?.();
		transition.current = null;
		const previous = displayedSelectionRef.current;
		const update = () => {
			const next = latestSelection.current;
			displayedSelectionRef.current = next;
			setDisplayedSelection(next);
		};

		const markerTransition =
			(previous === null && selection?.type === 'marker') ||
			(previous?.type === 'marker' && selection === null);
		const effectsTransition =
			previous !== null &&
			selection !== null &&
			isSequenceSectionSelection(previous) &&
			isSequenceSectionSelection(selection) &&
			(previous.type === 'sequence-all-effects') !==
				(selection.type === 'sequence-all-effects') &&
			getTimelineSequenceSelectionKey(previous.nodePathInfo) ===
				getTimelineSequenceSelectionKey(selection.nodePathInfo);

		if (previous === null && selection?.type === 'marker') {
			compositionScrollTop.current = scroller.current?.scrollTop ?? 0;
		}

		if (!panel.current || (!markerTransition && !effectsTransition)) {
			update();
			return;
		}

		transition.current = startSlideViewTransition({
			panels: [
				{
					element: panel.current,
					name: 'remotion-inspector',
					clipY: null,
				},
			],
			direction:
				selection?.type === 'sequence-all-effects' ||
				selection?.type === 'marker'
					? 'forward'
					: 'backward',
			update,
		});
		if (transition.current === null) {
			update();
		}
	}, [selection]);

	return (
		<div
			ref={panel}
			style={container}
			className="__remotion-inspector-viewport"
		>
			<div
				ref={scroller}
				key={
					displayedSelection === null
						? 'composition'
						: isSequenceSectionSelection(displayedSelection) &&
							  displayedSelection.type !== 'sequence-all-effects'
							? 'sequence'
							: displayedSelection.type
				}
				style={
					displayedSelection === null
						? scrollableContainer
						: displayedSelection.type === 'sequence-all-effects'
							? container
							: selectedContainer
				}
				className={VERTICAL_SCROLLBAR_CLASSNAME}
			>
				{displayedHeading.current}
				{displayedSelection === null ? (
					children
				) : (
					<SelectedInspectorContent
						selection={displayedSelection}
						readOnlyStudio={readOnlyStudio}
					/>
				)}
			</div>
		</div>
	);
};
