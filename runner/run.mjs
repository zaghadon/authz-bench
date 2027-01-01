#!/usr/bin/env node
// authz-bench runner.
//
// Boots every variant of every app with docker compose, runs every exploit
// sequence from labels.yaml against it, and checks the outcome:
//
//   - on a fixed app, every exploit must come back "safe"
//   - on a vulnerable variant, its own exploit must come back "violated"
//     and every other exploit must come back "safe"
//
// Usage:
//   node run.mjs                                  all apps, all variants
//   node run.mjs --app nextjs-prisma              one app
//   node run.mjs --variant bola-update            one variant of each app
//   node run.mjs --check-labels                   check labels.yaml against the patches, no Docker
//   node run.mjs --base-url http://127.0.0.1:3101 --app nextjs-prisma --variant fixed
//                                                 test an instance that is already running
//
// Options: --json <file>, --keep, --no-build, --port <n>, --verbose

import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

// ---------------------------------------------------------------- arguments

function parseArgs(argv) {
  const options = { apps: [], variants: [], verbose: false, keep: false, build: true, checkLabels: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const value = () => {
      i += 1;
      if (argv[i] === undefined) fail(`${arg} needs a value`);
      return argv[i];
    };
    if (arg === "--app") options.apps.push(...value().split(","));
    else if (arg === "--variant") options.variants.push(...value().split(","));
    else if (arg === "--base-url") options.baseUrl = value().replace(/\/+$/, "");
    else if (arg === "--port") options.port = Number(value());
    else if (arg === "--json") options.json = value();
    else if (arg === "--keep") options.keep = true;
    else if (arg === "--no-build") options.build = false;
    else if (arg === "--verbose") options.verbose = true;
    else if (arg === "--check-labels") options.checkLabels = true;
    else if (arg === "--help" || arg === "-h") {
      console.log(readFileSync(fileURLToPath(import.meta.url), "utf8").split("\n").slice(1, 19).join("\n").replace(/^\/\/ ?/gm, ""));
      process.exit(0);
    } else fail(`unknown argument: ${arg}`);
  }
  return options;
}

function fail(message) {
  console.error(`error: ${message}`);
  process.exit(2);
}

// ---------------------------------------------------------------- labels

function loadLabels() {
  const labels = parse(readFileSync(join(ROOT, "labels.yaml"), "utf8"));
  const seed = JSON.parse(readFileSync(join(ROOT, labels.seed), "utf8"));
  const users = new Map(seed.users.map((user) => [user.alias, user]));
  return { labels, users };
}

// ---------------------------------------------------------------- templates and checks

// Replaces {{name}} in every string of a value. A string that is exactly one
// placeholder takes the variable's own type, so numbers stay numbers.
function render(value, vars) {
  if (typeof value === "string") {
    const whole = /^\{\{\s*([\w.]+)\s*\}\}$/.exec(value);
    if (whole) return lookupVar(vars, whole[1]);
    return value.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_, name) => String(lookupVar(vars, name)));
  }
  if (Array.isArray(value)) return value.map((item) => render(item, vars));
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, render(item, vars)]));
  }
  return value;
}

function lookupVar(vars, name) {
  const found = getPath(vars, name);
  if (found === undefined) throw new Error(`unknown variable {{${name}}}`);
  return found;
}

