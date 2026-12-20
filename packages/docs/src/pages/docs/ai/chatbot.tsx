import {Redirect, useLocation} from '@docusaurus/router';
import React from 'react';

const ChatbotRedirect: React.FC = () => {
	const {search, hash} = useLocation();

	return <Redirect to={{pathname: '/ai', search, hash}} />;
};

export default ChatbotRedirect;
