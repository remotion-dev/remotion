import {ChatGPTLogo} from '@remotion/promo-pages/dist/homepage/PromptAgentLogos.js';
import React from 'react';
import styles from './plugin-button.module.css';

const chatGptDeepLink =
	'codex://new?prompt=%5B%40Remotion%5D(plugin%3A%2F%2Fremotion%40openai-curated-remote)%20Make%20a%20promo%20video%20for%20a%20record%20store.';

export const CreateWithChatGPTButton: React.FC = () => {
	return (
		<a
			aria-label="Create a Remotion project with ChatGPT"
			className={styles.button}
			href={chatGptDeepLink}
		>
			<ChatGPTLogo />
			Create with ChatGPT
		</a>
	);
};
