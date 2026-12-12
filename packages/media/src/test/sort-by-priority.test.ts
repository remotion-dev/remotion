import {expect, test} from 'vitest';
import {waitForTurn} from '../audio/sort-by-priority';

test('does not resolve a running waiter after it got cancelled for being stale', async () => {
	const events: string[] = [];
	let firstPriority: number | null = 0;
	const first = {
		resolve: null as ((value: string) => void) | null,
	};

	waitForTurn({
		getPriority: () => firstPriority,
		fn: () =>
			new Promise<string>((resolve) => {
				first.resolve = resolve;
			}),
		onDone: () => {
			events.push('first done');
		},
		onError: () => {
			events.push('first error');
		},
	});

	firstPriority = null;

	waitForTurn({
		getPriority: () => 0,
		fn: () => Promise.resolve('second'),
		onDone: () => {
			events.push('second done');
		},
		onError: () => {
			events.push('second error');
		},
	});

	await Promise.resolve();
	expect(events).toEqual(['second done']);

	if (!first.resolve) {
		throw new Error('First waiter did not start');
	}

	first.resolve('first');
	await Promise.resolve();

	expect(events).toEqual(['second done']);
});

test('other reads can finish before a pending read fails', async () => {
	const events: string[] = [];
	let rejectFirst: (error: Error) => void = () => {};

	waitForTurn({
		getPriority: () => 0,
		fn: () =>
			new Promise<string>((_, reject) => {
				rejectFirst = reject;
			}),
		onDone: () => {
			events.push('first done');
		},
		onError: () => {
			events.push('first error');
		},
	});

	// Keep the first read pending while the other clips start together.
	const clips = Array.from({length: 7}, (_, i) => String(i));
	for (const clip of clips) {
		waitForTurn({
			getPriority: () => 0,
			fn: () => Promise.resolve(clip),
			onDone: (value, next) => {
				events.push(value);
				next();
			},
			onError: () => {
				events.push('unexpected error');
			},
		});
	}

	await Promise.resolve();
	expect(events).toEqual(clips);

	rejectFirst(new Error('read failed'));
	await Promise.resolve();
	expect(events).toEqual([...clips, 'first error']);
});
