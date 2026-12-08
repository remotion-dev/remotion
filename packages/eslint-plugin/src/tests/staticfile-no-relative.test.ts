import rule from '../rules/staticfile-no-relative';
import {createRuleTester} from './create-rule-tester';

const ruleTester = createRuleTester({
	parser: '@typescript-eslint/parser',
	parserOptions: {
		ecmaFeatures: {
			jsx: true,
		},
	},
});

ruleTester.run('staticfile-no-relative', rule, {
	valid: [
		`
import {Img, staticFile} from 'remotion';

export const Re = () => {
  return (
    <Img src={staticFile("image.png")} />
  );
}
          `,
		`
import {Img, staticFile} from 'remotion';

export const LeadingSlash = () => {
  return (
    <Img src={staticFile("/image.png")} />
  );
}
          `,
		`
import {Img, staticFile} from 'remotion';

export const ColonInFilename = () => {
  return (
    <Img src={staticFile("f:logo.png")} />
  );
}
          `,
		`
import {Img, staticFile} from 'remotion';

export const FolderLikeFilename = () => {
  return (
    <Img src={staticFile("/homepage.png")} />
  );
}
          `,
	],
	invalid: [
		{
			code: `
import {staticFile} from 'remotion';

staticFile("./relative.png")
      `,
			errors: [
				{
					messageId: 'RelativePathStaticFile',
				},
			],
		},
		{
			code: `
import {staticFile} from 'remotion';

staticFile("./public/relative.png")
      `,
			errors: [
				{
					messageId: 'RelativePathStaticFile',
				},
			],
		},
		{
			code: `
import {staticFile} from 'remotion';

staticFile("public/relative.png")
      `,
			errors: [
				{
					messageId: 'PublicStaticFile',
				},
			],
		},
		{
			code: `
import {staticFile} from 'remotion';

staticFile("/Users/jonathanburger/remotion/packages/eslint-plugin")
      `,
			errors: [
				{
					messageId: 'AbsoluteStaticFile',
				},
			],
		},
		{
			code: `
import {staticFile} from 'remotion';

staticFile("F:/assets/image.png")
      `,
			errors: [
				{
					messageId: 'AbsoluteStaticFile',
				},
			],
		},
		{
			code: `
import {staticFile} from 'remotion';

staticFile("c:/assets/image.png")
      `,
			errors: [
				{
					messageId: 'AbsoluteStaticFile',
				},
			],
		},
		{
			code: String.raw`
import {staticFile} from 'remotion';

staticFile("\\\\server\\share\\image.png")
      `,
			errors: [
				{
					messageId: 'AbsoluteStaticFile',
				},
			],
		},
	],
});
