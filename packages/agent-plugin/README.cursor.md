# Remotion Agent Plugin

The official portable [Remotion](https://www.remotion.dev/) Agent Plugin. It
teaches compatible coding agents how to create videos with React, including
animations, audio, captions, 3D, transitions, charts, text effects, and
rendering.

## Install

Install Remotion from a compatible Agent Plugins marketplace, such as GitHub Copilot or Grok Build.

### Google Antigravity

Run this command in a terminal to install the plugin or update it to the latest release.

```bash
agy plugin install https://github.com/remotion-dev/agent-plugin
```

Run `agy plugin list` to verify the installation.

### Grok Build

To install locally in the Grok Build editor, clone the plugin repository.

```bash
git clone https://github.com/remotion-dev/grok-build-plugin.git ~/.cursor/plugins/local/remotion
```

Restart the editor after installing the local plugin.

## Development

This repository is generated from the
[`packages/agent-plugin`](https://github.com/remotion-dev/remotion/tree/main/packages/agent-plugin)
package in the Remotion monorepo. Changes made directly in this repository will
be overwritten by the release pipeline.

Please report issues and contribute changes in the
[`remotion-dev/remotion`](https://github.com/remotion-dev/remotion) repository.
