import React from 'react';
import {Grid} from '../../components/TableOfContents/Grid';
import {TOCItem} from '../../components/TableOfContents/TOCItem';

export const GettingStarted: React.FC = () => (
	<Grid>
		<TOCItem link="/docs/studio/start">
			<strong>Start the Studio</strong>
			<div>Open a local project with a coding agent or from the terminal.</div>
		</TOCItem>
		<TOCItem link="/docs/studio/remotion-dev-new">
			<strong>remotion.new</strong>
			<div>Try the Studio in your browser without installing anything.</div>
		</TOCItem>
		<TOCItem link="/docs/studio/compositions">
			<strong>Manage compositions</strong>
			<div>Organize compositions and use one inside another.</div>
		</TOCItem>
		<TOCItem link="/docs/studio/referencing-items">
			<strong>Reference items</strong>
			<div>Show a coding agent which item to edit.</div>
		</TOCItem>
	</Grid>
);

export const Editing: React.FC = () => (
	<Grid>
		<TOCItem link="/docs/studio/interactivity">
			<strong>Interactivity</strong>
			<div>Move layers on the canvas and adjust keyframes on the timeline.</div>
		</TOCItem>
		<TOCItem link="/docs/studio/browse-elements">
			<strong>Browse Elements</strong>
			<div>Add reusable components from an Element Library.</div>
		</TOCItem>
		<TOCItem link="/docs/studio/markers">
			<strong>Markers</strong>
			<div>Leave notes at specific points on the timeline.</div>
		</TOCItem>
		<TOCItem link="/docs/studio/timeline-performance">
			<strong>Timeline performance</strong>
			<div>
				Limit how many unmounted components Studio shows on the timeline.
			</div>
		</TOCItem>
	</Grid>
);

export const Navigation: React.FC = () => (
	<Grid>
		<TOCItem link="/docs/studio/open-in-editor">
			<strong>Open in code editor</strong>
			<div>Jump to the source code of a composition or sequence.</div>
		</TOCItem>
		<TOCItem link="/docs/studio/shortcuts">
			<strong>Keyboard shortcuts</strong>
			<div>Look up and customize keyboard shortcuts.</div>
		</TOCItem>
		<TOCItem link="/docs/studio/quick-switcher">
			<strong>Quick Switcher</strong>
			<div>Search compositions, menu items and documentation.</div>
		</TOCItem>
		<TOCItem link="/docs/agents/webmcp">
			<strong>WebMCP</strong>
			<div>Let an AI agent inspect and control the Studio.</div>
		</TOCItem>
	</Grid>
);

export const Deployment: React.FC = () => (
	<Grid>
		<TOCItem link="/docs/studio/deploy-static">
			<strong>Deploy as a static site</strong>
			<div>Share a preview and optionally render in the browser.</div>
		</TOCItem>
		<TOCItem link="/docs/studio/deploy-server">
			<strong>Deploy to a VPS</strong>
			<div>Let your team render videos on a shared server.</div>
		</TOCItem>
	</Grid>
);
