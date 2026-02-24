import { openai } from "./replit_integrations/audio/client";
import { storage } from "./storage";
import type { InsertScrapedLead } from "@shared/schema";

const GOOGLE_MAPS_API_KEY = process.env.GOOGLE_MAPS_API_KEY || "";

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
  addressComponents?: { longText: string; shortText: string; types: string[] }[];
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
  console.log(`[Miroscrape] Geocoding (new API): ${query}`);

  const url = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(query)}&key=${GOOGLE_MAPS_API_KEY}`;
  const res = await fetch(url);
  const data = await res.json();

  if (data.status === "OK" && data.results?.length > 0) {
    const loc = data.results[0].geometry.location;
    console.log(`[Miroscrape] Geocoded to: ${loc.lat}, ${loc.lng}`);
    return loc;
  }

  if (data.status === "REQUEST_DENIED") {
    console.log(`[Miroscrape] Geocoding API denied, using fallback coordinate lookup`);
    return null;
  }

  console.log(`[Miroscrape] Geocode status: ${data.status}, error: ${data.error_message || "none"}`);
  return null;
}

const ZIP_COORDINATES: Record<string, { lat: number; lng: number }> = {};

async function geocodeViaTextSearch(zipCode: string, state: string): Promise<{ lat: number; lng: number } | null> {
  console.log(`[Miroscrape] Geocoding via text search for ${zipCode}, ${state}`);
  try {
    const res = await fetch("https://places.googleapis.com/v1/places:searchText", {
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
    });
    const data = await res.json();
    if (data.places?.[0]?.location) {
      const loc = data.places[0].location;
      return { lat: loc.latitude, lng: loc.longitude };
    }
  } catch (err) {
    console.error(`[Miroscrape] Text search geocode failed:`, err);
  }
  return null;
}

async function geocodeZipCode(zipCode: string, state: string): Promise<{ lat: number; lng: number } | null> {
  const loc = await geocodeZipCodeNew(zipCode, state);
  if (loc) return loc;

  const fromTextSearch = await geocodeViaTextSearch(zipCode, state);
  if (fromTextSearch) return fromTextSearch;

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
  console.log(`[Miroscrape] New API text search: "${textQuery}"`);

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
    "places.addressComponents",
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

    const res = await fetch("https://places.googleapis.com/v1/places:searchText", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": GOOGLE_MAPS_API_KEY,
        "X-Goog-FieldMask": fieldMask,
      },
      body: JSON.stringify(body),
    });

    const data = await res.json();

    if (data.error) {
      if (data.error.status === "PERMISSION_DENIED" || data.error.code === 403) {
        console.error(`[Miroscrape] New Places API not enabled: ${data.error.message}`);
        return { results: [], apiWorked: false };
      }
      console.error(`[Miroscrape] New API error: ${data.error.message}`);
      return { results: allResults, apiWorked: true };
    }

    if (data.places) {
      allResults.push(...data.places);
      console.log(`[Miroscrape] New API: ${data.places.length} results for "${keyword}"`);
    } else {
      console.log(`[Miroscrape] New API: 0 results for "${keyword}"`);
    }

    return { results: allResults, apiWorked: true };
  } catch (err) {
    console.error(`[Miroscrape] New API fetch error:`, err);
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
  console.log(`[Miroscrape] Legacy text search: "${query}"`);

  const allResults: LegacySearchResult[] = [];

  try {
    const url = `https://maps.googleapis.com/maps/api/place/textsearch/json?query=${encodeURIComponent(query)}&location=${location.lat},${location.lng}&radius=${radiusMeters}&key=${GOOGLE_MAPS_API_KEY}`;
    const res = await fetch(url);
    const data = await res.json();

    if (data.status === "REQUEST_DENIED") {
      console.error(`[Miroscrape] Legacy API denied: ${data.error_message || "not enabled"}`);
      return { results: [], apiWorked: false };
    }

    if (data.results) {
      allResults.push(...data.results);
      console.log(`[Miroscrape] Legacy page 1: ${data.results.length} results (status: ${data.status})`);
    }

    let nextPageToken = data.next_page_token;
    let page = 2;
    while (nextPageToken && page <= 3) {
      await new Promise(resolve => setTimeout(resolve, 2000));
      const pageRes = await fetch(`https://maps.googleapis.com/maps/api/place/textsearch/json?pagetoken=${nextPageToken}&key=${GOOGLE_MAPS_API_KEY}`);
      const pageData = await pageRes.json();
      if (pageData.results) {
        allResults.push(...pageData.results);
        console.log(`[Miroscrape] Legacy page ${page}: ${pageData.results.length} results`);
      }
      nextPageToken = pageData.next_page_token;
      page++;
    }

    return { results: allResults, apiWorked: true };
  } catch (err) {
    console.error(`[Miroscrape] Legacy fetch error:`, err);
    return { results: [], apiWorked: false };
  }
}

