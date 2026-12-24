import fs from 'fs';
import path from 'path';
import {expect, test} from '@playwright/test';
import {
	EXPANDED_SIDEBAR_STATE,
	STUDIO_URL,
	effectKeyframeE2eFile,
	exampleDir,
} from './constants.mts';
import {startStudio, stopStudio} from './studio-server.mts';

test.use({
	storageState: EXPANDED_SIDEBAR_STATE,
	viewport: {width: 1920, height: 1200},
});

test('SVG markup and Figma data are pasted as centered layers', async ({
	page,
}) => {
	test.setTimeout(120_000);
	const original = fs.readFileSync(effectKeyframeE2eFile, 'utf-8');
	const initialSource = `import {AbsoluteFill, Solid} from 'remotion';

export const EffectKeyframeE2e: React.FC = () => {
	return (
		<AbsoluteFill>
			<Solid name="Red" width={100} height={100} color="red" />
		</AbsoluteFill>
	);
};
`;
	const readSource = () => fs.readFileSync(effectKeyframeE2eFile, 'utf-8');
	const paste = (type: string, content: string) =>
		page.evaluate(
			([mimeType, data]) => {
				const clipboardData = new DataTransfer();
				clipboardData.setData(mimeType, data);
				document.body.dispatchEvent(
					new ClipboardEvent('paste', {
						bubbles: true,
						cancelable: true,
						clipboardData,
					}),
				);
			},
			[type, content],
		);
	const readSvg = () =>
		/<Interactive\.Svg[^>]*>/.exec(readSource())?.[0].replace(/\s+/g, ' ');

	try {
		await startStudio();
		fs.writeFileSync(effectKeyframeE2eFile, initialSource);
		await page.goto(`${STUDIO_URL}/effect-keyframe-e2e`);
		await expect(
			page.locator('[data-timeline-marquee-item][aria-label="Red"]'),
		).toBeVisible({timeout: 30_000});
		await page.keyboard.press('g');
		await page.locator('input:focus').fill('30');
		await page.locator('input:focus').press('Enter');
		await expect(page.locator('input:focus')).toHaveCount(0);

		await paste(
			'text/plain',
			'<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100"><rect width="200" height="100" fill="blue"/></svg>',
		);
		await expect
			.poll(readSvg)
			.toBe(
				`<Interactive.Svg xmlns="http://www.w3.org/2000/svg" width={200} height={100} style={{position: 'absolute', translate: '860px 490px'}} >`,
			);
		await page.keyboard.press('ControlOrMeta+z');
		await expect.poll(readSource).toBe(initialSource);

		const figmaHtml = fs
			.readFileSync(
				path.join(
					exampleDir,
					'../studio-server/src/test/fixtures/figma-payload.html',
				),
				'utf-8',
			)
			.replace(
				/<!--\(figmeta\)(.*?)\(\/figmeta\)-->/s,
				(_, encoded: string) => {
					const metadata = JSON.parse(
						Buffer.from(encoded, 'base64').toString(),
					);
					// The copied node has a mask, which cannot be pasted
					const selection = JSON.stringify({
						...metadata,
						selectedNodeData: '1941:116|4|0',
					});
					return `<!--(figmeta)${Buffer.from(selection).toString('base64')}(/figmeta)-->`;
				},
			);
		await paste('text/html', figmaHtml);
		await expect
			.poll(readSvg)
			.toBe(
				`<Interactive.Svg xmlns="http://www.w3.org/2000/svg" width={119.790039} height={123.692017} viewBox="0 0 119.790039 123.692017" style={{position: 'absolute', translate: '900px 478px'}} >`,
			);
		await page.keyboard.press('ControlOrMeta+z');
		await expect.poll(readSource).toBe(initialSource);
	} finally {
		await stopStudio();
		fs.writeFileSync(effectKeyframeE2eFile, original);
	}
});
