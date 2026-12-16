# Remotion Claude Code Plugin

The official [Remotion](https://www.remotion.dev/) Agent Plugin.

- **Make videos agentically** — Turn your idea into a video using your agent.
- **Make videos interactively** — Edit and animate like in a regular video editor.
- **Make videos programmatically** — Leverage web technology and own your video as code.

## Video Automation

- **Design systems** — Create a library of animated assets for your organization.
- **Batch rendering** — Render millions of videos on your own infrastructure.
- **Applications** — Publish a simple tool or a complex video editor.

## Get started

[Install the Remotion plugin for Claude Code](https://www.remotion.dev/docs/agents/claude-code-plugin). Start a new session in your project folder and describe the video you want to make.

```
/remotion:remotion-create Put the videos in my Downloads folder on a timeline in filename order.
```

```
/remotion:remotion-create Make a promo video for a record store.
```

```
/remotion:remotion-captions Add captions to ~/Downloads/IMG_0001.mov
```

## What changes in your project

When you ask Claude to create or edit a video, it can write React components, media assets and configuration files in your project. Creating a project installs dependencies and can initialize a Git repository. Adding components or upgrading packages can also change `package.json` and the lockfile.

Claude asks before registering an Element library in `remotion.config.ts`. Package upgrades leave your installed agent skills alone. This plugin does not install other plugins, marketplaces, skills or hooks.

## Docs

Read the [Remotion Agent Skills guide](https://www.remotion.dev/docs/agents/skills) for the full list of skills and example prompts.

## Development

This repository is generated from [`packages/claude-code-plugin`](https://github.com/remotion-dev/remotion/tree/main/packages/claude-code-plugin) and [`packages/skills`](https://github.com/remotion-dev/remotion/tree/main/packages/skills) in the Remotion monorepo. Changes made directly in this repository will be overwritten by the release pipeline. Report issues and contribute changes in [`remotion-dev/remotion`](https://github.com/remotion-dev/remotion).
