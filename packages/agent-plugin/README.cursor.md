# Remotion Agent Plugin

The official [Remotion](https://www.remotion.dev/) Agent Plugin.

- **Make videos agentically** — Turn your idea into a video using your agent.
- **Make videos interactively** — Edit and animate like in a regular video editor.
- **Make videos programmatically** — Leverage web technology and own your video as code.

## Video Automation

- **Design systems** — Create a library of animated assets for your organization.
- **Batch rendering** — Render millions of videos on your own infrastructure.
- **Applications** — Publish a simple tool or a complex video editor.

## Get started

In [GitHub Copilot CLI](https://www.remotion.dev/docs/agents/github-copilot-plugin), install Remotion from the Awesome Copilot marketplace.

```bash
copilot plugin install remotion@awesome-copilot
```

In [Grok Build](https://www.remotion.dev/docs/agents/grok-build-plugin), install Remotion from the [Grok Build Marketplace](https://cursor.com/marketplace/remotion) or clone the plugin locally.

```bash
mkdir -p ~/.cursor/plugins/local
git clone https://github.com/remotion-dev/grok-build-plugin.git ~/.cursor/plugins/local/remotion
```

Restart Grok Build after installing the plugin.

In either agent, describe the video you want to make.

```
Put the videos in my Downloads folder on a timeline in filename order.
```

```
Make a promo video for a record store.
```

```
Add captions to ~/Downloads/IMG_0001.mov
```

## Docs

Read the [Remotion Agent Skills guide](https://www.remotion.dev/docs/agents/skills) for the full list of skills and example prompts.

## Development

This repository is generated from [`packages/agent-plugin`](https://github.com/remotion-dev/remotion/tree/main/packages/agent-plugin) and [`packages/skills`](https://github.com/remotion-dev/remotion/tree/main/packages/skills) in the Remotion monorepo. Changes made directly in this repository will be overwritten by the release pipeline. Report issues and contribute changes in [`remotion-dev/remotion`](https://github.com/remotion-dev/remotion).
