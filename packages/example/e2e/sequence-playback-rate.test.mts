import fs from 'fs';
import path from 'path';
import {expect, test, type Page} from '@playwright/test';
import {EXPANDED_SIDEBAR_STATE, STUDIO_URL, exampleDir} from './constants.mts';
import {startStudio, stopStudio} from './studio-server.mts';

test.use({storageState: EXPANDED_SIDEBAR_STATE});

test.beforeEach(async () => {
	await startStudio();
});

test.afterEach(async () => {
	await stopStudio();
});

const pauseWrite = () => {
	let resume!: () => void;
	const gate = new Promise<void>((resolve) => {
		resume = resolve;
	});
	return {gate, resume};
};

test('retimed nested sequences preserve local frames when trimming, moving, and editing keyframes', async ({
	page,
}) => {
	test.setTimeout(120_000);
	const fixture = path.join(exampleDir, 'src', 'SequencePlaybackRateE2e.tsx');
	const original = fs.readFileSync(fixture, 'utf-8');
	try {
		await page.goto(`${STUDIO_URL}/sequence-playback-rate`);
		const row = page.locator(
			'[data-timeline-marquee-item][aria-label="Retimed child"]',
		);
		await expect(
			page
				.getByRole('group', {name: 'Double speed parent', exact: true})
				.first(),
		).toBeVisible({timeout: 30_000});
		await page.keyboard.press('g');
		const frameInput = page.locator('input:focus');
		await frameInput.fill('30');
		await frameInput.press('Enter');
		await expect(row).toBeVisible({timeout: 30_000});
		await expect(
			page.getByText('Local frame: 14', {exact: true}),
		).toBeVisible();

		const rotation = page
			.getByRole('group', {name: 'Rotation', exact: true})
			.first();
		await expect(async () => {
			await row.click();
			await expect(rotation).toBeVisible({timeout: 1_000});
		}).toPass({timeout: 30_000});
		await rotation.click();
		const rotationRow = rotation.locator(
			'xpath=ancestor::div[.//button[@aria-label="Add keyframe"]][1]',
		);
		await rotationRow.getByRole('button', {name: 'Add keyframe'}).click();
		await expect
			.poll(() => fs.readFileSync(fixture, 'utf-8'))
			.toMatch(/interpolate\(\s*frame,\s*\[20,\s*40,\s*80\]/);

		// The parent ends at frame 65, so the child is visible for 45 frames.
		await row.click();
		const trim = page
			.getByRole('separator', {name: 'Drag to trim start', exact: true})
			.filter({visible: true});
		const duration = page
			.getByRole('separator', {name: 'Drag to change duration', exact: true})
			.filter({visible: true});
		const trimBox = await trim.last().boundingBox();
		const durationBox = await duration.last().boundingBox();
		if (!trimBox || !durationBox)
			throw new Error('Expected sequence edge handles');
		const pixelsPerFrame = (durationBox.x - trimBox.x) / 45;
		const trimX = trimBox.x + trimBox.width / 2;
		const trimY = trimBox.y + trimBox.height / 2;
		await page.mouse.move(trimX, trimY);
		await page.mouse.down();
		await page.mouse.move(trimX + pixelsPerFrame * 5, trimY, {steps: 5});
		await page.mouse.up();
		await expect
			.poll(() => fs.readFileSync(fixture, 'utf-8'))
			.toMatch(
				/from=\{30\}[\s\S]*durationInFrames=\{95\}[\s\S]*trimBefore=\{9\}/,
			);
		await expect(
			page.getByText('Local frame: 14', {exact: true}),
		).toBeVisible();

		const moveBox = await row.boundingBox();
		if (!moveBox) throw new Error('Expected sequence row');
		await page.mouse.move(
			moveBox.x + moveBox.width / 2,
			moveBox.y + moveBox.height / 2,
		);
		await page.mouse.down();
		await page.mouse.move(
			moveBox.x + moveBox.width / 2 + pixelsPerFrame * 5,
			moveBox.y + moveBox.height / 2,
			{steps: 5},
		);
		await page.mouse.up();
		await expect
			.poll(() => fs.readFileSync(fixture, 'utf-8'))
			.toMatch(/from=\{40\}/);
		await expect(page.getByText('Local frame: 9', {exact: true})).toBeVisible();
		await expect
			.poll(() => fs.readFileSync(fixture, 'utf-8'))
			.toMatch(/interpolate\(\s*frame,\s*\[30,\s*50,\s*90\]/);

		const endBox = await duration.last().boundingBox();
		if (!endBox) throw new Error('Expected duration handle');
		const endX = endBox.x + endBox.width / 2;
		const endY = endBox.y + endBox.height / 2;
		await page.mouse.move(endX, endY);
		await page.mouse.down();
		await page.mouse.move(endX - pixelsPerFrame * 5, endY, {steps: 5});
		await page.mouse.up();
		// The ramped child already has a duration of 30. Wait for the
		// retimed child's write to finish before restoring the fixture.
		await expect
			.poll(() => fs.readFileSync(fixture, 'utf-8'))
			.toMatch(/from=\{40\}\s+durationInFrames=\{30\}/);
	} finally {
		fs.writeFileSync(fixture, original);
	}
});

const openPitch = async (page: Page) => {
	await page.goto(`${STUDIO_URL}/speed-ramp`);
	const timeline = page.getByRole('region', {name: 'Timeline'});
	const button = (name: string) =>
		timeline.getByRole('button', {name, exact: true});
	await expect(button('Expand track properties')).toHaveCount(2, {
		timeout: 30_000,
	});
	await button('Expand track properties').first().click();
	await button('Expand track properties').first().click();
	await expect(button('Pitch')).toHaveText('1.00');
	const seek = async (frame: number) => {
		await page.keyboard.press('g');
		const input = page.locator('input:focus');
		await input.fill(String(frame));
		await input.press('Enter');
	};
	await seek(45);
	await expect(button('Playback rate')).toHaveText(['1.13', '1.26']);
	await expect(button('Pitch')).toHaveText('1.25');

	const newKeyframe = button('Select keyframe at frame 45');
	const endpoint = '**/api/add-keyframes';
	return {button, newKeyframe, endpoint, seek};
};

test('speed and pitch use callback frames, recover from a failed write and survive undo and redo', async ({
	page,
}) => {
	test.setTimeout(120_000);
	const fixture = path.join(exampleDir, 'src', 'AudioTesting', 'SpeedRamp.tsx');
	const read = () => fs.readFileSync(fixture, 'utf-8');
	const original = read();
	try {
		const {button, newKeyframe, endpoint} = await openPitch(page);
		const {gate, resume} = pauseWrite();
		await page.route(
			endpoint,
			async (route) => {
				await gate;
				await route.fulfill({
					json: {success: false, error: 'Cannot save pitch'},
				});
			},
			{times: 1},
		);
		try {
			await button('Add keyframe').last().click();
			await expect(newKeyframe).toHaveCount(1);
			expect(read()).toBe(original);
		} finally {
			resume();
		}

		await expect(
			page.getByText(/Could not add keyframe.*Cannot save pitch/),
		).toBeVisible();
		await expect(newKeyframe).toHaveCount(0);
		await button('Add keyframe').last().click();
		const pitch =
			/toneFrequency=\{\s*\(?f\)?\s*=>\s*interpolate\(\s*f,\s*\[0,\s*30,\s*45,\s*60,\s*89\]/;
		await expect.poll(read).toMatch(pitch);
		await expect(newKeyframe).toHaveCount(1);
		await page.keyboard.press('ControlOrMeta+z');
		await expect.poll(read).toBe(original);
		await expect(newKeyframe).toHaveCount(0);
		await page.keyboard.press('ControlOrMeta+Shift+z');
		await expect.poll(read).toMatch(pitch);
		await expect(newKeyframe).toHaveCount(1);
		expect(read()).not.toContain('useCurrentFrame');
	} finally {
		fs.writeFileSync(fixture, original);
	}
});

test('an external pitch edit supersedes a pending keyframe save and becomes the undo target', async ({
	page,
}) => {
	const fixture = path.join(exampleDir, 'src', 'AudioTesting', 'SpeedRamp.tsx');
	const read = () => fs.readFileSync(fixture, 'utf-8');
	const original = read();
	const edited = original.replace('[1, 1, 1.5, 1.5]', '[1, 1, 1.8, 1.8]');
	expect(edited).not.toBe(original);
	const persisted = pauseWrite();
	const reply = pauseWrite();
	try {
		const {button, newKeyframe, endpoint, seek} = await openPitch(page);
		await page.route(
			endpoint,
			async (route) => {
				const response = await route.fetch();
				persisted.resume();
				await reply.gate;
				await route.fulfill({response});
			},
			{times: 1},
		);

		const add = button('Add keyframe').last();
		await add.click();
		await persisted.gate;
		await expect(newKeyframe).toHaveCount(1);
		expect(read()).toMatch(/30,\s*45,\s*60/);
		fs.writeFileSync(fixture, edited);
		await expect(button('Pitch')).toHaveText('1.40');
		await expect(newKeyframe).toHaveCount(0);

		const saved = page.waitForResponse(endpoint);
		reply.resume();
		await saved;
		await seek(46);
		await expect(button('Pitch')).toHaveText('1.43');
		await seek(45);
		await expect(button('Pitch')).toHaveText('1.40');
		await expect(newKeyframe).toHaveCount(0);
		expect(read()).toBe(edited);

		await add.click();
		await expect.poll(read).toMatch(/30,\s*45,\s*60/);
		await expect(newKeyframe).toHaveCount(1);
		await page.keyboard.press('ControlOrMeta+z');
		await expect.poll(read).toBe(edited);
		await expect(newKeyframe).toHaveCount(0);
		await expect(button('Pitch')).toHaveText('1.40');
	} finally {
		reply.resume();
		fs.writeFileSync(fixture, original);
	}
});

const openSpeedEasing = async (page: Page) => {
	await page.goto(`${STUDIO_URL}/speed-ramp`);
	const timeline = page.getByRole('region', {name: 'Timeline'});
	const expand = timeline.getByRole('button', {
		name: 'Expand track properties',
		exact: true,
	});
	await expect(expand).toHaveCount(2, {timeout: 30_000});
	await expand.first().click();
	await page.keyboard.press('g');
	const input = page.locator('input:focus');
	await input.fill('15');
	await input.press('Enter');
	await timeline
		.getByRole('button', {name: 'Select easing from frame 0 to 30'})
		.click();
	const bezier = page.getByLabel('Bézier curve editor');
	await expect(bezier).toBeVisible();
	return {bezier, timeline};
};

test('a failed speed easing edit restores the curve and slower saves preserve newer edits', async ({
	page,
}) => {
	const fixture = path.join(exampleDir, 'src', 'AudioTesting', 'SpeedRamp.tsx');
	const read = () => fs.readFileSync(fixture, 'utf-8');
	const original = read();
	const writes = [pauseWrite(), pauseWrite(), pauseWrite()];
	let started = 0;
	try {
		const {bezier} = await openSpeedEasing(page);
		await page.route(
			'**/api/batch-update-keyframe-settings',
			async (route) => {
				const index = started++;
				await writes[index].gate;
				if (index === 0) {
					await route.fulfill({
						json: {success: false, error: 'Cannot save speed curve'},
					});
				} else {
					await route.continue();
				}
			},
			{times: writes.length},
		);
		const spring = page.getByRole('button', {name: 'Spring', exact: true});
		await spring.click();
		await expect(page.getByLabel('Spring easing curve')).toBeVisible();
		writes[0].resume();
		await expect(
			page.getByText(
				/Could not update keyframe settings.*Cannot save speed curve/,
			),
		).toBeVisible();
		await expect(bezier).toBeVisible();
		expect(read()).toBe(original);

		await spring.click();
		await expect(page.getByLabel('Spring easing curve')).toBeVisible();
		await page.getByRole('button', {name: 'Hold', exact: true}).click();
		const hold = page.getByLabel('Hold easing curve');
		await expect(hold).toBeVisible();
		expect(read()).toBe(original);
		writes[1].resume();
		await expect.poll(() => started).toBe(3);
		const springSource = /playbackRate=\{[^}]*easing:\s*\[Easing\.spring\(/;
		expect(read()).toMatch(springSource);
		await expect(hold).toBeVisible();
		writes[2].resume();
		await expect
			.poll(read)
			.toMatch(/playbackRate=\{[^}]*easing:\s*\[Easing\.step1/);
		await page.keyboard.press('ControlOrMeta+z');
		await expect.poll(read).toMatch(springSource);
		await expect(page.getByLabel('Spring easing curve')).toBeVisible();
		await page.keyboard.press('ControlOrMeta+z');
		await expect.poll(read).toBe(original);
		await expect(bezier).toBeVisible();
	} finally {
		for (const write of writes) write.resume();
		fs.writeFileSync(fixture, original);
	}
});

test('a keyframe inserted from the speed curve restores the selection on failure and follows undo', async ({
	page,
}) => {
	const fixture = path.join(exampleDir, 'src', 'AudioTesting', 'SpeedRamp.tsx');
	const read = () => fs.readFileSync(fixture, 'utf-8');
	const original = read();
	const {gate, resume} = pauseWrite();
	try {
		const {bezier, timeline} = await openSpeedEasing(page);
		const insert = page.getByRole('button', {name: /Add keyframe at /});
		const keyframe = timeline.getByRole('button', {
			name: 'Select keyframe at frame 15',
			exact: true,
		});
		const remove = page.getByText('Remove keyframe', {exact: true});
		await page.route(
			'**/api/add-keyframes',
			async (route) => {
				await gate;
				await route.fulfill({
					json: {success: false, error: 'Cannot insert speed keyframe'},
				});
			},
			{times: 1},
		);
		await insert.click();
		await expect(keyframe).toHaveCount(1);
		await expect(remove).toBeVisible();
		expect(read()).toBe(original);
		resume();
		await expect(
			page.getByText(/Could not add keyframe.*Cannot insert speed keyframe/),
		).toBeVisible();
		await expect(keyframe).toHaveCount(0);
		await expect(bezier).toBeVisible();
		await insert.click();
		const inserted =
			/interpolate\(\s*f,\s*\[0, 15, 30, 60, 89\],\s*\[0\.5, 1\.25, 2, 0\.25, 1\]/;
		await expect.poll(read).toMatch(inserted);
		await expect(keyframe).toHaveCount(1);
		await page.keyboard.press('ControlOrMeta+z');
		await expect.poll(read).toBe(original);
		await expect(keyframe).toHaveCount(0);
		await expect(remove).toHaveCount(0);
		await page.keyboard.press('ControlOrMeta+Shift+z');
		await expect.poll(read).toMatch(inserted);
		await expect(keyframe).toHaveCount(1);
	} finally {
		resume();
		fs.writeFileSync(fixture, original);
	}
});

test('resizing and moving a ramped child uses the speed on both sides of the drag', async ({
	page,
}) => {
	test.setTimeout(90_000);
	const fixture = path.join(exampleDir, 'src', 'SequencePlaybackRateE2e.tsx');
	const original = fs.readFileSync(fixture, 'utf-8');
	const source = () =>
		fs.readFileSync(fixture, 'utf-8').split('name="Ramped child"')[1];
	const drag = async (
		box: {x: number; y: number; width: number; height: number},
		offset: number,
	) => {
		const x = box.x + box.width / 2;
		const y = box.y + box.height / 2;
		await page.mouse.move(x, y);
		await page.mouse.down();
		await page.mouse.move(x + offset, y, {steps: 5});
		await page.mouse.up();
	};
	try {
		await page.goto(`${STUDIO_URL}/nested-speed-ramps`);
		const row = page.locator(
			'[data-timeline-marquee-item][aria-label="Ramped child"]',
		);
		await expect(row).toBeVisible({timeout: 30_000});
		await page.keyboard.press('g');
		await page.locator('input:focus').fill('30');
		await page.keyboard.press('Enter');
		await expect(page.getByText('Local frame: 4', {exact: true})).toBeVisible();
		await row.click();
		const handle = (name: string) =>
			row.getByRole('separator', {name, exact: true});
		const left = await handle('Drag to trim start').boundingBox();
		const right = await handle('Drag to change duration').boundingBox({
			timeout: 5000,
		});
		if (!left || !right) throw new Error('Expected sequence edge handles');
		// The child's 30 source frames occupy 20 parent frames and 10 composition frames.
		const pixelsPerFrame = (right.x + right.width - left.x) / 10;
		await drag(right, -3 * pixelsPerFrame);
		await expect
			.poll(source, {timeout: 4000})
			.toContain('durationInFrames={18}');
		const moved = await row.boundingBox();
		if (!moved) throw new Error('Expected the resized sequence');
		await drag(moved, -4 * pixelsPerFrame);
		await expect.poll(source, {timeout: 4000}).toContain('from={16}');
		await expect(page.getByText('Local frame: 8', {exact: true})).toBeVisible();
		const start = await handle('Drag to trim start').boundingBox();
		if (!start) throw new Error('Expected the start handle');
		await drag(start, 2 * pixelsPerFrame);
		await expect
			.poll(source, {timeout: 4000})
			.toMatch(
				/from=\{18\}[\s\S]*durationInFrames=\{14\}[\s\S]*trimBefore=\{6\}/,
			);
	} finally {
		fs.writeFileSync(fixture, original);
	}
});

test('a range marker stops on the last visible frame of its ramped parent', async ({
	page,
}) => {
	const fixture = path.join(exampleDir, 'src', 'SequencePlaybackRateE2e.tsx');
	const read = () => fs.readFileSync(fixture, 'utf-8');
	const original = read();
	try {
		await page.goto(`${STUDIO_URL}/nested-speed-ramps`);
		const end = page.getByRole('button', {
			name: 'Select marker Cut range end at 00:01.10',
		});
		await expect(end).toBeVisible({timeout: 30_000});
		const box = await end.boundingBox();
		if (!box) throw new Error('Expected the end of the range');
		const {width} = page.viewportSize()!;
		await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
		await page.mouse.down();
		await page.mouse.move(width - 1, box.y + box.height / 2, {steps: 8});
		await page.mouse.up();

		// The parent ends at frame 75. Frame 74 maps to source frame 108,
		// so the marker covers the 99 frames from 10 through 108.
		await expect
			.poll(read)
			.toMatch(/<Marker\s+from=\{10\}\s+durationInFrames=\{99\}/);
		await expect(
			page.getByRole('button', {
				name: 'Select marker Cut range end at 00:02.14',
			}),
		).toBeVisible();
		await page.keyboard.press('ControlOrMeta+z');
		await expect.poll(read).toBe(original);
		await expect(end).toBeVisible();
	} finally {
		if (read() !== original) fs.writeFileSync(fixture, original);
	}
});

test('a continuous waveform stays visible at every reset of a ramped parent loop', async ({
	page,
}) => {
	await page.goto(`${STUDIO_URL}/ramped-loop-waveform`);
	const row = page.locator(
		'[data-timeline-marquee-item][aria-label="Continuous tone"]',
	);
	await expect(row).toBeVisible({timeout: 30_000});
	const waveform = row.locator('canvas');
	await expect(waveform).toBeVisible();
	await expect
		.poll(() =>
			waveform.evaluate((canvas: HTMLCanvasElement) => {
				// Read the midline of the tone. Only the two edge pixels may be
				// partially outside the clip when it is device-pixel aligned.
				const {width, height} = canvas;
				if (width <= 2 || !height) return false;
				const pixels = canvas
					.getContext('2d')!
					.getImageData(1, Math.floor(height / 2), width - 2, 1);
				return pixels.data.every((value, i) => i % 4 !== 3 || value > 0);
			}),
		)
		.toBe(true);
});
