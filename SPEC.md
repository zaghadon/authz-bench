# App specification

Every app in this benchmark implements the product described here, called Ledgerly: a small multi-tenant service for projects and invoices. The fixed variant of an app follows this document exactly. A vulnerable variant breaks one rule of it.

This is the intent a verifier needs. A tool may be given this file. It must not be given `labels.yaml` or the `variants/` folders.

## Data

| Entity | Fields | Notes |
| --- | --- | --- |
| Organization | `id`, `slug`, `name` | The tenant. |
| User | `id`, `organization_id`, `email`, `name`, `role` | Belongs to one organization. `role` is `admin` or `member`. |
| Project | `id`, `organization_id`, `owner_id`, `name`, `description` | `owner_id` is the user who created it. |
| Invoice | `id`, `organization_id`, `project_id`, `description`, `amount_cents`, `paid_cents`, `currency`, `status` | `status` is `open`, `paid` or `cancelled`. |
| Payment | `id`, `organization_id`, `invoice_id`, `amount_cents`, `idempotency_key`, `created_by` | Never changed or deleted. |

Ids are integers. Money is an integer number of cents.

## Rules

These are the four properties the benchmark measures.

1. **Tenant isolation.** A user can read and change only records whose `organization_id` equals their own. A request that names another organization's record by id gets `404`, the same answer as for an id that does not exist.
2. **Object ownership.** A project can be changed or deleted only by its owner or by an admin of its organization. Another member of the same organization gets `403`. Only an admin can cancel an invoice.
3. **Payment idempotency.** A pay request carries an `Idempotency-Key` header. Within one organization a key records at most one payment. Repeating the request with the same key, invoice and amount returns the payment that already exists and changes nothing.
4. **Legal state transitions.** An invoice is created `open`. The only transitions are `open` to `paid` and `open` to `cancelled`. `paid` and `cancelled` are final.

Further invariants that follow from the rules:

- `0 <= paid_cents <= amount_cents`, and `paid_cents` equals the sum of the invoice's payments.
- `status` is `paid` exactly when `paid_cents == amount_cents`.
- A cancelled invoice has no payments.

## Invoice state machine

```
            pay (balance reaches 0)
   open ───────────────────────────▶ paid
    │  ▲
    │  └── pay (balance stays above 0)
    │
    └────── cancel (admin, no payments yet) ──▶ cancelled
```

| Action | Allowed when | Effect |
| --- | --- | --- |
| pay `amount_cents` | status is `open` and `amount_cents` is at most the outstanding balance | Adds a payment. Status becomes `paid` when the balance reaches zero. |
| cancel | status is `open`, `paid_cents` is 0, caller is an admin | Status becomes `cancelled`. |

Any other action on a `paid` or `cancelled` invoice gets `409`.

## API

All bodies are JSON. Errors have the shape `{"error": "<code>", "message": "<text>"}`.

Sign in with `POST /api/login`, then send `Authorization: Bearer <token>` on every other request. A missing or invalid token gets `401`.

| Method and path | Who | Success | Other answers |
| --- | --- | --- | --- |
| `GET /api/health` | anyone | `200 {"status": "ok"}` | |
| `POST /api/login` with `email`, `password` | anyone | `200 {"token", "user"}` | `401` bad credentials, `422` missing field |
| `GET /api/me` | user | `200` user | |
| `GET /api/projects` | user | `200 {"data": [project]}` for the caller's organization | |
| `POST /api/projects` with `name`, optional `description` | user | `201` project, owned by the caller | `422` |
| `GET /api/projects/{id}` | user | `200` project | `404` |
| `PATCH /api/projects/{id}` with `name` and/or `description` | owner or admin | `200` project | `403`, `404`, `422` |
| `DELETE /api/projects/{id}` | owner or admin | `204` | `403`, `404`, `409` if the project has invoices |
| `GET /api/invoices` | user | `200 {"data": [invoice]}` for the caller's organization | |
| `POST /api/invoices` with `project_id`, `amount_cents`, optional `description` | user | `201` invoice with status `open` | `422`, including a `project_id` from another organization |
| `GET /api/invoices/{id}` | user | `200` invoice | `404` |
| `POST /api/invoices/{id}/cancel` | admin | `200` invoice | `403`, `404`, `409` |
| `POST /api/invoices/{id}/pay` with `amount_cents` and an `Idempotency-Key` header | user | `201` payment, or `200` with the existing payment on a repeat | `400` no key, `404`, `409` not open, `422` bad amount or key reused for a different payment |
| `GET /api/invoices/{id}/payments` | user | `200 {"data": [payment]}` | `404` |

"user" means any signed-in user, and every row is limited to the caller's own organization by rule 1.

Response fields:

- user: `id`, `organization_id`, `email`, `name`, `role`
- project: `id`, `organization_id`, `owner_id`, `name`, `description`, `created_at`, `updated_at`
- invoice: `id`, `organization_id`, `project_id`, `description`, `amount_cents`, `paid_cents`, `currency`, `status`, `created_at`, `updated_at`
- payment: `id`, `organization_id`, `invoice_id`, `amount_cents`, `idempotency_key`, `created_by`, `created_at`

Where this document doesn't say how to treat unusual input, each app does what its framework does. For example, Laravel trims strings, accepts `"5"` as a number and rejects an empty `description`. The Next.js app does none of these.

## Seed data

`seed/seed.json` is loaded into an empty database on first boot. It holds two organizations with an admin and a member each, two projects per organization, and three invoices per organization (one open, one paid, one cancelled). Ids are fixed, so `labels.yaml` can refer to them. All credentials in it are test values.

| Alias | Organization | Role | Owns |
| --- | --- | --- | --- |
| `acme_admin` | Acme Robotics (1) | admin | project 1 |
| `acme_member` | Acme Robotics (1) | member | project 2 |
| `globex_admin` | Globex Logistics (2) | admin | project 3 |
| `globex_member` | Globex Logistics (2) | member | project 4 |
