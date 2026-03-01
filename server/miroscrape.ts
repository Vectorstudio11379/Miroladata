import { openai } from "./replit_integrations/audio/client";
import { storage } from "./storage";
import type { InsertScrapedLead } from "@shared/schema";
import { queryAIML, AIML_MODELS, isAIMLConfigured } from "./aiml-client";

const GOOGLE_MAPS_API_KEY = process.env.GOOGLE_MAPS_API_KEY || "";

const MAX_CONCURRENT_FETCHES = 30;
const MAX_FETCH_QUEUE = 100;
let activeFetches = 0;
const fetchQueue: Array<{ resolve: () => void; reject: (err: Error) => void }> = [];

function acquireFetchSlot(): Promise<void> {
  if (activeFetches < MAX_CONCURRENT_FETCHES) {
    activeFetches++;
    return Promise.resolve();
  }
  if (fetchQueue.length >= MAX_FETCH_QUEUE) {
    return Promise.reject(new Error("Fetch queue full"));
  }
  return new Promise<void>((resolve, reject) => {
    fetchQueue.push({ resolve: () => { activeFetches++; resolve(); }, reject });
  });
}

function releaseFetchSlot() {
  activeFetches--;
  if (fetchQueue.length > 0 && activeFetches < MAX_CONCURRENT_FETCHES) {
    const next = fetchQueue.shift();
    next?.resolve();
  }
}

export function clearFetchQueue() {
  const err = new Error("Fetch queue cleared");
  while (fetchQueue.length > 0) {
    const item = fetchQueue.shift();
    item?.reject(err);
  }
}

export function getMemoryUsageMB(): { heapUsed: number; heapTotal: number; rss: number } {
  const mem = process.memoryUsage();
  return {
    heapUsed: Math.round(mem.heapUsed / 1024 / 1024),
    heapTotal: Math.round(mem.heapTotal / 1024 / 1024),
    rss: Math.round(mem.rss / 1024 / 1024),
  };
}

export function getActiveFetchCount(): number {
  return activeFetches;
}

export function getFetchQueueDepth(): number {
  return fetchQueue.length;
}

const RETRY_DELAYS = [1000, 2000, 4000];
const GOOGLE_API_TIMEOUT_MS = 15000;
const RETRYABLE_STATUSES = new Set([429, 500, 502, 503]);

let circuitState: "closed" | "open" | "half-open" = "closed";
let consecutiveFailures = 0;
let circuitOpenedAt = 0;
let circuitCooldownMs = 30000;
const CIRCUIT_FAILURE_THRESHOLD = 5;
const CIRCUIT_COOLDOWN_BASE = 30000;
const CIRCUIT_COOLDOWN_MAX = 120000;

export function getCircuitBreakerState(): { state: string; consecutiveFailures: number; cooldownMs: number; openedAt: number } {
  return { state: circuitState, consecutiveFailures, cooldownMs: circuitCooldownMs, openedAt: circuitOpenedAt };
}

function recordApiSuccess() {
  if (circuitState === "half-open") {
    console.log(`[SCRAPE CB] CIRCUIT_CLOSED: Probe request succeeded, resuming normal operation`);
    circuitState = "closed";
    circuitCooldownMs = CIRCUIT_COOLDOWN_BASE;
  }
  consecutiveFailures = 0;
  throttleRecordResult(true);
}

function recordApiFailure() {
  consecutiveFailures++;
  throttleRecordResult(false);
  if (circuitState === "half-open") {
    circuitState = "open";
    circuitOpenedAt = Date.now();
    circuitCooldownMs = Math.min(circuitCooldownMs * 2, CIRCUIT_COOLDOWN_MAX);
    console.log(`[SCRAPE CB] CIRCUIT_OPEN: Probe failed, reopening for ${circuitCooldownMs / 1000}s`);
    return;
  }
  if (consecutiveFailures >= CIRCUIT_FAILURE_THRESHOLD && circuitState === "closed") {
    circuitState = "open";
    circuitOpenedAt = Date.now();
    console.log(`[SCRAPE CB] CIRCUIT_OPEN: ${consecutiveFailures} consecutive failures, pausing for ${circuitCooldownMs / 1000}s`);
  }
}

function checkCircuit(): "allow" | "reject" | "probe" {
  if (circuitState === "closed") return "allow";
  if (circuitState === "open") {
    if (Date.now() - circuitOpenedAt >= circuitCooldownMs) {
      circuitState = "half-open";
      console.log(`[SCRAPE CB] CIRCUIT_HALF_OPEN: Cooldown elapsed, sending probe request`);
      return "probe";
    }
    return "reject";
  }
  return "probe";
}

const throttleWindow: Array<{ time: number; success: boolean }> = [];
const THROTTLE_WINDOW_MS = 60000;
let throttleDelayMs = 0;
let throttleDegraded = false;

export function getThrottleState(): { degraded: boolean; delayMs: number; errorRate: number; windowSize: number } {
  pruneThrottleWindow();
  const total = throttleWindow.length;
  const errors = throttleWindow.filter(e => !e.success).length;
  return { degraded: throttleDegraded, delayMs: throttleDelayMs, errorRate: total > 0 ? Math.round((errors / total) * 100) : 0, windowSize: total };
}

function pruneThrottleWindow() {
  const cutoff = Date.now() - THROTTLE_WINDOW_MS;
  while (throttleWindow.length > 0 && throttleWindow[0].time < cutoff) {
    throttleWindow.shift();
  }
}

function throttleRecordResult(success: boolean) {
  throttleWindow.push({ time: Date.now(), success });
  pruneThrottleWindow();
  const total = throttleWindow.length;
  if (total < 5) return;
  const errors = throttleWindow.filter(e => !e.success).length;
  const errorRate = errors / total;

  if (errorRate > 0.3 && !throttleDegraded) {
    throttleDegraded = true;
    throttleDelayMs = 500;
    console.log(`[SCRAPE THROTTLE] DEGRADED: errorRate=${Math.round(errorRate * 100)}% (${errors}/${total}), adding ${throttleDelayMs}ms delay`);
  } else if (throttleDegraded && errorRate > 0.5) {
    throttleDelayMs = Math.min(throttleDelayMs * 2, 2000);
    console.log(`[SCRAPE THROTTLE] SEVERE: errorRate=${Math.round(errorRate * 100)}%, delay increased to ${throttleDelayMs}ms`);
  } else if (throttleDegraded && errorRate < 0.1) {
    throttleDegraded = false;
    throttleDelayMs = 0;
    console.log(`[SCRAPE THROTTLE] NORMAL: errorRate=${Math.round(errorRate * 100)}%, throttle removed`);
  }
}

let totalApiCalls = 0;
let totalApiErrors = 0;

export function getApiStats(): { totalCalls: number; totalErrors: number } {
  return { totalCalls: totalApiCalls, totalErrors: totalApiErrors };
}

async function googleApiFetch(url: string, options?: RequestInit, label?: string): Promise<any | null> {
  const tag = label || "google_api";
  totalApiCalls++;

  const circuitDecision = checkCircuit();
  if (circuitDecision === "reject") {
    console.log(`[SCRAPE API] ${tag}: Circuit breaker OPEN — request rejected`);
    totalApiErrors++;
    return null;
  }

  if (throttleDelayMs > 0) {
    await new Promise(r => setTimeout(r, throttleDelayMs));
  }

  await acquireFetchSlot();
  try {
    for (let attempt = 0; attempt <= RETRY_DELAYS.length; attempt++) {
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), GOOGLE_API_TIMEOUT_MS);
        const res = await fetch(url, { ...options, signal: controller.signal });
        clearTimeout(timeout);

        if (RETRYABLE_STATUSES.has(res.status)) {
          const retryAfter = res.headers.get("Retry-After");
          const delayMs = attempt < RETRY_DELAYS.length
            ? (retryAfter ? Math.min(parseInt(retryAfter, 10) * 1000, 10000) : RETRY_DELAYS[attempt])
            : 0;

          if (attempt < RETRY_DELAYS.length) {
            console.warn(`[SCRAPE API] ${tag}: HTTP ${res.status}, retrying in ${delayMs}ms (attempt ${attempt + 1}/${RETRY_DELAYS.length})`);
            await new Promise(r => setTimeout(r, delayMs));
            continue;
          }
          console.error(`[SCRAPE API] ${tag}: HTTP ${res.status} after ${RETRY_DELAYS.length} retries — giving up`);
          recordApiFailure();
          totalApiErrors++;
          return null;
        }

        if (!res.ok && res.status !== 200) {
          console.error(`[SCRAPE API] ${tag}: HTTP ${res.status} (non-retryable)`);
          recordApiFailure();
          totalApiErrors++;
          return null;
        }

        const data = await res.json();
        recordApiSuccess();
        return data;
      } catch (err: any) {
        if (err.name === "AbortError") {
          if (attempt < RETRY_DELAYS.length) {
            console.warn(`[SCRAPE API] ${tag}: Timeout, retrying in ${RETRY_DELAYS[attempt]}ms (attempt ${attempt + 1}/${RETRY_DELAYS.length})`);
            await new Promise(r => setTimeout(r, RETRY_DELAYS[attempt]));
            continue;
          }
          console.error(`[SCRAPE API] ${tag}: Timeout after ${RETRY_DELAYS.length} retries — giving up`);
        } else {
          if (attempt < RETRY_DELAYS.length) {
            console.warn(`[SCRAPE API] ${tag}: ${err.message}, retrying in ${RETRY_DELAYS[attempt]}ms (attempt ${attempt + 1}/${RETRY_DELAYS.length})`);
            await new Promise(r => setTimeout(r, RETRY_DELAYS[attempt]));
            continue;
          }
          console.error(`[SCRAPE API] ${tag}: ${err.message} after ${RETRY_DELAYS.length} retries — giving up`);
        }
        recordApiFailure();
        totalApiErrors++;
        return null;
      }
    }
    return null;
  } finally {
    releaseFetchSlot();
  }
}

