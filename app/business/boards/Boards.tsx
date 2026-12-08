"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { normalizeVehicleMake } from "@/lib/vehicleMake";
import type { InventoryStatus } from "@/lib/types";
import { LEAD_COLUMNS } from "./leadColumns";

export type LeadStatus = "new" | "in_progress" | "test_drive" | "offer" | "won" | "lost";
export type LeadSource = "manual" | "switchapp" | "website" | "whatsapp" | "phone" | "facebook" | "walk_in" | "other";
// manual: added by the dealer. interest: an anonymous like. swap_request: a customer
// sent their own car's details asking to trade it in.
export type LeadKind = "manual" | "interest" | "swap_request";
export type LotStage = "arrived" | "prep" | "ready";
type CarStage = LotStage | "reserved" | "sold";

export type DealerLead = {
  id: string;
  name: string;
  phone: string | null;
  car_id: string | null;
  car_label: string | null;
  source: LeadSource;
  status: LeadStatus;
  assignee: string | null;
  follow_up_on: string | null;
  notes: string | null;
  kind: LeadKind;
  request_details: string | null;
  created_at: string;
};

export type BoardCar = {
  id: string;
  make: string;
  model: string;
  year: number | null;
  price: number | null;
  photo_urls: string[] | null;
  sold_at: string | null;
  inventory_status: InventoryStatus | null;
  created_at: string;
};

export type LotRow = {
  car_id: string;
  lot_stage: LotStage;
  acquisition_cost: number | null;
  prep_cost: number | null;
};

const LEAD_STATUSES: { key: LeadStatus; label: string; color: string }[] = [
  { key: "new", label: "חדש", color: "#579bfc" },
  { key: "in_progress", label: "בטיפול", color: "#fdab3d" },
  { key: "test_drive", label: "נסיעת מבחן", color: "#a25ddc" },
  { key: "offer", label: "הצעה", color: "#ff7575" },
  { key: "won", label: "נסגר", color: "#00c875" },
  { key: "lost", label: "אבד", color: "#7f8794" },
];

const CAR_STAGES: { key: CarStage; label: string; color: string }[] = [
  { key: "arrived", label: "נכנס למגרש", color: "#579bfc" },
  { key: "prep", label: "בהכנה", color: "#fdab3d" },
  { key: "ready", label: "מוכן למכירה", color: "#00c875" },
  { key: "reserved", label: "שמור", color: "#a25ddc" },
  { key: "sold", label: "נמכר", color: "#7f8794" },
];

const SOURCES: { key: LeadSource; label: string }[] = [
  { key: "manual", label: "ידני" },
  { key: "switchapp", label: "לייק ב-SwitchApp" },
  { key: "website", label: "אתר" },
  { key: "whatsapp", label: "וואטסאפ" },
  { key: "phone", label: "טלפון" },
  { key: "facebook", label: "פייסבוק" },
  { key: "walk_in", label: "הגיע למגרש" },
  { key: "other", label: "אחר" },
];

const STALE_DAYS = 45;

function todayIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function daysBetween(fromIso: string, toIso: string) {
  return Math.round((Date.parse(`${toIso}T00:00:00`) - Date.parse(`${fromIso}T00:00:00`)) / 86_400_000);
}

function daysOnLot(createdAt: string) {
  return Math.max(0, Math.floor((Date.now() - Date.parse(createdAt)) / 86_400_000));
}

function ils(n: number | null | undefined) {
  return n == null ? "-" : `₪${n.toLocaleString("he-IL")}`;
}

function carName(car: Pick<BoardCar, "make" | "model" | "year">) {
  return `${normalizeVehicleMake(car.make)} ${car.model} ${car.year ?? ""}`.trim();
}

function whatsappUrl(phone: string) {
  let digits = phone.replace(/\D/g, "");
  if (digits.startsWith("0")) digits = `972${digits.slice(1)}`;
  return `https://wa.me/${digits}`;
}

function carStage(car: BoardCar, lot: LotRow | undefined): CarStage {
  const status = car.inventory_status ?? (car.sold_at ? "sold" : "available");
  if (status === "sold" || status === "reserved") return status;
  return lot?.lot_stage ?? "ready";
}

