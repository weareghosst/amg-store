import { timingSafeEqual } from "node:crypto";
import { dispatchArrivals } from "@/lib/push/queue";
import { pushConfigured } from "@/lib/push/firebase";

export const maxDuration = 60;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const expected = Buffer.from(`Bearer ${secret}`);
  const received = Buffer.from(request.headers.get("authorization") ?? "");
  if (!secret || received.length !== expected.length || !timingSafeEqual(received, expected)) {
    return new Response(null, { status: 401 });
  }
  if (!pushConfigured()) return new Response(null, { status: 503 });
  const result = await dispatchArrivals();
  return Response.json(result, { status: result.failed ? 502 : 200, headers: { "Cache-Control": "no-store" } });
}
