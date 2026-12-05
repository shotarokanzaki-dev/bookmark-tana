import Link from "next/link";
import { requireUser } from "@/lib/supabase/server";
import type { Category } from "@/lib/types";
import { AccountView } from "./AccountView";

export const dynamic = "force-dynamic";

export default async function AccountPage() {
  const { supabase, user } = await requireUser();
  const [{ data: profile }, { data: cats }] = await Promise.all([
    supabase.from("profiles").select("delivery_hour").eq("user_id", user.id).maybeSingle(),
    supabase.from("categories").select("*").order("position"),
  ]);
  return (
    <>
      <header className="topbar">
        <Link href="/" className="btn ghost" style={{ paddingLeft: 0 }}>← 戻る</Link>
      </header>
      <h1 style={{ fontSize: 20, margin: "0 2px 14px" }}>アカウント</h1>
      <AccountView
        email={user.email ?? ""}
        deliveryHour={profile?.delivery_hour ?? 6}
        categories={(cats ?? []) as Category[]}
      />
    </>
  );
}
