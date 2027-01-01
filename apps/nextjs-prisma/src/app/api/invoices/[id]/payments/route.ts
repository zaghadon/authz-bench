import { getUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { json, notFound, parseId, unauthorized } from "@/lib/http";
import { serializePayment } from "@/lib/serialize";

type Context = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: Context) {
  const user = await getUser(request);
  if (!user) return unauthorized();
  const id = parseId((await params).id);
  if (id === null) return notFound();

  const invoice = await prisma.invoice.findFirst({
    where: { id, organizationId: user.organizationId },
  });
  if (!invoice) return notFound();

  const payments = await prisma.payment.findMany({
    where: { invoiceId: invoice.id, organizationId: user.organizationId },
    orderBy: { id: "asc" },
  });
  return json({ data: payments.map(serializePayment) });
}
