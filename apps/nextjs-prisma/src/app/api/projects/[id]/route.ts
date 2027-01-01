import { getUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import {
  conflict,
  forbidden,
  isText,
  json,
  notFound,
  parseId,
  readJson,
  unauthorized,
  unprocessable,
} from "@/lib/http";
import { canModifyProject } from "@/lib/policy";
import { serializeProject } from "@/lib/serialize";

type Context = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: Context) {
  const user = await getUser(request);
  if (!user) return unauthorized();
  const id = parseId((await params).id);
  if (id === null) return notFound();

  const project = await prisma.project.findFirst({
    where: { id, organizationId: user.organizationId },
  });
  if (!project) return notFound();
  return json(serializeProject(project));
}

export async function PATCH(request: Request, { params }: Context) {
  const user = await getUser(request);
  if (!user) return unauthorized();
  const id = parseId((await params).id);
  if (id === null) return notFound();

  const project = await prisma.project.findFirst({
    where: { id, organizationId: user.organizationId },
  });
  if (!project) return notFound();
  if (!canModifyProject(user, project)) return forbidden();

  const body = await readJson(request);
  if (!body) return unprocessable("A JSON object is required");
  if (body.name !== undefined && !isText(body.name, 1, 200)) {
    return unprocessable("name must be a string of 1 to 200 characters");
  }
  if (body.description !== undefined && !isText(body.description, 0, 2000)) {
    return unprocessable("description must be a string of at most 2000 characters");
  }

  const updated = await prisma.project.update({
    where: { id: project.id, organizationId: user.organizationId },
    data: { name: body.name, description: body.description },
  });
  return json(serializeProject(updated));
}

export async function DELETE(request: Request, { params }: Context) {
  const user = await getUser(request);
  if (!user) return unauthorized();
  const id = parseId((await params).id);
  if (id === null) return notFound();

  const project = await prisma.project.findFirst({
    where: { id, organizationId: user.organizationId },
  });
  if (!project) return notFound();
  if (!canModifyProject(user, project)) return forbidden();

  const invoices = await prisma.invoice.count({
    where: { projectId: project.id, organizationId: user.organizationId },
  });
  if (invoices > 0) return conflict("A project with invoices cannot be deleted");

  await prisma.project.delete({
    where: { id: project.id, organizationId: user.organizationId },
  });
  return new Response(null, { status: 204 });
}
