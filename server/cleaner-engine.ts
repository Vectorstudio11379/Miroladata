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
  STATE_ABBREVIATIONS,
} from "./us-geo-data";
import type { BusinessTypeKeyword } from "@shared/schema";

export type CleaningReason = {
  type: string;
  message: string;
  metadata?: Record<string, any>;
};

export function checkWrongState(
  data: Record<string, string>,
  targetState: string
): CleaningReason | null {
  const rowState = (data.state || "").trim();
  const rowTown = (data.town || "").trim();
  const targetAbbr = resolveStateAbbreviation(targetState);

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

  if (!rowState && !rowTown) {
    return {
      type: "wrong_state",
      message: `Missing state and town (expected: ${targetState})`,
      metadata: { expected: targetState, actual: "" },
    };
  }

  if (!rowState && rowTown) {
    const townStates = lookupTownStates(rowTown);
    if (townStates.length === 0) {
      return {
        type: "wrong_state",
        message: `Missing state, unable to verify town "${rowTown}" (expected: ${targetState})`,
        metadata: { expected: targetState, actual: "", town: rowTown },
      };
    }
    return {
      type: "wrong_state",
      message: `Town "${rowTown}" is not in ${targetState}`,
      metadata: { expected: targetState, actual: "", town: rowTown, townBelongsTo: townStates.map(a => STATE_ABBREVIATIONS[a]).join(", ") },
    };
  }

  return {
    type: "wrong_state",
    message: `Wrong state: "${rowState}" (expected: ${targetState})`,
    metadata: { expected: targetState, actual: rowState },
  };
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
  const newPhone = normalizePhone(data.phone || "");
  const newZip = normalizeZip(data.zip_code || "");
  const newTown = normalizeTown(data.town || "");
  const newState = normalizeState(data.state || "");
  const newBizName = normalizeBusinessName(data.business_name || "");
  const newWebsite = normalizeWebsite(data.website || "");

  for (const existing of earlierRows) {
    const exData = existing.data;
    const exPhone = normalizePhone(exData.phone || "");
    const exZip = normalizeZip(exData.zip_code || "");
    const exTown = normalizeTown(exData.town || "");
    const exState = normalizeState(exData.state || "");
    const exBizName = normalizeBusinessName(exData.business_name || "");
    const exWebsite = normalizeWebsite(exData.website || "");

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
  GYM: ["gym", "fitness", "crossfit", "workout", "training center", "athletic", "weight", "barbell", "iron", "muscle"],
  DAYCARE: ["daycare", "day care", "childcare", "child care", "preschool", "pre-school", "nursery", "kids", "children", "toddler", "montessori", "early learning", "learning center", "learning centre", "academy", "after school", "afterschool", "head start", "headstart", "child development", "kiddie", "kidz", "lil ", "little ones", "tiny tots", "bright horizons", "kindercare", "kinder care", "child academy", "play school", "playschool", "infant", "pre-k", "prek"],
  RESTAURANT: ["restaurant", "cafe", "diner", "bistro", "grill", "pizza", "sushi", "taco", "burger", "kitchen", "eatery", "food"],
  SALON: ["salon", "barbershop", "barber", "hair", "beauty", "nail", "spa", "cosmetic", "styling"],
  DENTAL: ["dental", "dentist", "orthodont", "teeth", "oral"],
  MEDICAL: ["medical", "clinic", "doctor", "physician", "health", "hospital", "urgent care", "healthcare"],
  AUTO: ["auto", "car", "mechanic", "tire", "automotive", "collision", "body shop", "oil change"],
  CLEANING: ["cleaning", "janitorial", "maid", "housekeeping", "pressure wash", "carpet clean"],
  REAL_ESTATE: ["real estate", "realty", "property", "realtor", "brokerage", "mortgage"],
  LEGAL: ["law", "legal", "attorney", "lawyer", "paralegal", "notary"],
  ACCOUNTING: ["accounting", "accountant", "cpa", "tax", "bookkeeping"],
  LANDSCAPING: ["landscaping", "lawn", "garden", "tree service", "mowing"],
  PLUMBING: ["plumbing", "plumber", "drain", "pipe", "sewer"],
  ELECTRICAL: ["electric", "electrician", "wiring"],
  HVAC: ["hvac", "heating", "cooling", "air conditioning", "furnace"],
  ROOFING: ["roofing", "roofer", "roof"],
  CONSTRUCTION: ["construction", "contractor", "builder", "remodel"],
  INSURANCE: ["insurance", "insure"],
  PET: ["pet", "veterinar", "vet", "animal", "grooming", "kennel", "dog", "cat"],
  PHOTOGRAPHY: ["photo", "photographer", "studio", "portrait"],
};

export function checkWrongBusinessType(
  data: Record<string, string>,
  targetBusinessType: string,
  keywordOverrides?: BusinessTypeKeyword[]
): CleaningReason | null {
  const bizName = (data.business_name || "").toLowerCase();
  const website = (data.website || "").toLowerCase();
  const combined = `${bizName} ${website}`;

  if (!bizName) return null;

  let keywordMap: Record<string, string[]> = { ...DEFAULT_BUSINESS_KEYWORDS };
  if (keywordOverrides && keywordOverrides.length > 0) {
    for (const kw of keywordOverrides) {
      keywordMap[kw.businessType] = kw.keywords as string[];
    }
  }

  const targetKey = targetBusinessType.toUpperCase();
  const targetKeywords = keywordMap[targetKey] || [];

  const matchesTarget = targetKeywords.some(kw => combined.includes(kw));
  if (matchesTarget) return null;

  let bestMatch: { type: string; score: number } | null = null;
  for (const [type, keywords] of Object.entries(keywordMap)) {
    if (type === targetKey) continue;
    const matchCount = keywords.filter(kw => combined.includes(kw)).length;
    if (matchCount > 0 && (!bestMatch || matchCount > bestMatch.score)) {
      bestMatch = { type, score: matchCount };
    }
  }

  if (bestMatch && bestMatch.score >= 1) {
    return {
      type: "wrong_business_type",
      message: `Business "${data.business_name}" appears to be ${bestMatch.type} (target: ${targetBusinessType})`,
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
      message: `Cannot confirm "${data.business_name}" is a ${targetBusinessType} business`,
      metadata: {
        targetType: targetBusinessType,
        confidence: "low",
      },
    };
  }

  return null;
}
