#!/bin/bash
# Usage: bash prepare-windows-runtime.sh NEW_OUTPUT_DIRECTORY
# Apple silicon macOS, Xcode command line tools and MacPorts x86_64-w64-mingw32
# GCC 15.1.0, binutils 2.44, headers, CRT and winpthreads 12.0.0.
set -euo pipefail
umask 077
export PATH=/opt/local/bin:/usr/bin:/bin LC_ALL=C

output=${1:?Supply a new directory for the six unsigned Windows DLLs}
[[ "$output" = /* ]] || output="$PWD/$output"
if [[ -e "$output" || -L "$output" ]]; then
	echo "Output already exists: $output" >&2
	exit 1
fi
work=$(mktemp -d "${TMPDIR:-/tmp}/remotion-runtime.XXXXXXXX")
trap 'rm -rf "$work"' EXIT
cd "$work"

fetch() {
	curl --proto '=https' -fsSL --retry 2 "$1" -o "$2"
	printf '%s  %s\n' "$3" "$2" | shasum -a 256 -c -
}

# Debian 12's POSIX runtime exports __cxa_thread_atexit, required by avfilter.
pool=https://deb.debian.org/debian/pool/main
fetch "$pool/g/gcc-mingw-w64/gcc-mingw-w64-x86-64-posix-runtime_12.2.0-14+deb12u1+25.2+b1_amd64.deb" gcc.deb \
	27ecea7578d44dc4fdd34765e0b61d3d4e299b367ff16d41ddfdbacd92fb3568
fetch "$pool/m/mingw-w64/mingw-w64-x86-64-dev_10.0.0-3_all.deb" mingw.deb \
	6dc1360a4e643670c59b6056647af4ff9a3c254def43fc80e7922a25297fe7a1
mkdir runtime
bsdtar -xOf gcc.deb data.tar.xz | bsdtar -xf - \
	./usr/lib/gcc/x86_64-w64-mingw32/12-posix/{libgcc_s_seh-1,libssp-0,libstdc++-6}.dll
bsdtar -xOf mingw.deb data.tar.xz | bsdtar -xf - ./usr/x86_64-w64-mingw32/lib/libwinpthread-1.dll
cp usr/lib/gcc/x86_64-w64-mingw32/12-posix/*.dll usr/x86_64-w64-mingw32/lib/libwinpthread-1.dll runtime/
x86_64-w64-mingw32-strip --strip-unneeded --preserve-dates runtime/*.dll

# Build zlib against the Windows Universal CRT to remove the MSVCR100 dependency.
fetch 'https://github.com/madler/zlib/releases/download/v1.4/zlib-1.4.tar.gz' zlib.tar.gz \
	02dd159783677a749c04adbdd02b55b8a2bcc7e054f51b76b549199a916ad584
tar -xf zlib.tar.gz
SOURCE_DATE_EPOCH=1793836800 make -C zlib-1.4 -j4 -f win32/Makefile.gcc PREFIX=x86_64-w64-mingw32- \
	CFLAGS='-O2 -Wall -Wextra -fstack-protector-strong -D_FORTIFY_SOURCE=2' \
	LDFLAGS='-static -Wl,--no-insert-timestamp,--dynamicbase,--nxcompat,--high-entropy-va' zlib1.dll
cp zlib-1.4/zlib1.dll runtime/

# Retain the Windows FFmpeg build's libvpx encoder ABI 30 and decoder ABI 12.
fetch 'https://github.com/webmproject/libvpx/archive/refs/tags/v1.13.1.tar.gz' libvpx.tar.gz \
	00dae80465567272abd077f59355f95ac91d7809a2d3006f9ace2637dd429d14
fetch "$pool/libv/libvpx/libvpx_1.12.0-1+deb12u5.debian.tar.xz" patches.tar.xz \
	35cfacecb71f4c4ddfbb29b53b68fb7e82f1e86e28b67327c72683715c5e22f4
fetch 'https://www.nasm.us/pub/nasm/releasebuilds/3.02/nasm-3.02.tar.xz' nasm.tar.xz \
	87336eba53b4acfe917424ab5d500d2b0054d9f5148d35c2273ccf2cfb712f0d
tar -xf libvpx.tar.gz
tar -xf patches.tar.xz
tar -xf nasm.tar.xz
(
	cd libvpx-1.13.1
	# Apply only the security backports missing from this release.
	for patch in \
		0001-Add-test-vpx_image_test.cc.patch \
		0002-Fix-integer-overflows-in-calc-of-stride_in_bytes.patch \
		0003-Avoid-integer-overflows-in-arithmetic-operations.patch \
		0004-Fix-a-bug-in-alloc_size-for-high-bit-depths.patch \
		vpx_codec_enc_init_multi-fix-double-free-on-init-fai.patch \
		CVE-2026-2447.patch
	do
		GIT_CEILING_DIRECTORIES="$PWD" git apply "../debian/patches/$patch"
	done
)
(cd nasm-3.02 && ./configure --prefix="$PWD/../tools" && make -j6 nasm)
export PATH="$PWD/nasm-3.02:$PATH" CROSS=x86_64-w64-mingw32- SOURCE_DATE_EPOCH=1695945600
mkdir obj
cd obj
../libvpx-1.13.1/configure \
	--target=x86_64-win64-gcc --prefix=/mingw64 --as=nasm \
	--enable-vp8 --enable-vp9 --enable-vp9-highbitdepth \
	--enable-vp9-temporal-denoising --enable-runtime-cpu-detect \
	--enable-postproc --enable-pic --enable-static \
	--disable-examples --disable-docs --disable-install-docs \
	--disable-install-srcs --disable-unit-tests --disable-tools \
	--extra-cflags='-std=gnu11 -fno-strict-aliasing'
make -j6 libvpx.a
{
	echo 'LIBRARY libvpx-1.dll'
	echo 'EXPORTS'
	awk '$1=="text" {print $2} $1=="data" {print $2,"DATA"}' ../libvpx-1.13.1/{vpx,vp8,vp9}/exports*
} > vpx.def
x86_64-w64-mingw32-gcc -shared -static-libgcc \
	-Wl,--dynamicbase,--nxcompat,--high-entropy-va,--no-insert-timestamp,--exclude-all-symbols \
	-s vpx.def libvpx.a -lwinpthread -lm -o libvpx-1.dll

mkdir "$output"
cp ../runtime/*.dll libvpx-1.dll "$output/"
