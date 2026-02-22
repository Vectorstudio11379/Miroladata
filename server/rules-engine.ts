import type { ScreeningRule, Row } from "@shared/schema";

export function normalizeBusinessName(val: string): string {
  return (val || "").trim().toLowerCase();
}

export function normalizePhone(val: string): string {
  return (val || "").replace(/\D/g, "");
}

export function normalizeTown(val: string): string {
  return (val || "").trim().toLowerCase();
}

export function normalizeState(val: string): string {
  return (val || "").trim().toLowerCase();
}

export function normalizeZip(val: string): string {
  return (val || "").trim();
}

export function normalizeWebsite(val: string): string {
  let w = (val || "").trim().toLowerCase();
  w = w.replace(/^https?:\/\//, "");
  w = w.replace(/^www\./, "");
  w = w.replace(/\/+$/, "");
  return w;
}

export function screenRow(
  data: Record<string, string>,
  rules: ScreeningRule[]
): { status: "clean" | "flagged"; flagReasons: string[] } {
  const flagReasons: string[] = [];

  for (const rule of rules) {
    if (!rule.isActive) continue;

    const fieldValue = (data[rule.fieldName] || "").trim();

    switch (rule.ruleType) {
      case "equals": {
        if (fieldValue.toLowerCase() !== (rule.ruleValue || "").toLowerCase()) {
          flagReasons.push(rule.message);
        }
        break;
      }
      case "in_list": {
        const allowed = ((rule.ruleValues as string[]) || []).map((v) => v.toLowerCase().trim());
        if (!allowed.includes(fieldValue.toLowerCase())) {
          flagReasons.push(rule.message);
        }
        break;
      }
      case "not_empty": {
        if (!fieldValue) {
          flagReasons.push(rule.message);
        }
        break;
      }
      case "regex_match": {
        try {
          const regex = new RegExp(rule.ruleValue || "");
          if (!regex.test(fieldValue)) {
            flagReasons.push(rule.message);
          }
        } catch {
          flagReasons.push(`Invalid regex in rule: ${rule.message}`);
        }
        break;
      }
      case "min_digits": {
        const digits = fieldValue.replace(/\D/g, "");
        const minDigits = parseInt(rule.ruleValue || "0", 10);
        if (digits.length < minDigits) {
          flagReasons.push(rule.message);
        }
        break;
      }
      case "contains": {
        if (!fieldValue.toLowerCase().includes((rule.ruleValue || "").toLowerCase())) {
          flagReasons.push(rule.message);
        }
        break;
      }
    }
  }

  return {
    status: flagReasons.length > 0 ? "flagged" : "clean",
    flagReasons,
  };
}

export type DuplicateResult = {
  isDuplicate: boolean;
  duplicateType?: "TRUE_DUPLICATE" | "POSSIBLE_DUPLICATE";
  matchedRowId?: number;
  message?: string;
};

export function checkDuplicates(
  data: Record<string, string>,
  existingRows: { id: number; data: Record<string, string> }[],
  duplicateMode: "STRICT" | "STANDARD"
): DuplicateResult {
  const newPhone = normalizePhone(data.phone || "");
  const newZip = normalizeZip(data.zip_code || "");
  const newTown = normalizeTown(data.town || "");
  const newState = normalizeState(data.state || "");
  const newBizName = normalizeBusinessName(data.business_name || "");
  const newWebsite = normalizeWebsite(data.website || "");

  for (const existing of existingRows) {
    const exData = existing.data;
    const exPhone = normalizePhone(exData.phone || "");
    const exZip = normalizeZip(exData.zip_code || "");
    const exTown = normalizeTown(exData.town || "");
    const exState = normalizeState(exData.state || "");
    const exBizName = normalizeBusinessName(exData.business_name || "");
    const exWebsite = normalizeWebsite(exData.website || "");

    if (newBizName && newBizName === exBizName) {
      const phoneDifferent = newPhone !== exPhone;
      const locationDifferent = newZip !== exZip || newTown !== exTown;
      if (phoneDifferent && locationDifferent) {
        continue;
      }
    }

    if (newPhone && newPhone === exPhone) {
      const sameLocation = (newZip && newZip === exZip) || (newTown && newState && newTown === exTown && newState === exState);
      if (sameLocation) {
        return {
          isDuplicate: true,
          duplicateType: "TRUE_DUPLICATE",
          matchedRowId: existing.id,
          message: `TRUE_DUPLICATE: matches row #${existing.id} by phone + location`,
        };
      }
    }

    if (
      newBizName && newBizName === exBizName &&
      newPhone && newPhone === exPhone &&
      newTown && newTown === exTown &&
      newState && newState === exState &&
      newZip && newZip === exZip
    ) {
      return {
        isDuplicate: true,
        duplicateType: "TRUE_DUPLICATE",
        matchedRowId: existing.id,
        message: `TRUE_DUPLICATE: exact match with row #${existing.id} (all fields)`,
      };
    }

    if (duplicateMode === "STANDARD" && newWebsite && newWebsite === exWebsite) {
      const sameLocation = (newZip && newZip === exZip) || (newTown && newState && newTown === exTown && newState === exState);
      if (sameLocation) {
        return {
          isDuplicate: true,
          duplicateType: "POSSIBLE_DUPLICATE",
          matchedRowId: existing.id,
          message: `POSSIBLE_DUPLICATE: website domain matches row #${existing.id} + same location`,
        };
      }
    }
  }

  return { isDuplicate: false };
}
