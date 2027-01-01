# Security

The apps in `apps/` have security bugs on purpose: one for every patch in `apps/*/variants/`. They are listed in [labels.yaml](labels.yaml) and don't need to be reported. Never run them where others can reach them, and never put real data in them.

These are worth reporting, and a public [issue](https://github.com/zaghadon/authz-bench/issues/new/choose) is fine, because nobody should be running these apps for real:

- A bug in a correct ("fixed") app that isn't labelled.
- A compose file that makes an app reachable from outside your machine.

For anything that could harm someone who only runs the benchmark, such as the runner executing something it shouldn't, please report it privately through [GitHub's security advisories](https://github.com/zaghadon/authz-bench/security/advisories/new).

Every password and key in this repository is a test value.
