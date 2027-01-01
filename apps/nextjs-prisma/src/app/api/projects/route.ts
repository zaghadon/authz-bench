import { getUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { isText, json, readJson, unauthorized, unprocessable } from "@/lib/http";
import { serializeProject } from "@/lib/serialize";

export async function GET(request: Request) {
  const user = await getUser(request);
  if (!user) return unauthorized();

  const projects = await prisma.project.findMany({
    where: { organizationId: user.organizationId },
    orderBy: { id: "asc" },
  });
  return json({ data: projects.map(serializeProject) });
}

export async function POST(request: Request) {
  const user = await getUser(request);
  if (!user) return unauthorized();

  const body = await readJson(request);
  if (!body || !isText(body.name, 1, 200)) {
    return unprocessable("name is required (1 to 200 characters)");
  }
  if (body.description !== undefined && !isText(body.description, 0, 2000)) {
    return unprocessable("description must be a string of at most 2000 characters");
  }

  const project = await prisma.project.create({
    data: {
      organizationId: user.organizationId,
      ownerId: user.id,
      name: body.name,
      description: body.description ?? "",
    },
  });
  return json(serializeProject(project), 201);
}
