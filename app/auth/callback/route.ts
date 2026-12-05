import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

/** Google / メールリンクから戻ってきたときにセッションを作る */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  if (!code) return NextResponse.redirect(`${origin}/login?error=1`);

  const supabase = await createClient();
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error || !data.user) return NextResponse.redirect(`${origin}/login?error=1`);

  const { data: profile } = await supabase
    .from("profiles").select("onboarded").eq("user_id", data.user.id).maybeSingle();
  return NextResponse.redirect(`${origin}${profile?.onboarded ? "/" : "/onboarding"}`);
}
