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
				<TOCItem link="/docs/captions/shift-captions">
					<strong>{'shiftCaptions()'}</strong>
					<div>Shift captions by a millisecond offset</div>
				</TOCItem>
				<TOCItem link="/docs/captions/trim-captions">
					<strong>{'trimCaptions()'}</strong>
					<div>Keep a window of captions and rebase it to zero</div>
				</TOCItem>
				<TOCItem link="/docs/captions/cut-captions">
					<strong>{'cutCaptions()'}</strong>
					<div>Remove a segment and ripple later captions earlier</div>
				</TOCItem>
				<TOCItem link="/docs/captions/scale-caption-speed">
					<strong>{'scaleCaptionSpeed()'}</strong>
					<div>Scale caption times for a playback rate</div>
				</TOCItem>
				<TOCItem link="/docs/captions/create-tiktok-style-captions">
					<strong>{'createTikTokStyleCaptions()'}</strong>
					<div>Structure the captions for TikTok-style display</div>
				</TOCItem>
			</Grid>
		</div>
	);
};
