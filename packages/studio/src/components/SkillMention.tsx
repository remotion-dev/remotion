import React from 'react';
import {LIGHT_TEXT} from '../helpers/colors';
import {SkillsIcon} from '../icons/skills';

const mention: React.CSSProperties = {
	color: LIGHT_TEXT,
	display: 'inline-block',
	fontFamily: 'sans-serif',
	fontSize: 14,
	fontWeight: 'normal',
	lineHeight: 1.5,
	maxWidth: '100%',
	overflowWrap: 'anywhere',
};

const icon: React.CSSProperties = {
	display: 'inline-block',
	height: 18,
	marginLeft: 2,
	marginRight: 4,
	transform: 'translateY(-1px)',
	verticalAlign: 'middle',
	width: 18,
};

export const SkillMention: React.FC<{readonly name: string}> = ({name}) => {
	return (
		<span style={mention}>
			<SkillsIcon color={LIGHT_TEXT} style={icon} aria-hidden />
			{name}
		</span>
	);
};
