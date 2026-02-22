import {
  normalizeBusinessName,
  normalizePhone,
  normalizeTown,
  normalizeState,
  normalizeZip,
  normalizeWebsite,
} from "./rules-engine";
import {
  statesMatch,
  resolveStateAbbreviation,
  isTownInState,
  lookupTownStates,
  getStateFromAreaCode,
  getStateFromZipCode,
  STATE_ABBREVIATIONS,
} from "./us-geo-data";
import type { BusinessTypeKeyword } from "@shared/schema";

export type CleaningReason = {
  type: string;
  message: string;
  metadata?: Record<string, any>;
};

const FLEX_FIELD_EXCLUDES: Record<string, string[]> = {
  "zip_code": ["tracking"],
  "zip": ["tracking"],
  "zipcode": ["tracking"],
  "postal_code": ["tracking"],
  "name": ["curator", "dm_name"],
};

function flexField(data: Record<string, string>, ...keys: string[]): string {
  for (const k of keys) {
    const val = data[k];
    if (val && val.trim()) return val.trim();
    const upperK = k.toUpperCase();
    const lowerK = k.toLowerCase();
    if (data[upperK] && data[upperK].trim()) return data[upperK].trim();
    if (data[lowerK] && data[lowerK].trim()) return data[lowerK].trim();
  }
  for (const [key, val] of Object.entries(data)) {
    const lk = key.toLowerCase().replace(/[\s_-]+/g, "");
    const lkRaw = key.toLowerCase();
    for (const k of keys) {
      const excludes = FLEX_FIELD_EXCLUDES[k.toLowerCase()] || [];
      if (excludes.some(ex => lkRaw === ex || lkRaw.includes(ex))) continue;
      const target = k.toLowerCase().replace(/[\s_-]+/g, "");
      if (lk === target || lk.includes(target)) {
        if (val && val.trim()) return val.trim();
      }
    }
  }
  return "";
}

