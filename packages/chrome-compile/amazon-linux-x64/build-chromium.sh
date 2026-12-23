#!/bin/bash
set -euo pipefail

# =============================================================================
# build-chromium.sh — Build Chromium 159.0.8154.112 headless_shell (x86_64)
#
# Runs INSIDE the Docker container (Amazon Linux 2023).
# Targets Amazon Linux x64 — system libs bundled for self-contained deployment.
#
# SIMPLIFIED vs ARM64: No LLVM bootstrap needed — uses pre-built toolchain.
# =============================================================================

CHROME_VERSION="159.0.8154.112"
CHROMIUM_COMMIT="320e043c27115e490236803d38a3bac84239eff5"
DEPOT_TOOLS_COMMIT="4f03b64de807e57fa0c1168cb3e272237bc21511"

echo "========================================="
echo "Building Chromium $CHROME_VERSION headless_shell (Amazon Linux x86_64)"
echo "========================================="

# =============================================================================
# 1. Install depot_tools
# =============================================================================
echo ">>> Step 1: Install depot_tools"
export DEPOT_TOOLS_BOOTSTRAP_PYTHON3=0
cd /root
git clone https://chromium.googlesource.com/chromium/tools/depot_tools.git
export PATH="$PATH:/root/depot_tools"

# =============================================================================
# 2. Clone Chromium and checkout the target version
# =============================================================================
echo ">>> Step 2: Clone Chromium source and checkout $CHROME_VERSION"

git config --global http.postBuffer 524288000
git config --global user.email "build@localhost"
git config --global user.name "Build"

mkdir -p /root/chromium
cp /root/dot-gclient /root/chromium/.gclient
cd /root/chromium

echo "Cloning Chromium $CHROME_VERSION (shallow)..."
git clone --depth 1 --branch "$CHROME_VERSION" \
  https://chromium.googlesource.com/chromium/src.git src

cd src
echo "Verifying checkout..."
test "$(git rev-parse HEAD)" = "$CHROMIUM_COMMIT"
git log -1 --oneline

# =============================================================================
# 3. Pin depot_tools to the same revision as the macOS and Windows builds
# =============================================================================
echo ">>> Step 3: Check out depot_tools $DEPOT_TOOLS_COMMIT"
cd /root/depot_tools
git checkout "$DEPOT_TOOLS_COMMIT"
export DEPOT_TOOLS_UPDATE=0

# =============================================================================
# 4. Check the release version
# =============================================================================
echo ">>> Step 4: Verify chrome/VERSION"
cd /root/chromium/src
test "$(cut -d= -f2 chrome/VERSION | paste -sd . -)" = "$CHROME_VERSION"

# =============================================================================
# 5. gclient sync and runhooks
# =============================================================================
echo ">>> Step 5: gclient sync"
cd /root/chromium/src
gclient sync -D --no-history --shallow --force --reset
gclient runhooks
grep -F "LASTCHANGE=$CHROMIUM_COMMIT" build/util/LASTCHANGE

# Apply the same shared-memory CDP patch as the macOS build.
cd /root/chromium/src
git apply --check /root/remotion-shared-memory-v3.patch
git apply /root/remotion-shared-memory-v3.patch

# =============================================================================
# 5.5. Replace system Python 3.9 with Python 3.11 from vpython cache
# =============================================================================
echo ">>> Step 5.5: Fix Python version (AL2023 ships 3.9, Chromium needs 3.11+)"
VPYTHON3=$(find /root/.cache/vpython-root.0/store -name python3.11 -path "*/bin/python3.11" 2>/dev/null | head -1)
if [ -n "$VPYTHON3" ] && [ -x "$VPYTHON3" ]; then
  ln -sf "$VPYTHON3" /usr/local/bin/python3
  ln -sf "$VPYTHON3" /usr/local/bin/python
  ln -sf "$VPYTHON3" /usr/bin/python3
  echo "Linked Python 3.11 from vpython cache: $VPYTHON3"
  python3 --version
else
  echo "WARNING: Python 3.11 not found in vpython cache — build may fail on type|type syntax"
