import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

type ImportRow = Record<string, unknown> & { rowNumber?: unknown };
type ImportError = { row: number; field?: string; message: string };

const MAX_ROWS = 500;
const MAX_BODY_BYTES = 1_000_000;
const CURRENT_YEAR = new Date().getFullYear();
const VEHICLE_TYPES = new Set(["car", "motorcycle", "scooter", "truck", "bus", "caravan", "jet_ski", "atv", "boat"]);
const FUEL_TYPES = new Set(["Petrol", "Diesel", "Hybrid", "Electric", "Gas"]);
const REGIONS = new Set(["North", "Haifa", "Center", "Tel Aviv", "Jerusalem", "Shfela", "South", "Judea and Samaria"]);
const INVENTORY_STATUSES = new Set(["available", "reserved", "sold"]);

function optionalBoolean(value: unknown): boolean | undefined {
  if (value === true || value === false) return value;
  if (typeof value !== "string" || !value.trim()) return undefined;
  return ["true", "1", "yes", "כן"].includes(value.trim().toLowerCase());
}

function fail(error: string, status: number) {
  return NextResponse.json({ success: false, created: 0, updated: 0, skipped: 0, errors: [], error }, { status, headers: { "Cache-Control": "no-store" } });
}

function cleanText(value: unknown, maxLength: number): string {
  if (typeof value !== "string" && typeof value !== "number") return "";
  return String(value).replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, maxLength);
}

function normalizePlate(value: string): string {
  return value.replace(/[\s-]/g, "");
}

function optionalInteger(value: unknown, min: number, max: number): number | null | undefined {
  if (value == null || value === "") return undefined;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= min && parsed <= max ? parsed : null;
}

function optionalPrice(value: unknown): number | null | undefined {
  if (value == null || value === "") return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 && parsed <= 1_000_000_000 ? parsed : null;
}

