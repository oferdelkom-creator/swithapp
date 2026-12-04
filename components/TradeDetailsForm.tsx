"use client";

import { useId, useState } from "react";
import { useLocale } from "@/components/LocaleProvider";
import { getMakes, getModels, OTHER } from "@/lib/vehicleData";

const CAR_MAKES = getMakes("car").filter((make) => make !== OTHER);
type OwnCar = { id: string; make: string; model: string; year: number | null; price: number | null };

const YEARS = Array.from({ length: new Date().getFullYear() - 1989 }, (_, index) => String(new Date().getFullYear() - index));

// Most visitors type the make in Hebrew, but the list (and matching) is in English.
// Map the common Hebrew spellings to the canonical make so "קיה" becomes "Kia"
// instead of failing validation with "choose a known make".
const HEBREW_MAKE_ALIASES: Record<string, string> = {
  "טויוטה": "Toyota",
  "יונדאי": "Hyundai",
  "יונדאי טורקיה": "Hyundai",
  "קיה": "Kia",
  "מאזדה": "Mazda",
  "סקודה": "Skoda",
  "סוזוקי": "Suzuki",
  "מיצובישי": "Mitsubishi",
  "ניסאן": "Nissan",
  "ניסן": "Nissan",
  "הונדה": "Honda",
  "פורד": "Ford",
  "שברולט": "Chevrolet",
  "רנו": "Renault",
  "פיגו": "Peugeot",
  "פיז'ו": "Peugeot",
  "פיג'ו": "Peugeot",
  "סיטרואן": "Citroen",
  "פולקסווגן": "Volkswagen",
  "סיאט": "SEAT",
  "קופרה": "Cupra",
  "אופל": "Opel",
  "פיאט": "Fiat",
  "וולוו": "Volvo",
  "במוו": "BMW",
  "ב.מ.וו": "BMW",
  "מיני": "Mini",
  "מרצדס": "Mercedes-Benz",
  "מרצדס בנץ": "Mercedes-Benz",
  "סמארט": "Smart",
  "אאודי": "Audi",
  "אודי": "Audi",
  "לקסוס": "Lexus",
  "סובארו": "Subaru",
  "דאצ'יה": "Dacia",
  "דאציה": "Dacia",
  "ג'יפ": "Jeep",
  "גיפ": "Jeep",
  "קרייזלר": "Chrysler",
  "יגואר": "Jaguar",
  "לנד רובר": "Land Rover",
  "פורשה": "Porsche",
  "אלפא רומיאו": "Alfa Romeo",
  "איסוזו": "Isuzu",
  "סאנגיונג": "SsangYong",
  "ג'נסיס": "Genesis",
  "אינפיניטי": "Infiniti",
  "קדילק": "Cadillac",
  "טסלה": "Tesla",
  "פולסטאר": "Polestar",
  "ביואיד": "BYD",
  "צ'רי": "Chery",
  "צרי": "Chery",
  "אומודה": "Omoda",
  "ג'אקו": "Jaecoo",
  "האוואל": "Haval",
  "ג'ילי": "Geely",
  "גילי": "Geely",
  "זיקר": "Zeekr",
  "אם ג'י": "MG",
  "מג": "MG",
  "ליפמוטור": "Leapmotor",
  "צ'אנגאן": "Changan",
  "דיפאל": "Deepal",
  "אקספנג": "Xpeng",
  "מקסוס": "Maxus",
};