// Dotted path into a JSON value. Numeric parts index arrays, and "length" on an
// array gives its size.
function getPath(value, path) {
  let current = value;
  for (const part of String(path).split(".")) {
    if (current === null || current === undefined) return undefined;
    if (Array.isArray(current) && part === "length") current = current.length;
    else if (Array.isArray(current) && /^\d+$/.test(part)) current = current[Number(part)];
    else if (typeof current === "object") current = current[part];
    else return undefined;
  }
  return current;
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Returns the list of failed checks, empty when the response matches.
function check(spec, response, vars) {
  if (!spec) return [];
  const failures = [];
  if (spec.status !== undefined) {
    const allowed = [].concat(spec.status);
    if (!allowed.includes(response.status)) {
      failures.push(`status is ${response.status}, wanted ${allowed.join(" or ")}`);
    }
  }
  for (const [path, wanted] of Object.entries(render(spec.json ?? {}, vars))) {
    const got = getPath(response.json, path);
    if (!same(got, wanted)) failures.push(`${path} is ${JSON.stringify(got)}, wanted ${JSON.stringify(wanted)}`);
  }
  for (const [path, unwanted] of Object.entries(render(spec.json_not ?? {}, vars))) {
    const got = getPath(response.json, path);
    if (response.json === null || same(got, unwanted)) {
      failures.push(`${path} is ${JSON.stringify(got)}, wanted anything but ${JSON.stringify(unwanted)}`);
    }
  }
  return failures;
}

// ---------------------------------------------------------------- HTTP

async function send(baseUrl, request, headers) {
  const init = { method: request.method, headers: { Accept: "application/json", ...headers }, redirect: "manual" };
  if (request.json !== undefined) {
    init.headers["Content-Type"] = "application/json";
    init.body = JSON.stringify(request.json);
  }
  const response = await fetch(baseUrl + request.path, { ...init, signal: AbortSignal.timeout(20000) });
  const text = await response.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    // not JSON; checks on the body will fail and report it
  }
  return { status: response.status, json, text };
}

// A container can report healthy a moment before its published port accepts
// connections from the host, so the runner waits until it can reach the app itself.
async function waitUntilReachable(baseUrl, seconds = 60) {
  let lastError = "no answer";
  for (let attempt = 0; attempt < seconds; attempt += 1) {
    try {
      const response = await fetch(`${baseUrl}/api/health`, { signal: AbortSignal.timeout(5000) });
      if (response.ok) return;
      lastError = `status ${response.status}`;
    } catch (error) {
      lastError = error.message;
    }
    await new Promise((done) => setTimeout(done, 1000));
  }
  throw new Error(`${baseUrl}/api/health was not reachable after ${seconds}s (${lastError})`);
}

// One Session per booted instance: it signs each seed user in once and reuses the token.
class Session {
  constructor(baseUrl, auth, users) {
    this.baseUrl = baseUrl;
    this.auth = auth;
    this.users = users;
    this.tokens = new Map();
  }

  async headersFor(alias) {
    if (!alias) return {};
    if (!this.tokens.has(alias)) {
      const user = this.users.get(alias);
      if (!user) throw new Error(`no seed user with alias "${alias}"`);
      const login = render(this.auth.login, { user });
      const response = await send(this.baseUrl, login, {});
      const token = getPath(response.json, this.auth.login.token);
      if (response.status !== 200 || typeof token !== "string") {
        throw new Error(`login as ${alias} failed with status ${response.status}`);
      }
      this.tokens.set(alias, token);
    }
    return { [this.auth.header]: `${this.auth.scheme} ${this.tokens.get(alias)}` };
  }
}

async function runExploit(exploit, session, verbose) {
  const vars = { run_id: randomBytes(6).toString("hex") };
  const steps = [];
  let safe = true;
  let violated = true;
  let problem = null;

  for (const step of exploit.steps) {
    let response;
    try {
      const request = render(step.request, vars);
      response = await send(session.baseUrl, request, { ...(request.headers ?? {}), ...(await session.headersFor(step.as)) });
    } catch (error) {
      problem = `${step.id}: ${error.message}`;
      break;
    }

    const failedExpect = check(step.expect, response, vars);
    const failedSafe = check(step.safe, response, vars);
    const failedViolated = check(step.violated, response, vars);
    steps.push({
      id: step.id,
      as: step.as ?? null,
      status: response.status,
      body: response.json ?? response.text.slice(0, 300),
    });
    if (verbose) {
      console.log(`      ${step.id}: ${response.status} ${JSON.stringify(response.json ?? response.text.slice(0, 120))}`);
    }

    if (failedExpect.length > 0) {
      problem = `${step.id}: ${failedExpect.join("; ")}`;
      break;
    }
    if (step.safe && failedSafe.length > 0) safe = false;
    if (step.violated && failedViolated.length > 0) violated = false;

    for (const [name, path] of Object.entries(step.capture ?? {})) {
      vars[name] = getPath(response.json, path);
      if (vars[name] === undefined) {
        problem = `${step.id}: nothing to capture at "${path}"`;
        break;
      }
    }
    if (problem) break;
  }

  let verdict = "inconclusive";
  if (!problem && violated && !safe) verdict = "violated";
  if (!problem && safe && !violated) verdict = "safe";
  if (!problem && verdict === "inconclusive") problem = "the responses match neither the safe nor the violated outcome";
  return { verdict, problem, steps };
}

