"""Release-only Authenticode signing. Never sign in a checkout or on a build host."""

import argparse
import hashlib
import json
import os
import re
import shutil
import ssl
import struct
import subprocess
import tempfile
import zipfile
from pathlib import Path

PINS = json.loads(Path(__file__).with_name("windows-signing.json").read_text())
SIGNING_DIR = Path.home() / ".remotion" / "windows-signing"
JSIGN_JAR = Path(os.environ.get("JSIGN_JAR", SIGNING_DIR / "jsign-7.7.jar"))
RUNTIME = Path(os.environ.get("REMOTION_WINDOWS_RUNTIME", SIGNING_DIR / "runtime"))
COMPOSITOR = {"remotion.exe", *PINS["ffmpeg"], *PINS["runtime"]}
# The old zlib was the only library that imported this runtime.
ARCHIVE_INPUTS = COMPOSITOR | {"msvcr100.dll"}
METADATA = {"LICENSE.md", "README.md", "index.d.ts", "index.js", "index.mjs", "package.json"}
SHELL = "chrome-headless-shell-win64"
ZIP = "chromium-headless-shell-win64.zip"
CHROMIUM = {
    "chrome-headless-shell.exe",
    "dxcompiler.dll",
    "libEGL.dll",
    "libGLESv2.dll",
    "vk_swiftshader.dll",
    "vulkan-1.dll",
}
CHROME_FILES = (
    CHROMIUM
    | PINS["microsoft"].keys()
    | {
        "icudtl.dat",
        "LICENSE.headless_shell",
        "vk_swiftshader_icd.json",
    }
)

# Microsoft PKI repository. Keep trust independent of the certificates in the PE.
ROOTS = {
    "pkiops/certs/microsoft%20identity%20verification%20root%20certificate%20authority%202020.crt": "5367f20c7ade0e2bca790915056d086b720c33c1fa2a2661acf787e3292e1270",
    "pki/certs/MicRooCerAut_2010-06-23.crt": "df545bf919a2439c36983b54cdfc903dfa4f37d3996d8d84b4c31eec6f3c163e",
    "pki/certs/MicRooCerAut2011_2011_03_22.crt": "847df6a78497943f27fc72eb93f9a637320a02b561d0a91b09e87a7807ed7c61",
}


def sha256(file):
    return hashlib.sha256(file.read_bytes()).hexdigest()


def require_digest(file, expected):
    if sha256(file) != expected:
        raise ValueError(f"Unexpected SHA-256 for {file}")


def check_layout(folder, expected):
    actual = set()
    for file in folder.iterdir():
        if file.is_symlink() or not file.is_file():
            raise ValueError(f"Unexpected entry: {file}")
        actual.add(file.name)
    if actual != expected:
        raise ValueError(f"Missing or unexpected files in {folder}: {sorted(actual ^ expected)}")


def check_signing_tools():
    missing = [tool for tool in ("java", "az", "osslsigncode", "curl") if not shutil.which(tool)]
    if missing:
        raise RuntimeError(f"Missing {', '.join(missing)}. See scripts/windows-signing.md")
    require_digest(JSIGN_JAR, "61045bff112a523422fc0a8aa90b45c3606666608ad07b180809adc25dea4db1")


def get_signing_token():
    token = subprocess.check_output(
        [
            "az",
            "account",
            "get-access-token",
            "--resource",
            "https://codesigning.azure.net",
            "--query",
            "accessToken",
            "--output",
            "tsv",
            "--only-show-errors",
        ],
        text=True,
    ).strip()
    if not token:
        raise ValueError("Azure CLI did not return an Artifact Signing access token")
    return token


def check_setup(target):
    check_signing_tools()
    # macOS can have /usr/bin/java without an installed runtime.
    subprocess.run(["java", "-version"], check=True)
    subprocess.run(["osslsigncode", "--version"], stdout=subprocess.DEVNULL, check=True)
    if target == "compositor":
        # build.ts skips the Rust build when Cargo is missing.
        subprocess.run(["cargo", "--version"], check=True)
        check_layout(RUNTIME, set(PINS["runtime"]))
        package = Path(__file__).resolve().parents[1] / "packages" / "compositor-win32-x64-msvc"
        for name, digest in PINS["runtime"].items():
            require_digest(RUNTIME / name, digest)
        for name, digest in PINS["ffmpeg"].items():
            require_digest(package / name, digest)
    get_signing_token()
    print(f"{target} signing prerequisites and Azure login checked. No files signed.")


