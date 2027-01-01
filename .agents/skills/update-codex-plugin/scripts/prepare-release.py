#!/usr/bin/env python3
"""Prepare the Remotion Codex upload ZIP from a GitHub release tag."""

import argparse
import hashlib
import io
import json
import re
import subprocess
import tarfile
import tempfile
import zipfile
from pathlib import Path, PurePosixPath


def read_mcp_server(manifest, files):
    unsupported = {"plugin.json", "mcp.json", ".app.json", "hooks/hooks.json"}
    if unsupported.intersection(files) or any(key in manifest for key in ("apps", "hooks")):
        raise ValueError("Unexpected component in the Remotion Codex package")
    if "mcpServers" not in manifest and ".mcp.json" not in files:
        return None
    if manifest.get("mcpServers") != "./.mcp.json" or ".mcp.json" not in files:
        raise ValueError("Expected the Codex manifest to reference a packaged .mcp.json")
    url = "https://remotion.dev/mcp"
    config = json.loads(files[".mcp.json"])
    try:
        server = config["mcpServers"]["remotion"]
        server.setdefault("type", "http")
        extensions = server.pop("extensions", None)
    except (KeyError, TypeError, AttributeError) as error:
        raise ValueError("Expected a Remotion MCP server definition") from error
    if config != {"mcpServers": {"remotion": {"type": "http", "url": url}}}:
        raise ValueError("Expected .mcp.json to configure only the Remotion HTTP MCP server")
    if extensions is not None:
        try:
            auth = extensions["com.openai"]["auth"]
            scopes = auth.get("baseScopes", [])
        except (KeyError, TypeError, AttributeError) as error:
            raise ValueError("Expected OpenAI MCP authentication metadata") from error
        if (
            extensions != {"com.openai": {"auth": auth}}
            or auth.keys() - {"type", "client", "baseScopes"}
            or not isinstance(auth.get("type"), str)
            or auth.get("client") != {"mode": "dcr"}
            or not isinstance(scopes, list)
            or not all(isinstance(scope, str) for scope in scopes)
        ):
            raise ValueError("Expected public OAuth metadata with dynamic client registration")
    return url


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--version", help="Release version (defaults to the latest stable release)")
    args = parser.parse_args()

    def api(endpoint):
        result = subprocess.run(["gh", "api", endpoint], capture_output=True)
        if result.returncode:
            raise SystemExit(result.stderr.decode("utf-8", errors="replace"))
        return result.stdout

    version = args.version
    if version is None:
        version = json.loads(api("repos/remotion-dev/remotion/releases/latest"))[
            "tag_name"
        ]
    version = version.removeprefix("v")
    if not re.fullmatch(r"\d+\.\d+\.\d+", version):
        raise ValueError("Expected a stable Remotion version such as 4.0.534")

    repo = "remotion-dev/codex-plugin"
    commit = json.loads(api(f"repos/{repo}/commits/v{version}"))["sha"]
    files = {}
    with tarfile.open(fileobj=io.BytesIO(api(f"repos/{repo}/tarball/{commit}"))) as archive:
        for entry in archive:
            parts = PurePosixPath(entry.name).parts[1:]
            if not parts or entry.isdir():
                continue
            if not entry.isfile() or ".." in parts:
                raise ValueError(f"Unexpected archive entry: {entry.name}")
            files["/".join(parts)] = archive.extractfile(entry).read()

    manifest = json.loads(files[".codex-plugin/plugin.json"])
    if manifest.get("name") != "remotion" or manifest.get("version") != version:
        raise ValueError("The tagged Codex manifest does not match the requested release")
    if manifest.get("skills") != "./skills/":
        raise ValueError("The skill layout changed; review the packaging workflow")
    mcp_server_url = read_mcp_server(manifest, files)

    pending = [manifest.get("interface", {}), manifest.get("extensions", {})]
    while pending:
        value = pending.pop()
        if isinstance(value, dict):
            pending.extend(value.values())
        elif isinstance(value, list):
            pending.extend(value)
        elif isinstance(value, str) and value.startswith("./"):
            relative = PurePosixPath(value[2:])
            if relative.is_absolute() or ".." in relative.parts:
                raise ValueError(f"Invalid manifest path: {value}")
            if str(relative) not in files:
                raise ValueError(f"Missing listing asset in the tagged package: {value}")

    skill_paths = sorted(path for path in files if path.endswith("/SKILL.md"))
    if not skill_paths or any(
        not path.startswith("skills/") or len(PurePosixPath(path).parts) != 3
        for path in skill_paths
    ):
        raise ValueError("Expected discoverable skills directly inside skills/<name>/")
    for path in skill_paths:
        text = files[path].decode("utf-8")
        match = re.match(r"\A---\r?\n(.*?)\r?\n---", text, re.S)
        if not match or not re.search(
            rf"^version:\s*{re.escape(version)}\s*$", match[1], re.M
        ):
            raise ValueError(f"Skill version does not match {version}: {path}")

    output = Path(tempfile.mkdtemp(prefix=f"remotion-codex-{version}-"))
    staging = output / "remotion"
    zip_path = output / f"remotion-{version}.zip"
    with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as archive:
        for name, contents in sorted(files.items()):
            relative = PurePosixPath(name)
            if relative.is_absolute() or ".." in relative.parts:
                raise ValueError(f"Invalid package path: {name}")
            target = staging / name
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(contents)
            archive.writestr(name, contents)

    report = {
        "version": version,
        "source_commit": commit,
        "source_url": f"https://github.com/{repo}/tree/{commit}",
        "staging_directory": str(staging),
        "zip_path": str(zip_path),
        "zip_sha256": hashlib.sha256(zip_path.read_bytes()).hexdigest(),
        "file_count": len(files),
        "skills": [PurePosixPath(path).parts[1] for path in skill_paths],
        "mcp_server_url": mcp_server_url,
    }
    (output / "preparation.json").write_text(json.dumps(report, indent=2) + "\n")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
