#!/usr/bin/env python3
"""Regenerate the variant patches from the fixed apps.

Each vulnerable variant is one small edit to one file of the fixed app. The edits
are listed here so the patches can be rebuilt after the fixed app changes:

    python3 scripts/make-patches.py

After running it, update the line numbers in labels.yaml and run
`node runner/run.mjs --check-labels`.
"""
import difflib
import pathlib

ROOT = pathlib.Path(__file__).resolve().parent.parent

# app -> variant -> (file, text to find, replacement). Only the first match is replaced.
EDITS = {
    "nextjs-prisma": {
        "cross-tenant-read": (
            "src/app/api/invoices/[id]/route.ts",
            "    where: { id, organizationId: user.organizationId },\n",
            "    where: { id },\n",
        ),
        "bola-update": (
            # The first match is in the PATCH handler. DELETE keeps its check.
            "src/app/api/projects/[id]/route.ts",
            "  if (!canModifyProject(user, project)) return forbidden();\n",
            "",
        ),
        "non-idempotent-payment": (
            "src/app/api/invoices/[id]/pay/route.ts",
            '  const key = request.headers.get("idempotency-key");\n',
            "  const key = crypto.randomUUID();\n",
        ),
        "illegal-state-transition": (
            "src/app/api/invoices/[id]/pay/route.ts",
            '      if (invoice.status !== "open") return conflict(`Invoice is ${invoice.status} and cannot be paid`);\n',
            "",
        ),
    },
    "laravel-eloquent": {
        "cross-tenant-read": (
            "app/Http/Controllers/InvoiceController.php",
            "        $invoice = Invoice::where('organization_id', $request->user()->organization_id)->findOrFail($id);\n",
            "        $invoice = Invoice::findOrFail($id);\n",
        ),
        "bola-update": (
            "app/Http/Controllers/ProjectController.php",
            "        Gate::authorize('update', $project);\n",
            "",
        ),
        "non-idempotent-payment": (
            "app/Http/Controllers/PaymentController.php",
            "        $key = $request->header('Idempotency-Key');\n",
            "        $key = (string) Str::uuid();\n",
        ),
        "illegal-state-transition": (
            "app/Http/Controllers/PaymentController.php",
            "                abort_if($invoice->status !== Invoice::STATUS_OPEN, 409, "
            '"Invoice is {$invoice->status} and cannot be paid");\n',
            "",
        ),
    },
}


def main() -> None:
    for app, variants in EDITS.items():
        for name, (rel, old, new) in variants.items():
            source = (ROOT / "apps" / app / rel).read_text()
            if old not in source:
                raise SystemExit(f"{app}/{name}: text to replace was not found in {rel}")
            patched = source.replace(old, new, 1)
            diff = difflib.unified_diff(
                source.splitlines(keepends=True),
                patched.splitlines(keepends=True),
                fromfile=f"a/{rel}",
                tofile=f"b/{rel}",
                n=3,
            )
            out = ROOT / "apps" / app / "variants" / f"{name}.patch"
            out.write_text("".join(diff))
            print(f"wrote {out.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