def sign(folder, names):
    # Refuse to overwrite an embedded signature, including one with a broken table.
    for name in names:
        with (folder / name).open("rb") as f:
            if f.read(2) != b"MZ":
                raise ValueError(f"Expected a Windows binary: {name}")
            f.seek(0x3C)
            f.seek(struct.unpack("<I", f.read(4))[0])
            header = f.read(176)
            # PE32+ optional header starts at 24. Certificate directory is entry 4.
            if header[:6] != b"PE\0\0\x64\x86" or header[24:26] != b"\x0b\x02":
                raise ValueError(f"Expected a Windows x64 PE32+ file: {name}")
            if header[168:176] != bytes(8):
                raise ValueError(f"Unexpected existing signature on {name}")

    check_signing_tools()
    # Never pass the bearer token on the command line or export it to other steps.
    env = {
        key: os.environ[key]
        for key in ("HOME", "JAVA_HOME", "LANG", "PATH", "TMPDIR")
        if key in os.environ
    }
    env["JSIGN_AZURE_ACCESS"] = get_signing_token()
    subprocess.run(
        [
            "java",
            "-jar",
            JSIGN_JAR.resolve(),
            "--storetype",
            "TRUSTEDSIGNING",
            "--keystore",
            "swn.codesigning.azure.net",
            "--alias",
            "remotionag/remotionwindows",
            "--storepass",
            "env:JSIGN_AZURE_ACCESS",
            "--alg",
            "SHA-256",
            "--tsaurl",
            "http://timestamp.acs.microsoft.com",
            "--tsmode",
            "RFC3161",
            *[folder / name for name in sorted(names)],
        ],
        env=env,
        check=True,
    )


def verify(folder, remotion, vendors):
    with tempfile.TemporaryDirectory() as tmp:
        roots = Path(tmp) / "microsoft.pem"
        with roots.open("w") as pem:
            for url, expected in ROOTS.items():
                der = subprocess.check_output(
                    [
                        "curl",
                        "-fsSL",
                        "--proto",
                        "=https",
                        "--retry",
                        "2",
                        "https://www.microsoft.com/" + url,
                    ]
                )
                if hashlib.sha256(der).hexdigest() != expected:
                    raise ValueError(f"Unexpected Microsoft root: {url}")
                pem.write(ssl.DER_cert_to_PEM_cert(der))

        for name in sorted(remotion | vendors.keys()):
            file = folder / name
            if name in vendors:
                require_digest(file, vendors[name])
            result = subprocess.run(
                [
                    "osslsigncode",
                    "verify",
                    "-CAfile",
                    roots,
                    "-TSA-CAfile",
                    roots,
                    "-in",
                    file,
                    "-verbose",
                ],
                check=False,
                stdout=subprocess.PIPE,
                stderr=subprocess.STDOUT,
                text=True,
            )
            # osslsigncode can succeed on just one of multiple signatures. Check
            # every signature, its timestamp and both revocation checks.
            signatures = result.stdout.split("Signature Index: ")[1:]
            if result.returncode or not signatures:
                raise ValueError(f"Signature verification failed for {name}:\n{result.stdout}")
            for signature in signatures:
                if not re.search(r"Message digest algorithm\s+: SHA256\n", signature):
                    raise ValueError(f"Expected SHA-256 on {name}")
                if (
                    name in remotion
                    and "Subject: CN=Remotion AG,O=Remotion AG,"
                    not in signature.split("Countersignatures:")[0]
                ):
                    raise ValueError(f"Unexpected publisher for {name}")
                for check in (
                    "Signature",
                    "Signature CRL",
                    "Timestamp Server Signature",
                    "Timestamp Server Signature CRL",
                ):
                    if f"{check} verification: ok" not in signature.splitlines():
                        raise ValueError(f"{check} verification failed for {name}")
            print(f"Verified {name}")


def stage_compositor(source, output):
    check_layout(RUNTIME, set(PINS["runtime"]))
    # Do not give a newly added executable signing access by globbing the package.
    native = {f.name for f in source.iterdir() if f.suffix.lower() in (".dll", ".exe")}
    if native != ARCHIVE_INPUTS:
        raise ValueError(f"Review changed compositor inputs: {sorted(native ^ ARCHIVE_INPUTS)}")
    output.mkdir()
    for name in COMPOSITOR | METADATA:
        file = (RUNTIME if name in PINS["runtime"] else source) / name
        if file.is_symlink() or not file.is_file():
            raise ValueError(f"Expected regular file: {file}")
        shutil.copyfile(file, output / name)
    for name, digest in {**PINS["ffmpeg"], **PINS["runtime"]}.items():
        require_digest(output / name, digest)
    # set-version.ts commits the freshly built compositor before publishing.
    version = json.loads((output / "package.json").read_text())["version"]
    committed = subprocess.check_output(
        [
            "git",
            "show",
            f"refs/tags/v{version}:packages/compositor-win32-x64-msvc/remotion.exe",
        ]
    )
    require_digest(output / "remotion.exe", hashlib.sha256(committed).hexdigest())
    sign(output, COMPOSITOR)


