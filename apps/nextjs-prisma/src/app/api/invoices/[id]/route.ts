import { getUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { json, notFound, parseId, unauthorized } from "@/lib/http";
import { serializeInvoice } from "@/lib/serialize";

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
  return json(serializeInvoice(invoice));
}
