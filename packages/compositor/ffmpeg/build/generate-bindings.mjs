import {execFileSync} from 'child_process';
import fs from 'fs';
import path from 'path';
import {PREFIX} from './const.mjs';

const isWindows = process.argv[2] === 'windows';
const isMusl = process.argv[2] === 'musl';

const messages = execFileSync(
	'cargo',
	[
		'build',
		'--locked',
		'--release',
		'--message-format=json-render-diagnostics',
		...(isWindows ? ['--target=x86_64-pc-windows-gnu'] : []),
	],
	{
		encoding: 'utf8',
		stdio: ['inherit', 'pipe', 'inherit'],
		maxBuffer: 16 * 1024 * 1024,
		env: {
			...process.env,
			// Override the compositor's parent Cargo config for this separate crate.
			CARGO_TARGET_DIR: path.join(process.cwd(), 'target'),
			FFMPEG_DIR: path.join(process.cwd(), PREFIX),
			CPATH:
				process.platform === 'darwin'
					? '/Applications/Xcode.app/Contents/Developer/Platforms/MacOSX.platform/Developer/SDKs/MacOSX.sdk/usr/include'
					: undefined,
			RUSTFLAGS: isMusl ? '-Ctarget-feature=-crt-static' : undefined,
		},
	},
);

// Cargo reports the output directory even on cache hits. Its layout changed in 1.100.
const outputs = messages
	.trim()
	.split('\n')
	.filter(Boolean)
	.map((line) => JSON.parse(line))
	.filter(
		(message) =>
			message.reason === 'build-script-executed' &&
			message.package_id.includes('ffmpeg-sys-next'),
	);

if (outputs.length !== 1) {
	throw new Error(
		`Expected one ffmpeg-sys-next build output, got ${outputs.length}`,
	);
}

const bindings = path.join(outputs[0].out_dir, 'bindings.rs');
if (fs.statSync(bindings).size === 0) {
	throw new Error(`Empty FFmpeg bindings: ${bindings}`);
}

fs.copyFileSync(bindings, 'bindings.rs');
console.log(bindings);