fi

# =============================================================================
# 6. Download pre-built LLVM/Clang (SIMPLIFIED — no bootstrap needed!)
# =============================================================================
echo ">>> Step 6: Download pre-built LLVM/Clang toolchain"
cd /root/chromium/src
python3 tools/clang/scripts/update.py

if [ ! -f "third_party/llvm-build/Release+Asserts/bin/clang" ]; then
  echo "ERROR: Pre-built clang not found!"
  exit 1
fi
echo "Pre-built clang installed successfully"

LLVM_LIB=/root/chromium/src/third_party/llvm-build/Release+Asserts/lib
mkdir -p /root/chromium/src/third_party/rust-toolchain/lib
cp -P "$LLVM_LIB"/libclang.so* /root/chromium/src/third_party/rust-toolchain/lib/ 2>/dev/null || true
export LIBCLANG_PATH=/root/chromium/src/third_party/rust-toolchain/lib

# =============================================================================
# 7. Verify Node.js x86_64
# =============================================================================
echo ">>> Step 7: Verify Node.js x86_64"
cd /root/chromium/src

if third_party/node/linux/node-linux-x64/bin/node --version 2>/dev/null; then
  echo "Bundled Node.js works: $(third_party/node/linux/node-linux-x64/bin/node --version)"
else
  NODE_VERSION=$(grep -E '^NODE_VERSION=' third_party/node/update_node_binaries | head -1 | cut -d'"' -f2)
  echo "Falling back to direct download of Node $NODE_VERSION (x64)..."
  cd third_party/node/linux
  rm -rf node-linux-x64
  wget -q "https://nodejs.org/dist/${NODE_VERSION}/node-${NODE_VERSION}-linux-x64.tar.gz" -O node-x64.tar.gz
  tar xzf node-x64.tar.gz
  mv "node-${NODE_VERSION}-linux-x64" node-linux-x64
  rm -f node-x64.tar.gz
  cd /root/chromium/src
fi

# =============================================================================
# 8. Install Java x86_64
# =============================================================================
echo ">>> Step 8: Install Java x86_64"
cd /root
if [ ! -d "/root/chromium/src/third_party/jdk/current/bin" ]; then
  rm -rf /root/chromium/src/third_party/jdk/current
  wget -q https://github.com/adoptium/temurin11-binaries/releases/download/jdk-11.0.15%2B10/OpenJDK11U-jre_x64_linux_hotspot_11.0.15_10.tar.gz
  tar zxf OpenJDK11U-jre_x64_linux_hotspot_11.0.15_10.tar.gz
  mv jdk-11.0.15+10-jre /root/chromium/src/third_party/jdk/current
  echo "Java installed"
else
  echo "Java already present"
fi

# =============================================================================
# 9. Build Ninja from source
# =============================================================================
echo ">>> Step 9: Build and install Ninja"

cd /root
git clone https://github.com/ninja-build/ninja.git -b v1.8.2
cd ninja
./configure.py --bootstrap
rm -f /root/depot_tools/ninja
ln -s /root/ninja/ninja /root/depot_tools/ninja

# =============================================================================
# 10. Set up build output directory
# =============================================================================
echo ">>> Step 10: Set up build directory"
mkdir -p /root/chromium/src/out/Headless
cp /root/args.gn /root/chromium/src/out/Headless/args.gn

# =============================================================================
# 11. Apply compatibility patches
# =============================================================================
echo ">>> Step 11: Apply compatibility patches"
cd /root/chromium/src

