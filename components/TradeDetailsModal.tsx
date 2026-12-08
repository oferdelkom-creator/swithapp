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
  // Return false (or a promise of false) when sending failed: the form stays open with
  // its values so the visitor can send again.
  onSubmit: (icebreakerText: string) => void | boolean | Promise<boolean | void>;
}) {
  const { t } = useLocale();
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState(false);
  async function handleSubmit(text: string) {
    if (sending) return;
    setSending(true);
    setFailed(false);
    try {
      const ok = await onSubmit(text);
      if (ok === false) setFailed(true);
    } catch {
      setFailed(true);
    } finally {
      setSending(false);
    }
  }
  const [ownCars, setOwnCars] = useState<OwnCar[]>([]);
  // Wait for the visitor's own listed cars before showing the form, so a single
  // listed car can be preselected instead of making them type it in again.
  const [ownCarsLoaded, setOwnCarsLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    async function loadOwnCars() {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        if (active) setOwnCarsLoaded(true);
        return;
      }
      const { data } = await supabase.from("cars").select("id,make,model,year,price")
        .eq("user_id", user.id).eq("for_swap", true).eq("category", "car")
        .is("sold_at", null).or("inventory_status.is.null,inventory_status.eq.available")
        .order("created_at", { ascending: false }).limit(100);
      if (active) {
        setOwnCars(data ?? []);
        setOwnCarsLoaded(true);
      }
    }
    loadOwnCars().catch(() => {
      if (active) setOwnCarsLoaded(true);
    });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape") onCancel();
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [onCancel]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm px-4 pb-4 sm:pb-0"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t("tradeModal.title")}
        className="card p-5 sm:p-6 w-full max-w-sm text-sm max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain"
      >
        {!ownCarsLoaded ? (
          <p className="py-8 text-center text-neutral-500">{t("swipe.loading")}</p>
        ) : (
        <div aria-busy={sending} className={sending ? "pointer-events-none opacity-60" : undefined}>
        {failed && <p role="alert" className="mb-3 rounded-lg bg-red-50 p-2 text-red-700">{t("tradeModal.sendFailed")}</p>}
        <TradeDetailsForm
          candidateMake={candidateMake}
          candidateModel={candidateModel}
          candidatePrice={candidatePrice}
          ownCars={ownCars}
          submitLabel={t("tradeModal.send")}
          onCancel={onCancel}
          onSubmit={(text) => void handleSubmit(text)}
        />
        </div>
        )}
      </div>
    </div>
  );
}
