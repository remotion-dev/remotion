import type {Caption} from '@remotion/captions';
import {getEffectAddition} from '@remotion/sdk';
import React, {
	useCallback,
	useContext,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from 'react';
import {Internals, type TSequence} from 'remotion';
import type {CodePosition} from '../error-overlay/react-overlay/utils/get-source-map';
import {StudioServerConnectionCtx} from '../helpers/client-id';
import {BLUE, LIGHT_TEXT, WHITE} from '../helpers/colors';
import {getEffectsSource} from '../helpers/get-effects-source';
import {getPreviewFileType} from '../helpers/get-preview-file-type';
import type {SequenceNodePathInfo} from '../helpers/get-timeline-sequence-sort-key';
import {NO_HOVER_BACKGROUND_STYLE} from '../helpers/hoverable';
import {isStudioInteractivityEnabled} from '../helpers/interactivity-enabled';
import {projectEffectSequence} from '../helpers/optimistic-effect-projection';
import {
	flattenVisibleTreeNodes,
	SCHEMA_FIELD_GROUPS,
	type FlatTreeRow,
	type SchemaFieldGroupInfo,
	type TimelineTreeNode,
} from '../helpers/timeline-layout';
import {timelineNodePathInfoToStableKey} from '../helpers/timeline-node-path-key';
import {useKeyboardShortcutLabel} from '../helpers/use-keyboard-shortcut-label';
import {
	useRuntimeValue,
	useRuntimeValueSelector,
} from '../helpers/use-runtime-values';
import {BorderRadiusIcon} from '../icons/border-radius';
import {CubeIcon} from '../icons/cube';
import {Transform3DModeStateContext} from '../state/transform-3d-mode';
import {ActionTooltip} from './ActionTooltip';
import {AssetFileIcon} from './AssetFileIcon';
import {InlineAction} from './InlineAction';
import {InlineCaptionInspector} from './InlineCaptionInspector';
import {CollapsibleInspectorSectionHeader} from './InspectorPanel/CollapsibleInspectorSectionHeader';
import {InspectorSection} from './InspectorPanel/common';
import {CurvesEditor} from './InspectorPanel/CurvesEditor';
import {
	getInspectorSectionActivity,
	isSmartCollapsibleInspectorGroup,
} from './InspectorPanel/inspector-section-collapse';
import {LevelsEditor} from './InspectorPanel/LevelsEditor';
import {sectionHeaderActionIcon} from './InspectorPanel/styles';
import {INSPECTOR_PANEL_HORIZONTAL_PADDING} from './InspectorPanelLayout';
import {VERTICAL_SCROLLBAR_CLASSNAME} from './Menu/is-menu-item';
import {
	BORDER_RADIUS_SHORTHAND_KEY,
	getBorderRadiusConversion,
	getBorderRadiusConversionChanges,
} from './Timeline/border-radius-representation';
import {requestFocusInspectorField} from './Timeline/focus-inspector-field';
import {saveSequenceProps} from './Timeline/save-sequence-prop';
import {
	getTimelineAssetLinkInfo,
	getTimelineAssetSrcFromSchema,
	openTimelineAssetLink,
	splitRemoteSourceForMiddleEllipsis,
} from './Timeline/timeline-asset-link';
import {useTimelineRefs} from './Timeline/timeline-refs';
import {
	AssetSelectionContext,
	type InspectorSourceAction,
} from './Timeline/TimelineAssetField';
import {EffectReorderTargetsProvider} from './Timeline/TimelineEffectItem';
import {TimelineExpandedRow} from './Timeline/TimelineExpandedRow';
import {
	INSPECTOR_TIMELINE_ROW_LAYOUT,
	MARKER_INSPECTOR_ROW_LAYOUT,
	TimelineRowLayoutContext,
} from './Timeline/TimelineRowLayoutContext';
import {
	getTimelineSelectionFromNodePathInfo,
	getTimelineSelectionKey,
	getTimelineSequenceSelectionKey,
	TimelineSelectionOrderProvider,
	useTimelineSelection,
	type TimelineSelection,
} from './Timeline/TimelineSelection';
import {propStatusHas3DTransformValue} from './Timeline/transform-3d-mode';
import {Transform3DModeContext} from './Timeline/Transform3DModeContext';
import {useTimelineExpandedTree} from './Timeline/use-timeline-expanded-tree';
import {useSelectAsset} from './use-select-asset';
import {useSelectEffects} from './use-select-effects';

const container: React.CSSProperties = {
	color: WHITE,
	display: 'flex',
	flexDirection: 'column',
	fontFamily: 'Arial, Helvetica, sans-serif',
	fontSize: 12,
};

const sectionHeaderActionStyle: React.CSSProperties = {
	...NO_HOVER_BACKGROUND_STYLE,
	marginRight: -6,
};

const transform3DToggleIcon: React.CSSProperties = {
	flexShrink: 0,
	height: 14,
	width: 14,
};

const transformControlsRow: React.CSSProperties = {
	alignItems: 'center',
	display: 'flex',
	gap: 25,
	justifyContent: 'flex-start',
	padding: `0 ${INSPECTOR_PANEL_HORIZONTAL_PADDING}px 12px`,
	transform: 'translateX(-3px)',
};

const assetSelectorIcon: React.CSSProperties = {
	flexShrink: 0,
	height: 18,
	width: 18,
};

const remoteSourcePartsContainer: React.CSSProperties = {
	color: 'inherit',
	display: 'flex',
	fontFamily: 'Arial, Helvetica, sans-serif',
	fontSize: 12,
	lineHeight: '18px',
	minWidth: 0,
	overflow: 'hidden',
	whiteSpace: 'nowrap',
};

const remoteSourceLeading: React.CSSProperties = {
	color: LIGHT_TEXT,
	fontFamily: 'Arial, Helvetica, sans-serif',
	fontSize: 12,
	lineHeight: '18px',
	minWidth: 0,
	overflow: 'hidden',
	textOverflow: 'ellipsis',
	whiteSpace: 'nowrap',
};

const remoteSourceTrailing: React.CSSProperties = {
	color: LIGHT_TEXT,
	flexShrink: 0,
	fontFamily: 'Arial, Helvetica, sans-serif',
	fontSize: 12,
	lineHeight: '18px',
	maxWidth: '55%',
	overflow: 'hidden',
	textOverflow: 'ellipsis',
	whiteSpace: 'nowrap',
};

const isEffectsRoot = (
	node: TimelineTreeNode,
): node is Extract<TimelineTreeNode, {kind: 'group'}> => {
	if (node.kind !== 'group' || node.effectInfo !== null) {
		return false;
	}

	const {auxiliaryKeys} = node.nodePathInfo;
	return auxiliaryKeys[auxiliaryKeys.length - 1] === 'effects';
};

const INSPECTOR_COLLAPSED_ROWS_SESSION_STORAGE_KEY =
	'remotion.editor.inspectorCollapsedRows';
const INSPECTOR_SECTION_EXPANSION_OVERRIDES_SESSION_STORAGE_KEY =
	'remotion.editor.inspectorSectionExpansionOverrides';

const getInspectorExpansionKey = (nodePathInfo: SequenceNodePathInfo) => {
	return nodePathInfo.auxiliaryKeys[0] === 'effects'
		? timelineNodePathInfoToStableKey(nodePathInfo)
		: JSON.stringify(nodePathInfo);
};

const loadInspectorCollapsedKeys = (): ReadonlySet<string> => {
	if (typeof window === 'undefined') {
		return new Set();
	}

	try {
		const raw = window.sessionStorage.getItem(
			INSPECTOR_COLLAPSED_ROWS_SESSION_STORAGE_KEY,
		);
		if (raw === null) {
			return new Set();
		}

		const parsed: unknown = JSON.parse(raw);
		if (!Array.isArray(parsed)) {
			return new Set();
		}

		return new Set(parsed.filter((key) => typeof key === 'string'));
	} catch {
		return new Set();
	}
};

const persistInspectorCollapsedKeys = (keys: ReadonlySet<string>): void => {
	if (typeof window === 'undefined') {
		return;
	}

	try {
		window.sessionStorage.setItem(
			INSPECTOR_COLLAPSED_ROWS_SESSION_STORAGE_KEY,
			JSON.stringify([...keys]),
		);
	} catch {
		// Ignore quota errors or disabled storage.
	}
};

type InspectorSectionExpansionOverrides = Readonly<Record<string, boolean>>;
type AdditionalInspectorSectionId = 'captions' | 'effects';

const loadInspectorSectionExpansionOverrides =
	(): InspectorSectionExpansionOverrides => {
		if (typeof window === 'undefined') {
			return {};
		}

		try {
			const raw = window.sessionStorage.getItem(
				INSPECTOR_SECTION_EXPANSION_OVERRIDES_SESSION_STORAGE_KEY,
			);
			if (raw === null) {
				return {};
			}

			const parsed: unknown = JSON.parse(raw);
			if (
				parsed === null ||
				typeof parsed !== 'object' ||
				Array.isArray(parsed)
			) {
				return {};
			}

			return Object.fromEntries(
				Object.entries(parsed).filter((entry): entry is [string, boolean] => {
					return typeof entry[1] === 'boolean';
				}),
			);
		} catch {
			return {};
		}
	};

const persistInspectorSectionExpansionOverrides = (
	overrides: InspectorSectionExpansionOverrides,
): void => {
	if (typeof window === 'undefined') {
		return;
	}

	try {
		window.sessionStorage.setItem(
			INSPECTOR_SECTION_EXPANSION_OVERRIDES_SESSION_STORAGE_KEY,
			JSON.stringify(overrides),
		);
	} catch {
		// Ignore quota errors or disabled storage.
	}
};

const getInspectorSectionExpansionKey = ({
	nodePathInfo,
	sectionId,
}: {
	readonly nodePathInfo: SequenceNodePathInfo;
	readonly sectionId: SchemaFieldGroupInfo['id'] | AdditionalInspectorSectionId;
}) => {
	return JSON.stringify([
		nodePathInfo.sequenceSubscriptionKey.absolutePath,
		nodePathInfo.sequenceSubscriptionKey.nodePath,
		nodePathInfo.index,
		sectionId,
	]);
};

type SequenceWithControls = TSequence & {
	readonly controls: NonNullable<TSequence['controls']>;
};

type InspectorControlGroup = SchemaFieldGroupInfo & {
	readonly rows: FlatTreeRow[];
};

const getInspectorControlGroups = (
	rows: readonly FlatTreeRow[],
): InspectorControlGroup[] => {
	return SCHEMA_FIELD_GROUPS.map((group) => ({
		...group,
		rows: rows.filter(({node}) => {
			return node.kind === 'field' && node.field?.group === group.id;
		}),
	})).filter((group) => group.rows.length > 0);
};

export const getInspectorSelectableItems = (
	rows: readonly FlatTreeRow[],
): TimelineSelection[] => {
	return rows.flatMap(({node}): TimelineSelection[] => {
		const selection = getTimelineSelectionFromNodePathInfo(node.nodePathInfo);
		return selection ? [selection] : [];
	});
};

export const hasSequenceControls = (
	sequence: TSequence,
): sequence is SequenceWithControls => {
	return sequence.controls !== null;
};

export const InspectorSequenceSection: React.FC<{
	readonly sequence: SequenceWithControls;
	readonly readOnlyStudio: boolean;
	readonly validatedLocation: CodePosition;
	readonly nodePathInfo: SequenceNodePathInfo;
	readonly keyframeDisplayOffset: number;
	readonly keyframePlaybackRate: number;
	readonly sequenceFrameOffset: number;
	readonly renderTransformControls: () => React.ReactNode;
}> = ({
	sequence,
	readOnlyStudio,
	validatedLocation,
	nodePathInfo,
	keyframeDisplayOffset,
	keyframePlaybackRate,
	sequenceFrameOffset,
	renderTransformControls,
}) => {
	const {getCurrentFrame, getCurrentFps} = useTimelineRefs();

	const projectedSequence = projectEffectSequence(
		sequence,
		nodePathInfo.sequenceSubscriptionKey,
		null,
	);
	const {tree, propStatuses} = useTimelineExpandedTree({
		sequence,
		nodePathInfo,
		includeTextContent: true,
		includeSourceControls: true,
		includeInspectorOnlyFields: true,
	});
	const projectedStatusesContext = useMemo(
		() => ({propStatuses}),
		[propStatuses],
	);
	const {consumeInspectorRevealRequest, inspectorRevealRequest, selectedItems} =
		useTimelineSelection();
	const selectedEffect =
		selectedItems.length === 1 &&
		(selectedItems[0].type === 'sequence-effect' ||
			selectedItems[0].type === 'sequence-effect-prop')
			? selectedItems[0]
			: null;
	const selectedEffectKey =
		selectedEffect === null ? null : getTimelineSelectionKey(selectedEffect);
	const inspectorRevealItem = inspectorRevealRequest?.item;
	const inspectorRevealItemKey =
		inspectorRevealItem?.type === 'sequence-effect' ||
		inspectorRevealItem?.type === 'sequence-effect-prop'
			? getTimelineSelectionKey(inspectorRevealItem)
			: null;
	const inspectorRevealToken =
		inspectorRevealItemKey === selectedEffectKey
			? (inspectorRevealRequest?.token ?? null)
			: null;
	const captionsInspectorRef = useRef<HTMLDivElement>(null);
	const onInitialCaptionScrollRef = useRef<(() => void) | null>(null);
	const handledCaptionSelection = useRef<readonly TimelineSelection[] | null>(
		null,
	);
	const pendingCaptionScroll = useRef<{
		readonly selection: readonly TimelineSelection[];
		readonly index: number;
	} | null>(null);
	const selectedEffectRowRef = useRef<HTMLDivElement>(null);
	const effectsSectionRef = useRef<HTMLElement>(null);
	const firstEffectDropTargetRef = useRef<HTMLDivElement>(null);
	const scrolledInspectorRevealToken = useRef<number | null>(null);
	const [collapsedKeys, setCollapsedKeys] = useState<ReadonlySet<string>>(
		loadInspectorCollapsedKeys,
	);
	const [sectionExpansionOverrides, setSectionExpansionOverrides] = useState(
		loadInspectorSectionExpansionOverrides,
	);
	const [automaticSectionExpansion, setAutomaticSectionExpansion] = useState<
		Readonly<Record<string, boolean>>
	>({});
	const {manuallyEnabledSequenceKeys, setManuallyEnabled} = useContext(
		Transform3DModeStateContext,
	);
	const sequenceKey = getTimelineSequenceSelectionKey(nodePathInfo);
	const initialEffectReveal = useRef({
		sequenceKey,
		effectKey: selectedEffectKey,
	});
	if (initialEffectReveal.current.sequenceKey !== sequenceKey) {
		initialEffectReveal.current = {sequenceKey, effectKey: selectedEffectKey};
	} else if (initialEffectReveal.current.effectKey !== selectedEffectKey) {
		initialEffectReveal.current.effectKey = null;
	}

	const manuallyEnabled3DTransform =
		manuallyEnabledSequenceKeys.has(sequenceKey);
	const {previewServerState} = useContext(StudioServerConnectionCtx);
	const {getDragOverrides} = useContext(
		Internals.VisualModeDragOverridesContext,
	);
	const {setPropStatuses} = useContext(Internals.VisualModeSettersContext);
	const selectEffects = useSelectEffects();
	const selectEffectsShortcut = useKeyboardShortcutLabel('selectEffects');
	const selectAsset = useSelectAsset();
	const selectMediaSrc = useCallback(
		(values: Readonly<Record<string, unknown>>) =>
			getTimelineAssetSrcFromSchema(sequence.controls, values),
		[sequence.controls],
	);
	const mediaSrc = useRuntimeValueSelector({
		controls: sequence.controls,
		selector: selectMediaSrc,
	});
	const getSourceAction = useCallback(
		(src: string): InspectorSourceAction | null => {
			const linkInfo = getTimelineAssetLinkInfo(src);
			if (linkInfo?.kind === 'local') {
				const fileName =
					linkInfo.assetPath.split('/').pop() ?? linkInfo.assetPath;

				return {
					children: fileName,
					disabled: false,
					onClick: () => openTimelineAssetLink(linkInfo, selectAsset),
					renderIcon: (color: string) => (
						<AssetFileIcon
							color={color}
							fileType={getPreviewFileType(linkInfo.assetPath)}
							style={assetSelectorIcon}
						/>
					),
					'aria-label': linkInfo.assetPath,
				};
			}

			if (linkInfo?.kind === 'remote') {
				const parts = splitRemoteSourceForMiddleEllipsis(linkInfo.href);

				return {
					children: (
						<span style={remoteSourcePartsContainer}>
							<span style={remoteSourceLeading}>{parts.leading}</span>
							<span style={remoteSourceTrailing}>{parts.trailing}</span>
						</span>
					),
					disabled: false,
					onClick: () => openTimelineAssetLink(linkInfo, selectAsset),
					'aria-label': linkInfo.href,
				};
			}

			return null;
		},
		[selectAsset],
	);
	const sourceAction = useMemo(() => {
		return mediaSrc ? getSourceAction(mediaSrc) : null;
	}, [getSourceAction, mediaSrc]);
	const assetSelectionContextValue = useMemo(
		() => ({
			getSourceAction,
			sourceAction,
		}),
		[getSourceAction, sourceAction],
	);

	const getIsExpanded = useCallback(
		(candidate: SequenceNodePathInfo) => {
			return !collapsedKeys.has(getInspectorExpansionKey(candidate));
		},
		[collapsedKeys],
	);

	const toggleTrack = useCallback((candidate: SequenceNodePathInfo) => {
		setCollapsedKeys((prev) => {
			const key = getInspectorExpansionKey(candidate);
			const next = new Set(prev);
			if (next.has(key)) {
				next.delete(key);
			} else {
				next.add(key);
			}

			persistInspectorCollapsedKeys(next);
			return next;
		});
	}, []);

	const isAdditionalSectionExpanded = useCallback(
		(sectionId: AdditionalInspectorSectionId): boolean => {
			const expansionKey = getInspectorSectionExpansionKey({
				nodePathInfo,
				sectionId,
			});
			return sectionExpansionOverrides[expansionKey] ?? true;
		},
		[nodePathInfo, sectionExpansionOverrides],
	);
	const setAdditionalSectionExpanded = useCallback(
		(sectionId: AdditionalInspectorSectionId, expanded: boolean) => {
			const expansionKey = getInspectorSectionExpansionKey({
				nodePathInfo,
				sectionId,
			});
			setSectionExpansionOverrides((previous) => {
				if (previous[expansionKey] === expanded) {
					return previous;
				}

				const next = {...previous, [expansionKey]: expanded};
				persistInspectorSectionExpansionOverrides(next);
				return next;
			});
		},
		[nodePathInfo],
	);
	const toggleAdditionalSection = useCallback(
		(sectionId: AdditionalInspectorSectionId) => {
			setAdditionalSectionExpanded(
				sectionId,
				!isAdditionalSectionExpanded(sectionId),
			);
		},
		[isAdditionalSectionExpanded, setAdditionalSectionExpanded],
	);
	const effectsExpanded = isAdditionalSectionExpanded('effects');
	const {controlRows, effectGroups, effectRows, hasEffects} = useMemo(() => {
		const controlNodes: TimelineTreeNode[] = [];
		let root: Extract<TimelineTreeNode, {kind: 'group'}> | null = null;

		for (const node of tree) {
			if (isEffectsRoot(node)) {
				root = node;
			} else {
				controlNodes.push(node);
			}
		}

		const groups =
			root === null || !effectsExpanded
				? []
				: root.children.map((node) =>
						flattenVisibleTreeNodes({nodes: [node], getIsExpanded}),
					);

		return {
			hasEffects: root !== null && root.children.length > 0,
			controlRows: flattenVisibleTreeNodes({
				nodes: controlNodes,
				getIsExpanded,
			}),
			effectGroups: groups,
			effectRows: groups.flat(),
		};
	}, [effectsExpanded, getIsExpanded, tree]);

	useEffect(() => {
		if (
			selectedEffectKey === null ||
			inspectorRevealToken === null ||
			scrolledInspectorRevealToken.current === inspectorRevealToken
		) {
			return;
		}

		const rows = flattenVisibleTreeNodes({
			nodes: tree,
			getIsExpanded: () => true,
		});
		const targetIndex = rows.findIndex(({node}) => {
			const selection = getTimelineSelectionFromNodePathInfo(node.nodePathInfo);
			return (
				selection !== null &&
				getTimelineSelectionKey(selection) === selectedEffectKey
			);
		});
		if (targetIndex === -1) {
			return;
		}

		setAdditionalSectionExpanded('effects', true);
		const parentKeys: string[] = [];
		let {depth} = rows[targetIndex];
		for (let i = targetIndex - 1; i >= 0 && depth > 0; i--) {
			if (rows[i].depth < depth) {
				parentKeys.push(getInspectorExpansionKey(rows[i].node.nodePathInfo));
				depth = rows[i].depth;
			}
		}

		setCollapsedKeys((previous) => {
			if (!parentKeys.some((key) => previous.has(key))) {
				return previous;
			}

			const next = new Set(previous);
			for (const key of parentKeys) {
				next.delete(key);
			}

			persistInspectorCollapsedKeys(next);
			return next;
		});
	}, [
		inspectorRevealToken,
		selectedEffectKey,
		setAdditionalSectionExpanded,
		tree,
	]);

	useLayoutEffect(() => {
		if (inspectorRevealToken === null) {
			return;
		}

		if (
			scrolledInspectorRevealToken.current === inspectorRevealToken ||
			selectedEffectRowRef.current === null
		) {
			return;
		}

		const row = selectedEffectRowRef.current;
		const section = effectsSectionRef.current;
		const scrollContainer = section?.closest<HTMLElement>(
			`.${VERTICAL_SCROLLBAR_CLASSNAME}`,
		);
		if (!section || !scrollContainer) {
			return;
		}

		const rowBounds = row.getBoundingClientRect();
		const viewportTop =
			scrollContainer.getBoundingClientRect().top + scrollContainer.clientTop;
		const viewportBottom = viewportTop + scrollContainer.clientHeight;
		if (
			(initialEffectReveal.current.effectKey !== null &&
				initialEffectReveal.current.effectKey === selectedEffectKey) ||
			rowBounds.top < viewportTop ||
			rowBounds.bottom > viewportBottom
		) {
			const sectionScrollTop = Math.max(
				0,
				Math.min(
					scrollContainer.scrollTop +
						section.getBoundingClientRect().top -
						viewportTop,
					scrollContainer.scrollHeight - scrollContainer.clientHeight,
				),
			);
			const scrollDelta = sectionScrollTop - scrollContainer.scrollTop;
			if (
				rowBounds.top - scrollDelta >= viewportTop &&
				rowBounds.bottom - scrollDelta <= viewportBottom
			) {
				scrollContainer.scrollTop = sectionScrollTop;
			} else {
				scrollContainer.scrollTop +=
					rowBounds.top < viewportTop ||
					rowBounds.bottom - rowBounds.top > scrollContainer.clientHeight
						? rowBounds.top - viewportTop
						: rowBounds.bottom - viewportBottom;
			}
		}

		scrolledInspectorRevealToken.current = inspectorRevealToken;
		initialEffectReveal.current.effectKey = null;
		consumeInspectorRevealRequest(inspectorRevealToken);
	}, [
		consumeInspectorRevealRequest,
		effectRows,
		inspectorRevealToken,
		selectedEffectKey,
	]);

	const effectSelectableItems = useMemo(
		() => getInspectorSelectableItems(effectRows),
		[effectRows],
	);
	const controlGroups = useMemo(
		() => getInspectorControlGroups(controlRows),
		[controlRows],
	);
	const layoutGroup = controlGroups.find((group) => group.id === 'layout');
	const controlGroupsWithoutLayout = controlGroups.filter(
		(group) => group.id !== 'layout',
	);
	const sequencePropStatuses = Internals.getPropStatusesCtx(
		propStatuses,
		nodePathInfo.sequenceSubscriptionKey,
	);
	const selectAutomaticallyEnabled3DTransform = useCallback(
		(values: Readonly<Record<string, unknown>>) =>
			[
				'style.translate',
				'style.scale',
				'style.rotate',
				'style.transformOrigin',
			].some((fieldKey) =>
				propStatusHas3DTransformValue({
					fieldKey,
					propStatus: sequencePropStatuses?.[fieldKey],
					runtimeValue: values[fieldKey],
				}),
			),
		[sequencePropStatuses],
	);
	const automaticallyEnabled3DTransform = useRuntimeValueSelector({
		controls: sequence.controls,
		selector: selectAutomaticallyEnabled3DTransform,
	});
	const show3DTransformControls =
		automaticallyEnabled3DTransform || manuallyEnabled3DTransform;
	const onToggle3DTransform = useCallback(() => {
		setManuallyEnabled(sequenceKey, !manuallyEnabled3DTransform);
	}, [manuallyEnabled3DTransform, sequenceKey, setManuallyEnabled]);
	const {schema} = sequence.controls;
	const getControlGroupActivity = useCallback(
		(group: InspectorControlGroup) => {
			if (!isSmartCollapsibleInspectorGroup(group.id)) {
				return 'active' as const;
			}

			return getInspectorSectionActivity({
				group: group.id,
				propStatuses: sequencePropStatuses,
				schema,
			});
		},
		[schema, sequencePropStatuses],
	);
	useEffect(() => {
		setAutomaticSectionExpansion((previous) => {
			let changed = false;
			const next = {...previous};
			for (const group of controlGroups) {
				if (!isSmartCollapsibleInspectorGroup(group.id)) {
					continue;
				}

				const expansionKey = getInspectorSectionExpansionKey({
					nodePathInfo,
					sectionId: group.id,
				});
				const activity = getControlGroupActivity(group);
				if (activity === 'active' && next[expansionKey] !== true) {
					next[expansionKey] = true;
					changed = true;
				} else if (
					activity === 'inactive' &&
					next[expansionKey] === undefined
				) {
					next[expansionKey] = false;
					changed = true;
				}
			}

			return changed ? next : previous;
		});
	}, [controlGroups, getControlGroupActivity, nodePathInfo]);
	const isControlGroupExpanded = useCallback(
		(group: InspectorControlGroup): boolean => {
			const expansionKey = getInspectorSectionExpansionKey({
				nodePathInfo,
				sectionId: group.id,
			});
			const override = sectionExpansionOverrides[expansionKey];
			if (override !== undefined) {
				return override;
			}

			if (!isSmartCollapsibleInspectorGroup(group.id)) {
				return true;
			}

			const automaticExpansion = automaticSectionExpansion[expansionKey];
			if (automaticExpansion !== undefined) {
				return automaticExpansion;
			}

			return getControlGroupActivity(group) !== 'inactive';
		},
		[
			automaticSectionExpansion,
			getControlGroupActivity,
			nodePathInfo,
			sectionExpansionOverrides,
		],
	);
	useEffect(() => {
		if (
			readOnlyStudio ||
			!isStudioInteractivityEnabled() ||
			inspectorRevealRequest?.item.type !== 'sequence-prop' ||
			inspectorRevealRequest.item.key !== 'children' ||
			selectedItems.length !== 1 ||
			getTimelineSelectionKey(selectedItems[0]) !==
				getTimelineSelectionKey(inspectorRevealRequest.item) ||
			getTimelineSequenceSelectionKey(
				inspectorRevealRequest.item.nodePathInfo,
			) !== sequenceKey
		) {
			return;
		}

		const group = controlGroups.find((candidate) =>
			candidate.rows.some(
				({node}) => node.kind === 'field' && node.field?.key === 'children',
			),
		);
		if (!group) {
			return;
		}

		if (!isControlGroupExpanded(group)) {
			const expansionKey = getInspectorSectionExpansionKey({
				nodePathInfo,
				sectionId: group.id,
			});
			setSectionExpansionOverrides((previous) => {
				const next = {...previous, [expansionKey]: true};
				persistInspectorSectionExpansionOverrides(next);
				return next;
			});
			return;
		}

		// Ref registration happens during commit, including when expanding Text
		// mounted the textarea. Consume the request so later remounts do not focus it.
		if (
			requestFocusInspectorField({
				fieldKey: 'children',
				nodePath: nodePathInfo.sequenceSubscriptionKey,
			})
		) {
			consumeInspectorRevealRequest(inspectorRevealRequest.token);
		}
	}, [
		consumeInspectorRevealRequest,
		controlGroups,
		inspectorRevealRequest,
		isControlGroupExpanded,
		nodePathInfo,
		readOnlyStudio,
		selectedItems,
		sequenceKey,
	]);
	const toggleControlGroup = useCallback(
		(group: InspectorControlGroup) => {
			const expansionKey = getInspectorSectionExpansionKey({
				nodePathInfo,
				sectionId: group.id,
			});
			const nextExpanded = !isControlGroupExpanded(group);
			setSectionExpansionOverrides((previous) => {
				const next = {...previous, [expansionKey]: nextExpanded};
				persistInspectorSectionExpansionOverrides(next);
				return next;
			});
		},
		[isControlGroupExpanded, nodePathInfo],
	);
	const captionsExpanded = isAdditionalSectionExpanded('captions');
	const visibleControlRows = controlGroups.flatMap((group) => {
		return isControlGroupExpanded(group) ? group.rows : [];
	});
	const controlSelectableItems = useMemo(
		() =>
			getInspectorSelectableItems(
				visibleControlRows.filter(
					({node}) => node.kind !== 'field' || node.field?.key !== 'src',
				),
			),
		[visibleControlRows],
	);

	const borderRadiusGroup = controlGroups.find(
		(group) => group.id === 'border-radius',
	);
	const borderRadiusUsesShorthand = borderRadiusGroup?.rows.some(
		({node}) =>
			node.kind === 'field' && node.field?.key === BORDER_RADIUS_SHORTHAND_KEY,
	);
	const borderRadiusConversion = getBorderRadiusConversion(
		sequencePropStatuses,
		getDragOverrides(nodePathInfo.sequenceSubscriptionKey),
	);
	const hasCaptionsSchema = schema.captions?.type === 'remotion-captions';
	const captionStatus = sequencePropStatuses?.captions;
	const runtimeCaptions = useRuntimeValue(
		hasCaptionsSchema && captionStatus?.status !== 'static'
			? sequence.controls
			: null,
		'captions',
	);
	const captionValue =
		captionStatus?.status === 'static'
			? captionStatus.codeValue
			: runtimeCaptions;
	const inlineCaptions = useMemo(
		() =>
			hasCaptionsSchema
				? Array.isArray(captionValue)
					? (captionValue as Caption[])
					: []
				: null,
		[hasCaptionsSchema, captionValue],
	);
	const {
		getCurrentFrame: getCommittedSequenceFrame,
		frozenFrame: sequenceFrozenFrame,
		from: sequenceFrom,
		sequencePlaybackRate,
	} = sequence;
	const getSequenceFrame = useCallback(
		() =>
			getCommittedSequenceFrame?.() ??
			sequenceFrozenFrame ??
			(getCurrentFrame() - sequenceFrom) * sequencePlaybackRate +
				sequenceFrameOffset,
		[
			getCommittedSequenceFrame,
			sequenceFrozenFrame,
			sequenceFrom,
			sequencePlaybackRate,
			sequenceFrameOffset,
			getCurrentFrame,
		],
	);
	useEffect(() => {
		if (handledCaptionSelection.current === selectedItems) {
			return;
		}

		pendingCaptionScroll.current = null;
		if (
			selectedItems.length !== 1 ||
			selectedItems[0].type !== 'sequence' ||
			getTimelineSequenceSelectionKey(selectedItems[0].nodePathInfo) !==
				sequenceKey ||
			inlineCaptions === null
		) {
			handledCaptionSelection.current = selectedItems;
			return;
		}

		if (inlineCaptions.length === 0) {
			return;
		}

		handledCaptionSelection.current = selectedItems;
		const timeMs = (getSequenceFrame() / getCurrentFps()) * 1000;
		const index = inlineCaptions.findIndex(
			(caption) => caption.startMs <= timeMs && caption.endMs > timeMs,
		);
		if (index === -1) {
			return;
		}

		pendingCaptionScroll.current = {selection: selectedItems, index};
		setAdditionalSectionExpanded('captions', true);
	}, [
		getSequenceFrame,
		inlineCaptions,
		selectedItems,
		sequenceKey,
		setAdditionalSectionExpanded,
		getCurrentFps,
	]);

	const revealPendingCaption = useCallback(() => {
		const pending = pendingCaptionScroll.current;
		if (
			!captionsExpanded ||
			pending === null ||
			pending.selection !== selectedItems
		) {
			return;
		}

		const input = captionsInspectorRef.current?.querySelector<HTMLInputElement>(
			`[data-caption-index="${pending.index}"]`,
		);
		if (!input) {
			return;
		}

		input.scrollIntoView({block: 'center'});
		onInitialCaptionScrollRef.current?.();
		pendingCaptionScroll.current = null;
	}, [captionsExpanded, selectedItems]);

	useEffect(() => {
		revealPendingCaption();
	}, [inlineCaptions, revealPendingCaption]);

	const canApplyEffects = getEffectAddition({
		sequence,
		nodePathInfo,
		effectsSource: null,
	}).canAdd;
	const showEffectsSection = canApplyEffects || hasEffects;
	const effectAddition = getEffectAddition({
		sequence,
		nodePathInfo,
		effectsSource: getEffectsSource(
			propStatuses,
			nodePathInfo.sequenceSubscriptionKey,
		),
	});
	const addEffectLabel = effectAddition.canAdd
		? 'Add effect'
		: effectAddition.reason === 'effects-not-inline'
			? 'Effects can only be added to an inline array in the code'
			: effectAddition.reason === 'overridden-by-spread'
				? 'Effects cannot be added because a spread after them may override them'
				: 'Add effect';
	const canAddEffect =
		effectAddition.canAdd &&
		previewServerState.type === 'connected' &&
		isStudioInteractivityEnabled() &&
		Boolean(validatedLocation.source);

	const onAddEffect = useCallback(() => {
		if (!canAddEffect) {
			return;
		}

		selectEffects(nodePathInfo);
	}, [canAddEffect, nodePathInfo, selectEffects]);

	const onConvertBorderRadius = useCallback(() => {
		if (
			borderRadiusConversion === null ||
			previewServerState.type !== 'connected'
		) {
			return;
		}

		const common = {
			fileName: validatedLocation.source,
			nodePath: nodePathInfo.sequenceSubscriptionKey,
			defaultValue: null,
			schema,
		};
		const changes = getBorderRadiusConversionChanges(
			borderRadiusConversion,
		).map((change) => ({...common, ...change}));

		saveSequenceProps({
			changes,
			effectChanges: null,
			addedKeyframes: null,
			movedKeyframes: null,
			setPropStatuses,
			clientId: previewServerState.clientId,
			actionLabel: 'Change border radius representation',
		});
	}, [
		borderRadiusConversion,
		nodePathInfo.sequenceSubscriptionKey,
		previewServerState,
		schema,
		setPropStatuses,
		validatedLocation.source,
	]);

	const borderRadiusActionLabel =
		borderRadiusConversion === null
			? borderRadiusUsesShorthand
				? 'A static border radius is required to use individual corners'
				: 'All four corners must have the same static value'
			: borderRadiusUsesShorthand
				? 'Use individual corner radii'
				: 'Use one border radius value';
	const borderRadiusAction = borderRadiusGroup ? (
		<ActionTooltip
			label={borderRadiusActionLabel}
			shortcut={null}
			delay={800}
			dismissOnClick
		>
			<InlineAction
				variant={null}
				disabled={
					borderRadiusConversion === null ||
					previewServerState.type !== 'connected'
				}
				onClick={onConvertBorderRadius}
				aria-label={borderRadiusActionLabel}
				style={sectionHeaderActionStyle}
				renderAction={(color) => (
					<BorderRadiusIcon
						color={color}
						individual={borderRadiusUsesShorthand ?? false}
						style={sectionHeaderActionIcon}
					/>
				)}
			/>
		</ActionTooltip>
	) : null;

	const transform3DActionLabel = automaticallyEnabled3DTransform
		? '3D controls are required by the current transform values'
		: show3DTransformControls
			? 'Hide 3D controls'
			: 'Show 3D controls';
	const transform3DAction = (
		<ActionTooltip
			label={transform3DActionLabel}
			shortcut={null}
			delay={800}
			dismissOnClick
		>
			<InlineAction
				variant={null}
				disabled={automaticallyEnabled3DTransform}
				onClick={onToggle3DTransform}
				aria-label={transform3DActionLabel}
				hoveredColor={show3DTransformControls ? BLUE : undefined}
				unhoveredColor={show3DTransformControls ? BLUE : LIGHT_TEXT}
				renderAction={(color) => (
					<CubeIcon color={color} style={transform3DToggleIcon} />
				)}
			/>
		</ActionTooltip>
	);

	const effectsHeader = (
		<CollapsibleInspectorSectionHeader
			action={
				<ActionTooltip
					label={addEffectLabel}
					shortcut={effectAddition.canAdd ? selectEffectsShortcut : null}
					delay={800}
					dismissOnClick
				>
					<InlineAction
						variant={null}
						disabled={!canAddEffect}
						onClick={onAddEffect}
						aria-label="Add effect"
						style={sectionHeaderActionStyle}
						renderAction={(color) => (
							<svg viewBox="0 0 12 12" style={sectionHeaderActionIcon}>
								<path
									d="M6 1.25v9.5M1.25 6h9.5"
									fill="none"
									stroke={color}
									strokeWidth="1"
									strokeLinecap="round"
								/>
							</svg>
						)}
					/>
				</ActionTooltip>
			}
			expanded={effectsExpanded}
			label="Effects"
			onToggle={hasEffects ? () => toggleAdditionalSection('effects') : null}
		/>
	);

	const renderRow = ({node, depth}: FlatTreeRow, children: React.ReactNode) => {
		return (
			<TimelineRowLayoutContext.Provider
				key={timelineNodePathInfoToStableKey(node.nodePathInfo)}
				value={
					sequence.marker
						? MARKER_INSPECTOR_ROW_LAYOUT
						: INSPECTOR_TIMELINE_ROW_LAYOUT
				}
			>
				<TimelineExpandedRow
					node={node}
					depth={depth}
					nestedDepth={0}
					rowDepthBase={0}
					getIsExpanded={getIsExpanded}
					toggleTrack={toggleTrack}
					validatedLocation={validatedLocation}
					nodePath={nodePathInfo.sequenceSubscriptionKey}
					schema={schema}
					keyframeDisplayOffset={keyframeDisplayOffset}
					keyframePlaybackRate={keyframePlaybackRate}
					keyframeControlsMode="inspector"
					beforeDropTargetRef={
						node.kind === 'group' && node.effectInfo?.effectIndex === 0
							? firstEffectDropTargetRef
							: null
					}
				>
					{children}
				</TimelineExpandedRow>
			</TimelineRowLayoutContext.Provider>
		);
	};

	const renderEffectProperty = (row: FlatTreeRow) => {
		const selection = getTimelineSelectionFromNodePathInfo(
			row.node.nodePathInfo,
		);
		const selected =
			selection !== null &&
			getTimelineSelectionKey(selection) === selectedEffectKey;
		return (
			<div
				key={getInspectorExpansionKey(row.node.nodePathInfo)}
				ref={selected ? selectedEffectRowRef : null}
			>
				{row.node.kind === 'field' &&
				row.node.field?.kind === 'effect-field' &&
				row.node.field.key === 'points' &&
				projectedSequence.effects[row.node.field.effectIndex]?.type ===
					'remotion/curves' ? (
					<CurvesEditor
						multipleInstances={
							nodePathInfo.numberOfSequencesWithThisNodePath > 1
						}
						nodePath={nodePathInfo.sequenceSubscriptionKey}
						effectIndex={row.node.field.effectIndex}
						schema={row.node.field.effectSchema}
						validatedLocation={validatedLocation}
						runtimeValueStore={
							projectedSequence.effectRuntimeValues?.[
								row.node.field.effectIndex
							] ?? null
						}
					/>
				) : (
					renderRow(row, null)
				)}
				{row.node.kind === 'field' &&
				row.node.field?.kind === 'effect-field' &&
				row.node.field.key === 'channel' &&
				projectedSequence.effects[row.node.field.effectIndex]?.type ===
					'remotion/levels' ? (
					<LevelsEditor
						multipleInstances={
							nodePathInfo.numberOfSequencesWithThisNodePath > 1
						}
						nodePath={nodePathInfo.sequenceSubscriptionKey}
						effectIndex={row.node.field.effectIndex}
						schema={row.node.field.effectSchema}
						validatedLocation={validatedLocation}
						runtimeValueStore={
							projectedSequence.effectRuntimeValues?.[
								row.node.field.effectIndex
							] ?? null
						}
						keyframeDisplayOffset={keyframeDisplayOffset}
						keyframePlaybackRate={keyframePlaybackRate}
						keyframeTiming={row.node.keyframeTiming}
					/>
				) : null}
			</div>
		);
	};

	const renderControlGroupHeader = (group: InspectorControlGroup) => {
		const expanded = isControlGroupExpanded(group);
		return (
			<CollapsibleInspectorSectionHeader
				action={
					expanded && group.id === 'border-radius' ? borderRadiusAction : null
				}
				expanded={expanded}
				label={group.label}
				onToggle={() => toggleControlGroup(group)}
			/>
		);
	};

	const captionsInspector = inlineCaptions ? (
		<div key={sequenceKey} ref={captionsInspectorRef}>
			<InlineCaptionInspector
				captions={inlineCaptions}
				controls={sequence.controls}
				expanded={captionsExpanded}
				getSequenceFrame={getSequenceFrame}
				nodePath={nodePathInfo.sequenceSubscriptionKey}
				onCaptionsRendered={revealPendingCaption}
				onInitialCaptionScrollRef={onInitialCaptionScrollRef}
				onToggle={() => toggleAdditionalSection('captions')}
				readOnlyStudio={readOnlyStudio}
				validatedLocation={validatedLocation}
			/>
		</div>
	) : null;

	if (
		controlRows.length === 0 &&
		!showEffectsSection &&
		inlineCaptions === null
	) {
		return null;
	}

	return (
		<Internals.VisualModePropStatusesContext.Provider
			value={projectedStatusesContext}
		>
			<AssetSelectionContext.Provider value={assetSelectionContextValue}>
				<div style={container}>
					{controlRows.length > 0 ? (
						<TimelineSelectionOrderProvider items={controlSelectableItems}>
							{controlGroupsWithoutLayout.map((group) => (
								<React.Fragment key={group.id}>
									{group.id === 'transforms' ? captionsInspector : null}
									<InspectorSection
										headerRef={null}
										expanded={isControlGroupExpanded(group)}
										header={renderControlGroupHeader(group)}
									>
										{isControlGroupExpanded(group) ? (
											group.id === 'transforms' ? (
												<Transform3DModeContext.Provider
													value={show3DTransformControls}
												>
													<div style={transformControlsRow}>
														{renderTransformControls()}
														{transform3DAction}
													</div>
													{group.rows.map((row) => renderRow(row, null))}
												</Transform3DModeContext.Provider>
											) : (
												group.rows.map((row) => renderRow(row, null))
											)
										) : null}
									</InspectorSection>
								</React.Fragment>
							))}
						</TimelineSelectionOrderProvider>
					) : null}
					{controlGroupsWithoutLayout.every(
						(group) => group.id !== 'transforms',
					)
						? captionsInspector
						: null}
					{showEffectsSection ? (
						<section ref={effectsSectionRef} aria-label="Effects">
							<InspectorSection
								headerRef={firstEffectDropTargetRef}
								expanded={effectsExpanded}
								header={effectsHeader}
							>
								{effectRows.length > 0 ? (
									<TimelineSelectionOrderProvider items={effectSelectableItems}>
										<EffectReorderTargetsProvider>
											{effectGroups.map(([effectRow, ...propertyRows]) => (
												<div
													key={getInspectorExpansionKey(
														effectRow.node.nodePathInfo,
													)}
													ref={
														selectedEffect?.type === 'sequence-effect' &&
														effectRow.node.kind === 'group' &&
														effectRow.node.effectInfo?.effectIndex ===
															selectedEffect.i
															? selectedEffectRowRef
															: null
													}
												>
													{renderRow(
														effectRow,
														propertyRows.map(renderEffectProperty),
													)}
												</div>
											))}
										</EffectReorderTargetsProvider>
									</TimelineSelectionOrderProvider>
								) : null}
							</InspectorSection>
						</section>
					) : null}
					{layoutGroup ? (
						<TimelineSelectionOrderProvider items={controlSelectableItems}>
							<InspectorSection
								headerRef={null}
								expanded={isControlGroupExpanded(layoutGroup)}
								header={renderControlGroupHeader(layoutGroup)}
							>
								{isControlGroupExpanded(layoutGroup)
									? layoutGroup.rows.map((row) => renderRow(row, null))
									: null}
							</InspectorSection>
						</TimelineSelectionOrderProvider>
					) : null}
				</div>
			</AssetSelectionContext.Provider>
		</Internals.VisualModePropStatusesContext.Provider>
	);
};
