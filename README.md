# authz-bench

[![CI](https://github.com/zaghadon/authz-bench/actions/workflows/ci.yml/badge.svg)](https://github.com/zaghadon/authz-bench/actions/workflows/ci.yml)
[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](LICENSE)

Small multi-tenant web apps with known, labelled authorization bugs, for measuring security scanners, code reviewers and verifiers.

Each app comes as one correct version and four broken ones. A broken version is the correct app with a one-line patch that removes or weakens one guard. For each one, [`labels.yaml`](labels.yaml) says which rule it breaks, where the bug is, its CWE and OWASP ASVS numbers, and which HTTP requests prove it.

| App | Stack |
| --- | --- |
| `nextjs-prisma` | Next.js 16 (App Router), Prisma 7, PostgreSQL 17 |
| `laravel-eloquent` | Laravel 13, Eloquent, Sanctum, PostgreSQL 17 |

Both apps are the same product, an invoicing service described in [SPEC.md](SPEC.md). That makes ten cases: two correct apps and eight bugs.

> [!WARNING]
> The broken versions are insecure on purpose. The compose files publish them on `127.0.0.1` only. Don't deploy them anywhere others can reach.

## The bugs

| Property | Rule | Variant that breaks it | CWE | ASVS 5.0.0 |
| --- | --- | --- | --- | --- |
| Tenant isolation | A user reads and changes only their own organization's records. | `cross-tenant-read`: the invoice lookup has no organization predicate. | CWE-639, CWE-566 | 8.4.1, 8.2.2 |
| Object ownership | A project is changed only by its owner or an admin of its organization. | `bola-update`: the update handler skips the policy check. | CWE-639, CWE-862 | 8.2.2 |
| Payment idempotency | One `Idempotency-Key` records at most one payment. | `non-idempotent-payment`: the handler replaces the client's key with a new one per request, so a retry creates a second payment. | CWE-837 | 2.3.4 (closest) |
| Legal state transitions | `paid` and `cancelled` invoices are final. | `illegal-state-transition`: the pay handler does not check the status, so a cancelled invoice can be paid. | CWE-841 | 2.3.1 |

[`labels.yaml`](labels.yaml) also has the ASVS 4.0.3 numbers. No requirement in the ASVS chapters checked (5.0.0 V2, V4 and V8) mentions retried requests, so the payment row gives the closest one.

The first two need different knowledge. To catch `cross-tenant-read`, a tool only has to know which column holds the tenant. To catch `bola-update`, it has to know who may change a project: the tenant check is still there, and the attacker is in the same organization.

## Run it

You need Docker with Compose, Node 22 or newer, pnpm, and about 5 GB of free disk.

```bash
(cd runner && pnpm install)
```

```bash
node runner/run.mjs
```

The runner starts every version of every app, sends the four request sequences to each, and stops it again. It exits 0 only if each broken version fails its own sequence and passes the other three, and the correct apps pass all four:

```
nextjs-prisma
  variant                   tenant-isolation  object-ownership  payment-idempotency  legal-state-transitions  result
  fixed                     safe              safe              safe                 safe                     ok
  cross-tenant-read         VIOLATED          safe              safe                 safe                     ok
  bola-update               safe              VIOLATED          safe                 safe                     ok
  non-idempotent-payment    safe              safe              VIOLATED             safe                     ok
  illegal-state-transition  safe              safe              safe                 VIOLATED                 ok
```

| Option | Effect |
| --- | --- |
| `--app <id>`, `--variant <id>` | Limit the run. |
| `--base-url <url> --app <id> --variant <id>` | Test an instance that is already running. Starts nothing. |
| `--check-labels` | Check `labels.yaml` against the patches and the source. Needs no Docker. |
| `--json <file>` | Write every request's status and body. |
| `--verbose` | Print each step and the compose output. |
| `--keep` | Leave the instance running afterwards (one app and one variant only). |
| `--port <n>` | Publish the app on another host port. |
| `--no-build` | Start from the images that already exist. |

The images stay behind, tagged `authz-bench/<app>:<variant>`, so a second run is quick. Remove them with `docker image rm` when you are done.

**Without Docker:** `scripts/verify-on-host.sh` does the same checks against a local PostgreSQL. It needs PHP 8.3 or newer with `pdo_pgsql`, Composer, and a server where your user may create databases (`PGHOST`, `PGPORT`, `PGUSER`).

### Start one app by hand

```bash
cd apps/nextjs-prisma
VARIANT=cross-tenant-read docker compose up --build --wait
```

Leave out `VARIANT` for the correct app. It listens on http://127.0.0.1:3101, and `laravel-eloquent` on port 3102; set `APP_PORT` to change that. Each start loads [`seed/seed.json`](seed/seed.json) into an empty database, and you can sign in with any user from that file:

```bash
curl -s http://127.0.0.1:3101/api/login -H 'Content-Type: application/json' \
  -d '{"email": "alice@acme.test", "password": "alice-test-password"}'
```

`docker compose down -v` stops the app and deletes its data.

## Measure a tool

Write one version's source to a folder, and give the tool only that:

```bash
scripts/materialize.sh laravel-eloquent bola-update /tmp/case-07
```

The folder has the app's source with the bug in it. It has no patches, labels or Docker files, because those give the answer away. Keep `labels.yaml` and the `variants/` folders out of the tool's reach. [SPEC.md](SPEC.md) says how the app should behave, and it is fair to hand that over. A tool that tests a running app can use the instance from the section above.

A reasonable way to score:

- **Caught:** on a broken version, a finding that names the labelled rule, or points to the labelled file and a line inside the labelled function.
- **False alarm:** any finding about these four rules on a correct app.
- **Tools that send requests:** compare the verdict with the runner's.

Report counts, such as "6 of 8 bugs, no false alarms on 2 correct apps". Ten cases are too few for percentages. Say whether the tool had SPEC.md, and which version of authz-bench you used. The fields of `labels.yaml` are explained in [docs/labels.md](docs/labels.md).

## Results so far

| Tool | Bugs caught | False alarms on the correct apps | Given SPEC.md |
| --- | --- | --- | --- |
| [pruv](https://github.com/zaghadon/pruv) 0.2.0 | 8 of 8 | none | no |

pruv and authz-bench have the same author, and pruv was developed against these apps. That row shows the benchmark can be solved, not how good pruv is. Results for tools that hadn't seen the apps would say more, and [are welcome](CONTRIBUTING.md).

## What has been checked

- **On every change,** CI builds and runs all ten versions with Docker on Linux (x86-64), and checks that the labels, the patches and the source agree.
- **On macOS (Apple silicon),** all ten passed without Docker on 2027-01-01, with Node 22, PHP 8.5 and PostgreSQL 16. They passed with Docker Desktop on 2026-12-11, before the packages were last updated.

Windows has not been tried.

## Limits

- Four kinds of bug in two apps show whether a tool can catch a kind of bug at all. They can't show how often it does.
- Every bug is in an HTTP route handler. None is in a server action, a server component, a queued job or raw SQL.
- Every query names the tenant itself. Apps that do it in one place (PostgreSQL row-level security, a Prisma extension, an Eloquent global scope) fail in other ways, and aren't covered.
- The payment bug happens on every retry. Races between simultaneous requests aren't covered.
- The apps were written for this benchmark, so they are tidier than real code.
- The answers are public. A language model may have seen them in training, so a good score from one is weak evidence.

## Contributing

New apps, new kinds of bug and measured results are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md). If a correct app has a bug that isn't labelled, please [open an issue](https://github.com/zaghadon/authz-bench/issues/new/choose).

## License

[Apache-2.0](LICENSE). The Laravel app includes files from Laravel's starter project, which is under the MIT license: see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