if ! grep -q 'F_LINUX_SPECIFIC_BASE' /usr/include/fcntl.h 2>/dev/null; then
  echo '#ifndef F_LINUX_SPECIFIC_BASE' >> /usr/include/fcntl.h
  echo '#define F_LINUX_SPECIFIC_BASE 1024' >> /usr/include/fcntl.h
  echo '#endif' >> /usr/include/fcntl.h
  echo '#define F_ADD_SEALS (F_LINUX_SPECIFIC_BASE + 9)' >> /usr/include/fcntl.h
  echo '#define F_GET_SEALS (F_LINUX_SPECIFIC_BASE + 10)' >> /usr/include/fcntl.h
  echo '#define F_SEAL_SEAL 0x0001' >> /usr/include/fcntl.h
  echo '#define F_SEAL_SHRINK 0x0002' >> /usr/include/fcntl.h
  echo '#define F_SEAL_GROW 0x0004' >> /usr/include/fcntl.h
  echo '#define F_SEAL_FUTURE_WRITE 0x0010' >> /usr/include/fcntl.h
  echo "Patched fcntl.h"
else
  echo "fcntl.h already has F_LINUX_SPECIFIC_BASE — no patch needed"
fi

if [ -f /root/chromium/src/v8/src/base/platform/platform-posix.cc ]; then
  if ! grep -q 'MFD_CLOEXEC' /root/chromium/src/v8/src/base/platform/platform-posix.cc; then
    sed -i '1i#define MFD_CLOEXEC 0x0001U' /root/chromium/src/v8/src/base/platform/platform-posix.cc
    echo "Patched platform-posix.cc with MFD_CLOEXEC"
  else
    echo "MFD_CLOEXEC already defined — no patch needed"
  fi
fi

# AL2023 ships Expat 2.11. Keep using the older ABI for Vercel images
# with pre-2.9 Expat, but allow these two deprecated Skia diagnostics.
if grep -q 'XML_ATTR_DEPRECATED("please use XML_GetCurrentLineNumber64' /usr/include/expat.h; then
  sed -i '/^#include <expat.h>/a #pragma clang diagnostic ignored "-Wdeprecated-declarations"' \
    third_party/skia/src/ports/SkFontMgr_android_parser.cpp \
    third_party/skia/src/xml/SkXMLParser.cpp
fi

for gn_file in content/gpu/BUILD.gn media/gpu/sandbox/BUILD.gn; do
  if [ -f "$gn_file" ] && grep -q '//build/config/linux/dri' "$gn_file"; then
    sed -i 's/configs += \[ "\/\/build\/config\/linux\/dri" \]/    configs += []/g' "$gn_file"
    echo "Patched DRI config in $gn_file"
  fi
done

# =============================================================================
# 12. Use Chromium's bundled Rust toolchain
# =============================================================================
echo ">>> Step 12: Use Chromium's bundled Rust toolchain"
cd /root/chromium/src

# gclient sync installed Chromium's own x86_64 Rust toolchain; keep it intact.
# Since Chromium 157, Blink depends on C++ headers generated by Crubit's
# cc_bindings_from_rs, a rustc driver that rejects crates compiled by any other
# rustc (E0514), so a rustup nightly can no longer replace the bundled rustc.
cat third_party/rust-toolchain/VERSION
third_party/rust-toolchain/bin/rustc -V

# =============================================================================
# 13. Fix GCC paths (Amazon Linux x64)
# =============================================================================
echo ">>> Step 13: Fix GCC paths"

# Amazon Linux uses x86_64-amazon-linux triplet; fallback to x86_64-redhat-linux
GCC_DIR=""
for triplet in x86_64-amazon-linux x86_64-redhat-linux; do
  if [ -d "/usr/lib/gcc/${triplet}" ]; then
    GCC_DIR=$(find /usr/lib/gcc/${triplet}/ -maxdepth 1 -type d | tail -1)
    break
  fi
done

if [ -n "$GCC_DIR" ] && [ -d "$GCC_DIR" ]; then
  export LIBRARY_PATH="${GCC_DIR}:${LIBRARY_PATH:-}"
  # Amazon Linux puts CRT objects in /usr/lib64/ (not /usr/lib/)
  ln -sf "${GCC_DIR}/crtbeginS.o" /usr/lib64/crtbeginS.o
  ln -sf "${GCC_DIR}/crtendS.o" /usr/lib64/crtendS.o
  echo "Linked GCC CRT objects from $GCC_DIR to /usr/lib64/"
else
  echo "WARNING: Could not find GCC directory"
fi