export function checkWrongState(
  data: Record<string, string>,
  targetState: string
): CleaningReason | null {
  const rowState = flexField(data, "state");
  const rowTown = flexField(data, "town", "city", "municipality");
  const rowPhone = flexField(data, "phone", "phone_number", "phonenumber", "telephone");
  const rowZip = flexField(data, "zip_code", "zip", "zipcode", "postal_code");
  const targetAbbr = resolveStateAbbreviation(targetState.trim());

  if (!rowState && !rowTown && !rowPhone) {
    if (rowZip && targetAbbr) {
      const zipStates = getStateFromZipCode(rowZip);
      if (zipStates.length > 0 && !zipStates.includes(targetAbbr)) {
        return {
          type: "wrong_state",
          message: `Zip code "${rowZip}" belongs to a different state (expected: ${targetState})`,
          metadata: { expected: targetState, actual: zipStates.join(", ") },
        };
      }
    }
    return null;
  }

  if (rowState && statesMatch(rowState, targetState)) {
    return null;
  }

  if (rowTown && targetAbbr) {
    if (isTownInState(rowTown, targetAbbr)) {
      return null;
    }
  }

  if (rowTown && !targetAbbr) {
    const townStates = lookupTownStates(rowTown);
    if (townStates.length > 0) {
      for (const ts of townStates) {
        const fullName = STATE_ABBREVIATIONS[ts];
        if (fullName && fullName.toLowerCase() === targetState.toLowerCase()) {
          return null;
        }
      }
    }
  }

  if (rowPhone && targetAbbr) {
    const phoneStates = getStateFromAreaCode(rowPhone);
    if (phoneStates.includes(targetAbbr)) {
      return null;
    }
  }

  if (rowTown && rowPhone && targetAbbr) {
    const townStates = lookupTownStates(rowTown);
    const phoneStates = getStateFromAreaCode(rowPhone);
    if (townStates.length === 0 && phoneStates.includes(targetAbbr)) {
      return null;
    }
    if (townStates.length > 0 && townStates.includes(targetAbbr)) {
      return null;
    }
  }

  if (rowZip && targetAbbr) {
    const zipStates = getStateFromZipCode(rowZip);
    if (zipStates.includes(targetAbbr)) {
      return null;
    }
  }

  if (!rowState && !rowTown) {
    if (rowPhone) {
      const phoneStates = getStateFromAreaCode(rowPhone);
      if (phoneStates.includes(targetAbbr || "")) {
        return null;
      }
      return {
        type: "wrong_state",
        message: `Phone area code suggests a different state (expected: ${targetState})`,
        metadata: { expected: targetState, actual: phoneStates.join(", ") },
      };
    }
    return null;
  }

  if (!rowState && rowTown) {
    const townStates = lookupTownStates(rowTown);
    if (townStates.length === 0) {
      if (rowPhone) {
        const phoneStates = getStateFromAreaCode(rowPhone);
        if (phoneStates.includes(targetAbbr || "")) {
          return null;
        }
        if (phoneStates.length > 0) {
          return {
            type: "wrong_state",
            message: `Phone area code suggests "${phoneStates.map(a => STATE_ABBREVIATIONS[a] || a).join(", ")}" not ${targetState} (town: ${rowTown})`,
            metadata: { expected: targetState, actual: phoneStates.join(", "), town: rowTown },
          };
        }
      }
      if (rowZip && targetAbbr) {
        const zipStates = getStateFromZipCode(rowZip);
        if (zipStates.includes(targetAbbr)) {
          return null;
        }
      }
      return null;
    }
    if (!townStates.includes(targetAbbr || "")) {
      return {
        type: "wrong_state",
        message: `Town "${rowTown}" is not in ${targetState}`,
        metadata: { expected: targetState, actual: "", town: rowTown, townBelongsTo: townStates.map(a => STATE_ABBREVIATIONS[a]).join(", ") },
      };
    }
    return null;
  }

  if (rowState) {
    return {
      type: "wrong_state",
      message: `Wrong state: "${rowState}" (expected: ${targetState})`,
      metadata: { expected: targetState, actual: rowState },
    };
  }

  return null;
}

export type CleanerDuplicateResult = {
  isDuplicate: boolean;
  reason?: CleaningReason;
  matchedRowId?: number;
};

