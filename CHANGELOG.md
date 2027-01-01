# Changelog

Scores from different versions may not be comparable. This file says when the apps, the bugs or the labels changed.

## 0.1.0 (2027-01-01)

First public version.

- Two apps built to the same [specification](SPEC.md): Next.js with Prisma, and Laravel with Eloquent.
- Four bugs in each: reading another tenant's record, changing a colleague's project, paying twice on a retry, and paying a cancelled invoice.
- Labels with the location, CWE and OWASP ASVS numbers of each bug, and the HTTP requests that prove it.
- A runner that starts every version with Docker and checks that each bug shows up where it should and nowhere else.
