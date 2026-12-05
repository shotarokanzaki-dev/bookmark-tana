import { NextResponse, type NextRequest } from "next/server";
import { collect } from "@/lib/collect";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Vercel Cron から毎朝 4:00 JST に呼ばれる。CRON_SECRET で保護 */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const result = await collect();
  return NextResponse.json(result);
}