function FollowUp({ date }: { date: string | null }) {
  if (!date) return <span className="text-neutral-400">-</span>;
  const diff = daysBetween(todayIso(), date);
  if (diff < 0) return <span className="font-semibold text-red-600">{diff === -1 ? "באיחור של יום" : `באיחור ${-diff} ימים`}</span>;
  if (diff === 0) return <span className="font-semibold text-amber-600">היום</span>;
  if (diff === 1) return <span>מחר</span>;
  return <span>בעוד {diff} ימים</span>;
}

function StatusSelect<T extends string>({
  value,
  options,
  onChange,
  label,
  disabled,
}: {
  value: T;
  options: { key: T; label: string; color: string }[];
  onChange: (v: T) => void;
  label: string;
  disabled?: boolean;
}) {
  const current = options.find((o) => o.key === value) ?? options[0];
  return (
    <select
      aria-label={label}
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value as T)}
      className="min-h-10 w-36 cursor-pointer rounded-md border-0 px-2 text-center text-sm font-bold text-white"
      style={{ background: current.color }}
    >
      {options.map((o) => (
        <option key={o.key} value={o.key} className="bg-white text-neutral-900">
          {o.label}
        </option>
      ))}
    </select>
  );
}

const emptyLead = { name: "", phone: "", car_id: "", car_label: "", source: "manual" as LeadSource, assignee: "", follow_up_on: "" };

