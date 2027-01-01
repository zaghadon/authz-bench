# syntax=docker/dockerfile:1
FROM node:22-alpine

ENV NEXT_TELEMETRY_DISABLED=1 \
    PRISMA_HIDE_UPDATE_MESSAGE=1 \
    COREPACK_ENABLE_DOWNLOAD_PROMPT=0 \
    CI=1

# openssl is needed by Prisma's migration engine, patch applies a variant.
RUN apk add --no-cache openssl patch \
 && corepack enable

WORKDIR /app

COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile

COPY . .

# Which variant of the app to build: "fixed", or the name of a patch in variants/.
# It is declared this late on purpose: every RUN after an ARG is rebuilt when the
# value changes, so the dependency layers above stay shared by all variants.
ARG VARIANT=fixed

# A vulnerable variant is the fixed app plus one patch. The patches are removed
# from the image so the running container does not carry its own label.
RUN if [ "$VARIANT" != "fixed" ]; then \
      patch -p1 < "variants/$VARIANT.patch"; \
    fi \
 && rm -rf variants

RUN DATABASE_URL="postgresql://build:build@localhost:5432/build" pnpm prisma generate \
 && pnpm build

ENV NODE_ENV=production \
    PORT=3000 \
    HOSTNAME=0.0.0.0

EXPOSE 3000

CMD ["sh", "docker/entrypoint.sh"]