export async function validateGoogleApiKey(): Promise<{ geocodingOk: boolean; placesOk: boolean; billingOk: boolean; errors: string[] }> {
  const result = { geocodingOk: false, placesOk: false, billingOk: false, errors: [] as string[] };
  if (!GOOGLE_MAPS_API_KEY) {
    result.errors.push("GOOGLE_MAPS_API_KEY environment variable is not set");
    return result;
  }
  try {
    const geoUrl = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent("10001, NY, USA")}&key=${GOOGLE_MAPS_API_KEY}`;
    const geoRes = await fetch(geoUrl);
    const geoData = await geoRes.json();
    if (geoData.status === "OK") {
      result.geocodingOk = true;
      result.billingOk = true;
    } else if (geoData.status === "REQUEST_DENIED") {
      result.errors.push(`Geocoding API denied: ${geoData.error_message || "Enable the Geocoding API in Google Cloud Console and ensure billing is active"}`);
    } else if (geoData.status === "OVER_QUERY_LIMIT") {
      result.geocodingOk = true;
      result.billingOk = true;
      result.errors.push("Geocoding API quota exceeded — wait or increase quota in Google Cloud Console");
    } else {
      result.errors.push(`Geocoding API returned: ${geoData.status} — ${geoData.error_message || "unknown error"}`);
    }
  } catch (err: any) {
    result.errors.push(`Geocoding API network error: ${err.message}`);
  }
  try {
    const placesRes = await fetch("https://places.googleapis.com/v1/places:searchText", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Goog-Api-Key": GOOGLE_MAPS_API_KEY, "X-Goog-FieldMask": "places.id" },
      body: JSON.stringify({ textQuery: "restaurant New York", maxResultCount: 1 }),
    });
    const placesData = await placesRes.json();
    if (placesData.places && placesData.places.length > 0) {
      result.placesOk = true;
    } else if (placesData.error) {
      if (placesData.error.status === "PERMISSION_DENIED" || placesData.error.code === 403) {
        result.errors.push(`Places API (New) not enabled: ${placesData.error.message}. Enable "Places API (New)" in Google Cloud Console.`);
      } else {
        result.errors.push(`Places API error: ${placesData.error.message}`);
      }
    }
  } catch (err: any) {
    result.errors.push(`Places API network error: ${err.message}`);
  }
  return result;
}

interface LegacyReview {
  author_name?: string;
  text?: string;
  rating?: number;
  relative_time_description?: string;
}

interface PlaceResult {
  name: string;
  formatted_address?: string;
  geometry?: { location: { lat: number; lng: number } };
  formatted_phone_number?: string;
  international_phone_number?: string;
  website?: string;
  place_id?: string;
  rating?: number;
  user_ratings_total?: number;
  business_status?: string;
  address_components?: { long_name: string; short_name: string; types: string[] }[];
  reviews?: LegacyReview[];
}

interface NewPlaceReview {
  authorAttribution?: { displayName: string };
  text?: { text: string };
  rating?: number;
  relativePublishTimeDescription?: string;
  ownerResponse?: { text: string };
}

interface NewPlaceResult {
  id: string;
  displayName?: { text: string };
  formattedAddress?: string;
  location?: { latitude: number; longitude: number };
  nationalPhoneNumber?: string;
  internationalPhoneNumber?: string;
  websiteUri?: string;
  rating?: number;
  userRatingCount?: number;
  businessStatus?: string;
  types?: string[];
  primaryType?: string;
  addressComponents?: { longText: string; shortText: string; types: string[] }[];
  reviews?: NewPlaceReview[];
}

const GOOGLE_TYPE_CATEGORIES: Record<string, string[]> = {
  food: ["restaurant", "food", "meal_delivery", "meal_takeaway", "bakery", "cafe", "bar", "fast_food_restaurant", "pizza_restaurant", "hamburger_restaurant", "sushi_restaurant", "chinese_restaurant", "italian_restaurant", "mexican_restaurant", "seafood_restaurant", "steak_house", "ice_cream_shop", "sandwich_shop", "coffee_shop", "tea_house", "juice_shop", "food_court", "buffet_restaurant"],
  fitness: ["gym", "health", "fitness_center", "yoga_studio", "pilates_studio", "sports_complex", "swimming_pool", "martial_arts_school"],
  medical: ["doctor", "hospital", "health", "dentist", "pharmacy", "physiotherapist", "veterinary_care", "medical_lab", "optician", "chiropractor"],
  education: ["school", "university", "library", "preschool", "primary_school", "secondary_school", "training_institute"],
  childcare: ["preschool", "school", "child_care_agency", "day_care_center", "kindergarten"],
  automotive: ["car_dealer", "car_repair", "car_wash", "gas_station", "auto_parts_store", "car_rental"],
  retail: ["store", "shop", "shopping_mall", "supermarket", "grocery_store", "convenience_store", "department_store", "clothing_store", "shoe_store", "electronics_store", "furniture_store", "hardware_store", "book_store", "pet_store", "gift_shop", "jewelry_store", "liquor_store"],
  beauty: ["beauty_salon", "hair_salon", "hair_care", "spa", "nail_salon", "barber_shop"],
  lodging: ["lodging", "hotel", "motel", "bed_and_breakfast", "resort_hotel", "extended_stay_hotel", "hostel", "campground"],
  finance: ["bank", "atm", "accounting", "insurance_agency", "financial_planner", "tax_preparation"],
  legal: ["lawyer", "law_firm", "notary_public", "legal_services"],
  realestate: ["real_estate_agency", "real_estate_agent", "moving_company", "storage"],
  cleaning: ["laundry", "dry_cleaning", "house_cleaning_service", "cleaning_service", "janitorial_service", "carpet_cleaning_service", "window_cleaning_service"],
  construction: ["general_contractor", "electrician", "plumber", "roofing_contractor", "painter", "carpenter", "hvac_contractor", "landscaper"],
  religious: ["church", "mosque", "synagogue", "hindu_temple", "buddhist_temple", "place_of_worship"],
  entertainment: ["movie_theater", "amusement_park", "bowling_alley", "night_club", "casino", "aquarium", "zoo", "art_gallery", "museum"],
};

const EXCLUDED_TYPES = new Set([
  "political", "locality", "sublocality", "administrative_area_level_1",
  "administrative_area_level_2", "country", "postal_code", "route",
  "street_address", "intersection", "natural_feature", "geocode",
]);

function getExpectedTypeCategory(businessType: string): string[] {
  const lower = businessType.toLowerCase();
  const matchedTypes: string[] = [];

  for (const [category, types] of Object.entries(GOOGLE_TYPE_CATEGORIES)) {
    if (lower.includes(category) || types.some(t => lower.includes(t.replace(/_/g, " ")))) {
      matchedTypes.push(...types);
    }
  }

  const directMatches: string[] = [];
  for (const types of Object.values(GOOGLE_TYPE_CATEGORIES)) {
    for (const t of types) {
      if (lower.includes(t.replace(/_/g, " ")) || t.replace(/_/g, " ").includes(lower)) {
        directMatches.push(t);
      }
    }
  }

  return [...new Set([...matchedTypes, ...directMatches])];
}

function preFilterByGoogleTypes(
  leads: Array<{ businessName: string; _googleTypesArr?: string[]; googleTypes?: string | null; businessStatus?: string | null }>,
  businessType: string
): { passed: typeof leads; filtered: typeof leads } {
  const expectedTypes = getExpectedTypeCategory(businessType);
  if (expectedTypes.length === 0) {
    return { passed: leads, filtered: [] };
  }

  const passed: typeof leads = [];
  const filtered: typeof leads = [];

  for (const lead of leads) {
    const types = lead._googleTypesArr || (lead.googleTypes ? lead.googleTypes.split(",") : []);
    if (types.length === 0) {
      passed.push(lead);
      continue;
    }

    const hasExcludedOnly = types.every(t => EXCLUDED_TYPES.has(t) || t === "point_of_interest" || t === "establishment");
    if (hasExcludedOnly) {
      passed.push(lead);
      continue;
    }

    const meaningfulTypes = types.filter(t => !EXCLUDED_TYPES.has(t) && t !== "point_of_interest" && t !== "establishment");
    const hasTypeMatch = meaningfulTypes.some(t => expectedTypes.includes(t));
    const hasRelatedCategory = meaningfulTypes.some(mt => {
      for (const [, types] of Object.entries(GOOGLE_TYPE_CATEGORIES)) {
        if (types.includes(mt)) {
          return types.some(ct => expectedTypes.includes(ct));
        }
      }
      return false;
    });

    if (hasTypeMatch || hasRelatedCategory) {
      passed.push(lead);
    } else {
      filtered.push(lead);
    }
  }

  return { passed, filtered };
}

function haversineDistance(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 3959;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLng = (lng2 - lng1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export async function expandKeywords(businessType: string, existingFeedback?: { keyword: string; useful: boolean }[]): Promise<string[]> {
  const feedbackContext = existingFeedback && existingFeedback.length > 0
    ? `\n\nPrevious keyword feedback from users:\n${existingFeedback.map(f => `- "${f.keyword}" was marked as ${f.useful ? "useful" : "not useful"}`).join("\n")}\nUse this feedback to improve your keyword suggestions - include more keywords similar to useful ones and avoid patterns similar to not-useful ones.`
    : "";

  const response = await openai.chat.completions.create({
    model: "gpt-5.2",
    messages: [
      {
        role: "system",
        content: `You are a business search keyword expansion expert. Given a business type, generate a comprehensive list of related search terms that would help find ALL businesses of that type in an area. Think about:
- Common alternative names (gym → fitness center, health club)
- Industry-specific terms (daycare → child care center, preschool, nursery)
- Chain names and franchise patterns
- Regional terminology variations
- Specialty subcategories
Return ONLY a JSON array of strings, no explanation. Include the original term first. Keep each keyword short (1-4 words). Aim for 5-10 keywords.${feedbackContext}`
      },
      {
        role: "user",
        content: `Business type: "${businessType}"`
      }
    ],
    response_format: { type: "json_object" },
  });

  try {
    const content = response.choices[0]?.message?.content || '{"keywords":[]}';
    const parsed = JSON.parse(content);
    const keywords = parsed.keywords || parsed.terms || parsed.search_terms || Object.values(parsed)[0];
    if (Array.isArray(keywords)) {
      return keywords.map((k: string) => k.trim()).filter(Boolean);
    }
    return [businessType];
  } catch {
    return [businessType];
  }
}

async function geocodeZipCodeNew(zipCode: string, state: string): Promise<{ lat: number; lng: number } | null> {
  const query = `${zipCode}, ${state}, USA`;
  console.log(`[SCRAPE API] Geocoding: ${query}`);

  const url = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(query)}&key=${GOOGLE_MAPS_API_KEY}`;
  const data = await googleApiFetch(url, undefined, `geocode:${zipCode}`);
  if (!data) return null;

  if (data.status === "OK" && data.results?.length > 0) {
    const loc = data.results[0].geometry.location;
    console.log(`[SCRAPE API] Geocoded ${zipCode} to: ${loc.lat}, ${loc.lng}`);
    return loc;
  }

  if (data.status === "REQUEST_DENIED") {
    console.log(`[SCRAPE API] Geocoding API denied for ${zipCode}, using fallback`);
    return null;
  }

  if (data.status === "OVER_QUERY_LIMIT") {
    console.warn(`[SCRAPE API] Geocoding quota exceeded for ${zipCode}`);
    return null;
  }

  console.log(`[SCRAPE API] Geocode status: ${data.status}, error: ${data.error_message || "none"}`);
  return null;
}

