# Remotion Element Library

Use this React Router and Tailwind CSS starter to build your own [Element Library](https://www.remotion.dev/docs/elements/libraries).

## What is included

- A static website with a gallery, a page for each Element, and a caption-style picker.
- An authoring Studio for building and previewing Elements.
- Four example Elements to copy from.
- Lint rules that keep Elements self-contained and editable in Studio.
- Scripts that render preview videos and upload them to S3-compatible storage.
- A Markdown version of each page, so agents can browse and install Elements.

## Commands

The commands use npm. pnpm, Yarn, and Bun also work.

```sh
npm install
npm run dev              # Website
npm run remotion:studio  # Authoring Studio
npm run lint
npm run render-previews
npm run upload-previews
npm run build
npm run preview          # Serve the build locally
npx remotion render      # Export a composition
npx remotion upgrade     # Upgrade Remotion
```

## Deploy

Publish `build/client` to a static host. Remotion Studio embeds Element Libraries in an iframe, so serve the website with HTTPS and allow other sites to embed it.

## Learn more

- [Element best practices](https://www.remotion.dev/docs/elements/creating)
- [Interactivity](https://www.remotion.dev/docs/studio/interactivity)
- [Library integration guide](https://www.remotion.dev/docs/elements/libraries)

## License

The [license terms](https://www.remotion.dev/license) for Remotion apply. Choose a license for the Elements you publish.