const normalizeKey = (value: string) =>
  value.trim().toLowerCase().replace(/['׳"״`]/g, "").replace(/[.\-\s]+/g, " ").trim();
const MAKE_LOOKUP = new Map<string, string>([
  ...CAR_MAKES.map((make) => [normalizeKey(make), make] as [string, string]),
  ...Object.entries(HEBREW_MAKE_ALIASES).map(([alias, make]) => [normalizeKey(alias), make] as [string, string]),
]);

function resolveMake(value: string): string | null {
  return MAKE_LOOKUP.get(normalizeKey(value)) ?? null;
}

function resolveModel(value: string, options: string[]): string | null {
  const key = normalizeKey(value);
  return options.find((option) => normalizeKey(option) === key) ?? null;
}

// The "describe your own car" fields shared by TradeDetailsModal (signed-in users)
// and QuickSignupModal's first step (signed-out users) - kept as one form instead of
// two copies so the two flows can't drift apart on field list or icebreaker wording.
export default function TradeDetailsForm({
  candidateMake,
  candidateModel,
  candidatePrice,
  ownCars = [],
  submitLabel,
  onCancel,
  onSubmit,
}: {
  candidateMake: string;
  candidateModel: string;
  candidatePrice: number | null;
  ownCars?: OwnCar[];
  submitLabel: string;
  onCancel: () => void;
  onSubmit: (icebreakerText: string) => void;
}) {
  const { t, locale } = useLocale();
  const ids = useId();
  const initialCar = ownCars.length === 1 ? ownCars[0] : null;
  const [selectedCarId, setSelectedCarId] = useState(initialCar?.id ?? "");
  const [make, setMake] = useState(initialCar?.make ?? "");
  const [model, setModel] = useState(initialCar?.model ?? "");
  const [year, setYear] = useState(initialCar?.year ? String(initialCar.year) : "");
  const [price, setPrice] = useState(initialCar?.price != null ? String(initialCar.price) : "");
  const [notes, setNotes] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const isKnownMake = CAR_MAKES.includes(make);
  const modelOptions = isKnownMake ? getModels("car", make).filter((modelOption) => modelOption !== OTHER) : [];
  const usingOwnCar = ownCars.some((car) => car.id === selectedCarId);
  const ownCarPrice = Number(price);
  const hasEstimate = candidatePrice != null && Number.isFinite(ownCarPrice) && ownCarPrice > 0;
  const difference = hasEstimate ? candidatePrice - ownCarPrice : null;
  const numberLocale = locale === "he" ? "he-IL" : locale === "ru" ? "ru-RU" : locale === "ar" ? "ar-IL" : "en-US";
  const formatCurrency = (amount: number) => new Intl.NumberFormat(numberLocale).format(amount);

  const makeInvalid = submitted && !usingOwnCar && !isKnownMake;
  const modelInvalid = submitted && !usingOwnCar && isKnownMake && !modelOptions.includes(model);
  const yearInvalid = submitted && !year;

  function handleOwnCarChange(value: string) {
    setSelectedCarId(value);
    const selectedCar = ownCars.find((car) => car.id === value);
    setMake(selectedCar?.make ?? "");
    setModel(selectedCar?.model ?? "");
    setYear(selectedCar?.year != null ? String(selectedCar.year) : "");
    setPrice(selectedCar?.price != null ? String(selectedCar.price) : "");
  }

  function handleMakeChange(value: string) {
    setSelectedCarId(ownCars.length > 0 ? "manual" : "");
    const resolved = resolveMake(value);
    const nextMake = resolved ?? value;
    if (nextMake !== make) setModel("");
    setMake(nextMake);
  }

  function handleModelChange(value: string) {
    setSelectedCarId(ownCars.length > 0 ? "manual" : "");
    setModel(resolveModel(value, modelOptions) ?? value);
  }

  function handlePriceChange(value: string) {
    setPrice(value.replace(/\D/g, "").replace(/^0+(?=\d)/, "").slice(0, 9));
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitted(true);
    if ((!usingOwnCar && (!isKnownMake || !modelOptions.includes(model))) || !year) return;
    const lines = [
      t("tradeModal.icebreakerIntro", { make: candidateMake, model: candidateModel }),
      `${t("tradeModal.myCar")}: ${make} ${model} ${year}`.trim(),
      price ? `${t("tradeModal.price")}: ₪${formatCurrency(Number(price))}` : null,
      notes.trim() || null,
    ];
    onSubmit(lines.filter((line): line is string => !!line).join("\n"));
  }

  const labelClass = "block text-xs font-medium text-neutral-700 mb-1";
  const optionalTag = <span className="font-normal text-neutral-400"> ({t("tradeModal.optional")})</span>;
  const invalidClass = "border-red-500 focus:border-red-500 focus:ring-red-500/30";

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-3">
      <div>
        <p id={`${ids}-title`} className="font-semibold text-base">{t("tradeModal.title")}</p>
        <p className="text-neutral-500 text-xs mt-1">
          {t("tradeModal.subtitle", { make: candidateMake, model: candidateModel })}
        </p>
      </div>
      {ownCars.length > 0 && (
        <div>
          <label htmlFor={`${ids}-own`} className={labelClass}>{t("tradeModal.selectOwnCar")}</label>
          <select id={`${ids}-own`} value={selectedCarId} onChange={(e) => handleOwnCarChange(e.target.value)} className="field w-full">
            <option value="" disabled>{t("tradeModal.chooseOption")}</option>
            {ownCars.map((car) => (
              <option key={car.id} value={car.id}>
                {[car.make, car.model, car.year].filter(Boolean).join(" ")}
                {car.price != null ? ` — ₪${formatCurrency(Number(car.price))}` : ""}
              </option>
            ))}
            <option value="manual">{t("tradeModal.manualCar")}</option>
          </select>
        </div>
      )}
      <div className="grid grid-cols-2 gap-x-2 gap-y-3">
        <div>
          <label htmlFor={`${ids}-make`} className={labelClass}>{t("tradeModal.make")}</label>
          <input
            id={`${ids}-make`}
            list={`${ids}-makes`}
            autoComplete="off"
            placeholder={t("tradeModal.makePlaceholder")}
            value={make}
            onChange={(e) => handleMakeChange(e.target.value)}
            aria-invalid={makeInvalid || undefined}
            aria-describedby={`${ids}-hint`}
            className={`field ${makeInvalid ? invalidClass : ""}`}
          />
          <datalist id={`${ids}-makes`}>
            {CAR_MAKES.map((makeOption) => (
              <option key={makeOption} value={makeOption} />
            ))}
          </datalist>
        </div>
        <div>
          <label htmlFor={`${ids}-model`} className={labelClass}>{t("tradeModal.model")}</label>
          <input
            id={`${ids}-model`}
            disabled={!isKnownMake}
            list={`${ids}-models`}
            autoComplete="off"
            placeholder={isKnownMake ? t("tradeModal.modelPlaceholder") : t("tradeModal.modelPickMakeFirst")}
            value={model}
            onChange={(e) => handleModelChange(e.target.value)}
            aria-invalid={modelInvalid || undefined}
            className={`field disabled:bg-neutral-50 disabled:text-neutral-400 ${modelInvalid ? invalidClass : ""}`}
          />
          <datalist id={`${ids}-models`}>
            {modelOptions.map((modelOption) => (
              <option key={modelOption} value={modelOption} />
            ))}
          </datalist>
        </div>
        <p id={`${ids}-hint`} className="col-span-2 -mt-1 text-xs text-neutral-500">
          {makeInvalid ? (
            <span className="text-red-600">{t("tradeModal.unknownMake")}</span>
          ) : modelInvalid ? (
            <span className="text-red-600">{t("tradeModal.unknownModel")}</span>
          ) : (
            t("tradeModal.knownVehicleHint")
          )}
        </p>
        <div>
          <label htmlFor={`${ids}-year`} className={labelClass}>{t("tradeModal.year")}</label>
          <select
            id={`${ids}-year`}
            value={year}
            onChange={(e) => setYear(e.target.value)}
            aria-invalid={yearInvalid || undefined}
            className={`field ${yearInvalid ? invalidClass : ""}`}
          >
            <option value="" disabled>{t("tradeModal.chooseOption")}</option>
            {YEARS.map((yearOption) => <option key={yearOption} value={yearOption}>{yearOption}</option>)}
          </select>
          {yearInvalid && <p className="mt-1 text-xs text-red-600">{t("tradeModal.yearRequired")}</p>}
        </div>
        <div>
          <label htmlFor={`${ids}-price`} className={labelClass}>
            {t("tradeModal.price")}
            {optionalTag}
          </label>
          <div className="relative" dir="ltr">
            <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm text-neutral-500">₪</span>
            <input
              id={`${ids}-price`}
              type="text"
              inputMode="numeric"
              autoComplete="off"
              placeholder="85,000"
              value={price ? formatCurrency(Number(price)) : ""}
              onChange={(e) => handlePriceChange(e.target.value)}
              className="field pl-7"
            />
          </div>
        </div>
      </div>
      {candidatePrice != null && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs space-y-1" aria-live="polite">
          <p className="font-semibold text-amber-900">{t("tradeModal.differenceTitle")}</p>
          {!hasEstimate ? (
            <p className="text-amber-800">{t("tradeModal.differenceHint")}</p>
          ) : difference === 0 ? (
            <p className="font-medium text-amber-900">{t("tradeModal.equalEstimate")}</p>
          ) : difference! > 0 ? (
            <p className="font-medium text-amber-900">
              {t("tradeModal.addEstimate", { amount: formatCurrency(difference!) })}
            </p>
          ) : (
            <p className="font-medium text-amber-900">
              {t("tradeModal.receiveEstimate", { amount: formatCurrency(Math.abs(difference!)) })}
            </p>
          )}
          <p className="text-amber-700">{t("tradeModal.differenceDisclaimer")}</p>
        </div>
      )}
      <div>
        <label htmlFor={`${ids}-notes`} className={labelClass}>
          {t("tradeModal.notesLabel")}
          {optionalTag}
        </label>
        <textarea
          id={`${ids}-notes`}
          placeholder={t("tradeModal.notes")}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={2}
          className="field w-full resize-none"
        />
      </div>
      <div className="flex gap-2 pt-1">
        <button type="submit" className="btn-primary flex-1 py-2.5">
          {submitLabel}
        </button>
        <button type="button" onClick={onCancel} className="btn-secondary py-2.5">
          {t("tradeModal.cancel")}
        </button>
      </div>
    </form>
  );
}
