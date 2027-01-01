import bcrypt from "bcryptjs";
import { createSession } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { isText, json, readJson, unauthorized, unprocessable } from "@/lib/http";
import { serializeUser } from "@/lib/serialize";
import type { Role } from "@/lib/auth";

export async function POST(request: Request) {
  const body = await readJson(request);
  if (!body || !isText(body.email, 1, 320) || !isText(body.password, 1, 200)) {
    return unprocessable("email and password are required");
  }

  const user = await prisma.user.findUnique({ where: { email: body.email } });
  if (!user || !(await bcrypt.compare(body.password, user.passwordHash))) {
    return unauthorized();
  }

  const token = await createSession(user.id);
  return json({
    token,
    user: serializeUser({
      id: user.id,
      organizationId: user.organizationId,
      email: user.email,
      name: user.name,
      role: user.role as Role,
    }),
  });
}
