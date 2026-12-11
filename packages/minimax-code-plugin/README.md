# Remotion plugin for MiniMax Code

Create and edit Remotion videos in MiniMax Code with the Remotion Agent Skills and MCP server.

## Installation

Clone the plugin into MiniMax Code's local plugins directory.

```sh
mkdir -p "${MINIMAX_DATA_DIR:-$HOME/.minimax}/plugins"
git clone https://github.com/remotion-dev/minimax-code-plugin.git "${MINIMAX_DATA_DIR:-$HOME/.minimax}/plugins/remotion"
mcode plugin list
```

## Updating

Pull the latest plugin release into your local installation.

```sh
git -C "${MINIMAX_DATA_DIR:-$HOME/.minimax}/plugins/remotion" pull --ff-only
```

## Development

Remotion builds this plugin from the monorepo on each release. To contribute changes, use [`packages/minimax-code-plugin`](https://github.com/remotion-dev/remotion/tree/main/packages/minimax-code-plugin) for the plugin or [`packages/skills`](https://github.com/remotion-dev/remotion/tree/main/packages/skills) for the skills.