export function checkCleanerDuplicate(
  data: Record<string, string>,
  rowIndex: number,
  earlierRows: { index: number; id?: number; data: Record<string, string> }[]
): CleanerDuplicateResult {
  const newPhone = normalizePhone(flexField(data, "phone", "phone_number", "phonenumber", "telephone"));
  const newZip = normalizeZip(flexField(data, "zip_code", "zip", "zipcode", "zip_code_tracking", "postal_code"));
  const newTown = normalizeTown(flexField(data, "town", "city", "municipality"));
  const newState = normalizeState(flexField(data, "state"));
  const newBizName = normalizeBusinessName(flexField(data, "business_name", "businessname", "company", "name"));
  const newWebsite = normalizeWebsite(flexField(data, "website", "url", "web"));

  for (const existing of earlierRows) {
    const exData = existing.data;
    const exPhone = normalizePhone(flexField(exData, "phone", "phone_number", "phonenumber", "telephone"));
    const exZip = normalizeZip(flexField(exData, "zip_code", "zip", "zipcode", "zip_code_tracking", "postal_code"));
    const exTown = normalizeTown(flexField(exData, "town", "city", "municipality"));
    const exState = normalizeState(flexField(exData, "state"));
    const exBizName = normalizeBusinessName(flexField(exData, "business_name", "businessname", "company", "name"));
    const exWebsite = normalizeWebsite(flexField(exData, "website", "url", "web"));

    if (newBizName && newBizName === exBizName) {
      const phoneDifferent = !newPhone || !exPhone || newPhone !== exPhone;
      const locationDifferent = (newZip !== exZip) && (newTown !== exTown || !newTown);
      if (phoneDifferent && locationDifferent) {
        continue;
      }
    }

    const matchedFields: string[] = [];

    if (newPhone && newPhone === exPhone) {
      const sameLocation = (newZip && newZip === exZip) || (newTown && newState && newTown === exTown && newState === exState);
      if (sameLocation) {
        matchedFields.push("phone", sameLocation === true && newZip === exZip ? "zip_code" : "town+state");
        return {
          isDuplicate: true,
          matchedRowId: existing.id ?? existing.index,
          reason: {
            type: "duplicate_possible",
            message: `Potential duplicate of row #${existing.index + 1}: matched by ${matchedFields.join(", ")}`,
            metadata: { matchedFields, matchedRowIndex: existing.index },
          },
        };
      }
    }

    if (newWebsite && newWebsite === exWebsite) {
      const sameLocation = (newZip && newZip === exZip) || (newTown && newState && newTown === exTown && newState === exState);
      if (sameLocation) {
        matchedFields.push("website", sameLocation === true && newZip === exZip ? "zip_code" : "town+state");
        return {
          isDuplicate: true,
          matchedRowId: existing.id ?? existing.index,
          reason: {
            type: "duplicate_possible",
            message: `Potential duplicate of row #${existing.index + 1}: matched by ${matchedFields.join(", ")}`,
            metadata: { matchedFields, matchedRowIndex: existing.index },
          },
        };
      }
    }

    if (
      newBizName && newBizName === exBizName &&
      newTown && newTown === exTown &&
      newState && newState === exState &&
      newZip && newZip === exZip
    ) {
      return {
        isDuplicate: true,
        matchedRowId: existing.id ?? existing.index,
        reason: {
          type: "duplicate_possible",
          message: `Potential duplicate of row #${existing.index + 1}: matched by business_name + town + state + zip`,
          metadata: { matchedFields: ["business_name", "town", "state", "zip_code"], matchedRowIndex: existing.index },
        },
      };
    }
  }

  return { isDuplicate: false };
}

