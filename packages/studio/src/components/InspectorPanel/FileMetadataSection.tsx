import React from 'react';
import {LIGHT_TEXT} from '../../helpers/colors';
import {formatMediaDuration} from '../../helpers/format-media-duration';
import {
	renderHumanReadableAudioCodec,
	renderHumanReadableVideoCodec,
} from '../../helpers/render-codec-label';
import type {MediaMetadata} from '../../helpers/use-media-metadata';
import {INSPECTOR_PANEL_HORIZONTAL_PADDING} from '../InspectorPanelLayout';
import {CollapsibleInspectorSection} from './CollapsibleInspectorSection';
import {InspectorDetailRow} from './common';

const metadataStyle: React.CSSProperties = {
	padding: `0 ${INSPECTOR_PANEL_HORIZONTAL_PADDING}px`,
};

const metadataValueStyle: React.CSSProperties = {
	color: LIGHT_TEXT,
	fontFamily: 'sans-serif',
	fontSize: 13,
	lineHeight: '20px',
};

const emptyStateStyle: React.CSSProperties = {
	color: LIGHT_TEXT,
	fontFamily: 'sans-serif',
	fontSize: 12,
	lineHeight: 1.4,
	padding: `0 ${INSPECTOR_PANEL_HORIZONTAL_PADDING}px`,
};

export type FileMetadataDetail = {
	readonly label: string;
	readonly value: React.ReactNode;
};

const formatFps = (fps: number) => `${fps.toFixed(2)} FPS`;

export const getFileMediaSections = ({
	mediaMetadata,
	showUnknownCodecs,
}: {
	readonly mediaMetadata: MediaMetadata;
	readonly showUnknownCodecs: boolean;
}) => {
	const hasVideo =
		mediaMetadata.hasVideoTrack === true ||
		mediaMetadata.width !== null ||
		mediaMetadata.height !== null ||
		mediaMetadata.videoCodec !== null ||
		mediaMetadata.fps !== null ||
		mediaMetadata.isHdr !== null;
	const hasAudio =
		mediaMetadata.hasAudioTrack === true ||
		mediaMetadata.audioCodec !== null ||
		mediaMetadata.sampleRate !== null;
	const video: FileMetadataDetail[] = [];
	const audio: FileMetadataDetail[] = [];

	if (hasVideo) {
		if (mediaMetadata.width !== null && mediaMetadata.height !== null) {
			video.push({
				label: 'Dimensions',
				value: `${mediaMetadata.width} × ${mediaMetadata.height}`,
			});
		}

		if (mediaMetadata.fps !== null) {
			video.push({label: 'Frame rate', value: formatFps(mediaMetadata.fps)});
		}

		video.push({
			label: 'Duration',
			value: formatMediaDuration(mediaMetadata.duration),
		});
		if (showUnknownCodecs || mediaMetadata.videoCodec !== null) {
			video.push({
				label: 'Codec',
				value: renderHumanReadableVideoCodec(mediaMetadata.videoCodec),
			});
		}

		if (mediaMetadata.isHdr !== null) {
			video.push({
				label: 'HDR',
				value: mediaMetadata.isHdr ? 'Yes' : 'No',
			});
		}
	}

	if (hasAudio) {
		audio.push({
			label: 'Duration',
			value: formatMediaDuration(mediaMetadata.duration),
		});
		if (showUnknownCodecs || mediaMetadata.audioCodec !== null) {
			audio.push({
				label: 'Codec',
				value: renderHumanReadableAudioCodec(mediaMetadata.audioCodec),
			});
		}

		if (mediaMetadata.sampleRate !== null) {
			audio.push({
				label: 'Sample rate',
				value: `${mediaMetadata.sampleRate} Hz`,
			});
		}
	}

	return {
		audio:
			hasAudio || (hasVideo && mediaMetadata.hasAudioTrack === false)
				? audio
				: null,
		video: hasVideo ? video : null,
	};
};

export const FileMetadataSection: React.FC<{
	readonly label: string;
	readonly sectionId: string;
	readonly details: readonly FileMetadataDetail[];
}> = ({label, sectionId, details}) => {
	return (
		<CollapsibleInspectorSection
			bodyPaddingBottom={8}
			collapsible={details.length > 0}
			label={label}
			sectionId={sectionId}
		>
			{details.length === 0 ? (
				<div style={emptyStateStyle}>None</div>
			) : (
				<div style={metadataStyle}>
					{details.map((detail) => (
						<InspectorDetailRow key={detail.label} label={detail.label}>
							<span style={metadataValueStyle}>{detail.value}</span>
						</InspectorDetailRow>
					))}
				</div>
			)}
		</CollapsibleInspectorSection>
	);
};