// ---------------------------------------------------------------- docker compose

function compose(app, appConfig, args, env, verbose) {
  const file = join(ROOT, appConfig.path, "docker-compose.yml");
  const result = spawnSync("docker", ["compose", "-f", file, "-p", `authz-bench-${app}`, ...args], {
    env: { ...process.env, ...env },
    encoding: "utf8",
    stdio: verbose ? "inherit" : "pipe",
    maxBuffer: 64 * 1024 * 1024,
  });
  if (result.error) throw new Error(`cannot run docker: ${result.error.message}`);
  return result;
}

function boot(app, appConfig, variant, options) {
  const port = String(options.port ?? appConfig.port);
  const env = { VARIANT: variant, APP_PORT: port };
  const args = ["up", "--detach", "--wait", "--wait-timeout", "600"];
  if (options.build) args.push("--build");
  const up = compose(app, appConfig, args, env, options.verbose);
  if (up.status !== 0) {
    const logs = compose(app, appConfig, ["logs", "--no-color", "--tail", "40"], env, false);
    const detail = [up.stderr, logs.stdout].filter(Boolean).join("\n").trim().split("\n").slice(-40).join("\n");
    return { ok: false, env, detail };
  }
  return { ok: true, env, baseUrl: `http://127.0.0.1:${port}` };
}

function shutdown(app, appConfig, env, verbose) {
  compose(app, appConfig, ["down", "--volumes", "--remove-orphans"], env, verbose);
}

// ---------------------------------------------------------------- label check

