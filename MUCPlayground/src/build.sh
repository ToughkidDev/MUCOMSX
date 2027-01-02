#!/usr/bin/env bash
# Rebuilds MUCPlayground/engine and engine-vgm (the WebAssembly engines) and samples.json.
#
# Needs the .NET 8 SDK with the wasm-tools workload:
#   dotnet workload install wasm-tools
#
# The compiler, driver and chip emulators come from MDPlayer4Mac, pinned below so the
# published engine always matches the commit it was tested against.
set -euo pipefail

MDP4MAC_REPO=https://github.com/ToughkidDev/MDPlayer4Mac.git
MDP4MAC_COMMIT=7a13fcb713f2d0470fa33312d9cae0338842e7f8   # v0.3.8 + the OPL4 12-bit nibble order + ^ after a rest as MUC2MUB

MUC_CORE_COMMIT=6267eb3e545f10f7914378d0f54cd42ae323cd03   # v0.3.9, MucoMSX v1.6 compiler

here="$(cd "$(dirname "$0")" && pwd)"
playground="$(dirname "$here")"
mdp="${MDP4MAC_DIR:-$playground/.mdplayer4mac}"

if [ ! -d "$mdp/.git" ]; then
  git clone --filter=blob:none "$MDP4MAC_REPO" "$mdp"
fi
git -C "$mdp" fetch --quiet origin "$MDP4MAC_COMMIT" || true
git -C "$mdp" checkout --quiet --force "$MDP4MAC_COMMIT"
# MDPlayerCore (VGM playback) also references the other drivers' projects; trimming drops them.
git -C "$mdp" submodule update --init --depth 1

out="$(mktemp -d)"
trap 'rm -rf "$out"' EXIT

# Publishes a browser project and copies only what the browser loads (no precompressed
# copies or debug symbols) into MUCPlayground/<folder>.
publish() {
  # A stale incremental build can leave the trimmed assemblies inconsistent, so start clean.
  rm -rf "$here"/*/obj "$here"/*/bin
  dotnet publish "$here/$1" -c Release -p:Mdp4MacDir="${3:-$mdp}" -o "$out/$2"
  rm -rf "$playground/$2"
  mkdir -p "$playground/$2"
  (cd "$out/$2/wwwroot/_framework" && find . -type f ! -name '*.gz' ! -name '*.br' ! -name '*.pdb' -exec cp --parents {} "$playground/$2/" \;)
}

# The VGM engine keeps its original dependency. Apply MUC changes to
# a private snapshot so the dependency checkout stays intact.
if ! git -C "$mdp" cat-file -e "$MUC_CORE_COMMIT^{commit}" 2>/dev/null; then
  git -C "$mdp" fetch --quiet origin "$MUC_CORE_COMMIT"
fi
muc_core="$out/muc-core"
mkdir -p "$muc_core/macos/ThirdParty"
git -C "$mdp" archive "$MUC_CORE_COMMIT" macos/MDSound macos/MDPlayerUI/Assets/Rhythm \
  macos/MucomCompiler macos/MucomDriver macos/MucoNative | tar -x -C "$muc_core"
# Both pinned commits use the same mucomDotNET submodule.
test "$(git -C "$mdp/macos/ThirdParty/mucomDotNET" rev-parse HEAD)" = \
     "$(git -C "$mdp" rev-parse "$MUC_CORE_COMMIT:macos/ThirdParty/mucomDotNET")"
ln -s "$(cd "$mdp/macos/ThirdParty/mucomDotNET" && pwd)" "$muc_core/macos/ThirdParty/mucomDotNET"
(cd "$muc_core" && git apply "$here/mucomsx-v16.patch")
publish Web/MucPlaygroundWeb.csproj engine "$muc_core"
# The OPL4's LFO as in the patch for the VGM engine too (the checkout is put back afterwards).
git -C "$mdp" apply --include=macos/MDSound/ymf278b.cs "$here/mucomsx-v16.patch"
publish VgmWeb/VgmPlaygroundWeb.csproj engine-vgm   # VGM/VGZ playback, loaded on first use
git -C "$mdp" checkout --quiet -- macos/MDSound/ymf278b.cs

python3 "$here/make_samples.py" "$playground/../Samples/Muc" "$playground/samples.json"
echo "engine: $(du -sh "$playground/engine" | cut -f1), engine-vgm: $(du -sh "$playground/engine-vgm" | cut -f1)"
