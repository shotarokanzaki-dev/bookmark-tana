import { redirect } from "next/navigation";
import { requireUser } from "@/lib/supabase/server";
import { Onboarding } from "./Onboarding";

export const maxDuration = 120;

export default async function OnboardingPage() {
  const { supabase, user } = await requireUser();
  const { data } = await supabase.from("profiles").select("onboarded").eq("user_id", user.id).maybeSingle();
  if (data?.onboarded) redirect("/");
  return <Onboarding />;
}