function validateRow(raw: ImportRow, index: number): { row: number; data?: Record<string, unknown>; plateKey?: string; hasExplicitStatus?: boolean; error?: ImportError } {
  const row = Number.isInteger(Number(raw.rowNumber)) && Number(raw.rowNumber) >= 2 ? Number(raw.rowNumber) : index + 2;
  const make = cleanText(raw.make, 60);
  const model = cleanText(raw.model, 80);
  const plate = cleanText(raw.plate ?? raw.plate_number ?? raw.plateNumber, 24);
  const yearText = cleanText(raw.year, 8);
  const priceText = cleanText(raw.price, 24);
  const mileageText = cleanText(raw.mileage, 24);
  const category = cleanText(raw.category, 24);
  const fuelType = cleanText(raw.fuel_type, 24);
  const region = cleanText(raw.region, 40);
  const handText = cleanText(raw.hand, 8);
  const rawStatus = cleanText(raw.status, 24);
  const hasExplicitStatus = rawStatus !== "";
  const status = rawStatus || "available";

  if (hasExplicitStatus && !INVENTORY_STATUSES.has(status)) return { row, error: { row, field: "status", message: `סטטוס מלאי לא תקין: ${status}` } };
  if (category && !VEHICLE_TYPES.has(category)) return { row, error: { row, field: "category", message: `סוג רכב לא תקין: ${category}` } };
  if (fuelType && !FUEL_TYPES.has(fuelType)) return { row, error: { row, field: "fuel_type", message: `סוג דלק לא תקין: ${fuelType}` } };
  if (region && !REGIONS.has(region)) return { row, error: { row, field: "region", message: `אזור לא תקין: ${region}` } };

  if (!make) return { row, error: { row, field: "make", message: "חסר יצרן." } };
  if (!model) return { row, error: { row, field: "model", message: "חסר דגם." } };

  let plateKey: string | undefined;
  if (plate) {
    const plateDigits = normalizePlate(plate);
    if (!/^[0-9]{7,8}$/.test(plateDigits) || !/^[0-9\s-]+$/.test(plate)) {
      return { row, error: { row, field: "plate", message: `פורמט לוחית לא תקין: ${plate}` } };
    }
    plateKey = plateDigits;
  }

  const year = optionalInteger(yearText, 1900, CURRENT_YEAR + 2);
  if (year === null) return { row, error: { row, field: "year", message: `שנה לא תקינה: ${yearText}` } };
  const price = optionalPrice(priceText);
  if (price === null) return { row, error: { row, field: "price", message: `מחיר לא תקין: ${priceText}` } };
  const mileage = optionalInteger(mileageText, 0, 5_000_000);
  if (mileage === null) return { row, error: { row, field: "mileage", message: `קילומטראז׳ לא תקין: ${mileageText}` } };
  const hand = optionalInteger(handText, 0, 50);
  if (hand === null) return { row, error: { row, field: "hand", message: `מספר בעלים לא תקין: ${handText}` } };

  const data: Record<string, unknown> = { make, model };
  if (hasExplicitStatus) data.inventory_status = status;
  if (year !== undefined) data.year = year;
  if (price !== undefined) data.price = price;
  if (mileage !== undefined) data.mileage = mileage;
  if (plate) data.plate_number = plate;
  if (category) data.category = category;
  if (fuelType) data.fuel_type = fuelType;
  if (region) data.region = region;
  if (hand !== undefined) data.hand = hand;
  const transmission = cleanText(raw.transmission, 32);
  const color = cleanText(raw.color, 80);
  const description = cleanText(raw.description, 2000);
  const wantMake = cleanText(raw.want_make, 60);
  const wantModel = cleanText(raw.want_model, 80);
  const wantNotes = cleanText(raw.want_notes, 500);
  if (transmission) data.transmission = transmission;
  if (color) data.color = color;
  if (description) data.description = description;
  if (wantMake) data.want_make = wantMake;
  if (wantModel) data.want_model = wantModel;
  if (wantNotes) data.want_notes = wantNotes;
  const forSale = optionalBoolean(raw.for_sale);
  const forSwap = optionalBoolean(raw.for_swap);
  if (forSale !== undefined) data.for_sale = forSale;
  if (forSwap !== undefined) data.for_swap = forSwap;
  const photos = cleanText(raw.photo_urls, 4000).split("|").map((url) => url.trim()).filter((url) => url.startsWith("https://") || url.startsWith("http://")).slice(0, 6);
  if (photos.length) data.photo_urls = photos;
  return { row, data, plateKey, hasExplicitStatus };
}

