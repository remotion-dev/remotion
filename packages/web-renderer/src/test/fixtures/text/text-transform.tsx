import React from 'react';
import {AbsoluteFill} from 'remotion';

const Component: React.FC = () => {
	return (
		<AbsoluteFill
			style={{
				backgroundColor: 'white',
				padding: 20,
			}}
		>
			<div style={{width: 550}}>
				<p style={{textTransform: 'none', marginBottom: 10}}>
					None: The Quick Brown Fox Jumps Over the Lazy Dog.
				</p>
				<p style={{textTransform: 'uppercase', marginBottom: 10}}>
					Uppercase: The Quick Brown Fox Jumps Over the Lazy Dog.
				</p>
				<p style={{textTransform: 'lowercase', marginBottom: 10}}>
					Lowercase: The Quick Brown Fox Jumps Over the Lazy Dog.
				</p>
				<p style={{textTransform: 'capitalize', marginBottom: 10}}>
					Capitalize: the quick brown fox jumps over the lazy dog.
				</p>
				<p style={{textTransform: 'capitalize', marginBottom: 10}}>
					Capitalize punctuation: the &quot;brown.fox, jump&rsquo;s over-the
					lazy dog&apos;s back.
				</p>
				<p style={{textTransform: 'capitalize', letterSpacing: '3px'}}>
					Capitalize with spacing: the quick brown fox jumps over the lazy dog.
				</p>
			</div>
		</AbsoluteFill>
	);
};

export const textTransform = {
	component: Component,
	id: 'text-transform',
	width: 550,
	height: 400,
	fps: 30,
	durationInFrames: 100,
} as const;

const CaptionCases = () => (
	<AbsoluteFill
		style={{
			backgroundColor: 'white',
			font: '32px/48px Arial',
			color: '#213345',
		}}
	>
		<div lang="fr" style={{textTransform: 'capitalize'}}>
			élise fête déjà noël
		</div>
		<div lang="ru" style={{textTransform: 'capitalize'}}>
			привет мир
		</div>
		<div lang="tr" style={{textTransform: 'uppercase'}}>
			istanbul izmir
		</div>
		<div lang="tr" style={{textTransform: 'lowercase'}}>
			İSTANBUL IĞDIR
		</div>
		<div lang="en" style={{textTransform: 'capitalize'}}>
			news<span>letter</span> today
		</div>
		<style>{'.caption-case span { visibility: inherit !important; }'}</style>
		<div
			className="caption-case"
			lang="de"
			style={{textTransform: 'uppercase'}}
		>
			große straße
		</div>
		<div lang="el" style={{textTransform: 'uppercase'}}>
			κόσμος αύριο
		</div>
	</AbsoluteFill>
);
export const captionCases = {
	component: CaptionCases,
	id: 'caption-cases',
	width: 360,
	height: 336,
	fps: 30,
	durationInFrames: 1,
} as const;
