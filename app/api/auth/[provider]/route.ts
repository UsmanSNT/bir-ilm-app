import { startOAuth } from "@/lib/auth/handlers";

export const runtime = "edge";

export async function GET(request: Request, context: { params: Promise<{ provider: string }> }) {
  const { provider } = await context.params;
  if (provider !== "google" && provider !== "facebook") {
    return new Response("Not found", { status: 404 });
  }
  return startOAuth(request, provider);
}