const geocodeCache = new Map<string, { lat: number; lng: number }>();

async function geocodeViaTextSearch(zipCode: string, state: string): Promise<{ lat: number; lng: number } | null> {
  console.log(`[SCRAPE API] Geocoding via text search for ${zipCode}, ${state}`);
  try {
    const data = await googleApiFetch("https://places.googleapis.com/v1/places:searchText", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": GOOGLE_MAPS_API_KEY,
        "X-Goog-FieldMask": "places.location",
      },
      body: JSON.stringify({
        textQuery: `${zipCode} ${state}`,
        maxResultCount: 1,
      }),
    }, `geocode_text:${zipCode}`);
    if (!data) return null;
    if (data.places?.[0]?.location) {
      const loc = data.places[0].location;
      return { lat: loc.latitude, lng: loc.longitude };
    }
  } catch (err: any) {
    console.error(`[SCRAPE API] Text search geocode failed for ${zipCode}:`, err.message);
  }
  return null;
}

async function geocodeZipCode(zipCode: string, state: string): Promise<{ lat: number; lng: number } | null> {
  const cacheKey = `${zipCode}-${state}`;
  const cached = geocodeCache.get(cacheKey);
  if (cached) {
    console.log(`[SCRAPE API] Geocode cache hit for ${zipCode}, ${state}`);
    return cached;
  }

  const loc = await geocodeZipCodeNew(zipCode, state);
  if (loc) {
    geocodeCache.set(cacheKey, loc);
    return loc;
  }

  const fromTextSearch = await geocodeViaTextSearch(zipCode, state);
  if (fromTextSearch) {
    geocodeCache.set(cacheKey, fromTextSearch);
    return fromTextSearch;
  }

  return null;
}

async function searchPlacesNewAPI(
  keyword: string,
  zipCode: string,
  state: string,
  location: { lat: number; lng: number },
  radiusMeters: number
): Promise<{ results: NewPlaceResult[]; apiWorked: boolean }> {
  const textQuery = `${keyword} near ${zipCode}, ${state}`;
  console.log(`[SCRAPE API] New API search: "${textQuery}"`);

  const fieldMask = [
    "places.id",
    "places.displayName",
    "places.formattedAddress",
    "places.location",
    "places.nationalPhoneNumber",
    "places.internationalPhoneNumber",
    "places.websiteUri",
    "places.rating",
    "places.userRatingCount",
    "places.businessStatus",
    "places.types",
    "places.primaryType",
    "places.addressComponents",
    "places.reviews",
  ].join(",");

  const allResults: NewPlaceResult[] = [];

  try {
    const body: any = {
      textQuery,
      maxResultCount: 20,
      locationBias: {
        circle: {
          center: { latitude: location.lat, longitude: location.lng },
          radius: radiusMeters,
        },
      },
    };

    const data = await googleApiFetch("https://places.googleapis.com/v1/places:searchText", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": GOOGLE_MAPS_API_KEY,
        "X-Goog-FieldMask": fieldMask,
      },
      body: JSON.stringify(body),
    }, `places_new:${keyword}:${zipCode}`);

    if (!data) return { results: [], apiWorked: false };

    if (data.error) {
      if (data.error.status === "PERMISSION_DENIED" || data.error.code === 403) {
        console.error(`[SCRAPE API] New Places API not enabled: ${data.error.message}`);
        return { results: [], apiWorked: false };
      }
      if (data.error.status === "RESOURCE_EXHAUSTED" || data.error.code === 429) {
        console.warn(`[SCRAPE API] New Places API quota exhausted: ${data.error.message}`);
        return { results: allResults, apiWorked: true };
      }
      console.error(`[SCRAPE API] New API error: ${data.error.message}`);
      return { results: allResults, apiWorked: true };
    }

    if (data.places) {
      allResults.push(...data.places);
      console.log(`[SCRAPE API] New API: ${data.places.length} results for "${keyword}"`);
    } else {
      console.log(`[SCRAPE API] New API: 0 results for "${keyword}"`);
    }

    return { results: allResults, apiWorked: true };
  } catch (err: any) {
    console.error(`[SCRAPE API] New API error for "${keyword}":`, err.message);
    return { results: [], apiWorked: false };
  }
}

interface LegacySearchResult {
  name: string;
  formatted_address?: string;
  place_id?: string;
  rating?: number;
  user_ratings_total?: number;
  business_status?: string;
  geometry?: { location: { lat: number; lng: number } };
}

async function searchPlacesLegacyAPI(
  keyword: string,
  zipCode: string,
  state: string,
  location: { lat: number; lng: number },
  radiusMeters: number
): Promise<{ results: LegacySearchResult[]; apiWorked: boolean }> {
  const query = `${keyword} near ${zipCode}, ${state}`;
  console.log(`[SCRAPE API] Legacy search: "${query}"`);

  const allResults: LegacySearchResult[] = [];

  try {
    const url = `https://maps.googleapis.com/maps/api/place/textsearch/json?query=${encodeURIComponent(query)}&location=${location.lat},${location.lng}&radius=${radiusMeters}&key=${GOOGLE_MAPS_API_KEY}`;
    const data = await googleApiFetch(url, undefined, `places_legacy:${keyword}:${zipCode}`);
    if (!data) return { results: [], apiWorked: false };

    if (data.status === "REQUEST_DENIED") {
      console.error(`[SCRAPE API] Legacy API denied: ${data.error_message || "not enabled"}`);
      return { results: [], apiWorked: false };
    }

    if (data.status === "OVER_QUERY_LIMIT") {
      console.warn(`[SCRAPE API] Legacy API quota exceeded for "${keyword}"`);
      return { results: allResults, apiWorked: true };
    }

    if (data.results) {
      allResults.push(...data.results);
      console.log(`[SCRAPE API] Legacy page 1: ${data.results.length} results (status: ${data.status})`);
    }

    let nextPageToken = data.next_page_token;
    let page = 2;
    while (nextPageToken && page <= 3) {
      await new Promise(resolve => setTimeout(resolve, 2000));
      const pageData = await googleApiFetch(
        `https://maps.googleapis.com/maps/api/place/textsearch/json?pagetoken=${nextPageToken}&key=${GOOGLE_MAPS_API_KEY}`,
        undefined,
        `places_legacy_page:${keyword}:${zipCode}:p${page}`
      );
      if (!pageData) break;
      if (pageData.results) {
        allResults.push(...pageData.results);
        console.log(`[SCRAPE API] Legacy page ${page}: ${pageData.results.length} results`);
      }
      nextPageToken = pageData.next_page_token;
      page++;
    }

    return { results: allResults, apiWorked: true };
  } catch (err: any) {
    console.error(`[SCRAPE API] Legacy search error for "${keyword}":`, err.message);
    return { results: [], apiWorked: false };
  }
}

async function getPlaceDetailsNew(placeId: string): Promise<NewPlaceResult | null> {
  try {
    const fieldMask = "displayName,formattedAddress,nationalPhoneNumber,internationalPhoneNumber,websiteUri,rating,userRatingCount,businessStatus,addressComponents,reviews";
    const data = await googleApiFetch(`https://places.googleapis.com/v1/places/${placeId}`, {
      headers: {
        "X-Goog-Api-Key": GOOGLE_MAPS_API_KEY,
        "X-Goog-FieldMask": fieldMask,
      },
    }, `details_new:${placeId}`);
    if (!data || data.error) return null;
    return data;
  } catch {
    return null;
  }
}