const DEFAULT_BUSINESS_KEYWORDS: Record<string, string[]> = {
  GYM: [
    "gym", "fitness", "crossfit", "workout", "training center", "athletic club",
    "weight room", "barbell", "iron gym", "muscle", "boxing gym", "martial art",
    "karate", "jiu jitsu", "kickbox", "yoga studio", "pilates", "spin studio",
    "personal training", "strength training", "boot camp", "bootcamp",
  ],
  DAYCARE: [
    "daycare", "day care", "childcare", "child care", "preschool", "pre-school",
    "nursery", "kids", "kidz", "kiddie", "kiddies", "children", "child",
    "toddler", "montessori", "learning", "academy", "school",
    "after school", "afterschool", "head start", "headstart",
    "child development", "lil ", "lil'", "little", "tiny", "small world",
    "kinder", "kindergarten", "kindercare", "kinder care",
    "play school", "playschool", "playhouse", "infant", "pre-k", "prek",
    "precious", "angels", "sunshine", "rainbow", "stepping stone",
    "growing", "beginnings", "beginning", "discovery", "explorers",
    "wonder", "wonders", "creative", "young", "scholars",
    "goddard", "primrose", "childtime", "tutor time",
    "bright", "brilliant", "smart start", "abc ", "a.b.c",
    "nino", "bambino", "wee care", "wee ones", "tot", "tots",
    "cradle", "sprout", "seedling", "seed", "blossom", "bloom",
    "happy face", "happy kid", "happy child", "smiley", "smiles",
    "footsteps", "footprint", "handprint", "prints",
    "imagination", "curious", "adventur",
    "early childhood", "early education", "educare",
    "christian day", "christian school", "faith academy",
    "jewish day", "hebrew school",
    "day school", "prep school", "day center",
    "we care", "care 4", "4 all", "care for",
  ],
  "ADULT DAYCARE": [
    "adult daycare", "adult day care", "adult day", "adult medical day",
    "adult day health", "adult day program", "adult day service",
    "adult training", "adult social", "adult med ", "adult med day",
    "adult health", "adult care", "adult center", "adult centre",
    "adult community", "adult service", "adult medical",
    "senior day", "senior daycare", "senior day care", "senior care",
    "elder care", "eldercare", "elder day",
    "adult health day", "medical day care", "medical daycare",
    "day program", "day health",
    "assisted living", "senior living", "senior center", "senior centre",
    "aging", "aged care", "geriatric", "dementia", "alzheimer",
    "respite care", "respite",
    "companion care", "home care", "homecare",
    "active day", "prestige", "paradise",
    "communicare", "town square",
    "rising star", "stars adult", "elite caring",
    "love and care", "happiness", "sarahcare",
    "bright moment", "princeton adult", "caring",
    "sweet home", "happy days", "new life adult", "xanadu",
    "buckingham", "passaic county elks", "camden adult",
    "alia care", "aliacare", "alia",
    "2nd home", "second home",
    "ylc adult", "ylc",
    "adhc", "adh", "a.d.h.c",
    "habilitation", "day habilitation", "day hab",
    "wellbeing", "well-being", "well being", "wellness",
    "manor", "residence", "residential",
    "community service", "community center", "community centre",
    "generation station", "generation",
    "quest", "care one", "careone",
    "golden age", "golden path", "golden",
    "senior source", "lydecker",
    "nurse", "nursing", "rehab", "rehabilitation",
    "health center", "health centre", "health care", "healthcare",
    "therapeutic", "therapy",
    "dawn to dusk", "sunrise", "sunset",
    "aplus", "a plus", "a+",
    "st john", "saint john",
    "brookdale", "benchmark", "sunrise senior",
    "juniper", "arbor terrace",
    "delaney", "van dyk", "mill gardens",
    "hackensack gardens",
    "atria", "brightview", "brandywine",
    "kessler", "artis", "traditions",
    "spring hills", "springpoint",
    "country arch", "serenity",
  ],
  RESTAURANT: [
    "restaurant", "cafe", "diner", "bistro", "grill", "pizza", "sushi",
    "taco", "burger", "kitchen", "eatery", "food", "catering", "bakery",
    "steakhouse", "seafood", "buffet", "noodle", "ramen", "pho",
    "wing", "bbq", "barbecue", "smokehouse", "cantina", "trattoria",
    "brasserie", "chophouse", "creamery", "ice cream", "deli",
    "sandwich", "sub shop", "bagel", "donut", "coffee",
  ],
  SALON: [
    "salon", "barbershop", "barber", "hair", "beauty", "nail", "spa",
    "cosmetic", "styling", "braids", "lashes", "brows", "waxing",
    "esthetic", "aesthet", "makeup", "blow dry", "blowout",
    "cuts", "color", "tanning", "skin care", "skincare", "facial",
  ],
  DENTAL: [
    "dental", "dentist", "orthodont", "teeth", "oral", "braces",
    "endodont", "periodont", "prosthodont", "implant", "smile",
  ],
  MEDICAL: [
    "medical", "clinic", "doctor", "physician", "health", "hospital",
    "urgent care", "healthcare", "therapy", "therapist", "chiropractic",
    "chiropractor", "physical therapy", "rehab", "rehabilitation",
    "pharmacy", "pharma", "optometr", "ophthalmol", "dermatol",
    "pediatric", "obgyn", "cardiol", "neurolog", "oncolog",
    "radiol", "patholog", "podiatr", "psychiatr", "psycholog",
    "counseling", "mental health", "wellness center", "acupuncture",
    "naturopath", "holistic", "midwife", "midwifery",
  ],
  AUTO: [
    "auto", "car wash", "mechanic", "tire", "automotive", "collision",
    "body shop", "oil change", "transmission", "brake", "muffler",
    "smog", "detailing", "car detail", "alignment",
  ],
  CLEANING: [
    "cleaning", "janitorial", "maid", "housekeeping", "pressure wash",
    "carpet clean", "window clean", "power wash", "sanitation",
    "restoration", "mold removal",
  ],
  REAL_ESTATE: [
    "real estate", "realty", "property", "realtor", "brokerage",
    "mortgage", "title company", "apprais", "home inspection",
  ],
  LEGAL: [
    "law", "legal", "attorney", "lawyer", "paralegal", "notary",
    "litigation", "counsel", "solicitor", "firm",
  ],
  ACCOUNTING: [
    "accounting", "accountant", "cpa", "tax", "bookkeeping",
    "payroll", "financial advisor", "wealth management",
  ],
  LANDSCAPING: [
    "landscaping", "lawn", "garden", "tree service", "mowing",
    "irrigation", "hardscape", "turf", "yard",
  ],
  PLUMBING: ["plumbing", "plumber", "drain", "pipe", "sewer", "water heater"],
  ELECTRICAL: ["electric", "electrician", "wiring", "lighting", "generator"],
  HVAC: ["hvac", "heating", "cooling", "air conditioning", "furnace", "duct"],
  ROOFING: ["roofing", "roofer", "roof", "gutter", "siding"],
  CONSTRUCTION: [
    "construction", "contractor", "builder", "remodel", "renovation",
    "demolition", "excavat", "framing", "masonry", "concrete",
    "paving", "asphalt", "flooring", "drywall", "painting contractor",
  ],
  INSURANCE: ["insurance", "insure", "underwriter", "claims"],
  PET: [
    "pet", "veterinar", "vet clinic", "animal", "grooming", "kennel",
    "dog", "cat", "puppy", "kitten", "pet store", "pet shop",
    "boarding", "doggie", "paws", "pawz",
  ],
  PHOTOGRAPHY: [
    "photo", "photographer", "studio", "portrait", "videograph",
    "cinematograph", "headshot", "wedding photo",
  ],
  TUTORING: [
    "tutoring", "tutor", "test prep", "sat prep", "homework help",
    "math tutor", "reading tutor", "kumon", "mathnasium", "sylvan",
  ],
  MOVING: [
    "moving", "movers", "relocation", "hauling", "junk removal",
    "storage", "packing", "freight",
  ],
  PRINTING: [
    "printing", "print shop", "sign", "signage", "banner",
    "graphic design", "screen print", "embroidery", "promotional",
  ],
};

