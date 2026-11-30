import { signOut } from "@/lib/auth/handlers";

export const runtime = "edge";

export async function POST(request: Request) {
  return signOut(request);
}
