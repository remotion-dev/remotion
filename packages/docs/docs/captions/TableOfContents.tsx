import React from 'react';
import {Grid} from '../../components/TableOfContents/Grid';
import {TOCItem} from '../../components/TableOfContents/TOCItem';

export const TableOfContents: React.FC = () => {
	return (
		<div>
			<Grid>
				<TOCItem link="/docs/captions/caption">
					<strong>{'Caption'}</strong>
					<div>An object shape for captions</div>
				</TOCItem>
				<TOCItem link="/docs/captions/caption-track">
					<strong>{'CaptionTrack'}</strong>
					<div>Captions and timing for a rendered video or audio file</div>
				</TOCItem>
				<TOCItem link="/docs/captions/parse-srt">
					<strong>{'parseSrt()'}</strong>
					<div>
						Parse a .srt file into a <code>Caption</code> array
					</div>
				</TOCItem>
				<TOCItem link="/docs/captions/parse-vtt">
					<strong>{'parseVtt()'}</strong>
					<div>
						Parse a .vtt file into a <code>Caption</code> array
					</div>
				</TOCItem>
				<TOCItem link="/docs/captions/serialize-srt">
					<strong>{'serializeSrt()'}</strong>
					<div>
						Serialize a <code>Caption</code> array into a .srt file
					</div>
				</TOCItem>
				<TOCItem link="/docs/captions/serialize-vtt">
					<strong>{'serializeVtt()'}</strong>
					<div>
						Serialize a <code>Caption</code> array into a .vtt file
					</div>
				</TOCItem>
				<TOCItem link="/docs/captions/create-tiktok-style-captions">
					<strong>{'createTikTokStyleCaptions()'}</strong>
					<div>Structure the captions for TikTok-style display</div>
				</TOCItem>
				<TOCItem link="/docs/captions/concat-caption-tracks">
					<strong>{'concatCaptionTracks()'}</strong>
					<div>Join caption tracks from separately rendered chunks</div>
				</TOCItem>
			</Grid>
		</div>
	);
};
