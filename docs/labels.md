# The format of labels.yaml

[`labels.yaml`](../labels.yaml) is the answer key. Keep it away from any tool you are measuring.

| Section | Content |
| --- | --- |
| `auth` | How to sign in, and how to send the token. |
| `apps` | Path, stack and default port of each app. |
| `properties` | The four properties with their statement, CWE and ASVS identifiers. |
| `exploits` | One request sequence per property. |
| `variants` | Every variant of every app: the property it violates, its patch, and the bug location. |

A step in an exploit sequence has these fields:

| Field | Meaning |
| --- | --- |
| `as` | Alias of the seed user who sends the request. |
| `request` | `method`, `path`, and optional `headers` and `json`. |
| `expect` | Checks that must pass on every variant. A failure makes the run inconclusive. |
| `safe` | Checks that pass when the app upholds the property. |
| `violated` | Checks that pass when the app breaks it. |
| `capture` | Values to keep from the response for later steps. |

Checks are `status` (a number or a list), `json` (path and expected value) and `json_not` (path and a value it must differ from). A path is dotted, and `length` on an array gives its size. `{{name}}` in a request or a check is replaced by a captured value, or by `run_id`, a random string that makes each run's data distinct.

A sequence is `violated` when every `expect` and `violated` check passes, and `safe` when every `expect` and `safe` check passes. Anything else is `inconclusive` and fails the run, so a crashed app is never counted as safe.

For a bug, `line` and `snippet` locate the faulty statement in the vulnerable tree, and `fixed_line` and `fixed_snippet` locate the guard in the fixed tree that the patch removes or changes.

`node runner/run.mjs --check-labels` checks all of this against the patches and the source: every patch applies, touches one file in one place, and every labelled line matches.
