import {Redirect, useLocation} from '@docusaurus/router';
import React from 'react';

const SkillsOverMcpRedirect: React.FC = () => {
	const {search, hash} = useLocation();

	return (
		<Redirect
			to={{
				pathname: '/docs/agents/skills',
				search,
				hash: hash || '#skills-over-mcp',
			}}
		/>
	);
};

export default SkillsOverMcpRedirect;