# =============================================================================
# 14. Generate build files and compile
# =============================================================================
echo ">>> Step 14: gn gen + autoninja"
cd /root/chromium/src

# depot_tools Python path fix — point to vpython3 Python 3.11
mkdir -p /root/depot_tools/.cipd_bin
ln -sf /usr/local/bin/python3 /root/depot_tools/.cipd_bin/python3
echo ".cipd_bin" > /root/depot_tools/python3_bin_reldir.txt

export LIBCLANG_PATH=/root/chromium/src/third_party/rust-toolchain/lib
export LD_LIBRARY_PATH="${LIBCLANG_PATH}:${LD_LIBRARY_PATH:-}"

gn gen out/Headless

# Compile the patched capture source first so a patch error surfaces within
# minutes instead of after the full browser compile. Ninja reuses the generated
# headers and objects in the headless_shell build below. gn prints unused-arg
# warnings on stdout too, so keep only object paths.
gn outputs out/Headless content/browser/devtools/protocol/page_handler.cc \
  | grep -E '^obj/.*\.o$' | tee /root/capture-object-targets.txt
xargs -r autoninja -C out/Headless < /root/capture-object-targets.txt

autoninja -C out/Headless headless_shell

# Exercise the private CDP commands and read the frame from POSIX shared memory.
python3 /root/probe-fast-path.py out/Headless/headless_shell

# =============================================================================
# 15. Strip binaries and package as chromium-headless-shell-amazon-linux2023-x64.zip
# =============================================================================
echo ">>> Step 15: Strip and package"
cd /root/chromium/src

for bin in out/Headless/headless_shell out/Headless/libEGL.so out/Headless/libGLESv2.so \
           out/Headless/libvk_swiftshader.so out/Headless/libvulkan.so.1; do
  # libEGL.so and libGLESv2.so can be zero-byte placeholders, which strip rejects.
  if [ -s "$bin" ]; then
    strip "$bin"
  fi
done

# Package into a self-contained directory with system libs bundled
OUTPUT_DIR="chromium-headless-shell-amazon-linux2023-x64"
mkdir -p "final/${OUTPUT_DIR}"
cp out/Headless/headless_shell "final/${OUTPUT_DIR}/"
cp out/Headless/libEGL.so "final/${OUTPUT_DIR}/"
cp out/Headless/libGLESv2.so "final/${OUTPUT_DIR}/"
cp out/Headless/libvk_swiftshader.so "final/${OUTPUT_DIR}/"
cp out/Headless/libvulkan.so.1 "final/${OUTPUT_DIR}/"
cp out/Headless/vk_swiftshader_icd.json "final/${OUTPUT_DIR}/"

# Bundle system shared libraries needed at runtime on Amazon Linux
for lib in libnss3.so libnssutil3.so libsoftokn3.so libnspr4.so libexpat.so.1 \
           libplc4.so libplds4.so libfreebl3.so libfreeblpriv3.so \
           libdbus-1.so.3 libsystemd.so.0; do
  if [ -f "/lib64/$lib" ]; then
    cp "/lib64/$lib" "final/${OUTPUT_DIR}/$lib"
  elif [ -f "/usr/lib64/$lib" ]; then
    cp "/usr/lib64/$lib" "final/${OUTPUT_DIR}/$lib"
  else
    echo "WARNING: $lib not found in /lib64/ or /usr/lib64/, skipping"
  fi
done

# Bundle libgcc_s (filename includes version, use glob)
for lib in /lib64/libgcc_s*.so.1 /usr/lib64/libgcc_s*.so.1; do
  if [ -f "$lib" ]; then
    cp "$lib" "final/${OUTPUT_DIR}/"
    echo "Bundled $(basename "$lib")"
    break
  fi
done

cd final
zip -r chromium-headless-shell-amazon-linux2023-x64.zip "${OUTPUT_DIR}"

echo ""
echo "========================================="
echo "BUILD COMPLETE!"
echo "Output: /root/chromium/src/final/chromium-headless-shell-amazon-linux2023-x64.zip"
echo "========================================="
