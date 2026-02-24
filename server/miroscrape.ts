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

interface TextSearchResult {
  name: string;
  formatted_address?: string;
  place_id?: string;
  rating?: number;
  user_ratings_total?: number;
  business_status?: string;
  geometry?: { location: { lat: number; lng: number } };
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

async function geocodeZipCode(zipCode: string, state: string): Promise<{ lat: number; lng: number } | null> {
  try {
    const query = encodeURIComponent(`${zipCode}, ${state}, USA`);
    const res = await fetch(
      `https://maps.googleapis.com/maps/api/geocode/json?address=${query}&key=${GOOGLE_MAPS_API_KEY}`
    );
    const data = await res.json();
    if (data.results && data.results.length > 0) {
      return data.results[0].geometry.location;
    }
    return null;
  } catch {
    return null;
  }
}

async function textSearchPlaces(keyword: string, zipCode: string, state: string, location: { lat: number; lng: number }): Promise<TextSearchResult[]> {
  const results: TextSearchResult[] = [];
  const query = encodeURIComponent(`${keyword} in ${zipCode} ${state}`);
  let url = `https://maps.googleapis.com/maps/api/place/textsearch/json?query=${query}&location=${location.lat},${location.lng}&radius=16093&key=${GOOGLE_MAPS_API_KEY}`;

  try {
    const res = await fetch(url);
    const data = await res.json();
    if (data.results) {
      results.push(...data.results);
    }
    if (data.next_page_token) {
      await new Promise(resolve => setTimeout(resolve, 2000));
      const res2 = await fetch(`https://maps.googleapis.com/maps/api/place/textsearch/json?pagetoken=${data.next_page_token}&key=${GOOGLE_MAPS_API_KEY}`);
      const data2 = await res2.json();
      if (data2.results) results.push(...data2.results);
    }
  } catch (err) {
    console.error(`Text search failed for "${keyword}":`, err);
  }

  return results;
}

async function getPlaceDetails(placeId: string): Promise<PlaceResult | null> {
  try {
    const fields = "name,formatted_address,formatted_phone_number,international_phone_number,website,place_id,rating,user_ratings_total,business_status,address_components";
    const res = await fetch(
      `https://maps.googleapis.com/maps/api/place/details/json?place_id=${placeId}&fields=${fields}&key=${GOOGLE_MAPS_API_KEY}`
    );
    const data = await res.json();
    return data.result || null;
  } catch {
    return null;
  }
}

function parseAddress(formatted_address: string, addressComponents?: PlaceResult["address_components"]): { address: string; city: string; state: string; zipCode: string } {
  if (addressComponents) {
    const street = addressComponents.find(c => c.types.includes("street_number"));
    const route = addressComponents.find(c => c.types.includes("route"));
    const city = addressComponents.find(c => c.types.includes("locality")) || addressComponents.find(c => c.types.includes("sublocality"));
    const state = addressComponents.find(c => c.types.includes("administrative_area_level_1"));
    const zip = addressComponents.find(c => c.types.includes("postal_code"));

    return {
      address: [street?.long_name, route?.long_name].filter(Boolean).join(" ") || formatted_address.split(",")[0] || "",
      city: city?.long_name || "",
      state: state?.short_name || "",
      zipCode: zip?.long_name || "",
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

async function tryExtractEmail(website: string): Promise<string | null> {
  if (!website) return null;
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(website, {
      signal: controller.signal,
      headers: { "User-Agent": "Mozilla/5.0 (compatible; business-directory-bot)" },
    });
    clearTimeout(timeout);
    if (!res.ok) return null;
    const html = await res.text();
    const emailRegex = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
    const emails = html.match(emailRegex);
    if (!emails) return null;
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
    return filtered[0] || null;
  } catch {
    return null;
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
    const feedback = await storage.getKeywordFeedback(businessType);
    onProgress?.({ phase: "keywords", current: 0, total: 1, message: "AI is expanding search keywords..." });
    const keywords = await expandKeywords(businessType, feedback);

    await storage.updateScrapeSession(sessionId, { expandedKeywords: keywords });

    onProgress?.({ phase: "geocode", current: 0, total: 1, message: `Geocoding zip code ${zipCode}...` });
    const location = await geocodeZipCode(zipCode, state);
    if (!location) {
      await storage.updateScrapeSession(sessionId, { status: "failed", totalResults: 0 });
      return;
    }

    const seenPlaceIds = new Set<string>();
    const allLeads: Array<{
      sessionId: number; businessName: string; address: string | null; city: string | null;
      state: string | null; zipCode: string | null; phone: string | null; email: string | null;
      website: string | null; source: string | null; placeId: string | null;
      rating: number | null; totalRatings: number | null; businessStatus: string | null;
    }> = [];

    for (let i = 0; i < keywords.length; i++) {
      const keyword = keywords[i];
      onProgress?.({ phase: "searching", current: i + 1, total: keywords.length, message: `Searching for "${keyword}"...` });

      const places = await textSearchPlaces(keyword, zipCode, state, location);

      for (const place of places) {
        if (!place.place_id || seenPlaceIds.has(place.place_id)) continue;
        seenPlaceIds.add(place.place_id);

        const details = await getPlaceDetails(place.place_id);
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
          source: "google_places",
          placeId: place.place_id,
          rating: details?.rating || place.rating || null,
          totalRatings: details?.user_ratings_total || place.user_ratings_total || null,
          businessStatus: details?.business_status || place.business_status || null,
        });
      }
    }

    if (allLeads.length > 0) {
      onProgress?.({ phase: "emails", current: 0, total: allLeads.length, message: "Extracting emails from websites..." });

      const emailPromises = allLeads.map(async (lead, idx) => {
        if (lead.website) {
          const email = await tryExtractEmail(lead.website);
          if (email) lead.email = email;
        }
        if (idx % 5 === 0) {
          onProgress?.({ phase: "emails", current: idx + 1, total: allLeads.length, message: `Extracting emails... (${idx + 1}/${allLeads.length})` });
        }
      });

      const batchSize = 10;
      for (let i = 0; i < emailPromises.length; i += batchSize) {
        await Promise.allSettled(emailPromises.slice(i, i + batchSize));
      }

      onProgress?.({ phase: "saving", current: 0, total: 1, message: "Saving results..." });
      await storage.createScrapedLeads(allLeads);
    }

    await storage.updateScrapeSession(sessionId, { status: "completed", totalResults: allLeads.length });
    onProgress?.({ phase: "done", current: allLeads.length, total: allLeads.length, message: `Found ${allLeads.length} businesses` });
  } catch (err: any) {
    console.error("Scrape error:", err);
    await storage.updateScrapeSession(sessionId, { status: "failed" });
    throw err;
  }
}
