import {formatBytes, getConvertOutputPath} from '@remotion/studio-shared';
import React, {useContext} from 'react';
import {Internals} from 'remotion';
import {getBrowserStudioOperations} from '../../helpers/browser-studio-operations';
import {StudioServerConnectionCtx} from '../../helpers/client-id';
import {remotion_outputsBase} from '../../helpers/get-asset-metadata';
import {getFileManagerName} from '../../helpers/get-file-manager-name';
import {getPreviewFileType} from '../../helpers/get-preview-file-type';
import {noop} from '../../helpers/noop';
import type {RenderOutputPlaybackContent} from '../../helpers/render-output-playback';
import {useMediaMetadata} from '../../helpers/use-media-metadata';
import {ExpandedFolderIcon} from '../../icons/folder';
import {RenderOutputMetadataContext} from '../../state/render-output-metadata';
import {fixLinkClassName, fixLinkStyle} from '../fix-link-style';
import {useSelectComposition} from '../InitialCompositionLoader';
import {InlineEditableTitle} from '../InlineEditableTitle';
import {InspectorInfoHeader} from '../InspectorInfoHeader';
import {
	InspectorHeaderAction,
	InspectorLocationCopy,
	inspectorHeaderIconStyle,
} from '../InspectorLocationCopy';
import {COMPACT_CONTROL_ROW_HEIGHT} from '../layout';
import {RenderQueueContext} from '../RenderQueue/context';
import {getRenderJobForOutput} from '../RenderQueue/get-render-job-for-output';
import {renderDownloadIcon} from '../RenderQueue/RenderQueueIcons';
import {openRenderOutputInFileExplorer} from '../RenderQueue/RenderQueueOpenInFolder';
import {CollapsibleInspectorSection} from './CollapsibleInspectorSection';
import {InspectorQuickActionsSection} from './common';
import {ConvertQuickAction} from './ConvertQuickAction';
import {
	FileMetadataSection,
	getFileMediaSections,
	type FileMetadataDetail,
} from './FileMetadataSection';
import {inspectorOverviewSection} from './styles';

const compositionLink: React.CSSProperties = {
	...fixLinkStyle,
	fontSize: 13,
	fontWeight: 'normal',
	lineHeight: '20px',
	maxWidth: '100%',
	overflow: 'hidden',
	textDecoration: 'underline',
	textOverflow: 'ellipsis',
	verticalAlign: 'top',
	whiteSpace: 'nowrap',
};

