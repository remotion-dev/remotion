import React, {useContext, useMemo} from 'react';
import type {_InternalTypes} from 'remotion';
import {Internals} from 'remotion';
import {AssetInspector} from './InspectorPanel/AssetInspector';
import {InspectorMessage} from './InspectorPanel/common';
import {CompositionInspector} from './InspectorPanel/CompositionInspector';
import {getSameSequenceInspectorSelection} from './InspectorPanel/inspector-selection';
import {MultiSequenceInspector} from './InspectorPanel/MultiSequenceInspector';
import {RenderOutputInspector} from './InspectorPanel/RenderOutputInspector';
import {SelectedInspector} from './InspectorPanel/SelectedInspector';
import {container, scrollableContainer} from './InspectorPanel/styles';
import {VERTICAL_SCROLLBAR_CLASSNAME} from './Menu/is-menu-item';
import type {UpdaterFunction} from './RenderModal/SchemaEditor/ZodSwitch';
import type {TimelineSelection} from './Timeline/TimelineSelection';

export const InspectorPanel: React.FC<{
	readonly composition: _InternalTypes['AnyComposition'] | null;
	readonly currentDefaultProps: Record<string, unknown>;
	readonly heading: React.ReactElement;
	readonly readOnlyStudio: boolean;
	readonly selectedItems: readonly TimelineSelection[];
	readonly setDefaultProps: UpdaterFunction<Record<string, unknown>>;
}> = ({
	composition,
	currentDefaultProps,
	heading,
	readOnlyStudio,
	selectedItems,
	setDefaultProps,
}) => {
	const {canvasContent} = useContext(Internals.CompositionManager);
	const selection = useMemo(
		() =>
			selectedItems.length === 1
				? selectedItems[0]
				: getSameSequenceInspectorSelection(selectedItems),
		[selectedItems],
	);

	if (
		selection !== null ||
		(composition !== null && selectedItems.length === 0)
	) {
		return (
			<SelectedInspector
				key={
					selection && selection.type !== 'marker' ? undefined : composition?.id
				}
				heading={heading}
				selection={selection}
				readOnlyStudio={readOnlyStudio}
			>
				{composition ? (
					<CompositionInspector
						composition={composition}
						currentDefaultProps={currentDefaultProps}
						readOnlyStudio={readOnlyStudio}
						setDefaultProps={setDefaultProps}
					/>
				) : null}
			</SelectedInspector>
		);
	}

	let content: React.ReactNode = null;
	if (selectedItems.length > 0) {
		if (selectedItems.every((item) => item.type === 'sequence')) {
			content = (
				<MultiSequenceInspector
					selections={selectedItems}
					readOnlyStudio={readOnlyStudio}
				/>
			);
		} else {
			content = (
				<InspectorMessage>
					{selectedItems.length} items selected
				</InspectorMessage>
			);
		}
	} else if (canvasContent?.type === 'asset') {
		content = <AssetInspector readOnlyStudio={readOnlyStudio} />;
	} else if (
		canvasContent?.type === 'output' ||
		canvasContent?.type === 'output-blob'
	) {
		content = (
			<RenderOutputInspector
				canvasContent={canvasContent}
				readOnlyStudio={readOnlyStudio}
			/>
		);
	}

	return (
		<div style={container} className="__remotion-inspector-viewport">
			<div
				key={selectedItems.length > 0 ? 'selection' : canvasContent?.type}
				style={scrollableContainer}
				className={VERTICAL_SCROLLBAR_CLASSNAME}
			>
				{heading}
				{content}
			</div>
		</div>
	);
};
