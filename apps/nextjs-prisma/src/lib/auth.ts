import { createHash, randomBytes } from "node:crypto";
import { prisma } from "@/lib/db";

export type Role = "admin" | "member";

export type AuthUser = {
  id: number;
  organizationId: number;
  email: string;
  name: string;
  role: Role;
};

const SESSION_TTL_MS = 24 * 60 * 60 * 1000;

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function createSession(userId: number): Promise<string> {
  const token = randomBytes(32).toString("hex");
  await prisma.session.create({
    data: {
      userId,
      tokenHash: hashToken(token),
      expiresAt: new Date(Date.now() + SESSION_TTL_MS),
    },
  });
  return token;
}

export async function getUser(request: Request): Promise<AuthUser | null> {
  const header = request.headers.get("authorization") ?? "";
  const match = /^Bearer ([0-9a-f]{64})$/.exec(header);
  if (!match) return null;

  const session = await prisma.session.findUnique({
    where: { tokenHash: hashToken(match[1]) },
    include: { user: true },
  });
  if (!session || session.expiresAt.getTime() <= Date.now()) return null;

  const { id, organizationId, email, name, role } = session.user;
  return { id, organizationId, email, name, role: role as Role };
}
