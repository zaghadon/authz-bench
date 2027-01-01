import { getUser } from "@/lib/auth";
import { json, unauthorized } from "@/lib/http";
import { serializeUser } from "@/lib/serialize";

export async function GET(request: Request) {
  const user = await getUser(request);
  if (!user) return unauthorized();
  return json(serializeUser(user));
}
