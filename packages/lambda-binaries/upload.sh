#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"

if [ "$#" -gt 1 ] || { [ "$#" -eq 1 ] && [ "$1" != "--test" ]; }; then
    echo "Usage: bash upload.sh [--test]" >&2
    exit 1
fi

account=$(aws sts get-caller-identity --query Account --output text)
if [ "$account" != "678892195805" ]; then
    echo "Expected the Remotion AWS account (678892195805), got $account." >&2
    exit 1
fi

version=$(bun -p 'require("./binaries.json").version')
layers=(chromium fonts emoji-apple emoji-google cjk)
checksums=()
for layer in "${layers[@]}"; do
    archive="out/remotion-layer-$layer-v$version-arm64.zip"
    unzip -tq "$archive"
    checksum=$(bun -e '
        const [layer, path] = process.argv.slice(1);
        const expected = require("./binaries.json").layers[layer];
        const file = Bun.file(path);
        const hash = new Bun.CryptoHasher("sha256").update(await file.arrayBuffer()).digest("hex");
        if (file.size !== expected.size || hash !== expected.sha256) {
            throw new Error(path + " does not match binaries.json");
        }
        console.log(Buffer.from(hash, "hex").toString("base64"));
    ' "$layer" "$archive")
    checksums+=("$checksum")
done

if [ "${1:-}" = "--test" ]; then
    regions=(eu-central-1)
else
    regions=(eu-central-1 eu-central-2 eu-west-1 eu-west-2 eu-west-3 eu-south-1 eu-north-1 us-east-1 us-east-2 us-west-1 us-west-2 af-south-1 ap-south-1 ap-east-1 ap-southeast-1 ap-southeast-2 ap-northeast-1 ap-northeast-2 ap-northeast-3 ap-southeast-4 ap-southeast-5 ca-central-1 sa-east-1)
fi

for region in "${regions[@]}"; do
    for i in "${!layers[@]}"; do
        layer=${layers[$i]}
        archive="remotion-layer-$layer-v$version-arm64.zip"
        object=(--region "$region" --bucket "remotionlambda-binaries-$region" --key "$archive")
        if existing=$(aws s3api head-object "${object[@]}" --checksum-mode ENABLED --query ChecksumSHA256 --output text 2>/dev/null); then
            if [ "$existing" != "${checksums[$i]}" ]; then
                echo "Refusing to replace $archive in $region with different contents." >&2
                exit 1
            fi
            echo "Verified existing $archive in $region"
            continue
        fi
        echo "Uploading $archive to $region"
        aws s3api put-object "${object[@]}" --body "out/$archive" --if-none-match '*' \
            --checksum-sha256 "${checksums[$i]}" --content-type application/zip
    done
done
