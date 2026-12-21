import {expect, test, type FrameLocator, type Page} from '@playwright/test';

test.use({viewport: {width: 1920, height: 1200}});

const marker = {
	intro: `<Marker from={30}>Intro</Marker>`,
	outro: `<Marker from={90}>Outro</Marker>`,
};

const makeSource = (...markers: string[]) => `import React from 'react';
import {AbsoluteFill, Marker, Solid} from 'remotion';

export const Markers: React.FC = () => (
	<AbsoluteFill>
		<Solid name="Background" width={100} height={100} color="red" />${markers
			.map((item) => `\n\t\t${item}`)
			.join('')}
	</AbsoluteFill>
);
`;

const initialSource = makeSource(marker.intro, marker.outro);

const readSource = (page: Page) =>
	page.evaluate(
		() =>
			(
				window as typeof window & {
					__browserStudioProject: {files: Record<string, string>};
				}
			).__browserStudioProject.files['/project/src/Markers.tsx'],
	);

const markerButton = (studio: FrameLocator, note: string) =>
	studio.getByRole('button', {name: new RegExp(`^Select marker ${note} at`)});

test('markers are deleted like layers', async ({page}) => {
	await page.addInitScript(
		(files) => {
			(
				window as typeof window & {
					__browserStudioFixtureFiles: Record<string, string>;
				}
			).__browserStudioFixtureFiles = files;
		},
		{
			'/project/src/Root.tsx': `import {Composition} from 'remotion';
import {Markers} from './Markers';

export const RemotionRoot = () => (
	<Composition id="Markers" component={Markers} durationInFrames={200} fps={30} width={1280} height={720} />
);
`,
			'/project/src/Markers.tsx': initialSource,
		},
	);
	await page.goto('/');
	const studio = page.frameLocator('iframe');
	await studio.locator('[data-compname="Markers"]').click();
	await expect(markerButton(studio, 'Intro')).toBeVisible();
	await expect(markerButton(studio, 'Outro')).toBeVisible();

	await test.step('Backspace deletes the selected marker', async () => {
		await markerButton(studio, 'Intro').click();
		await page.keyboard.press('Backspace');
		await expect.poll(() => readSource(page)).toBe(makeSource(marker.outro));
		await expect(markerButton(studio, 'Intro')).toHaveCount(0);
		await expect(markerButton(studio, 'Outro')).toBeVisible();
	});

	await test.step('the inspector deletes the selected marker', async () => {
		await markerButton(studio, 'Outro').click();
		await studio.getByRole('button', {name: 'Delete', exact: true}).click();
		await expect.poll(() => readSource(page)).toBe(makeSource());
		await expect(markerButton(studio, 'Outro')).toHaveCount(0);
	});
});
