import React from 'react';

const examples = [
	{
		title: 'Happy clients',
		description:
			'Have you completed client work? For whom? Do they have good things to say?',
		icon: (
			<>
				<path d="M14 12V8a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v4" />
				<rect
					x="4"
					y="12"
					width="32"
					height="22"
					rx="4"
					fill="var(--ifm-color-primary)"
				/>
				<path d="M4 20q16 7 32 0" />
				<rect
					x="17"
					y="21"
					width="6"
					height="6"
					rx="1"
					fill="var(--background)"
				/>
			</>
		),
	},
	{
		title: 'An app with traction',
		description:
			'Did you build something that people like? Do you have users, or even paying customers? Did you gain experience at a company using Remotion?',
		icon: (
			<>
				<rect x="3" y="6" width="34" height="28" rx="4" />
				<path d="M3 14h34" />
				<path d="M8 10h.1M12 10h.1M16 10h.1" />
				<path d="M17 19v10l8-5z" fill="var(--ifm-color-primary)" />
			</>
		),
	},
	{
		title: 'An audience',
		description:
			'Did you produce content that found significant viewership? Show it off!',
		icon: (
			<>
				<path
					d="M5 34V23h7v11m5 0V17h7v17m5 0V10h7v24"
					fill="var(--ifm-color-primary)"
				/>
				<path d="M3 34h35M5 16l8-8 4 3 7-7m-6 0h6v6" />
			</>
		),
	},
];

export const ExpertApplication: React.FC = () => {
	return (
		<main className="expert-application mx-auto w-full max-w-3xl px-5 pt-8 pb-16 font-brand text-text sm:pt-12">
			<a href="/experts" className="bluelink font-medium">
				<span aria-hidden>← </span>Back to Experts
			</a>
			<h1 className="mt-6 mb-4 text-4xl font-bold sm:text-5xl">
				Become a Remotion Expert
			</h1>
			<p className="mb-4 text-lg leading-relaxed text-pretty">
				We list freelancers who are available for hire and who have demonstrated
				their expertise with Remotion.
			</p>
			<p className="mb-4 text-lg leading-relaxed text-pretty">
				Since it has become easy to create both videos and applications, we ask
				you to share some proof that your work is appreciated by others.
			</p>
			<p className="mb-5 text-lg leading-relaxed text-pretty">
				These are some good signs you are fit for our Experts program:
			</p>
			<ul className="m-0! flex list-none flex-col gap-5 p-0!">
				{examples.map((example) => (
					<li key={example.title} className="m-0! flex items-start gap-4">
						<svg
							aria-hidden
							viewBox="0 0 40 40"
							className="size-9 shrink-0 sm:size-10"
							fill="none"
							stroke="currentColor"
							strokeWidth="2.2"
							strokeLinejoin="round"
							strokeLinecap="round"
						>
							{example.icon}
						</svg>
						<span className="flex flex-1 flex-col text-lg">
							<span className="font-bold leading-snug">{example.title}</span>
							<span className="text-pretty leading-snug text-muted dark:text-[var(--light-text-color)]">
								{example.description}
							</span>
						</span>
					</li>
				))}
			</ul>
			<p className="mt-9 text-lg leading-relaxed text-pretty">
				Email us at{' '}
				<a
					className="bluelink font-medium"
					href="mailto:hi@remotion.dev?subject=Remotion%20Experts%20directory"
				>
					hi@remotion.dev
				</a>{' '}
				with references to your work.
			</p>
		</main>
	);
};