export function checkWrongBusinessType(
  data: Record<string, string>,
  targetBusinessType: string,
  keywordOverrides?: BusinessTypeKeyword[]
): CleaningReason | null {
  const bizName = flexField(data, "business_name", "businessname", "company", "name").toLowerCase();
  const website = flexField(data, "website", "url", "web").toLowerCase();
  const combined = `${bizName} ${website}`;

  if (!bizName) return null;

  let keywordMap: Record<string, string[]> = { ...DEFAULT_BUSINESS_KEYWORDS };
  if (keywordOverrides && keywordOverrides.length > 0) {
    for (const kw of keywordOverrides) {
      const overrideKey = kw.businessType.toUpperCase();
      const overrideKeywords = (kw.keywords as string[]).map(k => k.toLowerCase());
      keywordMap[overrideKey] = overrideKeywords;
    }
  }

  const targetKey = targetBusinessType.toUpperCase().trim();

  const RELATED_TYPES: Record<string, string[]> = {
    "DAYCARE": ["ADULT DAYCARE"],
    "ADULT DAYCARE": ["DAYCARE"],
  };

  let targetKeywords = keywordMap[targetKey] || [];
  const relatedTypes = RELATED_TYPES[targetKey] || [];
  const allRelatedKeys = new Set<string>([targetKey, ...relatedTypes]);

  for (const relType of relatedTypes) {
    const relKeywords = keywordMap[relType] || [];
    targetKeywords = [...targetKeywords, ...relKeywords];
  }

  if (targetKeywords.length === 0) {
    const targetNorm = targetKey.replace(/[\s_-]+/g, "");
    for (const [type, keywords] of Object.entries(keywordMap)) {
      const typeNorm = type.replace(/[\s_-]+/g, "");
      if (typeNorm === targetNorm || targetNorm.includes(typeNorm) || typeNorm.includes(targetNorm)) {
        targetKeywords = [...targetKeywords, ...keywords];
        allRelatedKeys.add(type.toUpperCase());
      }
    }
  }

  if (targetKeywords.length === 0) {
    const targetWords2 = targetKey.toLowerCase().split(/[\s_-]+/);
    for (const [type, keywords] of Object.entries(keywordMap)) {
      const typeWords = type.toLowerCase().split(/[\s_-]+/);
      if (targetWords2.some(tw => typeWords.includes(tw))) {
        targetKeywords = [...targetKeywords, ...keywords];
        allRelatedKeys.add(type.toUpperCase());
      }
    }
  }

  const isDaycareTarget = allRelatedKeys.has("DAYCARE") || allRelatedKeys.has("ADULT DAYCARE")
    || targetKey.includes("DAYCARE") || targetKey.includes("DAY CARE");
  if (isDaycareTarget) {
    if (combined.includes("adult")) return null;
    const careIndicators = ["care", "health", "senior", "elder", "nurse", "nursing",
      "rehab", "habilitation", "wellbeing", "well-being", "wellness", "manor",
      "assisted", "geriatric", "dementia", "alzheimer", "respite", "aging",
      "therapeutic", "therapy", "community service", "day program",
      "adhc", "adh"];
    if (careIndicators.some(ci => combined.includes(ci))) return null;
  }

  const matchesTarget = targetKeywords.some(kw => combined.includes(kw.toLowerCase()));
  if (matchesTarget) return null;

  if (combined.includes(targetBusinessType.toLowerCase().trim())) return null;

  const combinedNoSpaces = combined.replace(/[\s_-]+/g, "");
  const targetNoSpaces = targetBusinessType.toLowerCase().trim().replace(/[\s_-]+/g, "");
  if (combinedNoSpaces.includes(targetNoSpaces)) return null;

  const targetWords = targetBusinessType.toLowerCase().trim().split(/[\s_-]+/).filter(w => w.length > 2);
  if (targetWords.length > 0 && targetWords.every(tw => combined.includes(tw))) return null;

  let bestMatch: { type: string; score: number } | null = null;
  for (const [type, keywords] of Object.entries(keywordMap)) {
    if (allRelatedKeys.has(type.toUpperCase())) continue;
    const matchCount = keywords.filter(kw => combined.includes(kw.toLowerCase())).length;
    if (matchCount > 0 && (!bestMatch || matchCount > bestMatch.score)) {
      bestMatch = { type, score: matchCount };
    }
  }

  if (bestMatch && bestMatch.score >= 1) {
    return {
      type: "wrong_business_type",
      message: `Business "${flexField(data, "business_name", "businessname", "company", "name")}" appears to be ${bestMatch.type} (target: ${targetBusinessType})`,
      metadata: {
        predictedType: bestMatch.type,
        targetType: targetBusinessType,
        confidence: bestMatch.score >= 2 ? "high" : "medium",
      },
    };
  }

  if (!matchesTarget && targetKeywords.length > 0) {
    return {
      type: "needs_review_business_type",
      message: `Cannot confirm "${flexField(data, "business_name", "businessname", "company", "name")}" is a ${targetBusinessType} business`,
      metadata: {
        targetType: targetBusinessType,
        confidence: "low",
      },
    };
  }

  return null;
}