export const RenderOutputInspector: React.FC<{
	readonly canvasContent: RenderOutputPlaybackContent;
	readonly readOnlyStudio: boolean;
}> = ({canvasContent, readOnlyStudio}) => {
	const {jobs} = useContext(RenderQueueContext);
	const {compositions} = useContext(Internals.CompositionManager);
	const {previewServerState} = useContext(StudioServerConnectionCtx);
	const selectComposition = useSelectComposition();
	const preview = useContext(RenderOutputMetadataContext);
	const output = preview?.content === canvasContent ? preview : null;
	const path =
		canvasContent.type === 'output'
			? canvasContent.path
			: canvasContent.displayName;
	const fileName = path.split(/[/\\]/).at(-1) ?? path;
	const fileType = getPreviewFileType(fileName);
	const blobMetadata = useMediaMetadata(
		fileType === 'video' || fileType === 'audio'
			? (output?.blobUrl ?? null)
			: null,
	);
	const media = output?.metadata.mediaMetadata ?? blobMetadata;
	const mediaSections = media
		? getFileMediaSections({mediaMetadata: media, showUnknownCodecs: false})
		: null;
	const fileDetails: FileMetadataDetail[] = [];
	const dimensions =
		canvasContent.type === 'output-blob'
			? canvasContent
			: output?.metadata.dimensions;
	const showDimensions =
		fileType === 'image' ||
		(canvasContent.type === 'output-blob' &&
			fileType === 'video' &&
			(!media?.width || !media.height));
	if (showDimensions && dimensions && dimensions !== 'none') {
		fileDetails.push({
			label: 'Dimensions',
			value: `${dimensions.width} × ${dimensions.height}`,
		});
	}

	const format =
		media?.format ?? fileName.match(/\.([^.]+)$/)?.[1].toUpperCase();
	if (format) {
		fileDetails.push({label: 'Format', value: format});
	}

	const size =
		canvasContent.type === 'output-blob'
			? canvasContent.sizeInBytes
			: output?.metadata.size;
	if (size !== undefined) {
		fileDetails.push({label: 'Size', value: formatBytes(size)});
	}

	const job = getRenderJobForOutput({jobs, canvasContent});
	const renderDetails: FileMetadataDetail[] = [];
	let action: React.ReactNode = null;
	if (job) {
		const composition = compositions.find((c) => c.id === job.compositionId);
		const frame = 'frame' in job ? job.frame : null;
		renderDetails.push({
			label: 'Composition',
			value: composition ? (
				<button
					type="button"
					className={fixLinkClassName}
					style={compositionLink}
					onClick={() => selectComposition(composition, true, frame)}
					title={`Open ${composition.id}`}
				>
					{composition.id}
				</button>
			) : (
				job.compositionId
			),
		});
		if (frame !== null) {
			renderDetails.push({label: 'Frame', value: frame});
		}

		if ('localOutput' in job && job.localOutput) {
			action = (
				<InspectorHeaderAction
					label="Download"
					disabled={false}
					onClick={job.localOutput.download}
					renderIcon={renderDownloadIcon}
				/>
			);
		} else if (
			canvasContent.type === 'output' &&
			getBrowserStudioOperations() === null
		) {
			action = (
				<InspectorHeaderAction
					label={`Show in ${getFileManagerName(window.remotion_fileSystemPlatform)}`}
					disabled={readOnlyStudio || previewServerState.type !== 'connected'}
					onClick={() => openRenderOutputInFileExplorer(job)}
					renderIcon={(color) => (
						<ExpandedFolderIcon
							color={color}
							style={inspectorHeaderIconStyle}
						/>
					)}
				/>
			);
		}
	}

	return (
		<div style={inspectorOverviewSection}>
			<InspectorInfoHeader
				minHeight={COMPACT_CONTROL_ROW_HEIGHT}
				padding="4px 0 0"
			>
				<InspectorLocationCopy
					leadingActions={null}
					contextForAgents={`Render output: ${path}`}
					isEditing={false}
					actions={action}
				>
					<InlineEditableTitle
						value={fileName}
						canRename={false}
						onCommit={noop}
						onEditingChange={null}
						size="inspector"
						aria-label={path}
					/>
				</InspectorLocationCopy>
			</InspectorInfoHeader>
			{fileDetails.length > 0 ? (
				<FileMetadataSection
					label="File"
					sectionId="render-output-file"
					details={fileDetails}
				/>
			) : null}
			{mediaSections?.video ? (
				<FileMetadataSection
					label="Video"
					sectionId="render-output-video"
					details={mediaSections.video}
				/>
			) : null}
			{mediaSections?.audio?.length ? (
				<FileMetadataSection
					label="Audio"
					sectionId="render-output-audio"
					details={mediaSections.audio}
				/>
			) : null}
			{renderDetails.length > 0 ? (
				<FileMetadataSection
					label="Render"
					sectionId="render-output-render"
					details={renderDetails}
				/>
			) : null}
			{canvasContent.type === 'output' &&
			(job?.type === 'video' || job?.type === 'client-video') &&
			(fileType === 'audio' || fileType === 'video') ? (
				<CollapsibleInspectorSection
					bodyPaddingBottom={8}
					collapsible
					label="Actions"
					sectionId="render-output-actions"
				>
					<InspectorQuickActionsSection>
						<ConvertQuickAction
							src={getConvertOutputPath({
								outputHash: remotion_outputsBase,
								job,
							})}
						/>
					</InspectorQuickActionsSection>
				</CollapsibleInspectorSection>
			) : null}
		</div>
	);
};
