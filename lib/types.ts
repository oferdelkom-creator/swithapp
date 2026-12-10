export type UserRole = "private" | "dealer" | "importer";
export type MarketCode = "IL" | "FR";
export type CurrencyCode = "ILS" | "EUR";
export type BusinessKind = "private_seller" | "small_dealer" | "dealership" | "official_importer" | "parallel_importer" | "leasing_company" | "rental_company";
export type BillingPlan = "subscription" | "per_listing";
export type InventoryStatus = "available" | "reserved" | "sold";
export type FuelType = "Petrol" | "Diesel" | "Hybrid" | "Electric" | "Gas";
export type CarRegion =
  | "North"
  | "Haifa"
  | "Center"
  | "Tel Aviv"
  | "Jerusalem"
  | "Shfela"
  | "South"
  | "Judea and Samaria";
export type MatchStatus = "negotiating" | "closed";
export type SwipeDirection = "left" | "right" | "maybe";
export type MessageKind = "report" | "hello" | "chat";
export type VehicleType =
  | "car"
  | "motorcycle"
  | "scooter"
  | "truck"
  | "bus"
  | "caravan"
  | "jet_ski"
  | "atv"
  | "boat";

export interface AppUser {
  id: string;
  name: string;
  avatar_url: string | null;
  lat: number | null;
  lon: number | null;
  role: UserRole;
  market_code?: MarketCode;
  business_kind?: BusinessKind | null;
  business_name: string | null;
  billing_plan: BillingPlan | null;
  subscription_valid_until: string | null;
  dealer_trial_started_at: string | null;
  premium_until: string | null;
  accepts_hello_messages: boolean;
  notify_on_match: boolean;
  is_admin: boolean;
  is_banned: boolean;
  is_seed: boolean;
  last_seen_at: string | null;
  requested_car_cap: number | null;
  custom_domain: string | null;
  custom_domain_active: boolean;
  logo_url: string | null;
  cover_photo_url: string | null;
  dealer_description: string | null;
  public_phone: string | null;
  dealer_address: string | null;
  created_at: string;
}

export interface UserContact {
  user_id: string;
  phone: string;
}

export interface Car {
  id: string;
  user_id: string;
  make: string;
  model: string;
  year: number | null;
  mileage: number | null;
  transmission: string | null;
  category: VehicleType;
  color: string | null;
  plate_number: string | null;
  description: string | null;
  photo_urls: string[];
  price: number | null;
  market_code?: MarketCode;
  currency_code?: CurrencyCode;
  hand: number | null;
  fuel_type: FuelType | null;
  region: CarRegion | null;
  for_sale: boolean;
  for_swap: boolean;
  want_make: string | null;
  want_model: string | null;
  want_notes: string | null;
  listing_fee_paid: boolean;
  boosted_until: string | null;
  sold_at: string | null;
  inventory_status: InventoryStatus | null;
  is_seed: boolean;
  created_at: string;
  updated_at: string;
}

export interface Swipe {
  id: string;
  from_user_id: string;
  to_user_id: string;
  car_id: string;
  direction: SwipeDirection;
  created_at: string;
}

export interface Match {
  id: string;
  user_a_id: string;
  user_b_id: string;
  // The car each side brought to this match. Sale match: only the seller's side is
  // set. Swap match: both sides are set (used to compute the price difference).
  user_a_car_id: string | null;
  user_b_car_id: string | null;
  status: MatchStatus;
  user_a_agreed_to_call: boolean;
  user_b_agreed_to_call: boolean;
  created_at: string;
}

export interface Message {
  id: string;
  match_id: string;
  sender_id: string;
  text: string;
  kind: MessageKind;
  created_at: string;
}

export interface Block {
  blocker_id: string;
  blocked_id: string;
  created_at: string;
}

export type DealerFeatureRequestStatus = "new" | "reviewing" | "planned" | "released" | "declined";

export interface DealerFeatureRequest {
  id: string;
  user_id: string;
  site_url: string | null;
  reference_logo_url: string | null;
  allow_site_analysis: boolean;
  requested_change: string;
  status: DealerFeatureRequestStatus;
  admin_note: string | null;
  created_at: string;
  updated_at: string;
}
