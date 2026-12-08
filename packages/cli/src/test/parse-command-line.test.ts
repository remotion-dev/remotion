import {expect, test} from 'bun:test';
import {parseCommandLine} from '../parse-command-line';

test('the --experimental-rspack flag is rejected in favor of --rspack', () => {
	expect(() => parseCommandLine({'experimental-rspack': true})).toThrow(
		'The --experimental-rspack flag has been removed. Use --rspack from now on.',
	);
});
