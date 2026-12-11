import React, {useCallback} from 'react';
import {FOCUS_VISIBLE_ONLY_CLASS_NAME} from '../../helpers/hoverable';
import {getStudioExperimentalNewLayout} from '../../helpers/studio-runtime-config';
import {EllipsisIcon} from '../../icons/ellipsis';
import {ActionTooltip} from '../ActionTooltip';
import {ExplorerPanelHeader} from '../ExplorerPanelHeader';
import type {ExplorerSidebarPanel} from '../ExplorerPanelRef';
import type {RenderInlineAction} from '../InlineAction';
import {InlineDropdown} from '../InlineDropdown';
import type {ComboboxValue} from '../NewComposition/ComboBox';
import {QuickSwitcherButton} from './QuickSwitcherButton';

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

	const actions = (
		<>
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
		</>
	);
	return (
		<ExplorerPanelHeader
			title={
				experimentalLayout
					? mode === 'assets'
						? 'Assets'
						: 'Compositions'
					: null
			}
			actions={actions}
		/>
	);
};
