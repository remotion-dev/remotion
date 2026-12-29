import React, {
	useContext,
	useEffect,
	useImperativeHandle,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from 'react';
import type {_InternalTypes} from 'remotion';
import {StudioServerConnectionCtx} from '../../helpers/client-id';
import {CloudDownloadIcon} from '../../icons/cloud-download';
import {FontFileIcon} from '../../icons/font';
import {PicIcon} from '../../icons/frame';
import {MarkerIcon} from '../../icons/marker';
import {SolidIcon} from '../../icons/solid';
import {SparklesIcon} from '../../icons/sparkles';
import {FilmIcon} from '../../icons/video';
import {ActivePanelContext} from '../../state/editor-panels';
import {SetSelectedModalContext} from '../../state/modals';
import {fixLinkClassName} from '../fix-link-style';
import {useZodIfPossible, useZodTypesIfPossible} from '../get-zod-if-possible';
import {WarningTriangle} from '../NewComposition/ValidationMessage';
import {ObserveDefaultPropsContext} from '../ObserveDefaultPropsContext';
import {
	DataEditor,
	type DataEditorMode,
	useDataEditorWarnings,
	useDataEditorWarningVisibility,
} from '../RenderModal/DataEditor';
import {resolveCompositionSchema} from '../RenderModal/SchemaEditor/infer-zod-schema-from-value';
import {expandDefaultPropsEditorRef} from '../RenderModal/SchemaEditor/scroll-to-default-props-path';
import type {AnyZodSchema} from '../RenderModal/SchemaEditor/zod-schema-type';
import {getZodSchemaType} from '../RenderModal/SchemaEditor/zod-schema-type';
import type {UpdaterFunction} from '../RenderModal/SchemaEditor/ZodSwitch';
import {WarningIndicatorButton} from '../RenderModal/WarningIndicatorButton';
import type {SegmentedControlItem} from '../SegmentedControl';
import {SegmentedControl} from '../SegmentedControl';
import {useTimelineRefs} from '../Timeline/timeline-refs';
import {useAddMarker} from '../Timeline/use-add-marker';
import {getCachedResolvedStack} from '../Timeline/use-resolved-stack';
import {useDownloadProject} from '../use-download-project';
import {CollapsibleInspectorSection} from './CollapsibleInspectorSection';
import {CollapsibleInspectorSectionHeader} from './CollapsibleInspectorSectionHeader';
import {
	InspectorDefaultPropsWarnings,
	InspectorQuickAction,
	InspectorQuickActionsSection,
	InspectorSectionBody,
	InspectorSectionHeader,
	inspectorActionIconStyle,
	largeInspectorActionIconContainerStyle,
	largeInspectorActionIconStyle,
} from './common';
import {CompositionInspectorHeader} from './CompositionInspectorHeader';
import {CompositionMetadata} from './CompositionMetadata';
import {ElementLibraryButton} from './ElementLibraryButton';
import {
	compositionDefaultPropsSection,
	computedDefaultPropsFix,
	computedDefaultPropsIcon,
	computedDefaultPropsLabel,
	computedDefaultPropsRow,
	inspectorOverviewSection,
	sectionHeaderRow,
} from './styles';
import {useCompositionActions} from './use-composition-actions';
import {useInspectorSectionExpanded} from './use-inspector-section-expanded';

const CompositionActions: React.FC = () => {
	const {getCurrentFrame} = useTimelineRefs();

	const {
		canInsertAsset,
		canInsertComposition,
		canInsertSolid,
		canInsertText,
		canShowInsertAsset,
		canShowInsertComposition,
		canShowInsertSolid,
		canShowInsertText,
		insertAsset,
		insertComposition,
		insertSolid,
		insertText,
		generateWithAgent,
		canShowGenerateWithAgent,
	} = useCompositionActions();
	const downloadProject = useDownloadProject();
	const {canShowAddMarker, canAddMarker, addMarker} = useAddMarker();

	if (
		!canShowInsertAsset &&
		!canShowInsertComposition &&
		!canShowInsertSolid &&
		!canShowInsertText &&
		!canShowAddMarker &&
		!canShowGenerateWithAgent &&
		downloadProject === null
	) {
		return null;
	}

	return (
		<CollapsibleInspectorSection
			bodyPaddingBottom={8}
			collapsible
			label="Actions"
			sectionId="composition-actions"
		>
			<InspectorQuickActionsSection>
				{canShowInsertSolid ? (
					<InspectorQuickAction
						disabled={!canInsertSolid}
						onClick={insertSolid}
						renderIcon={(color) => (
							<SolidIcon color={color} style={inspectorActionIconStyle} />
						)}
					>
						Add Solid
					</InspectorQuickAction>
				) : null}
				{canShowInsertText ? (
					<InspectorQuickAction
						disabled={!canInsertText}
						onClick={insertText}
						renderIcon={(color) => (
							<FontFileIcon color={color} style={inspectorActionIconStyle} />
						)}
					>
						Add text
					</InspectorQuickAction>
				) : null}
				{canShowInsertAsset ? (
					<InspectorQuickAction
						disabled={!canInsertAsset}
						onClick={insertAsset}
						renderIcon={(color) => (
							<PicIcon color={color} style={inspectorActionIconStyle} />
						)}
					>
						Add asset...
					</InspectorQuickAction>
				) : null}
				{canShowInsertComposition ? (
					<InspectorQuickAction
						disabled={!canInsertComposition}
						onClick={insertComposition}
						renderIcon={(color) => (
							<FilmIcon color={color} style={inspectorActionIconStyle} />
						)}
					>
						Add composition...
					</InspectorQuickAction>
				) : null}
				{canShowAddMarker ? (
					<InspectorQuickAction
						disabled={!canAddMarker}
						onClick={() =>
							addMarker({
								rulerPreviewId: null,
								from: getCurrentFrame(),
								durationInFrames: 1,
								name: null,
								children: null,
								color: null,
							})
						}
						renderIcon={(color) => (
							<MarkerIcon color={color} style={inspectorActionIconStyle} />
						)}
					>
						Add marker
					</InspectorQuickAction>
				) : null}
				{canShowGenerateWithAgent ? (
					<InspectorQuickAction
						disabled={false}
						iconContainerStyle={largeInspectorActionIconContainerStyle}
						onClick={generateWithAgent}
						renderIcon={(color) => (
							<SparklesIcon
								color={color}
								style={largeInspectorActionIconStyle}
							/>
						)}
					>
						Generate with agent...
					</InspectorQuickAction>
				) : null}
				{canShowInsertAsset ? <ElementLibraryButton /> : null}
				{downloadProject ? (
					<InspectorQuickAction
						disabled={false}
						onClick={downloadProject}
						renderIcon={(color) => (
							<CloudDownloadIcon
								color={color}
								style={inspectorActionIconStyle}
							/>
						)}
					>
						Download project
					</InspectorQuickAction>
				) : null}
			</InspectorQuickActionsSection>
		</CollapsibleInspectorSection>
	);
};

export const CompositionDefaultPropsSection: React.FC<{
	readonly composition: _InternalTypes['AnyComposition'];
	readonly currentDefaultProps: Record<string, unknown>;
	readonly readOnlyStudio: boolean;
	readonly setDefaultProps: UpdaterFunction<Record<string, unknown>>;
}> = ({composition, currentDefaultProps, readOnlyStudio, setDefaultProps}) => {
	const z = useZodIfPossible();
	const zodTypes = useZodTypesIfPossible();
	const cannotSaveReason = useContext(ObserveDefaultPropsContext);
	const {setSelectedModal} = useContext(SetSelectedModalContext);
	const [defaultPropsMode, setDefaultPropsMode] =
		useState<DataEditorMode>('schema');
	const [expanded, setExpanded] = useInspectorSectionExpanded(
		'composition-default-props',
	);
	const pendingScroll = useRef<(() => void) | null>(null);
	const activePanel = useContext(ActivePanelContext);
	useImperativeHandle(
		activePanel ? expandDefaultPropsEditorRef : null,
		() => (onExpanded) => {
			if (expanded) {
				onExpanded();
				return;
			}

			pendingScroll.current = onExpanded;
			setExpanded(true);
		},
		[expanded, setExpanded],
	);
	useLayoutEffect(() => {
		if (expanded && pendingScroll.current !== null) {
			const scroll = pendingScroll.current;
			pendingScroll.current = null;
			scroll();
		}
	}, [expanded]);
	const compositionId = composition.id;

	useEffect(() => {
		setDefaultPropsMode('schema');
	}, [compositionId]);

	const defaultPropsModeItems = useMemo((): SegmentedControlItem[] => {
		return [
			{
				key: 'schema',
				label: 'Schema',
				onClick: () => {
					setDefaultPropsMode('schema');
				},
				selected: defaultPropsMode === 'schema',
			},
			{
				key: 'json',
				label: 'JSON',
				onClick: () => {
					setDefaultPropsMode('json');
				},
				selected: defaultPropsMode === 'json',
			},
		];
	}, [defaultPropsMode]);

	const schema = useMemo(() => {
		return resolveCompositionSchema({
			explicitSchema: composition.schema,
			defaultProps: composition.defaultProps ?? {},
			z,
			zodTypes,
		});
	}, [composition.defaultProps, composition.schema, z, zodTypes]);
	const canShowDefaultPropsSection = useMemo(() => {
		if (schema === 'no-schema' || schema === 'no-zod') {
			return false;
		}

		return getZodSchemaType(schema as AnyZodSchema) !== 'any';
	}, [schema]);
	const {setShowWarning, showWarning} = useDataEditorWarningVisibility();
	const {warnings: defaultPropsWarnings} = useDataEditorWarnings({
		defaultProps: currentDefaultProps,
		mode: defaultPropsMode,
		propsEditType: 'default-props',
	});

	if (!canShowDefaultPropsSection) {
		return null;
	}

	const hasComputedDefaultProps = !readOnlyStudio && cannotSaveReason !== null;

	return (
		<div style={compositionDefaultPropsSection}>
			<InspectorSectionHeader>
				<CollapsibleInspectorSectionHeader
					action={
						expanded ? (
							<div style={sectionHeaderRow}>
								<SegmentedControl
									items={defaultPropsModeItems}
									needsWrapping={false}
									size="compact"
								/>
								{defaultPropsWarnings.length > 0 ? (
									<WarningIndicatorButton
										setShowWarning={setShowWarning}
										showWarning={showWarning}
										warningCount={defaultPropsWarnings.length}
										size="compact"
									/>
								) : null}
							</div>
						) : null
					}
					expanded={expanded}
					label={readOnlyStudio ? 'Props' : 'Default Props'}
					onToggle={() => setExpanded(!expanded)}
				/>
			</InspectorSectionHeader>
			<InspectorSectionBody expanded={expanded} keepMounted paddingBottom={8}>
				{hasComputedDefaultProps ? (
					<div style={computedDefaultPropsRow}>
						<WarningTriangle aria-hidden style={computedDefaultPropsIcon} />
						<span style={computedDefaultPropsLabel}>
							Editing here is disabled
						</span>
						<button
							type="button"
							aria-haspopup="dialog"
							onClick={() => {
								const location = getCachedResolvedStack(composition.stack);
								setSelectedModal({
									type: 'fix-computed-default-props',
									compositionId,
									reason: cannotSaveReason,
									location:
										location?.source && location.line !== null
											? {
													source: location.source,
													line: location.line,
													column: location.column ?? 0,
												}
											: null,
								});
							}}
							className={fixLinkClassName}
							style={computedDefaultPropsFix}
						>
							Fix
						</button>
					</div>
				) : null}
				{defaultPropsWarnings.length > 0 && showWarning ? (
					<InspectorDefaultPropsWarnings warnings={defaultPropsWarnings} />
				) : null}
				<DataEditor
					key={composition.id}
					unresolvedComposition={composition}
					defaultProps={currentDefaultProps}
					setDefaultProps={hasComputedDefaultProps ? null : setDefaultProps}
					propsEditType="default-props"
					schemaErrorMode="compact"
					layout="inspector"
					mode={defaultPropsMode}
					onModeChange={setDefaultPropsMode}
					hideModeControls={canShowDefaultPropsSection}
					warnings={defaultPropsWarnings}
					showWarning={false}
					setShowWarning={setShowWarning}
					hideWarningButton
				/>
			</InspectorSectionBody>
		</div>
	);
};

export const CompositionInspector: React.FC<{
	readonly composition: _InternalTypes['AnyComposition'];
	readonly currentDefaultProps: Record<string, unknown>;
	readonly readOnlyStudio: boolean;
	readonly setDefaultProps: UpdaterFunction<Record<string, unknown>>;
}> = ({composition, currentDefaultProps, readOnlyStudio, setDefaultProps}) => {
	const {previewServerState} = useContext(StudioServerConnectionCtx);

	return (
		<>
			<div style={inspectorOverviewSection}>
				<CompositionInspectorHeader />
				<CollapsibleInspectorSection
					bodyPaddingBottom={8}
					collapsible
					label="Config"
					sectionId="composition-metadata"
				>
					<CompositionMetadata
						compositionId={composition.id}
						disabled={readOnlyStudio || previewServerState.type !== 'connected'}
						stack={composition.stack}
					/>
				</CollapsibleInspectorSection>
			</div>
			<CompositionDefaultPropsSection
				composition={composition}
				currentDefaultProps={currentDefaultProps}
				readOnlyStudio={readOnlyStudio}
				setDefaultProps={setDefaultProps}
			/>
			<CompositionActions />
		</>
	);
};
