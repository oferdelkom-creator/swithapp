"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { normalizeVehicleMake } from "@/lib/vehicleMake";
import { useLocale } from "@/components/LocaleProvider";
import type { Car, InventoryStatus } from "@/lib/types";

type InventoryCar = Pick<
  Car,
  "id" | "make" | "model" | "year" | "photo_urls" | "for_sale" | "for_swap" | "sold_at" | "price"
> & { inventory_status: InventoryStatus | null };

type Filter = "all" | "available" | "reserved" | "sold" | "for_sale" | "for_swap";

export default function InventoryTable({ inventory }: { inventory: InventoryCar[] }) {
  const { t } = useLocale();
  const router = useRouter();
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [savingCarId, setSavingCarId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const filtered = inventory.filter((car) => {
    const status = car.inventory_status ?? (car.sold_at ? "sold" : "available");
    if (filter === "available" && status !== "available") return false;
    if (filter === "reserved" && status !== "reserved") return false;
    if (filter === "sold" && status !== "sold") return false;
    if (filter === "for_sale" && !(status === "available" && car.for_sale)) return false;
    if (filter === "for_swap" && !(status === "available" && car.for_swap)) return false;
    if (query.trim()) {
      const q = query.trim().toLowerCase();
      if (!`${normalizeVehicleMake(car.make)} ${car.model}`.toLowerCase().includes(q)) return false;
    }
    return true;
  });

  const filters: { key: Filter; label: string }[] = [
    { key: "all", label: t("business.filterAll") },
    { key: "available", label: t("business.statusAvailable") },
    { key: "reserved", label: t("business.statusReserved") },
    { key: "sold", label: t("business.statusSold") },
    { key: "for_sale", label: t("business.filterForSale") },
    { key: "for_swap", label: t("business.filterForSwap") },
  ];

  async function changeStatus(car: InventoryCar, nextStatus: InventoryStatus) {
    if ((car.inventory_status ?? (car.sold_at ? "sold" : "available")) === nextStatus) return;
    setSavingCarId(car.id);
    setError(null);
    const wasSold = car.inventory_status === "sold" || Boolean(car.sold_at);
    const patch: Record<string, unknown> = { inventory_status: nextStatus };
    if (nextStatus === "sold") {
      patch.sold_at = new Date().toISOString();
      patch.for_sale = false;
      patch.for_swap = false;
    } else if (wasSold) {
      patch.sold_at = null;
      patch.for_sale = true;
      patch.for_swap = true;
    }
    try {
      const supabase = createClient();
      const { error: updateError } = await supabase.from("cars").update(patch).eq("id", car.id);
      if (updateError) {
        setError(t("business.statusUpdateError"));
        return;
      }
      router.refresh();
    } catch {
      setError(t("business.statusUpdateError"));
    } finally {
      setSavingCarId(null);
    }
  }

  return (
    <div>
      <div className="flex gap-2 mb-3 text-sm overflow-x-auto no-scrollbar">
        {filters.map((item) => (
          <button
            key={item.key}
            onClick={() => setFilter(item.key)}
            className={`shrink-0 px-4 py-2 text-sm ${filter === item.key ? "chip-active" : "chip-inactive"}`}
          >
            {item.label}
          </button>
        ))}
      </div>

      <input
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder={t("business.searchPlaceholder")}
        className="field mb-4"
      />
      {error && <p role="alert" className="mb-3 text-sm text-red-600">{error}</p>}

      <div className="space-y-3">
        {filtered.length ? (
          filtered.map((car) => (
            <div key={car.id} className={`card p-4 flex flex-wrap items-center gap-4 ${car.inventory_status === "sold" || car.sold_at ? "opacity-70" : ""}`}>
              {car.photo_urls?.[0] ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={car.photo_urls[0]} alt="" className="w-14 h-14 object-cover rounded-lg shrink-0" />
              ) : (
                <div className="w-14 h-14 rounded-lg bg-neutral-100 shrink-0" />
              )}
              <Link href={`/cars/${car.id}/edit`} className="flex-1 min-w-0">
                <p className="font-medium truncate">
                  {normalizeVehicleMake(car.make)} {car.model} {car.year ?? ""}
                </p>
                <p className="text-xs text-muted">
                  {car.for_sale ? t("cars.forSale") : ""}
                  {car.for_sale && car.for_swap ? " · " : ""}
                  {car.for_swap ? t("cars.forSwap") : ""}
                  {car.price ? ` · ₪${car.price}` : ""}
                </p>
              </Link>
              <label className="flex items-center gap-2 text-sm">
                <span>{t("business.inventoryStatus")}</span>
                <select
                  value={car.inventory_status ?? (car.sold_at ? "sold" : "available")}
                  onChange={(event) => void changeStatus(car, event.target.value as InventoryStatus)}
                  disabled={savingCarId === car.id}
                  className="field w-auto min-w-32"
                  aria-label={`${t("business.inventoryStatus")}: ${car.make} ${car.model}`}
                >
                  <option value="available">{t("business.statusAvailable")}</option>
                  <option value="reserved">{t("business.statusReserved")}</option>
                  <option value="sold">{t("business.statusSold")}</option>
                </select>
              </label>
            </div>
          ))
        ) : inventory.length ? (
          <p className="text-neutral-500 text-sm">{t("business.noResults")}</p>
        ) : (
          <p className="text-neutral-500 text-sm">{t("business.noInventory")}</p>
        )}
      </div>
    </div>
  );
}
