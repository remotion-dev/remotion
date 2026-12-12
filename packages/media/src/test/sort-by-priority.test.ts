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

test('runs the next waiter after a running waiter fails', async () => {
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

	// Occupy the other slots so the second read has to wait for the failure.
	let otherReads = 0;
	let release: () => void = () => {};
	const pending = new Promise<void>((resolve) => {
		release = resolve;
	});
	for (let i = 0; i < 5; i++) {
		waitForTurn({
			getPriority: () => 0,
			fn: () => {
				otherReads++;
				return pending;
			},
			onDone: (_, next) => next(),
			onError: (err) => {
				throw err;
			},
		});
	}

	waitForTurn({
		getPriority: () => 0,
		fn: () => Promise.resolve('second'),
		onDone: (_, next) => {
			events.push('second done');
			next();
		},
		onError: () => {
			events.push('second error');
		},
	});

	await Promise.resolve();
	expect(otherReads).toBe(5);
	expect(events).toEqual([]);
	rejectFirst(new Error('read failed'));
	await new Promise((resolve) => setTimeout(resolve, 0));

	release();
	expect(events).toEqual(['first error', 'second done']);
});
