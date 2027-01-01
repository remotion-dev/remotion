import {Redirect, useLocation} from '@docusaurus/router';
import React from 'react';

const IdeaRedirect: React.FC = () => {
	const {search, hash} = useLocation();

	return <Redirect to={{pathname: '/docs/basics', search, hash}} />;
};

export default IdeaRedirect;
