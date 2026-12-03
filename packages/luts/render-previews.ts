import {mkdirSync} from 'node:fs';
import path from 'node:path';
import {$} from 'bun';
import {looks} from './generate';

const samples = [
	{
		name: 'street',
		input: [
			'-i',
			'https://remotion.media/disco-light-show/zurich-bahnhofstrasse.jpg',
		],
		filter: 'crop=4003:2252:0:450,scale=1280:720',
	},
	{
		name: 'sunset',
		input: ['-i', 'https://remotion.media/transition-bg-pink.jpg'],
		filter: 'scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720',
	},
	{
		name: 'city',
		input: ['-i', 'https://remotion.media/transition-bg-blue.jpg'],
		filter: 'scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720',
	},
];

const cubeDir = path.join(import.meta.dir, 'generated');
const outDir = path.join(cubeDir, 'previews');
mkdirSync(outDir, {recursive: true});

for (const sample of samples) {
	const original = path.join(outDir, `original-${sample.name}.jpg`);
	await $`ffmpeg -v error -y ${sample.input} -frames:v 1 -vf ${sample.filter} -q:v 3 ${original}`;
	for (const look of looks) {
		const cube = path.join(cubeDir, `${look.slug}.cube`);
		await $`ffmpeg -v error -y ${sample.input} -frames:v 1 -vf ${`${sample.filter},lut3d=file=${cube}`} -q:v 3 ${path.join(outDir, `${look.slug}-${sample.name}.jpg`)}`;
	}
}
