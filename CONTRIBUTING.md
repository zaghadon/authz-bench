# Contributing

## What helps most

**A mistake in the benchmark.** A wrong label, or a bug in a correct app that isn't labelled. Scores depend on both, so these come first. Please [open an issue](https://github.com/zaghadon/authz-bench/issues/new/choose).

**A measured result.** Add a row to the table in the README, with the tool's version, the version of authz-bench, whether the tool was given SPEC.md, and how to repeat it.

**Another app, or another kind of bug.** See below.

## Check a change

```bash
node runner/run.mjs --check-labels
```

```bash
node runner/run.mjs
```

The second one needs Docker. Use `--app <id>` if you only changed one app. CI runs both.

If you changed a fixed app, rebuild its patches with `python3 scripts/make-patches.py` and update the line numbers in `labels.yaml`.

## Add an app

1. Create `apps/<name>/` and implement [SPEC.md](SPEC.md) in full: same routes, status codes, response fields and rules. This is the fixed variant. Put the tenant predicate on every query, so a checker that demands one has nothing to flag.
2. Load `seed/seed.json` on first boot with the ids it gives, and hash the passwords. Read its path from `SEED_FILE`.
3. Add a `Dockerfile` that takes a `VARIANT` build argument, applies `variants/$VARIANT.patch` when it is not `fixed`, and deletes `variants/` from the image. Declare the argument after the dependency install: Docker rebuilds every `RUN` that follows an `ARG` whose value changed, and the variants should share their dependency layer.
4. Add a `docker-compose.yml` that starts the app and its database, passes `VARIANT` to the build, publishes the app on `127.0.0.1:${APP_PORT}`, and has a healthcheck on `GET /api/health`, so that `docker compose up --wait` returns once the app is seeded and serving.
5. Write one patch per property in `variants/`, named like the existing ones. Keep each to one hunk in one file, leave no comment or blank-line gap that points at the bug, and keep the app building. List the edit in `scripts/make-patches.py`, which writes the patch for you. If the app has its own dependency or build folders, leave them out in `scripts/materialize.sh`.
6. Add the app under `apps` in `labels.yaml`, and a `fixed` entry plus one entry per patch under `variants`. The exploit sequences are shared, so a new app that follows the spec needs none of its own.
7. Run `node runner/run.mjs --check-labels`, then `node runner/run.mjs --app <name>`. Both must exit 0.

To add a property, add it under `properties`, write its sequence under `exploits`, and give every app a variant that breaks it.

## Packages

The apps' packages are pinned, so that a score means the same thing from one month to the next. Update them only for a security fix or together with a new version of authz-bench, and say so in the [changelog](CHANGELOG.md).

## Pull requests

- Keep each one to a single change, and say what it changes and how you checked it.
- Write commit messages as [Conventional Commits](https://www.conventionalcommits.org/), for example `feat(apps): add a Django app`.
- By contributing, you agree that your work is licensed under [Apache-2.0](LICENSE).
