import { getUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { conflict, forbidden, json, notFound, parseId, unauthorized } from "@/lib/http";
import { canCancelInvoice } from "@/lib/policy";
import { serializeInvoice } from "@/lib/serialize";

type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, { params }: Context) {
  const user = await getUser(request);
  if (!user) return unauthorized();
  const id = parseId((await params).id);
  if (id === null) return notFound();

  return prisma.$transaction(async (tx) => {
    // Lock the invoice row so a cancel cannot interleave with a payment.
    await tx.$queryRaw`
      SELECT id FROM invoices
      WHERE id = ${id} AND organization_id = ${user.organizationId}
      FOR UPDATE`;
    const invoice = await tx.invoice.findFirst({
      where: { id, organizationId: user.organizationId },
    });
    if (!invoice) return notFound();
    if (!canCancelInvoice(user, invoice)) return forbidden();

    if (invoice.status !== "open") {
      return conflict(`Invoice is ${invoice.status} and cannot be cancelled`);
    }
    if (invoice.paidCents > 0) {
      return conflict("An invoice with payments cannot be cancelled");
    }

    const updated = await tx.invoice.update({
      where: { id: invoice.id, organizationId: user.organizationId },
      data: { status: "cancelled" },
    });
    return json(serializeInvoice(updated));
  });
}
