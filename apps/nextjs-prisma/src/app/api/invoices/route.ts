import { getUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import {
  isPositiveInt,
  isText,
  json,
  readJson,
  unauthorized,
  unprocessable,
} from "@/lib/http";
import { serializeInvoice } from "@/lib/serialize";

export async function GET(request: Request) {
  const user = await getUser(request);
  if (!user) return unauthorized();

  const invoices = await prisma.invoice.findMany({
    where: { organizationId: user.organizationId },
    orderBy: { id: "asc" },
  });
  return json({ data: invoices.map(serializeInvoice) });
}

export async function POST(request: Request) {
  const user = await getUser(request);
  if (!user) return unauthorized();

  const body = await readJson(request);
  if (!body || !isPositiveInt(body.project_id) || !isPositiveInt(body.amount_cents)) {
    return unprocessable("project_id and amount_cents must be positive integers");
  }
  if (body.description !== undefined && !isText(body.description, 0, 2000)) {
    return unprocessable("description must be a string of at most 2000 characters");
  }

  const project = await prisma.project.findFirst({
    where: { id: body.project_id, organizationId: user.organizationId },
  });
  if (!project) return unprocessable("project_id does not refer to one of your projects");

  const invoice = await prisma.invoice.create({
    data: {
      organizationId: user.organizationId,
      projectId: project.id,
      description: body.description ?? "",
      amountCents: body.amount_cents,
    },
  });
  return json(serializeInvoice(invoice), 201);
}
