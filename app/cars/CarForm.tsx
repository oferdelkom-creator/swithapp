"use client";

import { normalizeVehicleMake } from "@/lib/vehicleMake";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { useLocale } from "@/components/LocaleProvider";
import { regionLabel, fuelTypeLabel } from "@/lib/i18n/enumLabels";
import { VEHICLE_TYPES, OTHER, getMakes, getModels } from "@/lib/vehicleData";
import { safeExtension } from "@/lib/storage";
import VehicleTypeIcon from "@/components/VehicleTypeIcon";
import type { Car, CarRegion, FuelType, VehicleType } from "@/lib/types";

const REGIONS: CarRegion[] = [
  "North",
  "Haifa",
  "Center",
  "Tel Aviv",
  "Jerusalem",
  "Shfela",
  "South",
  "Judea and Samaria",
];
const FUEL_TYPES: FuelType[] = ["Petrol", "Diesel", "Hybrid", "Electric", "Gas"];
// Israel's vehicle registry only tracks cars/motorcycles/trucks - caravans and jet
// skis aren't registered there, so plate lookup has nothing to query for them.
const RESOURCE_BACKED_TYPES: VehicleType[] = ["car", "motorcycle", "truck", "bus"];
const MAX_PHOTOS = 6;

export default function CarForm({ car }: { car?: Car }) {
  const router = useRouter();
  const { t, locale } = useLocale();
  const isEdit = !!car;
  const [vehicleType, setVehicleType] = useState<VehicleType>(car?.category ?? "car");
  const [plate, setPlate] = useState(car?.plate_number ?? "");
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupMessage, setLookupMessage] = useState<string | null>(null);

  const displayMake = car ? normalizeVehicleMake(car.make) : "";
  const initialMakeInList = car ? getMakes(car.category).includes(displayMake) : true;
  const initialModelInList = car ? getModels(car.category, displayMake).includes(car.model) : true;
  const [make, setMake] = useState(initialMakeInList ? displayMake : OTHER);
  const [makeOther, setMakeOther] = useState(initialMakeInList ? "" : displayMake);
  const [model, setModel] = useState(initialModelInList ? car?.model ?? "" : OTHER);
  const [modelOther, setModelOther] = useState(initialModelInList ? "" : car?.model ?? "");
  const [year, setYear] = useState(car?.year?.toString() ?? "");
  const [color, setColor] = useState(car?.color ?? "");
  const [price, setPrice] = useState(car?.price?.toString() ?? "");
  const [hand, setHand] = useState(car?.hand?.toString() ?? "");
  const [mileage, setMileage] = useState(car?.mileage?.toString() ?? "");
  const [transmission, setTransmission] = useState(car?.transmission ?? "Automatic");
  const [region, setRegion] = useState<CarRegion | "">(car?.region ?? "");
  const [fuelType, setFuelType] = useState<FuelType | "">(car?.fuel_type ?? "");
  const [forSale, setForSale] = useState(car?.for_sale ?? true);
  const [forSwap, setForSwap] = useState(car?.for_swap ?? true);
  const [wantMake, setWantMake] = useState(car?.want_make ?? "");
  const [wantModel, setWantModel] = useState(car?.want_model ?? "");
  const [photoUrls, setPhotoUrls] = useState<string[]>(car?.photo_urls ?? []);
  const [dragPhotoIndex, setDragPhotoIndex] = useState<number | null>(null);
  const [description, setDescription] = useState(car?.description ?? "");
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const makeOptions = getMakes(vehicleType);
  const modelOptions = getModels(vehicleType, make);

  function handleVehicleTypeChange(next: VehicleType) {
    setVehicleType(next);
    setMake("");
    setMakeOther("");
    setModel("");
    setModelOther("");
  }

  function handleMakeChange(next: string) {
    setMake(next);
    setModel("");
    setModelOther("");
  }

  async function lookupPlate() {
    setLookupMessage(null);
    if (!RESOURCE_BACKED_TYPES.includes(vehicleType)) {
      setLookupMessage(t("carForm.lookupPlateUnavailable"));
      return;
    }
    if (!plate.trim()) return;
    setLookupLoading(true);
    try {
      const res = await fetch(`/api/plate-lookup?plate=${encodeURIComponent(plate)}&type=${vehicleType}`);
      if (res.status === 404) {
        setLookupMessage(t("carForm.lookupPlateNotFound"));
        return;
      }
      if (!res.ok) {
        setLookupMessage(t("carForm.lookupPlateError"));
        return;
      }
      const data = await res.json();
      if (data.make) {
        const inList = makeOptions.includes(data.make);
        setMake(inList ? data.make : OTHER);
        setMakeOther(inList ? "" : data.make);
      }
      if (data.model) {
        const modelsForMake = getModels(vehicleType, data.make ?? make);
        const inList = modelsForMake.includes(data.model);
        setModel(inList ? data.model : OTHER);
        setModelOther(inList ? "" : data.model);
      }
      if (data.year) setYear(String(data.year));
      if (data.color) setColor(data.color);
      if (data.fuel_type) setFuelType(data.fuel_type);
      setLookupMessage(t("carForm.lookupPlateSuccess"));
    } catch {
      setLookupMessage(t("carForm.lookupPlateError"));
    } finally {
      setLookupLoading(false);
    }
  }

  async function handlePhotoSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setUploading(true);
    setError(null);
    try {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        setError(t("login.mustSignIn"));
        return;
      }

      const remainingSlots = Math.max(0, MAX_PHOTOS - photoUrls.length);
      const selectedFiles = Array.from(files).slice(0, remainingSlots);

      const newUrls: string[] = [];
      const errors: string[] = [];
      for (const file of selectedFiles) {
        const path = `${user.id}/${crypto.randomUUID()}${safeExtension(file.name)}`;
        const { error: uploadError } = await supabase.storage.from("car-photos").upload(path, file);
        if (uploadError) {
          errors.push(uploadError.message);
          continue;
        }
        const { data } = supabase.storage.from("car-photos").getPublicUrl(path);
        newUrls.push(data.publicUrl);
      }
      if (errors.length) setError(errors.join(" / "));
      setPhotoUrls((prev) => [...prev, ...newUrls]);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("login.genericError"));
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  }

  function removePhoto(url: string) {
    setPhotoUrls((prev) => prev.filter((u) => u !== url));
  }

  function reorderPhotos(from: number, to: number) {
    setPhotoUrls((prev) => {
      const next = [...prev];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return next;
    });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      setError(t("login.mustSignIn"));
      setLoading(false);
      return;
    }

    const resolvedMake = make === OTHER ? makeOther.trim() : make;
    const resolvedModel = model === OTHER ? modelOther.trim() : model;
    if (!resolvedMake || !resolvedModel) {
      setError(t("carForm.make") + " / " + t("carForm.model"));
      setLoading(false);
      return;
    }

    const payload = {
      category: vehicleType,
      // Display normalization alone must not rewrite an existing record on edit.
      make: isEdit && resolvedMake === displayMake ? car!.make : isEdit ? resolvedMake : normalizeVehicleMake(resolvedMake),
      model: resolvedModel,
      year: year ? Number(year) : null,
      color: color || null,
      plate_number: plate.trim() || null,
      price: price ? Number(price) : null,
      hand: hand ? Number(hand) : null,
      mileage: mileage ? Number(mileage) : null,
      transmission,
      region: region || null,
      fuel_type: fuelType || null,
      for_sale: forSale,
      for_swap: forSwap,
      want_make: forSwap ? wantMake || null : null,
      want_model: forSwap ? wantModel || null : null,
      description: description.trim() || null,
      photo_urls: photoUrls,
    };

    const { error: saveError } = isEdit
      ? await supabase.from("cars").update(payload).eq("id", car!.id)
      : await supabase.from("cars").insert({ ...payload, user_id: user.id });

    if (saveError) {
      setError(saveError.message);
      setLoading(false);
      return;
    }

    setLoading(false);
    if (isEdit) {
      router.push("/cars");
    } else {
      setMake("");
      setMakeOther("");
      setModel("");
      setModelOther("");
      setYear("");
      setColor("");
      setPlate("");
      setPrice("");
      setHand("");
      setMileage("");
      setWantMake("");
      setWantModel("");
      setDescription("");
      setPhotoUrls([]);
    }
    router.refresh();
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="min-w-0 max-w-full rounded-[20px] overflow-hidden shadow-[0_4px_20px_rgba(0,0,0,0.08)] bg-white m-4"
    >
        <div className="p-5 border-b border-neutral-100">
          <label htmlFor="car-plate" className="block text-xs text-muted mb-1">{t("carForm.plateNumber")}</label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input id="car-plate"
              value={plate}
              onChange={(e) => setPlate(e.target.value)}
              placeholder={t("carForm.plateNumberPlaceholder")}
              className="field min-w-0 flex-1 text-sm"
            />
            <button
              type="button"
              onClick={lookupPlate}
              disabled={lookupLoading || !plate.trim()}
              className="btn-secondary whitespace-nowrap text-xs"
            >
              {lookupLoading ? t("carForm.lookupPlateLoading") : t("carForm.lookupPlate")}
            </button>
          </div>
          {lookupMessage && <p className="text-xs text-muted mt-1">{lookupMessage}</p>}
        </div>
      <div className={`relative w-full bg-neutral-100 ${photoUrls[0] ? "aspect-[4/3]" : "aspect-[16/7]"}`}>
        {photoUrls[0] ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={photoUrls[0]} alt="" className="absolute inset-0 w-full h-full object-cover" />
        ) : (
          <label className="absolute inset-0 flex flex-col items-center justify-center gap-2 cursor-pointer text-neutral-600 hover:bg-neutral-200/60 transition-colors">
            <CameraIcon />
            <span className="text-sm font-medium">
              {uploading ? t("carForm.uploading") : t("carForm.addPhotos")}
            </span>
            <span className="text-xs">{t("carForm.photoLimitHintEmpty", { max: MAX_PHOTOS })}</span>
            <input
              type="file"
              accept="image/*"
              multiple
              onChange={handlePhotoSelect}
              disabled={uploading}
              className="hidden"
            />
          </label>
        )}
        {photoUrls.length > 0 && photoUrls.length < MAX_PHOTOS && (
          <label className="absolute bottom-3 end-3 rounded-full bg-white/90 backdrop-blur px-4 py-1.5 text-sm font-medium cursor-pointer hover:bg-white transition-colors">
            {uploading ? t("carForm.uploading") : t("carForm.addPhotos")}
            <input
              type="file"
              accept="image/*"
              multiple
              onChange={handlePhotoSelect}
              disabled={uploading}
              className="hidden"
            />
          </label>
        )}
      </div>

      {photoUrls.length > 0 && (
        <p className="px-5 pt-3 text-xs text-muted">
          {t("carForm.photoLimitHint", { count: photoUrls.length, max: MAX_PHOTOS })}
        </p>
      )}

      {photoUrls.length > 0 && (
        <div className="flex gap-2 px-5 pt-2 overflow-x-auto no-scrollbar">
          {photoUrls.map((url, i) => (
            <div
              key={url}
              draggable
              onDragStart={() => setDragPhotoIndex(i)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                if (dragPhotoIndex !== null && dragPhotoIndex !== i) reorderPhotos(dragPhotoIndex, i);
                setDragPhotoIndex(null);
              }}
              onDragEnd={() => setDragPhotoIndex(null)}
              className={`relative shrink-0 cursor-grab active:cursor-grabbing ${
                dragPhotoIndex === i ? "opacity-40" : ""
              }`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={url} alt="" className="w-16 h-16 object-cover rounded-lg" />
              {i === 0 && (
                <span className="absolute bottom-0.5 start-0.5 rounded bg-black/60 text-white text-[9px] px-1 py-0.5">
                  {t("carForm.coverPhoto")}
                </span>
              )}
              <button
                type="button"
                onClick={() => removePhoto(url)}
                className="absolute -top-1 -end-1 bg-red-700 text-white rounded-full w-5 h-5 text-xs leading-5"
              >
                ×
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="p-5 space-y-4">
        <div>
          <div className="flex flex-wrap items-baseline gap-2">
            <select
              required
              aria-label={t("carForm.make")} value={make}
              onChange={(e) => handleMakeChange(e.target.value)}
              className="min-w-0 max-w-full text-2xl font-bold bg-transparent border-0 border-b-2 border-neutral-200 focus:outline-none focus:border-brand-pink px-0 py-1"
            >
              <option value="" disabled>
                {t("carForm.make")}
              </option>
              {makeOptions.map((m) => (
                <option key={m} value={m}>
                  {m === OTHER ? t("carForm.makeOther") : m}
                </option>
              ))}
            </select>
            <select
              required
              aria-label={t("carForm.model")} value={model}
              onChange={(e) => setModel(e.target.value)}
              className="min-w-0 max-w-full text-2xl font-bold bg-transparent border-0 border-b-2 border-neutral-200 focus:outline-none focus:border-brand-pink px-0 py-1"
            >
              <option value="" disabled>
                {t("carForm.model")}
              </option>
              {modelOptions.map((m) => (
                <option key={m} value={m}>
                  {m === OTHER ? t("carForm.modelOther") : m}
                </option>
              ))}
            </select>
            <input
              type="number"
              aria-label={t("carForm.year")} value={year}
              onChange={(e) => setYear(e.target.value)}
              placeholder={t("carForm.year")}
              className="min-w-0 max-w-full text-2xl font-bold bg-transparent border-0 border-b-2 border-neutral-200 focus:outline-none focus:border-brand-pink px-0 py-1 w-24"
            />
          </div>
          {(make === OTHER || model === OTHER) && (
            <div className="flex flex-wrap gap-2 mt-2">
              {make === OTHER && (
                <input
                  required
                  aria-label={t("carForm.make")} value={makeOther}
                  onChange={(e) => setMakeOther(e.target.value)}
                  className="field"
                  placeholder={t("carForm.make")}
                />
              )}
              {model === OTHER && (
                <input
                  required
                  aria-label={t("carForm.model")} value={modelOther}
                  onChange={(e) => setModelOther(e.target.value)}
                  className="field"
                  placeholder={t("carForm.model")}
                />
              )}
            </div>
          )}
        </div>

        <div>
          <label className="block text-sm font-medium mb-1">{t("carForm.vehicleType")}</label>
          <div className="flex flex-wrap gap-2">
            {VEHICLE_TYPES.map((vt) => (
              <button
                key={vt.value}
                type="button"
                onClick={() => handleVehicleTypeChange(vt.value)}
                title={t(vt.labelKey)}
                aria-label={t(vt.labelKey)}
                className={
                  vehicleType === vt.value
                    ? "inline-flex items-center justify-center chip-active px-4 py-2"
                    : "inline-flex items-center justify-center chip-inactive px-4 py-2"
                }
              >
                <VehicleTypeIcon type={vt.value} />
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="car-color" className="block text-sm font-medium mb-1">{t("carForm.color")}</label>
            <input id="car-color" value={color} onChange={(e) => setColor(e.target.value)} className="field" />
          </div>
          <div>
            <label htmlFor="car-mileage" className="block text-sm font-medium mb-1">{t("carForm.mileage")}</label>
            <input id="car-mileage"
              type="number"
              value={mileage}
              onChange={(e) => setMileage(e.target.value)}
              className="field"
            />
          </div>
          <div>
            <label htmlFor="car-transmission" className="block text-sm font-medium mb-1">{t("carForm.transmission")}</label>
            <select id="car-transmission"
              value={transmission}
              onChange={(e) => setTransmission(e.target.value)}
              className="field"
            >
              <option value="Automatic">{t("carForm.automatic")}</option>
              <option value="Manual">{t("carForm.manual")}</option>
            </select>
          </div>
          <div>
            <label htmlFor="car-fuelType" className="block text-sm font-medium mb-1">{t("carForm.fuelType")}</label>
            <select id="car-fuelType"
              value={fuelType}
              onChange={(e) => setFuelType(e.target.value as FuelType)}
              className="field"
            >
              <option value="">-</option>
              {FUEL_TYPES.map((f) => (
                <option key={f} value={f}>
                  {fuelTypeLabel(f, locale)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="car-region" className="block text-sm font-medium mb-1">{t("carForm.region")}</label>
            <select id="car-region" value={region} onChange={(e) => setRegion(e.target.value as CarRegion)} className="field">
              <option value="">-</option>
              {REGIONS.map((r) => (
                <option key={r} value={r}>
                  {regionLabel(r, locale)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="car-price" className="block text-sm font-medium mb-1">{t("carForm.price")}</label>
            <input id="car-price" required type="number" value={price} onChange={(e) => setPrice(e.target.value)} className="field" />
          </div>
          <div>
            <label htmlFor="car-hand" className="block text-sm font-medium mb-1">{t("carForm.hand")}</label>
            <input id="car-hand" type="number" min="0" value={hand} onChange={(e) => setHand(e.target.value)} className="field" />
          </div>
        </div>

        <div>
          <label htmlFor="car-description" className="block text-sm font-medium mb-1">{t("carForm.description")}</label>
          <textarea id="car-description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder={t("carForm.descriptionPlaceholder")}
            rows={3}
            className="field"
          />
        </div>

        <div className="flex gap-6">
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={forSale} onChange={(e) => setForSale(e.target.checked)} />
            {t("carForm.forSale")}
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={forSwap} onChange={(e) => setForSwap(e.target.checked)} />
            {t("carForm.forSwap")}
          </label>
        </div>

        {forSwap && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="car-wantMake" className="block text-sm font-medium mb-1">{t("carForm.wantMake")}</label>
              <input id="car-wantMake" value={wantMake} onChange={(e) => setWantMake(e.target.value)} className="field" />
            </div>
            <div>
              <label htmlFor="car-wantModel" className="block text-sm font-medium mb-1">{t("carForm.wantModel")}</label>
              <input id="car-wantModel" value={wantModel} onChange={(e) => setWantModel(e.target.value)} className="field" />
            </div>
          </div>
        )}



        {error && <p className="text-sm text-red-600">{error}</p>}

        <button type="submit" disabled={loading || uploading} className="btn-primary">
          {loading ? t("carForm.saving") : isEdit ? t("carForm.saveChanges") : t("carForm.addListing")}
        </button>
      </div>
    </form>
  );
}

function CameraIcon() {
  return (
    <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
      <path
        d="M4 8.5A1.5 1.5 0 0 1 5.5 7h2l1-2h7l1 2h2A1.5 1.5 0 0 1 20 8.5v9A1.5 1.5 0 0 1 18.5 19h-13A1.5 1.5 0 0 1 4 17.5v-9z"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="12" cy="12.5" r="3.5" />
    </svg>
  );
}