def file_manifest(folder):
    return {
        f.name: {"bytes": f.stat().st_size, "sha256": sha256(f)} for f in sorted(folder.iterdir())
    }


def verify_compositor(staging, package):
    check_layout(package, COMPOSITOR | METADATA)
    for name in COMPOSITOR | METADATA:
        if name == "package.json":
            # Bun may normalize package.json when packing.
            if json.loads((package / name).read_text()) != json.loads((staging / name).read_text()):
                raise ValueError("Packed package.json differs from staging")
        else:
            require_digest(package / name, sha256(staging / name))
    verify(package, COMPOSITOR, {})


def chromium(inputs, expected, output):
    # The EC2 machine produces an unsigned intermediate and never gets Azure access.
    if output.exists():
        raise FileExistsError(output)
    with tempfile.TemporaryDirectory(dir=output.parent) as tmp:
        work = Path(tmp)
        source = work / "unsigned.zip"
        shutil.copyfile(inputs / "unsigned.zip", source)
        require_digest(source, expected)
        manifest = json.loads((inputs / "manifest.json").read_text())
        package = work / SHELL
        with zipfile.ZipFile(source) as z:
            if sorted(z.namelist()) != sorted(f"{SHELL}/{name}" for name in CHROME_FILES):
                raise ValueError("Unexpected Chromium ZIP layout. Review the complete file list.")
            z.extractall(work)
        if file_manifest(package) != manifest["files"]:
            raise ValueError("Unsigned Chromium manifest does not match the archive")
        for name, digest in PINS["microsoft"].items():
            require_digest(package / name, digest)
        sign(package, CHROMIUM)

        release = work / "release"
        release.mkdir()
        archive = release / ZIP
        manifest["files"] = file_manifest(package)
        with zipfile.ZipFile(archive, "w") as z:
            for f in sorted(package.iterdir()):
                info = zipfile.ZipInfo.from_file(f, f"{SHELL}/{f.name}")
                info.external_attr = (0o755 if f.suffix in (".exe", ".dll") else 0o644) << 16
                z.writestr(info, f.read_bytes(), compress_type=zipfile.ZIP_DEFLATED)
        extracted = work / "extracted"
        with zipfile.ZipFile(archive) as z:
            z.extractall(extracted)
        check_layout(extracted / SHELL, CHROME_FILES)
        if file_manifest(extracted / SHELL) != manifest["files"]:
            raise ValueError("Final Chromium archive differs from staging")
        verify(extracted / SHELL, CHROMIUM, PINS["microsoft"])
        (release / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")
        digest = sha256(archive)
        (release / "SHA256SUMS").write_text(f"{digest}  {ZIP}\n")
        size = archive.stat().st_size
        release.rename(output)
        print(f"{output / ZIP}: {size} bytes, SHA-256 {digest}")


if __name__ == "__main__":
    # Keep tools installed for this signer out of the rest of the release process.
    local_bin = SIGNING_DIR / "bin"
    if local_bin.is_dir():
        os.environ["PATH"] = str(local_bin) + os.pathsep + os.environ.get("PATH", os.defpath)
    cli = argparse.ArgumentParser(description=__doc__)
    commands = cli.add_subparsers(dest="command", required=True)
    check = commands.add_parser("check", help="Check prerequisites without signing or publishing")
    check.add_argument("target", choices=["compositor", "chromium"])
    stage = commands.add_parser("stage-compositor")
    stage.add_argument("source", type=Path)
    stage.add_argument("output", type=Path)
    packed = commands.add_parser("verify-compositor")
    packed.add_argument("staging", type=Path)
    packed.add_argument("package", type=Path)
    browser = commands.add_parser("chromium")
    browser.add_argument("inputs", type=Path)
    browser.add_argument("sha256")
    browser.add_argument("output", type=Path)
    args = cli.parse_args()
    if args.command == "check":
        try:
            check_setup(args.target)
        except subprocess.CalledProcessError as error:
            raise SystemExit(f"Signing check failed for {error.cmd[0]}. See scripts/windows-signing.md.")
        except (OSError, RuntimeError, ValueError) as error:
            raise SystemExit(str(error))
    elif args.command == "stage-compositor":
        stage_compositor(args.source, args.output)
    elif args.command == "verify-compositor":
        verify_compositor(args.staging, args.package)
    else:
        chromium(args.inputs, args.sha256, args.output)