async function getPlaceDetailsLegacy(placeId: string): Promise<PlaceResult | null> {
  try {
    const fields = "name,formatted_address,formatted_phone_number,international_phone_number,website,place_id,rating,user_ratings_total,business_status,address_components,reviews";
    const data = await googleApiFetch(
      `https://maps.googleapis.com/maps/api/place/details/json?place_id=${placeId}&fields=${fields}&key=${GOOGLE_MAPS_API_KEY}`,
      undefined,
      `details_legacy:${placeId}`
    );
    if (!data || data.status !== "OK") {
      return null;
    }
    return data.result || null;
  } catch {
    return null;
  }
}

function parseAddress(formatted_address: string, addressComponents?: { long_name?: string; longText?: string; short_name?: string; shortText?: string; types: string[] }[]): { address: string; city: string; state: string; zipCode: string } {
  if (addressComponents) {
    const getLong = (c: any) => c?.longText || c?.long_name || "";
    const getShort = (c: any) => c?.shortText || c?.short_name || "";

    const street = addressComponents.find(c => c.types?.includes("street_number"));
    const route = addressComponents.find(c => c.types?.includes("route"));
    const city = addressComponents.find(c => c.types?.includes("locality")) || addressComponents.find(c => c.types?.includes("sublocality"));
    const state = addressComponents.find(c => c.types?.includes("administrative_area_level_1"));
    const zip = addressComponents.find(c => c.types?.includes("postal_code"));

    return {
      address: [getLong(street), getLong(route)].filter(Boolean).join(" ") || formatted_address.split(",")[0] || "",
      city: getLong(city),
      state: getShort(state),
      zipCode: getLong(zip),
    };
  }

  const parts = formatted_address.split(",").map(p => p.trim());
  return {
    address: parts[0] || "",
    city: parts[1] || "",
    state: parts[2]?.split(" ")[0] || "",
    zipCode: parts[2]?.split(" ")[1] || "",
  };
}

interface WebsiteExtract {
  email: string | null;
  dmName: string | null;
  instagram: string | null;
  facebook: string | null;
  linkedin: string | null;
}

const JUNK_EMAIL_PATTERNS = [
  "example.com", "sentry", "wixpress", "googleapis", "w3.org",
  "schema.org", "wordpress", "gravatar", "cloudflare", "jquery",
  "bootstrap", "fontawesome", "google.com", "facebook.com", "twitter.com",
  "instagram.com", "linkedin.com", "youtube.com", "gstatic.com",
  "squarespace.com", "godaddy.com", "wix.com", "weebly.com",
];

const JUNK_EMAIL_EXTENSIONS = [".png", ".jpg", ".jpeg", ".gif", ".svg", ".js", ".css", ".webp", ".ico"];

function extractEmails(html: string): string | null {
  const emailRegex = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
  const emails = html.match(emailRegex);
  if (!emails) return null;
  const filtered = emails.filter(e => {
    const lower = e.toLowerCase();
    if (JUNK_EMAIL_PATTERNS.some(p => lower.includes(p))) return false;
    if (JUNK_EMAIL_EXTENSIONS.some(ext => lower.endsWith(ext))) return false;
    if (lower.length > 60) return false;
    return true;
  });
  const prioritized = filtered.sort((a, b) => {
    const aScore = /info@|contact@|hello@|admin@|office@/i.test(a) ? 0 : 1;
    const bScore = /info@|contact@|hello@|admin@|office@/i.test(b) ? 0 : 1;
    return aScore - bScore;
  });
  return prioritized[0] || null;
}

const HTML_CSS_BLOCKLIST = new Set([
  "modal", "fade", "container", "wrapper", "content", "header", "footer", "sidebar",
  "button", "dropdown", "collapse", "toggle", "navbar", "carousel", "popover",
  "tooltip", "alert", "badge", "card", "dialog", "panel", "widget", "layout",
  "section", "article", "main", "form", "input", "select", "label", "submit",
  "hidden", "active", "disabled", "loading", "error", "success", "warning",
  "primary", "secondary", "default", "static", "fixed", "absolute", "relative",
  "display", "flex", "grid", "block", "inline", "none", "auto", "scroll",
  "when", "where", "what", "which", "why", "how", "because", "registered",
  "the", "and", "for", "with", "from", "that", "this", "have", "will",
]);

function isValidPersonName(name: string): boolean {
  if (!name || name.length < 2 || name.length > 20) return false;
  if (/[A-Z]/.test(name.slice(1)) && /[a-z]/.test(name)) {
    if (/[a-z][A-Z]/.test(name)) return false;
  }
  if (!/^[A-Z][a-z]+$/.test(name)) return false;
  if (HTML_CSS_BLOCKLIST.has(name.toLowerCase())) return false;
  return true;
}

function firstNameOnly(name: string | null): string | null {
  if (!name) return null;
  const firstName = name.trim().split(/\s+/)[0] || null;
  if (!firstName || !isValidPersonName(firstName)) return null;
  return firstName;
}

function extractDmName(html: string): string | null {
  const ownerPatterns = [
    /(?:owner|founder|ceo|president|manager|director|proprietor|principal|general\s*manager|facility\s*manager|operations\s*manager|managing\s*partner|head\s*of|vp|vice\s*president)[:\s]*(?:<[^>]*>)*\s*([A-Z][a-z]+(?:\s+[A-Z][a-z]+){1,2})/gi,
    /([A-Z][a-z]+(?:\s+[A-Z][a-z]+){1,2})\s*[,\-–|]\s*(?:owner|founder|ceo|president|manager|director|proprietor|principal|general\s*manager|facility\s*manager|operations\s*manager|managing\s*partner)/gi,
    /<(?:h[1-6]|p|span|div|strong|b)[^>]*>\s*([A-Z][a-z]+(?:\s+[A-Z][a-z]+){1,2})\s*<\/(?:h[1-6]|p|span|div|strong|b)>\s*<(?:p|span|div|small)[^>]*>\s*(?:owner|founder|ceo|president|manager|director|general\s*manager)/gi,
    /(?:meet|about)\s+(?:the\s+)?(?:owner|team|staff|us).*?([A-Z][a-z]+(?:\s+[A-Z][a-z]+){1,2})(?:\s*[,\-–]\s*(?:owner|founder|ceo|president|manager|director))/gi,
    /"name"\s*:\s*"([A-Z][a-z]+(?:\s+[A-Z][a-z]+){1,2})"[^}]*"(?:jobTitle|title)"\s*:\s*"[^"]*(?:owner|founder|ceo|president|manager|director)/gi,
    /"(?:jobTitle|title)"\s*:\s*"[^"]*(?:owner|founder|ceo|president|manager|director)[^"]*"[^}]*"name"\s*:\s*"([A-Z][a-z]+(?:\s+[A-Z][a-z]+){1,2})"/gi,
  ];
  for (const pattern of ownerPatterns) {
    const match = pattern.exec(html);
    if (match && match[1]) {
      const name = match[1].trim();
      if (name.length >= 3 && name.length <= 40 && !name.includes("http") && !name.includes("@")) {
        return name;
      }
    }
  }
  return null;
}

function extractNameFromSignature(text: string): string | null {
  const signaturePatterns = [
    /(?:thank(?:s| you)[!.,]*\s*[-–—]\s*)([A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,2})\s*$/mi,
    /(?:best|regards|cheers|sincerely|warm regards|kind regards|thanks again)[,!.]?\s*[-–—]?\s*([A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,2})\s*$/mi,
    /[-–—]\s*([A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,1}),?\s*(?:owner|founder|manager|gm|general manager|director|president|ceo)\s*$/mi,
    /[-–—]\s*([A-Z][a-z]+)\s*$/m,
  ];
  for (const p of signaturePatterns) {
    const m = text.match(p);
    if (m && m[1] && m[1].length >= 2 && m[1].length <= 30 && !m[1].includes("http")) {
      return m[1].trim();
    }
  }
  return null;
}