export async function POST(request: Request) {
  try {
    const origin = request.headers.get("origin");
    if (origin) {
      try {
        if (new URL(origin).origin !== new URL(request.url).origin) return fail("invalid_origin", 403);
      } catch {
        return fail("invalid_origin", 403);
      }
    }

    const rawBody = await request.text();
    if (new TextEncoder().encode(rawBody).byteLength > MAX_BODY_BYTES) return fail("request_too_large", 413);

    let body: { rows?: unknown };
    try {
      body = JSON.parse(rawBody) as { rows?: unknown };
    } catch {
      return fail("invalid_json", 400);
    }
    if (!body || !Array.isArray(body.rows)) return fail("rows_must_be_array", 400);
    if (body.rows.length === 0) return fail("rows_empty", 400);
    if (body.rows.length > MAX_ROWS) return fail("too_many_rows", 400);

    const db = await createClient();
    const { data: { user }, error: authError } = await db.auth.getUser();
    if (authError || !user) return fail("unauthorized", 401);

    const { data: profile, error: profileError } = await db
      .from("users")
      .select("role,is_banned")
      .eq("id", user.id)
      .maybeSingle<{ role: string; is_banned: boolean }>();
    if (profileError) return fail("profile_lookup_failed", 503);
    if (!profile || profile.is_banned || !["dealer", "importer"].includes(profile.role)) return fail("dealer_required", 403);

    const inputRows = body.rows as ImportRow[];
    const invalidContainer = inputRows.find((row) => !row || typeof row !== "object" || Array.isArray(row));
    if (invalidContainer) return fail("invalid_row_format", 400);

    const { data: existingCars, error: lookupError } = await db
      .from("cars")
      .select("id,plate_number,inventory_status,sold_at")
      .eq("user_id", user.id)
      .not("plate_number", "is", null)
      .limit(5000);
    if (lookupError) return fail("database_lookup_failed", 503);

    const byPlate = new Map<string, { id: string; inventory_status: string | null; sold_at: string | null }>();
    for (const car of existingCars ?? []) {
      const key = normalizePlate(car.plate_number ?? "");
      if (key) byPlate.set(key, { id: car.id, inventory_status: car.inventory_status, sold_at: car.sold_at });
    }

    let created = 0;
    let updated = 0;
    let skipped = 0;
    const errors: ImportError[] = [];

    for (let index = 0; index < inputRows.length; index += 1) {
      const normalized = validateRow(inputRows[index], index);
      if (!normalized.data) {
        skipped += 1;
        if (normalized.error) errors.push(normalized.error);
        continue;
      }

      try {
        if (normalized.plateKey && byPlate.has(normalized.plateKey)) {
          const existing = byPlate.get(normalized.plateKey)!;
          const updateData = { ...normalized.data };
          const existingWasSold = existing.inventory_status === "sold" || Boolean(existing.sold_at);
          if (!normalized.hasExplicitStatus && existingWasSold) {
            // A legacy CSV without a status column must not reopen sold inventory.
            delete updateData.inventory_status;
            delete updateData.sold_at;
            delete updateData.for_sale;
            delete updateData.for_swap;
          } else if (normalized.hasExplicitStatus && updateData.inventory_status === "sold") {
            updateData.sold_at = new Date().toISOString();
            updateData.for_sale = false;
            updateData.for_swap = false;
          } else if (normalized.hasExplicitStatus && existingWasSold) {
            // Explicitly leaving sold clears sold_at but never re-enables sale/swap implicitly.
            updateData.sold_at = null;
          }
          const { data, error } = await db.from("cars").update(updateData)
            .eq("id", existing.id).eq("user_id", user.id).select("id").maybeSingle();
          if (error || !data) {
            skipped += 1;
            errors.push({ row: normalized.row, field: "plate", message: error ? "שגיאה בעדכון הרכב." : "הרכב לעדכון לא נמצא במלאי שלך." });
            continue;
          }
          updated += 1;
        } else {
          const insertData: Record<string, unknown> = { ...normalized.data, user_id: user.id, category: normalized.data.category ?? "car", for_sale: normalized.data.for_sale ?? true, for_swap: normalized.data.for_swap ?? true };
          if (!normalized.hasExplicitStatus) insertData.inventory_status = "available";
          if (insertData.inventory_status === "sold") {
            insertData.sold_at = new Date().toISOString();
            insertData.for_sale = false;
            insertData.for_swap = false;
          }
          const { data, error } = await db.from("cars")
            .insert(insertData)
            .select("id,plate_number,inventory_status,sold_at")
            .single();
          if (error || !data) {
            skipped += 1;
            errors.push({ row: normalized.row, field: "database", message: "שגיאה ביצירת הרכב." });
            continue;
          }
          created += 1;
          const key = normalizePlate(data.plate_number ?? "");
          if (key) byPlate.set(key, { id: data.id, inventory_status: data.inventory_status, sold_at: data.sold_at });
        }
      } catch {
        skipped += 1;
        errors.push({ row: normalized.row, field: "database", message: "שגיאה בלתי צפויה בשמירת הרכב." });
      }
    }

    return NextResponse.json(
      { success: errors.length === 0, created, updated, skipped, errors },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch {
    return fail("unexpected_error", 500);
  }
}
