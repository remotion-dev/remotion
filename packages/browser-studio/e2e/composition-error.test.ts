import {expect, test} from '@playwright/test';

test('switches to another composition while an error is shown', async ({
	page,
}) => {
	const pageErrors: string[] = [];
	page.on('pageerror', (error) => pageErrors.push(error.message));
	await page.addInitScript(
		(files) => {
			(
				window as typeof window & {
					__browserStudioFixtureFiles: Record<string, string>;
				}
			).__browserStudioFixtureFiles = files;
		},
		{
			'/project/src/Root.tsx': `import {AbsoluteFill, Composition, Sequence} from 'remotion';

const Plain = () => (
	<AbsoluteFill>
		<Sequence name="B">
			<div>B</div>
		</Sequence>
	</AbsoluteFill>
);

const Boom = () => {
	throw new Error('Too many layers');
};

export const RemotionRoot = () => (
	<>
		<Composition id="Plain" component={Plain} durationInFrames={60} fps={30} width={1280} height={720} />
		<Composition id="Boom" component={Boom} durationInFrames={60} fps={30} width={1280} height={720} />
	</>
);
`,
		},
	);
	await page.goto('/');
	const studio = page.frameLocator('iframe');
	const clipB = studio.locator('[data-timeline-marquee-item][aria-label="B"]');

	await studio.locator('[data-compname="Plain"]').click();
	await expect(clipB).toBeVisible();

	await studio.locator('[data-compname="Boom"]').click();
	await expect(studio.getByText('Too many layers').first()).toBeVisible();

	await studio.locator('[data-compname="Plain"]').click();
	await expect(clipB).toBeVisible();
	await expect(studio.getByText('Too many layers')).toHaveCount(0);
	expect(pageErrors.filter((m) => m.includes('removeStatusHandler'))).toEqual(
		[],
	);
});
