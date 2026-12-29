import React, {useCallback, useContext, useMemo} from 'react';
import type {_InternalTypes} from 'remotion';
import {Internals} from 'remotion';
import {getConnectedCompositions} from '../../helpers/get-connected-compositions';
import type {EditorLayer} from '../../helpers/get-timeline-sequence-sort-key';
import {noop} from '../../helpers/noop';
import {SetSelectedModalContext} from '../../state/modals';
import {getCompositionContextMenuItems} from '../composition-menu-items';
import {CompositionOrStillIcon} from '../CompositionOrStillIcon';
import {ContextMenu} from '../ContextMenu';
import {useSelectComposition} from '../InitialCompositionLoader';
import {usePanelActions} from '../panel-menu-items';
import {useResolvedStack} from '../Timeline/use-resolved-stack';
import {useOpenInMenuApps} from '../use-open-in-menu-apps';
import {CollapsibleInspectorSection} from './CollapsibleInspectorSection';
import {InspectorQuickAction} from './common';

const compositionIconStyle: React.CSSProperties = {
	height: 18,
	width: 18,
};

const compositionListStyle: React.CSSProperties = {
	display: 'flex',
	flexDirection: 'column',
	padding: '6px 0',
};

const compositionContextMenuStyle: React.CSSProperties = {
	width: '100%',
};

export const useConnectedCompositions = ({
	track,
}: {
	readonly track: EditorLayer;
}) => {
	const {compositions} = useContext(Internals.CompositionManager);
	return useMemo(
		() =>
			getConnectedCompositions({
				compositions,
				singleChildComponent: track.sequence.singleChildComponent,
			}),
		[compositions, track.sequence.singleChildComponent],
	);
};

export const ConnectedCompositionsSection: React.FC<{
	readonly connectedCompositions: readonly _InternalTypes['AnyComposition'][];
}> = ({connectedCompositions}) => {
	return (
		<CollapsibleInspectorSection
			bodyPaddingBottom={0}
			collapsible
			label="Connected compositions"
			sectionId="connected-compositions"
		>
			<div style={compositionListStyle}>
				{connectedCompositions.map((composition) => (
					<ConnectedCompositionRow
						key={composition.id}
						composition={composition}
					/>
				))}
			</div>
		</CollapsibleInspectorSection>
	);
};

const ConnectedCompositionRow: React.FC<{
	readonly composition: _InternalTypes['AnyComposition'];
}> = ({composition}) => {
	const selectComposition = useSelectComposition();
	const {setSelectedModal} = useContext(SetSelectedModalContext);
	const {connectionStatus, openInApps} = useOpenInMenuApps();
	const resolvedLocation = useResolvedStack(composition.stack);
	const {openItem, openBeside} = usePanelActions();
	const getContextMenuItems = useCallback(
		() => [
			openItem({type: 'composition', compositionId: composition.id}),
			...getCompositionContextMenuItems({
				closeMenu: noop,
				composition,
				connectionStatus,
				includeCompositionManagementItems: false,
				openInApps,
				readOnlyStudio: window.remotion_isReadOnlyStudio,
				resolvedLocation,
				setSelectedModal,
			}),
		],
		[
			composition,
			connectionStatus,
			openInApps,
			resolvedLocation,
			setSelectedModal,
			openItem,
		],
	);

	return (
		<ContextMenu
			getItems={getContextMenuItems}
			style={compositionContextMenuStyle}
		>
			<InspectorQuickAction
				disabled={false}
				onClick={(event) => {
					if (event.altKey) {
						openBeside({type: 'composition', compositionId: composition.id});
						return;
					}

					selectComposition(composition, true);
				}}
				renderIcon={(color) => (
					<CompositionOrStillIcon
						color={color}
						composition={composition}
						style={compositionIconStyle}
					/>
				)}
			>
				<span
					data-annotation-composition-id={composition.id}
					style={{font: 'inherit'}}
				>
					{composition.id}
				</span>
			</InspectorQuickAction>
		</ContextMenu>
	);
};