async function getPlaceDetailsNew(placeId: string): Promise<NewPlaceResult | null> {
  try {
    const fieldMask = "displayName,formattedAddress,nationalPhoneNumber,internationalPhoneNumber,websiteUri,rating,userRatingCount,businessStatus,addressComponents";
    const res = await fetch(`https://places.googleapis.com/v1/places/${placeId}`, {
      headers: {
        "X-Goog-Api-Key": GOOGLE_MAPS_API_KEY,
        "X-Goog-FieldMask": fieldMask,
      },
    });
    const data = await res.json();
    if (data.error) return null;
    return data;
  } catch {
    return null;
  }
}

async function getPlaceDetailsLegacy(placeId: string): Promise<PlaceResult | null> {
  try {
    const fields = "name,formatted_address,formatted_phone_number,international_phone_number,website,place_id,rating,user_ratings_total,business_status,address_components";
    const res = await fetch(
      `https://maps.googleapis.com/maps/api/place/details/json?place_id=${placeId}&fields=${fields}&key=${GOOGLE_MAPS_API_KEY}`
    );
    const data = await res.json();
    if (data.status !== "OK") {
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
  instagram: string | null;
  facebook: string | null;
  linkedin: string | null;
}

async function tryExtractFromWebsite(website: string): Promise<WebsiteExtract> {
  const result: WebsiteExtract = { email: null, instagram: null, facebook: null, linkedin: null };
  if (!website) return result;
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(website, {
      signal: controller.signal,
      headers: { "User-Agent": "Mozilla/5.0 (compatible; business-directory-bot)" },
    });
    clearTimeout(timeout);
    if (!res.ok) return result;
    const html = await res.text();

    const emailRegex = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
    const emails = html.match(emailRegex);
    if (emails) {
      const filtered = emails.filter(e =>
        !e.includes("example.com") &&
        !e.includes("sentry") &&
        !e.includes("wixpress") &&
        !e.includes("googleapis") &&
        !e.endsWith(".png") &&
        !e.endsWith(".jpg") &&
        !e.endsWith(".js") &&
        !e.endsWith(".css")
      );
      result.email = filtered[0] || null;
    }

    const igMatch = html.match(/https?:\/\/(?:www\.)?instagram\.com\/([a-zA-Z0-9_.]+)\/?/);
    if (igMatch) result.instagram = `@${igMatch[1]}`;

    const fbMatch = html.match(/https?:\/\/(?:www\.)?facebook\.com\/([a-zA-Z0-9._-]+)\/?/);
    if (fbMatch && fbMatch[1] !== "sharer" && fbMatch[1] !== "share" && fbMatch[1] !== "dialog") {
      result.facebook = `facebook.com/${fbMatch[1]}`;
    }

    const liMatch = html.match(/https?:\/\/(?:www\.)?linkedin\.com\/(?:company|in)\/([a-zA-Z0-9._-]+)\/?/);
    if (liMatch) result.linkedin = `linkedin.com/${liMatch[0].includes("/company/") ? "company/" : "in/"}${liMatch[1]}`;

    return result;
  } catch {
    return result;
  }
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
  onProgress?: (progress: ScrapeProgress) => void
): Promise<void> {
  try {
    if (!GOOGLE_MAPS_API_KEY) {
      throw new Error("Google Maps API key is not configured. Please set the GOOGLE_MAPS_API_KEY secret.");
    }

    const feedback = await storage.getKeywordFeedback(businessType);
    onProgress?.({ phase: "keywords", current: 0, total: 1, message: "AI is expanding search keywords..." });
    const keywords = await expandKeywords(businessType, feedback);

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
    }> = [];

    const SEARCH_RADIUS = 24140;
    let useNewAPI: boolean | null = null;

    for (let i = 0; i < keywords.length; i++) {
      const keyword = keywords[i];
      onProgress?.({ phase: "searching", current: i + 1, total: keywords.length, message: `Searching for "${keyword}"... (${seenPlaceIds.size} unique businesses found so far)` });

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
              dmName: null,
              instagram: null,
              facebook: null,
              linkedin: null,
              source: "google_places",
              placeId: pid,
              rating: place.rating || null,
              totalRatings: place.userRatingCount || null,
              businessStatus: place.businessStatus || null,
            });
          }
          console.log(`[Miroscrape] Keyword "${keyword}": ${newResult.results.length} from new API, ${allLeads.length} total unique`);
          continue;
        } else {
          useNewAPI = false;
          console.log(`[Miroscrape] New Places API not available, trying legacy...`);
        }
      }

      if (useNewAPI === false) {
        const legacyResult = await searchPlacesLegacyAPI(keyword, zipCode, state, location, SEARCH_RADIUS);
        if (!legacyResult.apiWorked && i === 0) {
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
            dmName: null,
            instagram: null,
            facebook: null,
            linkedin: null,
            source: "google_places",
            placeId: place.place_id,
            rating: details?.rating || place.rating || null,
            totalRatings: details?.user_ratings_total || place.user_ratings_total || null,
            businessStatus: details?.business_status || place.business_status || null,
          });
        }
        console.log(`[Miroscrape] Keyword "${keyword}": ${legacyResult.results.length} from legacy API, ${allLeads.length} total unique`);
      }
    }

    const filteredLeads = allLeads.filter(lead => {
      if (!lead.zipCode) return false;
      return lead.zipCode.trim().startsWith(zipCode.trim());
    });
    const removedCount = allLeads.length - filteredLeads.length;
    if (removedCount > 0) {
      console.log(`[Miroscrape] Filtered out ${removedCount} leads outside zip code ${zipCode} (${allLeads.length} → ${filteredLeads.length})`);
    }
    const finalLeads = filteredLeads;

    if (finalLeads.length > 0) {
      onProgress?.({ phase: "emails", current: 0, total: finalLeads.length, message: "Extracting contact info from websites..." });

      const emailBatchSize = 10;
      for (let i = 0; i < finalLeads.length; i += emailBatchSize) {
        const batch = finalLeads.slice(i, i + emailBatchSize);
        await Promise.allSettled(batch.map(async (lead) => {
          if (lead.website) {
            const extracted = await tryExtractFromWebsite(lead.website);
            if (extracted.email) lead.email = extracted.email;
            if (extracted.instagram) lead.instagram = extracted.instagram;
            if (extracted.facebook) lead.facebook = extracted.facebook;
            if (extracted.linkedin) lead.linkedin = extracted.linkedin;
          }
        }));
        onProgress?.({ phase: "emails", current: Math.min(i + emailBatchSize, finalLeads.length), total: finalLeads.length, message: `Extracting contact info... (${Math.min(i + emailBatchSize, finalLeads.length)}/${finalLeads.length})` });
      }

      onProgress?.({ phase: "saving", current: 0, total: 1, message: "Saving results..." });
      await storage.createScrapedLeads(finalLeads);
    }

    await storage.updateScrapeSession(sessionId, { status: "completed", totalResults: finalLeads.length });
    onProgress?.({ phase: "done", current: finalLeads.length, total: finalLeads.length, message: `Found ${finalLeads.length} businesses in ${zipCode}` });
    console.log(`[Miroscrape] Session ${sessionId} complete: ${finalLeads.length} businesses in zip ${zipCode} (${allLeads.length} total found)`);
  } catch (err: any) {
    console.error("[Miroscrape] Scrape error:", err);
    await storage.updateScrapeSession(sessionId, { status: "failed" });
    throw err;
  }
}
