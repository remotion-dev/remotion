import React, {useCallback} from 'react';
import {DIVIDER_BORDER} from '../../helpers/colors';
import {FOCUS_VISIBLE_ONLY_CLASS_NAME} from '../../helpers/hoverable';
import {getStudioExperimentalNewLayout} from '../../helpers/studio-runtime-config';
import {EllipsisIcon} from '../../icons/ellipsis';
import {ActionTooltip} from '../ActionTooltip';
import type {ExplorerSidebarPanel} from '../ExplorerPanelRef';
import type {RenderInlineAction} from '../InlineAction';
import {InlineDropdown} from '../InlineDropdown';
import type {ComboboxValue} from '../NewComposition/ComboBox';
import {QuickSwitcherButton} from './QuickSwitcherButton';

const classicHeader: React.CSSProperties = {
	padding: '4px 4px 4px 8px',
	borderBottom: DIVIDER_BORDER,
	display: 'flex',
	alignItems: 'center',
	gap: 4,
};

const panelActions: React.CSSProperties = {
	position: 'absolute',
	top: 4,
	right: 4,
	display: 'flex',
};

const ellipsisSvgProps: React.SVGProps<SVGSVGElement> = {
	style: {
		height: 12,
	},
};

export const ExplorerQuickSwitcherTrigger: React.FC<{
	readonly mode: ExplorerSidebarPanel;
	readonly getActions: () => ComboboxValue[];
}> = ({mode, getActions}) => {
	const experimentalLayout = getStudioExperimentalNewLayout();
	const renderMoreActions: RenderInlineAction = useCallback((color) => {
		return <EllipsisIcon svgProps={ellipsisSvgProps} fill={color} />;
	}, []);
	const moreActionsTitle =
		mode === 'assets' ? 'More asset actions' : 'More composition actions';

	return (
		<div style={experimentalLayout ? panelActions : classicHeader}>
			{experimentalLayout ? null : (
				<QuickSwitcherButton mode={mode} variant="explorer-search" />
			)}
			<ActionTooltip
				label="More actions"
				shortcut={null}
				delay={800}
				dismissOnClick
			>
				<InlineDropdown
					variant={null}
					aria-label={moreActionsTitle}
					renderAction={renderMoreActions}
					getItems={getActions}
					className={FOCUS_VISIBLE_ONLY_CLASS_NAME}
				/>
			</ActionTooltip>
		</div>
	);
};
