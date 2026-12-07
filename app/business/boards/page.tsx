import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import Boards, { type BoardCar, type DealerLead, type LotRow } from "./Boards";

export default async function BoardsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/business/login?next=/business/boards");

  const { data: me } = await supabase
    .from("users")
    .select("role, business_name")
    .eq("id", user.id)
    .maybeSingle<{ role: string; business_name: string | null }>();
  if (!me || !["dealer", "importer"].includes(me.role)) redirect("/");

  const [{ data: leads }, { data: cars }, { data: lot }] = await Promise.all([
    supabase
      .from("dealer_leads")
      .select("id, name, phone, car_id, car_label, source, status, assignee, follow_up_on, notes, contact_consent, created_at")
      .eq("dealer_id", user.id)
      .order("created_at", { ascending: false })
      .limit(500)
      .returns<DealerLead[]>(),
    supabase
      .from("cars")
      .select("id, make, model, year, price, photo_urls, sold_at, inventory_status, created_at")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .returns<BoardCar[]>(),
    supabase
      .from("dealer_car_lot")
      .select("car_id, lot_stage, acquisition_cost, prep_cost")
      .eq("dealer_id", user.id)
      .returns<LotRow[]>(),
  ]);

  return (
    <Boards
      dealerId={user.id}
      businessName={me.business_name}
      initialLeads={leads ?? []}
      cars={cars ?? []}
      initialLot={lot ?? []}
    />
  );
}
