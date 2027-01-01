#!/bin/sh
# Write the source tree of one variant of one app to a directory.
#
#   scripts/materialize.sh <app> <variant> <destination>
#   scripts/materialize.sh nextjs-prisma cross-tenant-read /tmp/next-cross-tenant-read
#
# <variant> is "fixed" or the name of a patch in apps/<app>/variants/.
# The result can be handed to a tool under test without giving the answer away. It
# holds no patches, labels, dependencies or build output, and no Docker files,
# because those name the variants.
set -eu

if [ "$#" -ne 3 ]; then
  echo "usage: $0 <app> <variant> <destination>" >&2
  exit 2
fi

root=$(cd "$(dirname "$0")/.." && pwd)
app=$1
variant=$2
dest=$3
src="$root/apps/$app"

[ -d "$src" ] || { echo "unknown app: $app" >&2; exit 2; }
if [ "$variant" != "fixed" ] && [ ! -f "$src/variants/$variant.patch" ]; then
  echo "unknown variant for $app: $variant" >&2
  exit 2
fi
if [ -e "$dest" ] && [ -n "$(ls -A "$dest" 2>/dev/null)" ]; then
  echo "destination is not empty: $dest" >&2
  exit 2
fi

mkdir -p "$dest"
(cd "$src" && tar cf - \
    --exclude=./variants \
    --exclude=./Dockerfile \
    --exclude=./.dockerignore \
    --exclude=./docker-compose.yml \
    --exclude=./docker \
    --exclude=./node_modules \
    --exclude=./vendor \
    --exclude=./.next \
    --exclude=./next-env.d.ts \
    --exclude=./src/generated \
    --exclude=./.env \
    --exclude='./bootstrap/cache/*.php' \
    --exclude='./*.tsbuildinfo' \
    .) | (cd "$dest" && tar xf -)

if [ "$variant" != "fixed" ]; then
  (cd "$dest" && patch -p1 -s < "$src/variants/$variant.patch")
fi

echo "$app/$variant -> $dest"
