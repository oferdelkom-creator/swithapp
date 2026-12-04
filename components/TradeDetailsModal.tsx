"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { useLocale } from "@/components/LocaleProvider";
import TradeDetailsForm from "@/components/TradeDetailsForm";

type OwnCar = { id: string; make: string; model: string; year: number | null; price: number | null };

// Thin overlay wrapper around TradeDetailsForm for an already signed-in visitor -
// the swipe fires as soon as they submit. A signed-out visitor gets the same form
// as the first step of QuickSignupModal instead, followed by phone/OTP.
export default function TradeDetailsModal({
  candidateMake,
  candidateModel,
  candidatePrice,
  onCancel,
  onSubmit,
}: {
  candidateMake: string;
  candidateModel: string;
  candidatePrice: number | null;
  onCancel: () => void;
  onSubmit: (icebreakerText: string) => void;
}) {
  const { t } = useLocale();
  const [ownCars, setOwnCars] = useState<OwnCar[]>([]);

  useEffect(() => {
    let active = true;
    async function loadOwnCars() {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      const { data } = await supabase.from("cars").select("id,make,model,year,price")
        .eq("user_id", user.id).eq("for_swap", true).eq("category", "car")
        .is("sold_at", null).or("inventory_status.is.null,inventory_status.eq.available")
        .order("created_at", { ascending: false }).limit(100);
      if (active) setOwnCars(data ?? []);
    }
    void loadOwnCars();
    return () => { active = false; };
  }, []);
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm px-4 pb-4 sm:pb-0">
      <div className="card p-6 w-full max-w-sm text-sm">
        <TradeDetailsForm
          candidateMake={candidateMake}
          candidateModel={candidateModel}
          candidatePrice={candidatePrice}
          ownCars={ownCars}
          submitLabel={t("tradeModal.send")}
          onCancel={onCancel}
          onSubmit={onSubmit}
        />
      </div>
    </div>
  );
}