export default function Boards({
  dealerId,
  businessName,
  initialLeads,
  cars,
  initialLot,
}: {
  dealerId: string;
  businessName: string | null;
  initialLeads: DealerLead[];
  cars: BoardCar[];
  initialLot: LotRow[];
}) {
  const [board, setBoard] = useState<"leads" | "inventory">("leads");
  const [view, setView] = useState<"table" | "kanban">("table");
  const [query, setQuery] = useState("");
  const [leads, setLeads] = useState(initialLeads);
  const [carRows, setCarRows] = useState(cars);
  const [lot, setLot] = useState<Record<string, LotRow>>(() => Object.fromEntries(initialLot.map((r) => [r.car_id, r])));
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState(emptyLead);
  const [dragId, setDragId] = useState<string | null>(null);
  const [reply, setReply] = useState<{ lead: DealerLead; text: string; loading: boolean; error: string | null } | null>(null);

  async function draftReply(lead: DealerLead) {
    setReply({ lead, text: "", loading: true, error: null });
    try {
      const res = await fetch("/api/dealer/lead-reply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ leadId: lead.id }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || typeof body.text !== "string") {
        const msg = body.error === "hourly_limit" || body.error === "ai_limit" ? "הגעתם למגבלת הניסוחים לשעה. נסו שוב מאוחר יותר." : "הניסוח נכשל. נסו שוב.";
        setReply({ lead, text: "", loading: false, error: msg });
        return;
      }
      setReply({ lead, text: body.text, loading: false, error: null });
    } catch {
      setReply({ lead, text: "", loading: false, error: "הניסוח נכשל. נסו שוב." });
    }
  }

  const today = todayIso();
  const q = query.trim().toLowerCase();

  const visibleLeads = useMemo(
    () =>
      leads.filter(
        (l) => !q || [l.name, l.phone, l.car_label, l.assignee, l.notes, l.request_details].some((v) => v?.toLowerCase().includes(q))
      ),
    [leads, q]
  );
  const visibleCars = useMemo(() => carRows.filter((c) => !q || carName(c).toLowerCase().includes(q)), [carRows, q]);

  const kpis = [
    { n: leads.filter((l) => l.status === "new").length, label: "לידים חדשים" },
    {
      n: leads.filter((l) => l.follow_up_on && l.follow_up_on < today && l.status !== "won" && l.status !== "lost").length,
      label: "מעקבים באיחור",
    },
    { n: carRows.filter((c) => carStage(c, lot[c.id]) === "ready").length, label: "רכבים מוכנים" },
    {
      n: carRows.filter((c) => !["reserved", "sold"].includes(carStage(c, lot[c.id])) && daysOnLot(c.created_at) >= STALE_DAYS)
        .length,
      label: `עומדים ${STALE_DAYS}+ יום`,
    },
  ];

  async function patchLead(id: string, patch: Partial<DealerLead>) {
    const before = leads;
    setLeads((ls) => ls.map((l) => (l.id === id ? { ...l, ...patch } : l)));
    setError(null);
    const { error: e } = await createClient().from("dealer_leads").update(patch).eq("id", id);
    if (e) {
      setLeads(before);
      setError("השמירה נכשלה. נסו שוב.");
    }
  }

  async function deleteLead(id: string) {
    const before = leads;
    setLeads((ls) => ls.filter((l) => l.id !== id));
    const { error: e } = await createClient().from("dealer_leads").delete().eq("id", id);
    if (e) {
      setLeads(before);
      setError("המחיקה נכשלה. נסו שוב.");
    }
  }

  async function addLead(e: React.FormEvent) {
    e.preventDefault();
    if (!draft.name.trim()) return;
    setError(null);
    const car = carRows.find((c) => c.id === draft.car_id);
    const row = {
      dealer_id: dealerId,
      name: draft.name.trim(),
      phone: draft.phone.trim() || null,
      car_id: car?.id ?? null,
      car_label: car ? carName(car) : draft.car_label.trim() || null,
      source: draft.source,
      assignee: draft.assignee.trim() || null,
      follow_up_on: draft.follow_up_on || null,
    };
    const { data, error: e2 } = await createClient()
      .from("dealer_leads")
      .insert(row)
      .select(LEAD_COLUMNS)
      .single<DealerLead>();
    if (e2 || !data) {
      setError("הוספת הליד נכשלה. נסו שוב.");
      return;
    }
    setLeads((ls) => [data, ...ls]);
    setDraft(emptyLead);
    setAdding(false);
  }

  async function setCarStage(car: BoardCar, next: CarStage) {
    const prevCars = carRows;
    const prevLot = lot;
    setError(null);
    const supabase = createClient();
    const wasSold = car.inventory_status === "sold" || Boolean(car.sold_at);
    const carPatch: Record<string, unknown> = {};
    if (next === "sold") {
      Object.assign(carPatch, { inventory_status: "sold", sold_at: new Date().toISOString(), for_sale: false, for_swap: false });
    } else if (next === "reserved") {
      carPatch.inventory_status = "reserved";
    } else {
      carPatch.inventory_status = "available";
      if (wasSold) Object.assign(carPatch, { sold_at: null, for_sale: true, for_swap: true });
    }
    setCarRows((cs) => cs.map((c) => (c.id === car.id ? ({ ...c, ...carPatch } as BoardCar) : c)));
    if (next !== "sold" && next !== "reserved") {
      setLot((m) => ({ ...m, [car.id]: { ...(m[car.id] ?? { car_id: car.id, acquisition_cost: null, prep_cost: null }), lot_stage: next } }));
    }
    const { error: e1 } = await supabase.from("cars").update(carPatch).eq("id", car.id);
    let e2 = null;
    if (!e1 && next !== "sold" && next !== "reserved") {
      ({ error: e2 } = await supabase
        .from("dealer_car_lot")
        .upsert({ car_id: car.id, dealer_id: dealerId, lot_stage: next, updated_at: new Date().toISOString() }, { onConflict: "car_id" }));
    }
    if (e1 || e2) {
      setCarRows(prevCars);
      setLot(prevLot);
      setError("עדכון הרכב נכשל. נסו שוב.");
    }
  }

  async function setCost(car: BoardCar, field: "acquisition_cost" | "prep_cost", raw: string) {
    const value = raw.trim() === "" ? null : Math.max(0, Math.round(Number(raw.replace(/[^\d.]/g, ""))));
    if (value !== null && Number.isNaN(value)) return;
    const existing = lot[car.id];
    if ((existing?.[field] ?? null) === value) return;
    const prevLot = lot;
    const nextRow: LotRow = {
      car_id: car.id,
      lot_stage: existing?.lot_stage ?? "ready",
      acquisition_cost: existing?.acquisition_cost ?? null,
      prep_cost: existing?.prep_cost ?? null,
      [field]: value,
    };
    setLot((m) => ({ ...m, [car.id]: nextRow }));
    const { error: e } = await createClient()
      .from("dealer_car_lot")
      .upsert({ ...nextRow, dealer_id: dealerId, updated_at: new Date().toISOString() }, { onConflict: "car_id" });
    if (e) {
      setLot(prevLot);
      setError("שמירת העלות נכשלה. נסו שוב.");
    }
  }

  function onDrop(stage: string) {
    if (!dragId) return;
    if (board === "leads") void patchLead(dragId, { status: stage as LeadStatus });
    else {
      const car = carRows.find((c) => c.id === dragId);
      if (car) void setCarStage(car, stage as CarStage);
    }
    setDragId(null);
  }

  const tabClass = (on: boolean) => `shrink-0 px-4 py-2 text-sm ${on ? "chip-active" : "chip-inactive"}`;

  return (
    <div className="mx-auto max-w-6xl space-y-5 px-4 py-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link href="/business" className="text-sm text-brand-blue">
            → לאזור העסקי
          </Link>
          <h1 className="mt-1 text-2xl font-semibold">ניהול המגרש</h1>
          <p className="text-sm text-neutral-500">{businessName ?? ""}</p>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {kpis.map((k) => (
            <div key={k.label} className="card px-4 py-2 text-center">
              <p className="text-xl font-semibold">{k.n}</p>
              <p className="text-xs text-muted">{k.label}</p>
            </div>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div role="tablist" className="flex gap-2">
          <button role="tab" aria-selected={board === "leads"} className={tabClass(board === "leads")} onClick={() => { setBoard("leads"); }}>
            לוח לידים ({leads.length})
          </button>
          <button role="tab" aria-selected={board === "inventory"} className={tabClass(board === "inventory")} onClick={() => { setBoard("inventory"); }}>
            לוח מלאי ({carRows.length})
          </button>
        </div>
        <div className="flex gap-2">
          <button aria-pressed={view === "table"} className={tabClass(view === "table")} onClick={() => { setView("table"); }}>
            טבלה
          </button>
          <button aria-pressed={view === "kanban"} className={tabClass(view === "kanban")} onClick={() => { setView("kanban"); }}>
            קנבן
          </button>
        </div>
        {board === "leads" ? (
          <button className="btn-primary" onClick={() => setAdding((a) => !a)}>
            + ליד חדש
          </button>
        ) : (
          <Link href="/cars" className="btn-primary">
            + רכב חדש
          </Link>
        )}
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={board === "leads" ? "חיפוש שם, טלפון, רכב" : "חיפוש רכב"}
          aria-label="חיפוש"
          className="field sm:ms-auto sm:w-64"
        />
      </div>

      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}

      {board === "leads" && adding && (
        <form onSubmit={addLead} className="card grid gap-3 p-4 sm:grid-cols-3">
          <label className="text-sm">
            שם *
            <input required className="field mt-1" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
          </label>
          <label className="text-sm">
            טלפון
            <input type="tel" inputMode="tel" className="field mt-1" value={draft.phone} onChange={(e) => setDraft({ ...draft, phone: e.target.value })} />
          </label>
          <label className="text-sm">
            מתעניין ברכב
            <select className="field mt-1" value={draft.car_id} onChange={(e) => setDraft({ ...draft, car_id: e.target.value })}>
              <option value="">רכב אחר / לא ידוע</option>
              {carRows
                .filter((c) => carStage(c, lot[c.id]) !== "sold")
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {carName(c)}
                  </option>
                ))}
            </select>
          </label>
          {!draft.car_id && (
            <label className="text-sm">
              תיאור הרכב
              <input className="field mt-1" value={draft.car_label} onChange={(e) => setDraft({ ...draft, car_label: e.target.value })} />
            </label>
          )}
          <label className="text-sm">
            מקור
            <select className="field mt-1" value={draft.source} onChange={(e) => setDraft({ ...draft, source: e.target.value as LeadSource })}>
              {SOURCES.map((s) => (
                <option key={s.key} value={s.key}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm">
            אחראי
            <input className="field mt-1" value={draft.assignee} onChange={(e) => setDraft({ ...draft, assignee: e.target.value })} />
          </label>
          <label className="text-sm">
            תאריך מעקב
            <input type="date" className="field mt-1" value={draft.follow_up_on} onChange={(e) => setDraft({ ...draft, follow_up_on: e.target.value })} />
          </label>
          <div className="flex items-end gap-2 sm:col-span-3">
            <button className="btn-primary">שמירה</button>
            <button type="button" className="btn-secondary" onClick={() => { setAdding(false); setDraft(emptyLead); }}>
              ביטול
            </button>
          </div>
        </form>
      )}

      {board === "leads" && reply && (
        <section className="card space-y-3 border-emerald-300 p-4" aria-live="polite">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-semibold">✦ הצעת תשובה ל{reply.lead.name}</h2>
            <button className="text-sm text-neutral-500" onClick={() => setReply(null)}>
              סגירה
            </button>
          </div>
          {reply.loading ? (
            <p className="text-sm text-neutral-500">העוזר מנסח הודעה…</p>
          ) : reply.error ? (
            <p role="alert" className="text-sm text-red-600">{reply.error}</p>
          ) : (
            <>
              <textarea
                aria-label="נוסח ההודעה"
                className="field min-h-28"
                value={reply.text}
                onChange={(e) => setReply({ ...reply, text: e.target.value })}
              />
              <p className="text-xs text-neutral-500">ההודעה לא נשלחת אוטומטית. בדקו, ערכו ושלחו מהוואטסאפ שלכם.</p>
              <div className="flex flex-wrap gap-2">
                {reply.lead.phone && (
                  <a
                    className="btn-primary"
                    href={`${whatsappUrl(reply.lead.phone)}?text=${encodeURIComponent(reply.text)}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    פתיחה בוואטסאפ
                  </a>
                )}
                <button className="btn-secondary" onClick={() => void navigator.clipboard?.writeText(reply.text).catch(() => {})}>
                  העתקה
                </button>
                <button className="btn-secondary" onClick={() => void draftReply(reply.lead)}>
                  נוסח אחר
                </button>
              </div>
            </>
          )}
        </section>
      )}

      {view === "table" && board === "leads" && (
        <div className="space-y-4">
          {visibleLeads.length === 0 && <p className="text-sm text-neutral-500">{leads.length ? "לא נמצאו תוצאות." : "עדיין אין לידים. בקשות החלפה ולייקים (אנונימיים) על הרכבים שלכם ב-SwitchApp ייכנסו לכאן אוטומטית, ואפשר להוסיף ליד ידנית."}</p>}
          {LEAD_STATUSES.map((st) => {
            const rows = visibleLeads.filter((l) => l.status === st.key);
            if (!rows.length) return null;
            return (
              <section key={st.key} className="card overflow-hidden p-0">
                <h2 className="flex items-center gap-2 px-4 py-3 font-semibold" style={{ color: st.color }}>
                  <span className="inline-block h-3 w-3 rounded-sm" style={{ background: st.color }} />
                  {st.label} <span className="text-sm font-normal text-neutral-500">{rows.length}</span>
                </h2>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="text-neutral-500">
                      <tr className="border-t border-neutral-200 text-start">
                        {["סטטוס", "לקוח", "טלפון", "רכב", "מקור", "אחראי", "מעקב", ""].map((h) => (
                          <th key={h} className="whitespace-nowrap px-3 py-2 text-start font-medium">{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((l) => (
                        <tr key={l.id} className="border-t border-neutral-200">
                          <td className="px-3 py-2">
                            <StatusSelect value={l.status} options={LEAD_STATUSES} label={`סטטוס: ${l.name}`} onChange={(v) => void patchLead(l.id, { status: v })} />
                          </td>
                          <td className="whitespace-nowrap px-3 py-2 font-medium">
                            {l.name}
                            <KindBadge kind={l.kind} />
                            {l.request_details && (
                              <details className="mt-1 max-w-xs whitespace-normal text-xs font-normal text-neutral-600">
                                <summary className="cursor-pointer text-amber-700">פרטי הבקשה</summary>
                                <p className="mt-1 whitespace-pre-line">{l.request_details}</p>
                              </details>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2">
                            {l.phone ? (
                              <span className="flex items-center gap-2">
                                <a href={`tel:${l.phone}`} dir="ltr">{l.phone}</a>
                                <a href={whatsappUrl(l.phone)} target="_blank" rel="noreferrer" className="rounded-full bg-emerald-500 px-2 py-0.5 text-xs font-bold text-white">
                                  וואטסאפ
                                </a>
                              </span>
                            ) : (
                              <span className="text-neutral-400">-</span>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2">{l.car_label ?? "-"}</td>
                          <td className="whitespace-nowrap px-3 py-2">{SOURCES.find((s) => s.key === l.source)?.label ?? l.source}</td>
                          <td className="px-3 py-2">
                            <input
                              aria-label={`אחראי: ${l.name}`}
                              defaultValue={l.assignee ?? ""}
                              onBlur={(e) => e.target.value.trim() !== (l.assignee ?? "") && void patchLead(l.id, { assignee: e.target.value.trim() || null })}
                              className="field w-28"
                            />
                          </td>
                          <td className="whitespace-nowrap px-3 py-2">
                            <input
                              type="date"
                              aria-label={`תאריך מעקב: ${l.name}`}
                              value={l.follow_up_on ?? ""}
                              onChange={(e) => void patchLead(l.id, { follow_up_on: e.target.value || null })}
                              className="field w-40"
                            />
                            <div className="mt-1 text-xs">
                              <FollowUp date={l.follow_up_on} />
                            </div>
                          </td>
                          <td className="whitespace-nowrap px-3 py-2">
                            {l.kind !== "interest" && (
                              <button
                                className="me-3 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
                                onClick={() => void draftReply(l)}
                              >
                                ✦ נסח תשובה
                              </button>
                            )}
                            <button className="text-xs text-red-600" onClick={() => void deleteLead(l.id)} aria-label={`מחיקת ${l.name}`}>
                              מחיקה
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            );
          })}
        </div>
      )}

      {view === "table" && board === "inventory" && (
        <div className="space-y-4">
          {visibleCars.length === 0 && <p className="text-sm text-neutral-500">{carRows.length ? "לא נמצאו תוצאות." : "עדיין אין רכבים במלאי."}</p>}
          {CAR_STAGES.map((st) => {
            const rows = visibleCars.filter((c) => carStage(c, lot[c.id]) === st.key);
            if (!rows.length) return null;
            return (
              <section key={st.key} className="card overflow-hidden p-0">
                <h2 className="flex items-center gap-2 px-4 py-3 font-semibold" style={{ color: st.color }}>
                  <span className="inline-block h-3 w-3 rounded-sm" style={{ background: st.color }} />
                  {st.label} <span className="text-sm font-normal text-neutral-500">{rows.length}</span>
                </h2>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="text-neutral-500">
                      <tr className="border-t border-neutral-200">
                        {["שלב", "רכב", "מחיר מבוקש", "עלות קנייה", "עלות הכנה", "רווח צפוי", "ימים במגרש"].map((h) => (
                          <th key={h} className="whitespace-nowrap px-3 py-2 text-start font-medium">{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((c) => {
                        const row = lot[c.id];
                        const cost = (row?.acquisition_cost ?? 0) + (row?.prep_cost ?? 0);
                        const profit = c.price != null && row?.acquisition_cost != null ? c.price - cost : null;
                        const days = daysOnLot(c.created_at);
                        return (
                          <tr key={c.id} className="border-t border-neutral-200">
                            <td className="px-3 py-2">
                              <StatusSelect value={carStage(c, row)} options={CAR_STAGES} label={`שלב: ${carName(c)}`} onChange={(v) => void setCarStage(c, v)} />
                            </td>
                            <td className="whitespace-nowrap px-3 py-2">
                              <Link href={`/cars/${c.id}/edit`} className="flex items-center gap-2 font-medium hover:text-brand-blue">
                                {c.photo_urls?.[0] ? (
                                  // eslint-disable-next-line @next/next/no-img-element
                                  <img src={c.photo_urls[0]} alt="" className="h-9 w-9 rounded object-cover" />
                                ) : (
                                  <span className="h-9 w-9 rounded bg-neutral-100" />
                                )}
                                {carName(c)}
                              </Link>
                            </td>
                            <td className="whitespace-nowrap px-3 py-2 tabular-nums">{ils(c.price)}</td>
                            {(["acquisition_cost", "prep_cost"] as const).map((f) => (
                              <td key={f} className="px-3 py-2">
                                <input
                                  inputMode="numeric"
                                  aria-label={`${f === "acquisition_cost" ? "עלות קנייה" : "עלות הכנה"}: ${carName(c)}`}
                                  defaultValue={row?.[f] ?? ""}
                                  placeholder="₪"
                                  onBlur={(e) => void setCost(c, f, e.target.value)}
                                  className="field w-28 tabular-nums"
                                />
                              </td>
                            ))}
                            <td className={`whitespace-nowrap px-3 py-2 tabular-nums font-semibold ${profit != null && profit < 0 ? "text-red-600" : "text-emerald-700"}`}>
                              {ils(profit)}
                            </td>
                            <td className={`whitespace-nowrap px-3 py-2 tabular-nums ${days >= STALE_DAYS && !["reserved", "sold"].includes(st.key) ? "font-semibold text-red-600" : ""}`}>
                              {days}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            );
          })}
        </div>
      )}

      {view === "kanban" && (
        <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))" }}>
          {(board === "leads" ? LEAD_STATUSES : CAR_STAGES).map((st) => {
            const items =
              board === "leads"
                ? visibleLeads.filter((l) => l.status === st.key).map((l) => ({ id: l.id, title: <>{l.name}<KindBadge kind={l.kind} /></>, sub: l.car_label ?? "", extra: <FollowUp date={l.follow_up_on} /> }))
                : visibleCars
                    .filter((c) => carStage(c, lot[c.id]) === st.key)
                    .map((c) => ({ id: c.id, title: carName(c), sub: ils(c.price), extra: <span>{daysOnLot(c.created_at)} ימים במגרש</span> }));
            return (
              <div
                key={st.key}
                className="min-h-40 rounded-xl border border-neutral-200 bg-neutral-50 p-2"
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => onDrop(st.key)}
              >
                <h2 className="mb-2 flex items-center gap-2 px-1 text-sm font-semibold">
                  <span className="inline-block h-3 w-3 rounded-sm" style={{ background: st.color }} />
                  {st.label} <span className="font-normal text-neutral-500">{items.length}</span>
                </h2>
                {items.map((it) => (
                  <div
                    key={it.id}
                    draggable
                    onDragStart={() => setDragId(it.id)}
                    className="mb-2 cursor-grab rounded-lg border border-neutral-200 bg-white p-3 text-sm shadow-sm"
                  >
                    <p className="font-medium">{it.title}</p>
                    {it.sub && <p className="text-xs text-neutral-500">{it.sub}</p>}
                    <p className="mt-1 text-xs">{it.extra}</p>
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function KindBadge({ kind }: { kind: LeadKind }) {
  if (kind === "swap_request")
    return (
      <span className="ms-2 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-normal text-amber-800" title="הלקוח שלח את פרטי הרכב שלו ומבקש להחליף אותו ברכב הזה.">
        בקשת החלפה
      </span>
    );
  if (kind === "interest")
    return (
      <span className="ms-2 rounded-full bg-sky-50 px-2 py-0.5 text-xs font-normal text-sky-700" title="לקוח אנונימי סימן לייק לרכב. אין הסכמה ליצירת קשר.">
        התעניינות
      </span>
    );
  return null;
}
