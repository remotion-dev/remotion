import React from 'react';
import {Grid} from '../../components/TableOfContents/Grid';
import {TOCItem} from '../../components/TableOfContents/TOCItem';

export const TableOfContents: React.FC = () => {
	return (
		<div>
			<Grid>
				<TOCItem link="/docs/license/pricing">
					<strong>License & Pricing</strong>
					<div>Free license eligibility, company and enterprise pricing</div>
				</TOCItem>
				<TOCItem link="/docs/license/enterprise">
					<strong>Enterprise License</strong>
				</TOCItem>
				<TOCItem link="/license/quiz">
					<strong>Which license is needed?</strong>
					<div>Answer a few questions to find your license</div>
				</TOCItem>
				<TOCItem link="/docs/license/faq">
					<strong>License FAQ</strong>
					<div>Frequently asked questions about licensing and pricing</div>
				</TOCItem>
				<TOCItem link="/docs/telemetry">
					<strong>Telemetry</strong>
					<div>How Remotion reports rendering usage</div>
				</TOCItem>
				<TOCItem link="/docs/license/automatic-billing">
					<strong>Automatic billing</strong>
					<div>How to pay for renders based on reported usage</div>
				</TOCItem>
				<TOCItem link="/docs/license/resellers">
					<strong>Resellers</strong>
					<div>Buying a license on behalf of a customer</div>
				</TOCItem>
				<TOCItem link="/docs/terms">
					<strong>Terms and Conditions</strong>
					<div>Legal terms governing the use of Remotion</div>
				</TOCItem>
				<TOCItem link="/docs/license/5-0-changes">
					<strong>5.0 License changes</strong>
					<div>What changes when upgrading from Remotion 4.0</div>
				</TOCItem>
				<TOCItem link="/docs/license/mcp">
					<strong>MCP server</strong>
					<div>Manage your license with agents</div>
				</TOCItem>
			</Grid>
		</div>
	);
};
