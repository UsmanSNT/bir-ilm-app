import { isAuthProvider } from "@/lib/auth/config";
import { finishLogin } from "@/lib/auth/handlers";

export const runtime = "edge";

export async function GET(request: Request, context: { params: Promise<{ provider: string }> }) {
  const { provider } = await context.params;
  if (!isAuthProvider(provider)) return new Response("Not found", { status: 404 });
  return finishLogin(request, provider);
}