// Applies a variant's patch to a scratch copy of the one file it touches and
// compares the labelled lines with the real source.
function checkLabels(labels, users) {
  const problems = [];
  const note = (where, message) => problems.push(`${where}: ${message}`);

  for (const [id, exploit] of Object.entries(labels.exploits)) {
    if (!labels.properties[exploit.property]) note(`exploit ${id}`, `unknown property "${exploit.property}"`);
    for (const step of exploit.steps) {
      if (step.as && !users.has(step.as)) note(`exploit ${id}`, `step ${step.id} uses unknown seed alias "${step.as}"`);
    }
  }

  for (const [app, appConfig] of Object.entries(labels.apps)) {
    const mine = labels.variants.filter((variant) => variant.app === app);
    if (mine.filter((variant) => variant.id === "fixed").length !== 1) note(app, "needs exactly one fixed variant");
    for (const property of Object.keys(labels.properties)) {
      if (!mine.some((variant) => variant.violates === property)) note(app, `no variant violates ${property}`);
    }
    if (!existsSync(join(ROOT, appConfig.path, "docker-compose.yml"))) note(app, "docker-compose.yml is missing");
  }

  for (const variant of labels.variants) {
    const where = `${variant.app}/${variant.id}`;
    const appConfig = labels.apps[variant.app];
    if (!appConfig) {
      note(where, "unknown app");
      continue;
    }
    if (variant.id === "fixed") {
      if (variant.violates) note(where, "a fixed variant cannot violate a property");
      continue;
    }
    const exploit = labels.exploits[variant.exploit];
    if (!exploit) note(where, `unknown exploit "${variant.exploit}"`);
    else if (exploit.property !== variant.violates) note(where, "exploit and variant name different properties");

    const expectedPatch = join(appConfig.path, "variants", `${variant.id}.patch`);
    if (variant.patch !== expectedPatch) note(where, `patch should be ${expectedPatch}`);
    const patchFile = join(ROOT, variant.patch);
    if (!existsSync(patchFile)) {
      note(where, `patch file ${variant.patch} is missing`);
      continue;
    }

    const patch = readFileSync(patchFile, "utf8").split("\n");
    const files = patch.filter((line) => line.startsWith("+++ ")).map((line) => line.slice(4).replace(/^b\//, ""));
    const hunks = patch.filter((line) => line.startsWith("@@ "));
    if (files.length !== 1) note(where, `patch touches ${files.length} files, wanted 1`);
    if (hunks.length !== 1) note(where, `patch has ${hunks.length} hunks, wanted 1`);
    if (files[0] !== variant.bug.file) note(where, `patch touches ${files[0]} but the label says ${variant.bug.file}`);

    // Old-side line numbers of the lines the patch removes.
    const removed = [];
    let oldLine = 0;
    for (const line of patch) {
      const header = /^@@ -(\d+)/.exec(line);
      if (header) oldLine = Number(header[1]);
      else if (oldLine > 0 && line.startsWith("-") && !line.startsWith("---")) removed.push(oldLine++);
      else if (oldLine > 0 && !line.startsWith("+")) oldLine += 1;
    }
    if (!removed.includes(variant.bug.fixed_line)) {
      note(where, `fixed_line ${variant.bug.fixed_line} is not a line the patch removes (${removed.join(", ")})`);
    }

    const fixedFile = join(ROOT, appConfig.path, variant.bug.file);
    const scratch = mkdtempSync(join(tmpdir(), "authz-bench-"));
    try {
      const target = join(scratch, variant.bug.file);
      mkdirSync(dirname(target), { recursive: true });
      cpSync(fixedFile, target);
      const applied = spawnSync("patch", ["-p1", "-s", "-d", scratch, "-i", patchFile], { encoding: "utf8" });
      if (applied.status !== 0) {
        note(where, `patch does not apply to the fixed app: ${(applied.stdout + applied.stderr).trim()}`);
        continue;
      }
      const lineOf = (file, number) => (readFileSync(file, "utf8").split("\n")[number - 1] ?? "").trim();
      if (lineOf(target, variant.bug.line) !== variant.bug.snippet) {
        note(where, `line ${variant.bug.line} of the vulnerable file is "${lineOf(target, variant.bug.line)}", label says "${variant.bug.snippet}"`);
      }
      if (lineOf(fixedFile, variant.bug.fixed_line) !== variant.bug.fixed_snippet) {
        note(where, `line ${variant.bug.fixed_line} of the fixed file is "${lineOf(fixedFile, variant.bug.fixed_line)}", label says "${variant.bug.fixed_snippet}"`);
      }
    } finally {
      rmSync(scratch, { recursive: true, force: true });
    }
  }
  return problems;
}

// ---------------------------------------------------------------- main

function printTable(app, rows, exploitIds) {
  const width = Math.max(...rows.map((row) => row.variant.length), "variant".length) + 2;
  const columns = exploitIds.map((id) => Math.max(id.length, "inconclusive".length) + 2);
  console.log(`\n${app}`);
  console.log(`  ${"variant".padEnd(width)}${exploitIds.map((id, i) => id.padEnd(columns[i])).join("")}result`);
  for (const row of rows) {
    const cells = exploitIds.map((id, i) => {
      const outcome = row.outcomes[id];
      const text = outcome ? (outcome.verdict === "violated" ? "VIOLATED" : outcome.verdict) : "-";
      return text.padEnd(columns[i]);
    });
    console.log(`  ${row.variant.padEnd(width)}${cells.join("")}${row.ok ? "ok" : "FAIL"}`);
  }
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const { labels, users } = loadLabels();

  const labelProblems = checkLabels(labels, users);
  if (options.checkLabels || labelProblems.length > 0) {
    for (const problem of labelProblems) console.error(`labels: ${problem}`);
    const vulnerable = labels.variants.filter((variant) => variant.id !== "fixed").length;
    console.log(
      labelProblems.length === 0
        ? `labels.yaml is consistent: ${labels.variants.length} variants, ${vulnerable} patches, ${Object.keys(labels.exploits).length} exploits`
        : `labels.yaml has ${labelProblems.length} problem(s)`,
    );
    process.exit(labelProblems.length === 0 ? 0 : 1);
  }

  const apps = options.apps.length > 0 ? options.apps : Object.keys(labels.apps);
  for (const app of apps) if (!labels.apps[app]) fail(`unknown app "${app}"`);
  if (options.baseUrl && (apps.length !== 1 || options.variants.length !== 1)) {
    fail("--base-url needs exactly one --app and one --variant, so the runner knows what to expect");
  }
  if (options.keep && (apps.length !== 1 || options.variants.length !== 1)) {
    fail("--keep needs exactly one --app and one --variant");
  }

  const exploitIds = Object.keys(labels.exploits);
  const report = { started_at: new Date().toISOString(), mode: options.baseUrl ? "base-url" : "docker", results: [] };
  let expectations = 0;
  let held = 0;

  for (const app of apps) {
    const appConfig = labels.apps[app];
    const variants = labels.variants.filter(
      (variant) => variant.app === app && (options.variants.length === 0 || options.variants.includes(variant.id)),
    );
    if (variants.length === 0) fail(`no variant of ${app} matches ${options.variants.join(", ")}`);
    const rows = [];

    for (const variant of variants) {
      const row = { app, variant: variant.id, violates: variant.violates, outcomes: {}, ok: true };
      rows.push(row);
      report.results.push(row);
      console.log(`${app} / ${variant.id}: ${options.baseUrl ? `using ${options.baseUrl}` : "starting"}`);

      let instance = { ok: true, baseUrl: options.baseUrl };
      if (!options.baseUrl) instance = boot(app, appConfig, variant.id, options);
      if (!instance.ok) {
        row.ok = false;
        row.boot_error = instance.detail;
        expectations += exploitIds.length;
        console.error(`  did not start:\n${instance.detail.replace(/^/gm, "    ")}`);
        shutdown(app, appConfig, instance.env, options.verbose);
        continue;
      }

      try {
        await waitUntilReachable(instance.baseUrl);
        const session = new Session(instance.baseUrl, labels.auth, users);
        for (const id of exploitIds) {
          const expected = variant.exploit === id ? "violated" : "safe";
          if (options.verbose) console.log(`    ${id} (expecting ${expected})`);
          const outcome = await runExploit(labels.exploits[id], session, options.verbose);
          outcome.expected = expected;
          outcome.ok = outcome.verdict === expected;
          row.outcomes[id] = outcome;
          expectations += 1;
          if (outcome.ok) held += 1;
          else {
            row.ok = false;
            console.error(`  ${id}: expected ${expected}, got ${outcome.verdict}${outcome.problem ? ` (${outcome.problem})` : ""}`);
          }
        }
      } catch (error) {
        row.ok = false;
        row.boot_error = error.message;
        expectations += exploitIds.length - Object.keys(row.outcomes).length;
        console.error(`  ${error.message}`);
      } finally {
        if (!options.baseUrl && !options.keep) shutdown(app, appConfig, instance.env, options.verbose);
      }
    }
    printTable(app, rows, exploitIds);
  }

  report.expectations = expectations;
  report.held = held;
  if (options.json) {
    mkdirSync(dirname(resolve(options.json)), { recursive: true });
    writeFileSync(resolve(options.json), `${JSON.stringify(report, null, 2)}\n`);
  }
  console.log(`\n${held} of ${expectations} expectations hold`);
  process.exit(held === expectations ? 0 : 1);
}

main().catch((error) => {
  console.error(`error: ${error.message}`);
  process.exit(2);
});
