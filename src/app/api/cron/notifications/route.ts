import { dispatchArrivals } from "@/lib/push/queue";
import { runCampaigns } from "@/lib/push/campaigns";
import { allowedJob } from "@/lib/push/scheduler";
import { pushConfigured } from "@/lib/push/firebase";
export const maxDuration = 60;
export async function GET(request: Request) {
  if (!(await allowedJob(request))) return new Response(null, { status: 401 });
  if (!pushConfigured()) return new Response(null, { status: 503 });
  const [arrivals, campaigns] = await Promise.all([
    dispatchArrivals(),
    runCampaigns(),
  ]);
  return Response.json(
    { arrivals, campaigns },
    {
      status: arrivals.failed + campaigns.failed ? 502 : 200,
      headers: { "Cache-Control": "no-store" },
    },
  );
}
