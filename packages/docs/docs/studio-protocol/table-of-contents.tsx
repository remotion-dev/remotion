import React from 'react';
import {Grid} from '../../components/TableOfContents/Grid';
import {TOCItem} from '../../components/TableOfContents/TOCItem';

export const TableOfContents: React.FC = () => {
	return (
		<Grid>
			<TOCItem link="/docs/studio-protocol/create-element-payload">
				<strong>createElementPayload()</strong>
				<div>Create a versioned Element payload</div>
			</TOCItem>
			<TOCItem link="/docs/studio-protocol/static-file-ref">
				<strong>staticFileRef()</strong>
				<div>Reference an Element asset in initial props</div>
			</TOCItem>
			<TOCItem link="/docs/studio-protocol/build-open-in-remotion-new-url">
				<strong>buildOpenInRemotionNewUrl()</strong>
				<div>Build a URL that opens an Element on remotion.new</div>
			</TOCItem>
			<TOCItem link="/docs/studio-protocol/set-studio-drag-data">
				<strong>setStudioDragData()</strong>
				<div>Put an Element payload on a drag event</div>
			</TOCItem>
			<TOCItem link="/docs/studio-protocol/install-in-studio">
				<strong>installInStudio()</strong>
				<div>Request installation into the active Studio</div>
			</TOCItem>
			<TOCItem link="/docs/studio-protocol/serialize-element-payload-for-html">
				<strong>serializeElementPayloadForHtml()</strong>
				<div>Embed an Element payload in page HTML</div>
			</TOCItem>
			<TOCItem link="/docs/studio-protocol/add-element-library-to-studio">
				<strong>addElementLibraryToStudio()</strong>
				<div>Add an Element Library to a Studio project</div>
			</TOCItem>
			<TOCItem link="/docs/studio-protocol/report-library-url">
				<strong>reportLibraryUrl()</strong>
				<div>Show the current library URL in Studio</div>
			</TOCItem>
			<TOCItem link="/docs/studio-protocol/register-back-handler">
				<strong>registerBackHandler()</strong>
				<div>Handle Back and Forward in a library tab</div>
			</TOCItem>
			<TOCItem link="/docs/studio-protocol/subscribe-to-caption-style-selection">
				<strong>subscribeToCaptionStyleSelection()</strong>
				<div>Subscribe to your website’s selected caption style</div>
			</TOCItem>
			<TOCItem link="/docs/studio-protocol/is-inside-studio">
				<strong>isInsideStudio()</strong>
				<div>Check whether a library is embedded in Studio</div>
			</TOCItem>
		</Grid>
	);
};
