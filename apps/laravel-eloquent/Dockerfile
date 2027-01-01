# syntax=docker/dockerfile:1
FROM php:8.5-cli-alpine

# pdo_pgsql is the only extension the app needs beyond the base image.
# patch applies a variant. BusyBox already provides unzip for Composer.
RUN apk add --no-cache libpq patch \
 && apk add --no-cache --virtual .build-deps $PHPIZE_DEPS libpq-dev \
 && docker-php-ext-install pdo_pgsql \
 && apk del .build-deps

# Composer 2.8.12, pinned by checksum. Fetching the one file is much smaller than pulling the composer image.
ADD --chmod=755 \
    --checksum=sha256:f446ea719708bb85fcbf4ef18def5d0515f1f9b4d703f6d820c9c1656e10a2f2 \
    https://getcomposer.org/download/2.8.12/composer.phar /usr/local/bin/composer

WORKDIR /app

COPY composer.json composer.lock ./
RUN composer install --no-dev --no-scripts --no-autoloader --no-interaction --prefer-dist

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

RUN composer dump-autoload --optimize --no-dev --no-interaction

ENV APP_ENV=production \
    APP_DEBUG=false \
    LOG_CHANNEL=stderr \
    PHP_CLI_SERVER_WORKERS=4

EXPOSE 8000

CMD ["sh", "docker/entrypoint.sh"]
