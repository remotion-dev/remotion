import {PageMetadata} from '@docusaurus/theme-common';
import {ExpertApplication} from '@remotion/promo-pages/dist/experts/ExpertApplication.js';
import Layout from '@theme/Layout';
import React from 'react';

const Apply: React.FC = () => {
	return (
		<Layout>
			<PageMetadata
				title="Become a Remotion Expert"
				description="See what we look for in Remotion Experts and apply to join the freelancer directory."
				image="/img/remotion-experts-og-image.png"
			/>
			<ExpertApplication />
		</Layout>
	);
};

export default Apply;
