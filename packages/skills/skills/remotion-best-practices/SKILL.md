---
name: remotion-best-practices
description: Router for all Remotion skills
version: 4.0.550
---

## Preserve user changes

Only change project files for work the user requests. Explain any required dependency or configuration changes before applying them. Leave agent settings, plugins, marketplaces, installed skills and hooks alone.

Users may make edits in the code outside of the conversation.

If you detect a surprising change made in the meanwhile, don't overwrite it, assume it was intentional or ask for confirmation.

## Creating a video

If the user asks to make, create, or build a new video or composition, load [Create a new Remotion video](./remotion-create/SKILL.md), whether or not a Remotion project already exists.

## New project setup

If the user requests a new project, load [Create a new Remotion project](./remotion-create/SKILL.md).

## React Markup Best Practices

If you are writing Remotion React Markup, load [Remotion Markup Best Practices](./remotion-markup/SKILL.md)

## Elements

To install Elements, reusable video components from Element libraries, load [Elements](./remotion-elements/SKILL.md).
Also load it when given an Element page URL or an Element library URL.

## Maps

For static maps, animated routes and markers, geographic explainers, Mapbox, MapLibre, MapTiler, GeoJSON, or 3D geographic flyovers, load [Remotion Maps](./remotion-maps/SKILL.md).

## Multimedia

For achieving multimedia tasks in the browser, such as trimming, cropping videos, or getting metadata from them, load [Remotion Multimedia](./remotion-multimedia/SKILL.md)

For video matting, background removal, or placing content behind a subject,
load [Remotion Markup](./remotion-markup/SKILL.md).

## Interactivity

New markup is editable in Studio by default. When writing or restructuring markup, load [Interactivity Best Practices](./remotion-interactivity/SKILL.md).

## Timeline markers

When the user asks to add or inspect timeline markers, resolve Studio comments, or work through video feedback until no markers remain, read [Timeline markers](./remotion-studio/markers.md).

## Open the preview

When creating or editing a video, you SHOULD open Studio once the project can run, so the user can preview changes and steer.

### If you are using Grok Build

Run Studio without `--no-open` so it opens the browser automatically:

```bash
npx remotion studio
```

### If you are using another agent client with an in-app browser

You can use the command above to let Studio open the browser, or run:

```bash
npx remotion studio --no-open
```

This will start a long-running process and print the server URL for the preview.  
If the server is already started, it will print the URL.
If you use `--no-open`, open the exact printed URL in the in-app browser and verify that Studio loads. Once a composition exists, verify that its video preview loads. If you cannot open it there, run Studio without `--no-open`.
You can visit a specific composition by navigating to `/[composition-id]`, for example `http://localhost:3000/MapAnimation`.

:::note
The Studio supports WebMCP tools.
:::

### If you do not have an in-app browser

This will open the Studio in the browser or refocus it if it is already open.

```bash
npx remotion studio
```

### More options

To launch a project in Remotion Studio, open its exact local URL, or configure Studio CLI flags, load [Remotion Studio](./remotion-studio/SKILL.md).

## Render the video

Only render if the user is very explicit in asking for it.  
E.g. "Render the video", "Export", "Give me the MP4".

The preview also has a more intuitive rendering interface, so consider using it instead of the command line for rendering.

```
npx remotion render
```

For more options, see [Rendering](./remotion-render/SKILL.md).

For advanced rendering beyond simple `npx remotion render`, see: [Rendering Best Practices](./remotion-render/SKILL.md)

## Captions

When working with Captions, load [Remotion Captions](./remotion-captions/SKILL.md).

## Creating a SaaS, automation or application

Use the [Remotion SaaS skill](./remotion-saas/SKILL.md) for knowledge about Remotion-powered SaaS apps, such as `<Player>`, rendering on Lambda, Vercel, Cloudflare, via Express.js, client-side rendering, or for finding the right SaaS template.

## Looking up Remotion APIs and documentation

To find and read current Remotion documentation, load [Remotion Docs](./remotion-docs/SKILL.md).

## Licensing

For Remotion license information, FAQs, terms, checkout, or project team management, load [Remotion License](./remotion-license/SKILL.md).

## Upgrading

When the user asks to upgrade Remotion and related packages, load [Remotion Upgrade](./remotion-upgrade/SKILL.md).

## Deploy Remotion Studio

When the user asks to host Remotion Studio or share it via a URL, run `bunx remotion bundle` (`npx remotion bundle` for npm) from the project root. Publish the resulting `build/` directory to a static host.

For Vercel, Netlify, or GitHub Pages setup, see [Deploy Remotion Studio as a static site](https://www.remotion.dev/docs/studio/deploy-static).
