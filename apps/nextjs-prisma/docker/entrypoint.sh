#!/bin/sh
set -eu

pnpm prisma migrate deploy
pnpm tsx prisma/seed.ts
exec pnpm next start --hostname 0.0.0.0 --port 3000