function extractDmNameFromGoogleReviews(reviews: NewPlaceReview[] | undefined, legacyReviews: LegacyReview[] | undefined): string | null {
  if (reviews && reviews.length > 0) {
    for (const review of reviews) {
      if (review.ownerResponse?.text) {
        const sig = extractNameFromSignature(review.ownerResponse.text);
        if (sig) return sig;
      }
    }

    for (const review of reviews) {
      const text = review.text?.text || "";
      const ownerResponseMatch = text.match(/(?:response from the owner|owner's response|reply from)[:\s]*([A-Z][a-z]+(?:\s+[A-Z][a-z]+){1,2})/i);
      if (ownerResponseMatch) return ownerResponseMatch[1].trim();
    }

    const ownerReview = reviews.find(r => {
      const text = (r.text?.text || "").toLowerCase();
      return text.includes("my business") || text.includes("our business") ||
             text.includes("i own") || text.includes("we own") ||
             text.includes("my shop") || text.includes("our shop") ||
             text.includes("my store") || text.includes("our store") ||
             text.includes("my restaurant") || text.includes("our restaurant") ||
             text.includes("my company") || text.includes("our company") ||
             text.includes("i am the owner") || text.includes("i'm the owner");
    });
    if (ownerReview && ownerReview.authorAttribution?.displayName) {
      const name = ownerReview.authorAttribution.displayName;
      if (/^[A-Z][a-z]+(\s+[A-Z][a-z]+)+$/.test(name) && name.length <= 40) {
        return name;
      }
    }
  }

  if (legacyReviews && legacyReviews.length > 0) {
    for (const review of legacyReviews) {
      const text = review.text || "";
      const ownerResponseMatch = text.match(/(?:response from the owner|owner's response|reply from)[:\s]*([A-Z][a-z]+(?:\s+[A-Z][a-z]+){1,2})/i);
      if (ownerResponseMatch) return ownerResponseMatch[1].trim();
      const sig = extractNameFromSignature(text);
      if (sig) return sig;
    }

    const ownerReview = legacyReviews.find(r => {
      const text = (r.text || "").toLowerCase();
      return text.includes("my business") || text.includes("our business") ||
             text.includes("i own") || text.includes("we own") ||
             text.includes("my shop") || text.includes("our shop") ||
             text.includes("my store") || text.includes("our store");
    });
    if (ownerReview && ownerReview.author_name) {
      const name = ownerReview.author_name;
      if (/^[A-Z][a-z]+(\s+[A-Z][a-z]+)+$/.test(name) && name.length <= 40) {
        return name;
      }
    }
  }

  return null;
}

async function tryExtractDmFromLinkedIn(linkedinUrl: string | null): Promise<string | null> {
  if (!linkedinUrl) return null;
  try {
    const fullUrl = linkedinUrl.startsWith("http") ? linkedinUrl : `https://${linkedinUrl}`;
    const html = await fetchPage(fullUrl);
    if (!html) return null;

    const titlePatterns = [
      /(?:founder|owner|ceo|president|managing\s*director|general\s*manager)[^<]*?([A-Z][a-z]+(?:\s+[A-Z][a-z]+){1,2})/gi,
      /([A-Z][a-z]+(?:\s+[A-Z][a-z]+){1,2})[^<]*?(?:founder|owner|ceo|president|managing\s*director|general\s*manager)/gi,
      /<title[^>]*>([^<]+)<\/title>/i,
    ];

    for (const pattern of titlePatterns) {
      const match = pattern.exec(html);
      if (match && match[1]) {
        const name = match[1].trim().replace(/\s*[-|–].*/g, "").trim();
        if (/^[A-Z][a-z]+(\s+[A-Z][a-z]+)+$/.test(name) && name.length >= 3 && name.length <= 40) {
          return name;
        }
      }
    }
  } catch {}
  return null;
}

function extractSocials(html: string): { instagram: string | null; facebook: string | null; linkedin: string | null } {
  const result = { instagram: null as string | null, facebook: null as string | null, linkedin: null as string | null };

  const igMatches = Array.from(html.matchAll(/https?:\/\/(?:www\.)?instagram\.com\/([a-zA-Z0-9_.]{1,30})\/?/g));
  for (const m of igMatches) {
    const handle = m[1];
    if (!["p", "explore", "accounts", "stories", "reels", "reel", "tv", "about", "developer", "legal", "privacy"].includes(handle)) {
      result.instagram = `@${handle}`;
      break;
    }
  }

  const fbMatches = Array.from(html.matchAll(/https?:\/\/(?:www\.)?(?:facebook|fb)\.com\/([a-zA-Z0-9._-]{1,50})\/?/g));
  for (const m of fbMatches) {
    const page = m[1];
    if (!["sharer", "share", "dialog", "plugins", "pages", "groups", "events", "photo", "login", "privacy", "policy", "help", "settings"].includes(page)) {
      result.facebook = `facebook.com/${page}`;
      break;
    }
  }

  const liMatches = Array.from(html.matchAll(/https?:\/\/(?:www\.)?linkedin\.com\/(company|in)\/([a-zA-Z0-9._-]{1,50})\/?/g));
  for (const m of liMatches) {
    result.linkedin = `linkedin.com/${m[1]}/${m[2]}`;
    break;
  }

  return result;
}

async function fetchPage(url: string): Promise<string | null> {
  await acquireFetchSlot();
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36" },
      redirect: "follow",
    });
    clearTimeout(timeout);
    if (!res.ok) return null;
    const contentType = res.headers.get("content-type") || "";
    if (!contentType.includes("text/html") && !contentType.includes("text/plain") && !contentType.includes("application/xhtml")) return null;
    return await res.text();
  } catch {
    return null;
  } finally {
    releaseFetchSlot();
  }
}

async function tryExtractFromWebsite(website: string): Promise<WebsiteExtract> {
  const result: WebsiteExtract = { email: null, dmName: null, instagram: null, facebook: null, linkedin: null };
  if (!website) return result;

  try {
    const baseUrl = website.replace(/\/$/, "");
    const html = await fetchPage(baseUrl);
    if (!html) return result;

    result.email = extractEmails(html);
    result.dmName = extractDmName(html);
    const socials = extractSocials(html);
    result.instagram = socials.instagram;
    result.facebook = socials.facebook;
    result.linkedin = socials.linkedin;

    const needsEmailOrDm = !result.email || !result.dmName;
    if (needsEmailOrDm) {
      const contactPaths = ["/contact", "/contact-us", "/about", "/about-us", "/team", "/our-team", "/staff", "/leadership", "/our-story", "/meet-the-team"];
      const linkMatches = Array.from(html.matchAll(/href=["']([^"']*(?:contact|about|team|staff|leadership|owner|meet|our-story|management)[^"']*)["']/gi));
      const foundPaths = new Set<string>();
      for (const m of linkMatches) {
        try {
          const href = m[1];
          if (href.startsWith("http") && !href.includes(new URL(baseUrl).hostname)) continue;
          const fullUrl = href.startsWith("http") ? href : new URL(href, baseUrl).toString();
          foundPaths.add(fullUrl);
        } catch {}
      }
      for (const p of contactPaths) {
        foundPaths.add(`${baseUrl}${p}`);
      }

      const pagesToCheck = Array.from(foundPaths).slice(0, 2).filter(u => u !== baseUrl);
      const pageResults = await Promise.allSettled(pagesToCheck.map(url => fetchPage(url)));
      for (const pr of pageResults) {
        if (pr.status !== "fulfilled" || !pr.value) continue;
        const pageHtml = pr.value;
        if (!result.email) result.email = extractEmails(pageHtml);
        if (!result.dmName) result.dmName = extractDmName(pageHtml);
        const pageSocials = extractSocials(pageHtml);
        if (!result.instagram) result.instagram = pageSocials.instagram;
        if (!result.facebook) result.facebook = pageSocials.facebook;
        if (!result.linkedin) result.linkedin = pageSocials.linkedin;
      }
    }

    return result;
  } catch {
    return result;
  }
}

interface AIValidationResult {
  businessName: string;
  matches: boolean;
  phoneValid: boolean;
  confidence: "high" | "medium" | "low";
}

async function aiValidateLeads(
  leads: { businessName: string; phone: string | null; businessType: string; googleTypes?: string[]; rating?: number | null; totalRatings?: number | null; businessStatus?: string | null; city?: string | null; state?: string | null }[],
  businessType: string
): Promise<AIValidationResult[]> {
  const batchData = leads.map((l, i) => ({
    index: i,
    name: l.businessName,
    phone: l.phone || "N/A",
    googleCategories: l.googleTypes && l.googleTypes.length > 0 ? l.googleTypes.join(", ") : "unknown",
    rating: l.rating ?? "N/A",
    reviewCount: l.totalRatings ?? "N/A",
    status: l.businessStatus || "OPERATIONAL",
    location: l.city && l.state ? `${l.city}, ${l.state}` : "unknown",
  }));

  const prompt = `You are a business data validation expert. Given a target business type and a list of businesses with their Google Maps metadata, determine for each:
1. Does the business match the target type "${businessType}"? Consider:
   - The business NAME (e.g., "Planet Fitness" matches "gym", "Planet Pizza" does not)
   - Google's own CATEGORIES (googleCategories field) — these are Google's classification of the business. If Google categorizes it as matching the target type, that's strong evidence.
   - If name is ambiguous but Google categories confirm the match, mark as matching.
2. Is the phone number format valid? (valid US formats: 10+ digits)
3. Is the business likely active? Consider: status should be OPERATIONAL, having some reviews suggests activity, very low ratings (<2.0) with few reviews may indicate issues.
4. Confidence: "high" if name AND categories clearly match, "medium" if either name or categories suggest a match, "low" if neither matches the business type.

Return a JSON object with key "results" containing an array of objects with these fields:
- index (number)
- matches (boolean)
- phoneValid (boolean)
- confidence ("high" | "medium" | "low")

Businesses to validate:
${JSON.stringify(batchData, null, 2)}`;

  try {
    const response = await queryAIML(
      AIML_MODELS.DEEPSEEK,
      [
        { role: "system", content: "You validate business data. Return only valid JSON." },
        { role: "user", content: prompt },
      ],
      { maxTokens: 2048, temperature: 0.1, responseFormat: { type: "json_object" }, timeout: 30000 }
    );

    const parsed = JSON.parse(response);
    const results: AIValidationResult[] = (parsed.results || []).map((r: any, i: number) => ({
      businessName: leads[r.index ?? i]?.businessName || "",
      matches: r.matches ?? true,
      phoneValid: r.phoneValid ?? true,
      confidence: r.confidence || "medium",
    }));
    return results;
  } catch (err: any) {
    console.error("[SCRAPE API] AI validation batch failed:", err.message);
    return leads.map(l => ({
      businessName: l.businessName,
      matches: true,
      phoneValid: true,
      confidence: "medium" as const,
    }));
  }
}

function stripHtmlToRelevantContent(html: string, maxLength: number = 2000): string {
  let text = html
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, "")
    .replace(/<nav[^>]*>[\s\S]*?<\/nav>/gi, "")
    .replace(/<footer[^>]*>[\s\S]*?<\/footer>/gi, "")
    .replace(/<header[^>]*>[\s\S]*?<\/header>/gi, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&[a-z]+;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (text.length > maxLength) {
    text = text.substring(0, maxLength);
  }
  return text;
}

interface AIEnrichmentResult {
  email: string | null;
  dmName: string | null;
  instagram: string | null;
  facebook: string | null;
  linkedin: string | null;
}

async function aiEnrichContact(website: string, businessName: string, reviewContext?: string): Promise<AIEnrichmentResult> {
  const result: AIEnrichmentResult = { email: null, dmName: null, instagram: null, facebook: null, linkedin: null };
  if (!website || !isAIMLConfigured()) return result;

  try {
    const baseUrl = website.replace(/\/$/, "");
    const html = await fetchPage(baseUrl);
    if (!html) return result;

    let combinedContent = stripHtmlToRelevantContent(html, 1500);

    const contactPaths = ["/contact", "/contact-us", "/about", "/about-us", "/team", "/our-team", "/staff", "/leadership", "/our-story", "/meet-the-team"];
    const linkMatches = Array.from(html.matchAll(/href=["']([^"']*(?:contact|about|team|staff|leadership|owner|meet|our-story|management)[^"']*)["']/gi));
    const foundPaths = new Set<string>();
    for (const m of linkMatches) {
      try {
        const href = m[1];
        if (href.startsWith("http") && !href.includes(new URL(baseUrl).hostname)) continue;
        const fullUrl = href.startsWith("http") ? href : new URL(href, baseUrl).toString();
        foundPaths.add(fullUrl);
      } catch {}
    }
    for (const p of contactPaths) {
      foundPaths.add(`${baseUrl}${p}`);
    }

    const pagesToCheck = Array.from(foundPaths).slice(0, 4).filter(u => u !== baseUrl);
    const pageResults = await Promise.allSettled(pagesToCheck.map(url => fetchPage(url)));
    for (const pr of pageResults) {
      if (pr.status !== "fulfilled" || !pr.value) continue;
      if (combinedContent.length >= 4000) break;
      const pageContent = stripHtmlToRelevantContent(pr.value, 800);
      if (pageContent.length >= 50) {
        combinedContent += `\n\n--- Page ---\n${pageContent}`;
      }
    }

    if (reviewContext) {
      combinedContent += `\n\n--- Google Review Owner Responses ---\n${reviewContext}`;
    }

    if (combinedContent.length > 5000) {
      combinedContent = combinedContent.substring(0, 5000);
    }

    if (combinedContent.length < 50) return result;

    const response = await queryAIML(
      AIML_MODELS.GPT4O_MINI,
      [
        {
          role: "system",
          content: `You are a data extraction specialist. Given raw text content from multiple pages of a business website (homepage, contact, about, team, staff, leadership pages) and optionally Google review owner responses, extract contact information. Pay special attention to finding the decision maker (DM) name.

Return ONLY valid JSON with these fields:
- "email": the best business contact email (not generic noreply/support tickets), or null
- "dmName": the FIRST NAME ONLY of the owner, founder, CEO, president, general manager, managing partner, facility manager, director, or principal decision maker, or null. Check about/team/staff/leadership pages carefully. Also look for signatures in owner review responses (e.g. "Thanks! - John").
- "instagram": Instagram handle (with @), or null
- "facebook": Facebook page URL path (e.g. "facebook.com/pagename"), or null
- "linkedin": LinkedIn URL path (e.g. "linkedin.com/company/name" or "linkedin.com/in/name"), or null

Only include values you are confident about from the text. Do not guess or fabricate.`
        },
        {
          role: "user",
          content: `Business: "${businessName}"\nWebsite: ${baseUrl}\n\nPage content:\n${combinedContent}`
        }
      ],
      { maxTokens: 256, temperature: 0.1, responseFormat: { type: "json_object" }, timeout: 20000 }
    );

    const parsed = JSON.parse(response);
    if (parsed.email && typeof parsed.email === "string" && parsed.email.includes("@")) {
      const lower = parsed.email.toLowerCase();
      if (!JUNK_EMAIL_PATTERNS.some(p => lower.includes(p)) && !JUNK_EMAIL_EXTENSIONS.some(ext => lower.endsWith(ext))) {
        result.email = parsed.email;
      }
    }
    if (parsed.dmName && typeof parsed.dmName === "string") {
      const firstName = firstNameOnly(parsed.dmName);
      if (firstName) result.dmName = firstName;
    }
    if (parsed.instagram && typeof parsed.instagram === "string" && parsed.instagram.startsWith("@")) {
      result.instagram = parsed.instagram;
    }
    if (parsed.facebook && typeof parsed.facebook === "string" && parsed.facebook.includes("facebook.com/")) {
      result.facebook = parsed.facebook;
    }
    if (parsed.linkedin && typeof parsed.linkedin === "string" && parsed.linkedin.includes("linkedin.com/")) {
      result.linkedin = parsed.linkedin;
    }
  } catch (err) {
    console.log(`[SCRAPE API] AI enrichment failed for ${businessName}:`, err instanceof Error ? err.message : err);
  }

  return result;
}

export interface ScrapeProgress {
  phase: string;
  current: number;
  total: number;
  message: string;
}

export async function runScrape(
  sessionId: number,
  state: string,
  zipCode: string,
  businessType: string,
  userId: number,
  onProgress?: (progress: ScrapeProgress) => void,
  preExpandedKeywords?: string[]
): Promise<void> {
  const memStart = getMemoryUsageMB();
  console.log(`[SCRAPE API] Starting zip ${zipCode} — Memory: heap=${memStart.heapUsed}MB, rss=${memStart.rss}MB, fetches=${getActiveFetchCount()}`);
  try {
    if (!GOOGLE_MAPS_API_KEY) {
      throw new Error("Google Maps API key is not configured. Please set the GOOGLE_MAPS_API_KEY secret.");
    }

    let keywords: string[];
    if (preExpandedKeywords && preExpandedKeywords.length > 0) {
      keywords = preExpandedKeywords;
    } else {
      const feedback = await storage.getKeywordFeedback(businessType);
      onProgress?.({ phase: "keywords", current: 0, total: 1, message: "AI is expanding search keywords..." });
      keywords = await expandKeywords(businessType, feedback);
    }

    await storage.updateScrapeSession(sessionId, { expandedKeywords: keywords });

    onProgress?.({ phase: "geocode", current: 0, total: 1, message: `Geocoding zip code ${zipCode}...` });
    const location = await geocodeZipCode(zipCode, state);
    if (!location) {
      onProgress?.({ phase: "error", current: 0, total: 0, message: `Could not geocode zip code ${zipCode} in ${state}. Please ensure the Geocoding API and Places API are enabled in your Google Cloud Console.` });
      await storage.updateScrapeSession(sessionId, { status: "failed", totalResults: 0 });
      return;
    }

    const seenPlaceIds = new Set<string>();
    const allLeads: Array<{
      sessionId: number; businessName: string; address: string | null; city: string | null;
      state: string | null; zipCode: string | null; phone: string | null; email: string | null;
      website: string | null; dmName: string | null; instagram: string | null;
      facebook: string | null; linkedin: string | null; source: string | null; placeId: string | null;
      rating: number | null; totalRatings: number | null; businessStatus: string | null;
      googleTypes: string | null; qualityScore: number | null;
      _googleTypesArr?: string[]; _latitude?: number; _longitude?: number;
      _reviews?: NewPlaceReview[]; _legacyReviews?: LegacyReview[];
    }> = [];

    const SEARCH_RADIUS = 24140;
    let useNewAPI: boolean | null = null;

    const KEYWORD_CONCURRENCY = 3;

    async function searchKeyword(keyword: string, idx: number): Promise<void> {
      if (useNewAPI === null || useNewAPI === true) {
        const newResult = await searchPlacesNewAPI(keyword, zipCode, state, location, SEARCH_RADIUS);
        if (newResult.apiWorked) {
          useNewAPI = true;
          for (const place of newResult.results) {
            const pid = place.id;
            if (!pid || seenPlaceIds.has(pid)) continue;
            seenPlaceIds.add(pid);

            const addressInfo = parseAddress(
              place.formattedAddress || "",
              place.addressComponents
            );

            const reviewDmName = extractDmNameFromGoogleReviews(place.reviews, undefined);

            const placeTypes = place.types || (place.primaryType ? [place.primaryType] : []);

            allLeads.push({
              sessionId,
              businessName: place.displayName?.text || "Unknown",
              address: addressInfo.address,
              city: addressInfo.city,
              state: addressInfo.state,
              zipCode: addressInfo.zipCode,
              phone: place.nationalPhoneNumber || place.internationalPhoneNumber || null,
              email: null,
              website: place.websiteUri || null,
              dmName: firstNameOnly(reviewDmName),
              instagram: null,
              facebook: null,
              linkedin: null,
              source: "google_places",
              placeId: pid,
              rating: place.rating || null,
              totalRatings: place.userRatingCount || null,
              businessStatus: place.businessStatus || null,
              googleTypes: placeTypes.length > 0 ? placeTypes.join(",") : null,
              qualityScore: null,
              _googleTypesArr: placeTypes,
              _latitude: place.location?.latitude,
              _longitude: place.location?.longitude,
              _reviews: place.reviews,
            });
          }
          console.log(`[SCRAPE API] Keyword "${keyword}": ${newResult.results.length} from new API, ${allLeads.length} total unique`);
          return;
        } else {
          useNewAPI = false;
          console.log(`[SCRAPE API] New Places API not available, trying legacy...`);
        }
      }

      if (useNewAPI === false) {
        const legacyResult = await searchPlacesLegacyAPI(keyword, zipCode, state, location, SEARCH_RADIUS);
        if (!legacyResult.apiWorked && idx === 0) {
          throw new Error(
            "Google Places API is not enabled for your API key. Please go to Google Cloud Console and enable the 'Places API (New)' and 'Geocoding API' for your project."
          );
        }

        for (const place of legacyResult.results) {
          if (!place.place_id || seenPlaceIds.has(place.place_id)) continue;
          seenPlaceIds.add(place.place_id);

          const details = await getPlaceDetailsLegacy(place.place_id);
          const addressInfo = parseAddress(
            details?.formatted_address || place.formatted_address || "",
            details?.address_components
          );

          const reviewDmName = extractDmNameFromGoogleReviews(undefined, details?.reviews);

          const legacyLat = place.geometry?.location?.lat || details?.geometry?.location?.lat;
          const legacyLng = place.geometry?.location?.lng || details?.geometry?.location?.lng;

          allLeads.push({
            sessionId,
            businessName: details?.name || place.name,
            address: addressInfo.address,
            city: addressInfo.city,
            state: addressInfo.state,
            zipCode: addressInfo.zipCode,
            phone: details?.formatted_phone_number || details?.international_phone_number || null,
            email: null,
            website: details?.website || null,
            dmName: firstNameOnly(reviewDmName),
            instagram: null,
            facebook: null,
            linkedin: null,
            source: "google_places",
            placeId: place.place_id,
            rating: details?.rating || place.rating || null,
            totalRatings: details?.user_ratings_total || place.user_ratings_total || null,
            businessStatus: details?.business_status || place.business_status || null,
            googleTypes: null,
            qualityScore: null,
            _latitude: legacyLat,
            _longitude: legacyLng,
            _legacyReviews: details?.reviews,
          });
        }
        console.log(`[SCRAPE API] Keyword "${keyword}": ${legacyResult.results.length} from legacy API, ${allLeads.length} total unique`);
      }
    }

    // First keyword runs alone to detect API type
    onProgress?.({ phase: "searching", current: 1, total: keywords.length, message: `Searching for "${keywords[0]}"...` });
    await searchKeyword(keywords[0], 0);

    for (let i = 1; i < keywords.length; i += KEYWORD_CONCURRENCY) {
      const batch = keywords.slice(i, i + KEYWORD_CONCURRENCY);
      onProgress?.({ phase: "searching", current: Math.min(i + KEYWORD_CONCURRENCY, keywords.length), total: keywords.length, message: `Searching ${batch.length} keywords in parallel... (${seenPlaceIds.size} unique found)` });
      await Promise.allSettled(batch.map((kw, bi) => searchKeyword(kw, i + bi)));
      await new Promise(r => setImmediate(r));
    }

    let filteredLeads = allLeads.filter(lead => {
      if (lead.businessStatus === "CLOSED_PERMANENTLY") return false;
      return true;
    });
    const closedCount = allLeads.length - filteredLeads.length;
    if (closedCount > 0) {
      console.log(`[SCRAPE API] Filtered out ${closedCount} permanently closed businesses`);
    }

    const geoFilteredLeads = filteredLeads.filter(lead => {
      if (lead._latitude != null && lead._longitude != null) {
        const dist = haversineDistance(location.lat, location.lng, lead._latitude, lead._longitude);
        if (dist > 15) return false;
      }
      if (!lead.zipCode) return false;
      return lead.zipCode.trim().startsWith(zipCode.trim());
    });
    const geoRemovedCount = filteredLeads.length - geoFilteredLeads.length;
    if (geoRemovedCount > 0) {
      console.log(`[SCRAPE API] Geo-filtered out ${geoRemovedCount} leads outside zip area (${filteredLeads.length} -> ${geoFilteredLeads.length})`);
    }
    filteredLeads = geoFilteredLeads;

    const { passed: typeFilteredLeads, filtered: typeRejected } = preFilterByGoogleTypes(filteredLeads, businessType);
    if (typeRejected.length > 0) {
      console.log(`[SCRAPE API] Google type pre-filter removed ${typeRejected.length} irrelevant leads (${filteredLeads.length} -> ${typeFilteredLeads.length})`);
      for (const r of typeRejected.slice(0, 5)) {
        console.log(`  - "${r.businessName}" types: [${r._googleTypesArr?.join(", ") || "none"}]`);
      }
    }
    filteredLeads = typeFilteredLeads;

    let finalLeads = filteredLeads;
    const validationConfidences: Map<number, string> = new Map();

    if (isAIMLConfigured() && filteredLeads.length > 0) {
      onProgress?.({ phase: "ai_validation", current: 0, total: filteredLeads.length, message: `AI validating ${filteredLeads.length} leads...` });

      const AI_BATCH_SIZE = 25;
      const validationResults: AIValidationResult[] = [];

      const aiBatches: { start: number; input: Parameters<typeof aiValidateLeads>[0] }[] = [];
      for (let i = 0; i < filteredLeads.length; i += AI_BATCH_SIZE) {
        const batch = filteredLeads.slice(i, i + AI_BATCH_SIZE);
        aiBatches.push({
          start: i,
          input: batch.map(l => ({
            businessName: l.businessName,
            phone: l.phone,
            businessType,
            googleTypes: l._googleTypesArr || [],
            rating: l.rating,
            totalRatings: l.totalRatings,
            businessStatus: l.businessStatus,
            city: l.city,
            state: l.state,
          })),
        });
      }

      const batchResults = await Promise.allSettled(
        aiBatches.map(b => aiValidateLeads(b.input, businessType))
      );
      for (let bi = 0; bi < aiBatches.length; bi++) {
        const br = batchResults[bi];
        if (br.status === "fulfilled") {
          validationResults.push(...br.value);
        } else {
          const batchSize = aiBatches[bi].input.length;
          for (let fi = 0; fi < batchSize; fi++) {
            validationResults.push({
              businessName: aiBatches[bi].input[fi].businessName,
              matches: true,
              phoneValid: true,
              confidence: "medium",
            });
          }
        }
      }
      await new Promise(r => setImmediate(r));
      onProgress?.({ phase: "ai_validation", current: filteredLeads.length, total: filteredLeads.length, message: `AI validation complete (${filteredLeads.length} leads)` });

      const beforeCount = filteredLeads.length;
      finalLeads = filteredLeads.filter((_, idx) => {
        const validation = validationResults[idx];
        if (!validation) return true;
        validationConfidences.set(idx, validation.confidence);
        if (validation.confidence === "low" && !validation.matches) return false;
        return true;
      });
      const aiRemovedCount = beforeCount - finalLeads.length;
      if (aiRemovedCount > 0) {
        console.log(`[SCRAPE API] AI validation filtered out ${aiRemovedCount} irrelevant leads (${beforeCount} -> ${finalLeads.length})`);
      }
    }

    if (finalLeads.length > 0) {
      onProgress?.({ phase: "enriching", current: 0, total: finalLeads.length, message: "Extracting contact info from websites, Google reviews & LinkedIn..." });

      const enrichBatchSize = 10;
      let enrichedCount = 0;
      for (let i = 0; i < finalLeads.length; i += enrichBatchSize) {
        const batch = finalLeads.slice(i, i + enrichBatchSize);
        await Promise.allSettled(batch.map(async (lead) => {
          let cachedPages: Map<string, string> | null = null;

          if (lead.website) {
            const baseUrl = lead.website.replace(/\/$/, "");
            cachedPages = new Map();

            const homepage = await fetchPage(baseUrl);
            if (homepage) {
              cachedPages.set(baseUrl, homepage);

              lead.email = extractEmails(homepage);
              lead.dmName = firstNameOnly(extractDmName(homepage));
              const socials = extractSocials(homepage);
              lead.instagram = socials.instagram;
              lead.facebook = socials.facebook;
              lead.linkedin = socials.linkedin;

              const needsMore = !lead.email || !lead.dmName;
              if (needsMore) {
                const contactPaths = ["/contact", "/contact-us", "/about", "/about-us", "/team"];
                const linkMatches = Array.from(homepage.matchAll(/href=["']([^"']*(?:contact|about|team|staff|leadership|owner|meet|our-story|management)[^"']*)["']/gi));
                const foundPaths = new Set<string>();
                for (const m of linkMatches) {
                  try {
                    const href = m[1];
                    if (href.startsWith("http") && !href.includes(new URL(baseUrl).hostname)) continue;
                    const fullUrl = href.startsWith("http") ? href : new URL(href, baseUrl).toString();
                    foundPaths.add(fullUrl);
                  } catch {}
                }
                for (const p of contactPaths) {
                  foundPaths.add(`${baseUrl}${p}`);
                }

                const pagesToCheck = Array.from(foundPaths).slice(0, 2).filter(u => u !== baseUrl);
                const pageResults = await Promise.allSettled(pagesToCheck.map(url => fetchPage(url)));
                for (let pi = 0; pi < pageResults.length; pi++) {
                  const pr = pageResults[pi];
                  if (pr.status !== "fulfilled" || !pr.value) continue;
                  const pageHtml = pr.value;
                  cachedPages.set(pagesToCheck[pi], pageHtml);
                  if (!lead.email) lead.email = extractEmails(pageHtml);
                  if (!lead.dmName) lead.dmName = firstNameOnly(extractDmName(pageHtml));
                  const pageSocials = extractSocials(pageHtml);
                  if (!lead.instagram) lead.instagram = pageSocials.instagram;
                  if (!lead.facebook) lead.facebook = pageSocials.facebook;
                  if (!lead.linkedin) lead.linkedin = pageSocials.linkedin;
                }
              }
            }
          }

          if (!lead.dmName) {
            const reviewDm = extractDmNameFromGoogleReviews(lead._reviews, lead._legacyReviews);
            if (reviewDm) lead.dmName = firstNameOnly(reviewDm);
          }

          const needsAI = lead.website && (!lead.email || !lead.dmName) && isAIMLConfigured() && cachedPages && cachedPages.size > 0;
          if (needsAI) {
            try {
              let combinedContent = "";
              for (const [, html] of cachedPages!) {
                const stripped = stripHtmlToRelevantContent(html, 1500);
                if (stripped.length >= 50) {
                  if (combinedContent.length >= 4000) break;
                  combinedContent += (combinedContent ? "\n\n--- Page ---\n" : "") + stripped;
                }
              }

              let reviewCtx: string | undefined;
              const ownerResponses: string[] = [];
              for (const r of (lead._reviews || [])) {
                if (r.ownerResponse?.text) ownerResponses.push(r.ownerResponse.text);
              }
              for (const r of (lead._legacyReviews || [])) {
                if (r.text) {
                  const respMatch = r.text.match(/(?:response from the owner|owner's response)[:\s]*([\s\S]+)/i);
                  if (respMatch) ownerResponses.push(respMatch[1]);
                }
              }
              if (ownerResponses.length > 0) {
                reviewCtx = ownerResponses.slice(0, 5).join("\n---\n");
                combinedContent += `\n\n--- Google Review Owner Responses ---\n${reviewCtx}`;
              }

              if (combinedContent.length > 5000) combinedContent = combinedContent.substring(0, 5000);

              if (combinedContent.length >= 50) {
                const response = await queryAIML(
                  AIML_MODELS.GPT4O_MINI,
                  [
                    {
                      role: "system",
                      content: `You are a data extraction specialist. Given raw text content from multiple pages of a business website and optionally Google review owner responses, extract contact information.

Return ONLY valid JSON with these fields:
- "email": the best business contact email (not generic noreply/support tickets), or null
- "dmName": the FIRST NAME ONLY of the owner, founder, CEO, president, general manager, managing partner, facility manager, director, or principal decision maker, or null. Also look for signatures in owner review responses (e.g. "Thanks! - John").
- "instagram": Instagram handle (with @), or null
- "facebook": Facebook page URL path (e.g. "facebook.com/pagename"), or null
- "linkedin": LinkedIn URL path (e.g. "linkedin.com/company/name" or "linkedin.com/in/name"), or null

Only include values you are confident about from the text. Do not guess or fabricate.`
                    },
                    {
                      role: "user",
                      content: `Business: "${lead.businessName}"\nWebsite: ${lead.website}\n\nPage content:\n${combinedContent}`
                    }
                  ],
                  { maxTokens: 256, temperature: 0.1, responseFormat: { type: "json_object" }, timeout: 20000 }
                );
                const parsed = JSON.parse(response);
                if (!lead.email && parsed.email && typeof parsed.email === "string" && parsed.email.includes("@")) {
                  const lower = parsed.email.toLowerCase();
                  if (!JUNK_EMAIL_PATTERNS.some(p => lower.includes(p)) && !JUNK_EMAIL_EXTENSIONS.some(ext => lower.endsWith(ext))) {
                    lead.email = parsed.email;
                  }
                }
                if (!lead.dmName && parsed.dmName && typeof parsed.dmName === "string") {
                  const fn = firstNameOnly(parsed.dmName);
                  if (fn) lead.dmName = fn;
                }
                if (!lead.instagram && parsed.instagram && typeof parsed.instagram === "string" && parsed.instagram.startsWith("@")) {
                  lead.instagram = parsed.instagram;
                }
                if (!lead.facebook && parsed.facebook && typeof parsed.facebook === "string" && parsed.facebook.includes("facebook.com/")) {
                  lead.facebook = parsed.facebook;
                }
                if (!lead.linkedin && parsed.linkedin && typeof parsed.linkedin === "string" && parsed.linkedin.includes("linkedin.com/")) {
                  lead.linkedin = parsed.linkedin;
                }
                enrichedCount++;
              }
            } catch (err) {
              console.log(`[SCRAPE API] AI enrichment failed for ${lead.businessName}:`, err instanceof Error ? err.message : err);
            }
          }

          if (!lead.dmName && (lead._reviews?.length || lead._legacyReviews?.length)) {
            try {
              let context = `Business: "${lead.businessName}"`;
              if (lead.website) context += `\nWebsite: ${lead.website}`;
              if (lead.address) context += `\nAddress: ${lead.address}`;
              const reviewSnippets: string[] = [];
              if (lead._reviews) {
                for (const r of lead._reviews.slice(0, 5)) {
                  if (r.ownerResponse?.text) reviewSnippets.push(`Owner response: ${r.ownerResponse.text.substring(0, 200)}`);
                  if (r.authorAttribution?.displayName) reviewSnippets.push(`Reviewer: ${r.authorAttribution.displayName}`);
                }
              }
              if (lead._legacyReviews) {
                for (const r of lead._legacyReviews.slice(0, 5)) {
                  if (r.author_name) reviewSnippets.push(`Reviewer: ${r.author_name}`);
                  if (r.text) {
                    const respMatch = r.text.match(/(?:response from the owner|owner's response)[:\s]*([\s\S]{1,200})/i);
                    if (respMatch) reviewSnippets.push(`Owner response: ${respMatch[1]}`);
                  }
                }
              }
              if (reviewSnippets.length > 0) {
                context += `\n\nGoogle Review Data:\n${reviewSnippets.join("\n")}`;
                const dmAbort = new AbortController();
                const dmTimer = setTimeout(() => dmAbort.abort(), 15000);
                try {
                  const resp = await openai.chat.completions.create({
                    model: "gpt-4o-mini",
                    messages: [
                      {
                        role: "system",
                        content: `You find the first name of the decision maker (owner, founder, CEO, president, GM, director, manager) for a business. Analyze the provided info: business name, Google review owner responses (look for signatures like "Thanks! - John" or "- Mike, Owner"), reviewer names who claim ownership. Return ONLY a JSON object: {"dmName": "FirstName"} or {"dmName": null} if not found. Do not guess or fabricate.`
                      },
                      { role: "user", content: context }
                    ],
                    max_tokens: 50,
                    temperature: 0,
                    response_format: { type: "json_object" },
                  }, { signal: dmAbort.signal });
                  const parsed = JSON.parse(resp.choices[0]?.message?.content || "{}");
                  if (parsed.dmName && typeof parsed.dmName === "string") {
                    const fn = firstNameOnly(parsed.dmName);
                    if (fn) lead.dmName = fn;
                  }
                } finally {
                  clearTimeout(dmTimer);
                }
              }
            } catch {}
          }

          cachedPages?.clear();
          cachedPages = null;
          lead._reviews = undefined;
          lead._legacyReviews = undefined;
        }));
        onProgress?.({ phase: "enriching", current: Math.min(i + enrichBatchSize, finalLeads.length), total: finalLeads.length, message: `Extracting contact info from websites, Google reviews & LinkedIn... (${Math.min(i + enrichBatchSize, finalLeads.length)}/${finalLeads.length})` });
        await new Promise(r => setImmediate(r));
      }
      console.log(`[SCRAPE API] Enrichment complete: ${enrichedCount} leads AI-enriched`);

      onProgress?.({ phase: "scoring", current: 0, total: finalLeads.length, message: "Calculating lead quality scores..." });
      for (const lead of finalLeads) {
        let score = 5;

        if (lead.rating != null) {
          if (lead.rating >= 4.5) score += 1;
          else if (lead.rating >= 4.0) score += 0.5;
          else if (lead.rating < 3.0) score -= 1;
        }

        if (lead.totalRatings != null) {
          if (lead.totalRatings >= 50) score += 1;
          else if (lead.totalRatings >= 10) score += 0.5;
          else if (lead.totalRatings === 0) score -= 0.5;
        }

        if (lead.email) score += 1;
        if (lead.dmName) score += 0.5;
        if (lead.phone) score += 0.5;
        if (lead.website) score += 0.5;

        const idx = filteredLeads.indexOf(lead);
        const confidence = validationConfidences.get(idx);
        if (confidence === "high") score += 0.5;
        else if (confidence === "medium") score += 0;
        else if (confidence === "low") score -= 1;

        if (lead._latitude != null && lead._longitude != null) {
          const dist = haversineDistance(location.lat, location.lng, lead._latitude, lead._longitude);
          if (dist <= 3) score += 0.5;
          else if (dist > 10) score -= 0.5;
        }

        if (lead.businessStatus === "CLOSED_TEMPORARILY") score -= 1;

        lead.qualityScore = Math.max(1, Math.min(10, Math.round(score)));
      }

      finalLeads.sort((a, b) => (b.qualityScore || 0) - (a.qualityScore || 0));

      onProgress?.({ phase: "saving", current: 0, total: 1, message: "Saving results..." });
      const leadsToSave = finalLeads.map(({ _reviews, _legacyReviews, _googleTypesArr, _latitude, _longitude, ...lead }) => lead);
      await storage.createScrapedLeads(leadsToSave);
    }

    await storage.updateScrapeSession(sessionId, { status: "completed", totalResults: finalLeads.length });
    onProgress?.({ phase: "done", current: finalLeads.length, total: finalLeads.length, message: `Found ${finalLeads.length} businesses in ${zipCode}` });
    const memEnd = getMemoryUsageMB();
    console.log(`[SCRAPE API] Session ${sessionId} complete: ${finalLeads.length} businesses in zip ${zipCode} (${allLeads.length} total found) — Memory: heap=${memEnd.heapUsed}MB, rss=${memEnd.rss}MB`);
  } catch (err: any) {
    const memErr = getMemoryUsageMB();
    console.error(`[SCRAPE API] Scrape error (heap=${memErr.heapUsed}MB, rss=${memErr.rss}MB):`, err);
    await storage.updateScrapeSession(sessionId, { status: "failed" });
    throw err;
  }
}
