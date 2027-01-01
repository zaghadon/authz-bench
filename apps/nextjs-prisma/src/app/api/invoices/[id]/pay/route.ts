import { getUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import {
  badRequest,
  conflict,
  isPositiveInt,
  json,
  notFound,
  parseId,
  readJson,
  unauthorized,
  unprocessable,
} from "@/lib/http";
import { serializePayment } from "@/lib/serialize";

type Context = { params: Promise<{ id: string }> };

function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && (error as { code?: string }).code === "P2002";
}

export async function POST(request: Request, { params }: Context) {
  const user = await getUser(request);
  if (!user) return unauthorized();
  const id = parseId((await params).id);
  if (id === null) return notFound();

  const key = request.headers.get("idempotency-key");
  if (!key || key.length > 255) {
    return badRequest("An Idempotency-Key header of 1 to 255 characters is required");
  }

  const body = await readJson(request);
  const amountCents = body?.amount_cents;
  if (!isPositiveInt(amountCents)) {
    return unprocessable("amount_cents must be a positive integer");
  }

  try {
    return await prisma.$transaction(async (tx) => {
      // Lock the invoice row so payments for one invoice are applied one at a time.
      await tx.$queryRaw`
        SELECT id FROM invoices
        WHERE id = ${id} AND organization_id = ${user.organizationId}
        FOR UPDATE`;
      const invoice = await tx.invoice.findFirst({
        where: { id, organizationId: user.organizationId },
      });
      if (!invoice) return notFound();

      const existing = await tx.payment.findUnique({
        where: {
          organizationId_idempotencyKey: {
            organizationId: user.organizationId,
            idempotencyKey: key,
          },
        },
      });
      if (existing) {
        if (existing.invoiceId !== invoice.id || existing.amountCents !== amountCents) {
          return unprocessable("This Idempotency-Key was already used for a different payment");
        }
        return json(serializePayment(existing));
      }

      if (invoice.status !== "open") return conflict(`Invoice is ${invoice.status} and cannot be paid`);
      const balance = invoice.amountCents - invoice.paidCents;
      if (amountCents > balance) {
        return unprocessable(`amount_cents exceeds the outstanding balance of ${balance}`);
      }

      const payment = await tx.payment.create({
        data: {
          organizationId: user.organizationId,
          invoiceId: invoice.id,
          amountCents,
          idempotencyKey: key,
          createdById: user.id,
        },
      });
      const paidCents = invoice.paidCents + amountCents;
      await tx.invoice.update({
        where: { id: invoice.id, organizationId: user.organizationId },
        data: { paidCents, status: paidCents === invoice.amountCents ? "paid" : "open" },
      });
      return json(serializePayment(payment), 201);
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      return conflict("A payment with this Idempotency-Key is being processed, retry shortly");
    }
    throw error;
  }
}
