import Link from '@docusaurus/Link';
import React from 'react';
import {SkillIcon} from './icons/skill';

export const Skill: React.FC<{readonly children: string}> = ({children}) => {
	return (
		<Link
			to={`/docs/agents/skills#${children.replace(/^.*[/:]/, '')}`}
			style={{
				marginLeft: '0.25em',
				whiteSpace: 'nowrap',
			}}
		>
			<code>
				<SkillIcon
					style={{
						width: '0.8em',
						height: '1em',
						marginRight: '0.15em',
						verticalAlign: 'middle',
					}}
				/>
				{children}
			</code>
		</Link>
	);
};
