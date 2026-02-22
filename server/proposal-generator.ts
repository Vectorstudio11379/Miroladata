import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { Walkthrough, SowArea, SowTask, SalespersonProfile } from "@shared/schema";

// Constants
const PAGE_WIDTH = 612;
const PAGE_HEIGHT = 792;
const MARGIN_LEFT = 50;
const MARGIN_RIGHT = 50;
const MARGIN_TOP = 50;
const MARGIN_BOTTOM = 50;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN_LEFT - MARGIN_RIGHT;

// Company color: red accent
const COMPANY_COLOR = rgb(0.78, 0.12, 0.12);
const BLACK = rgb(0, 0, 0);
const GRAY = rgb(0.4, 0.4, 0.4);
const LIGHT_GRAY = rgb(0.9, 0.9, 0.9);

interface TextOptions {
  fontSize: number;
  font: any;
  maxWidth?: number;
}

/**
 * Calculate how many lines a text will take up given a max width
 */
function calculateTextHeight(
  text: string,
  fontSize: number,
  maxWidth: number,
  font: any
): number {
  const words = text.split(" ");
  let lines = 1;
  let currentLine = "";

  for (const word of words) {
    const testLine = currentLine ? `${currentLine} ${word}` : word;
    const lineWidth = font.widthOfTextAtSize(testLine, fontSize);

    if (lineWidth > maxWidth) {
      if (currentLine) {
        lines++;
        currentLine = word;
      } else {
        // Single word is too long, it will break anyway
        currentLine = word;
      }
    } else {
      currentLine = testLine;
    }
  }

  return lines * (fontSize * 1.2); // Line height multiplier
}

/**
 * Draw wrapped text and return the Y position after text
 */
function drawWrappedText(
  page: any,
  text: string,
  x: number,
  y: number,
  options: TextOptions
): number {
  const { fontSize, font, maxWidth = CONTENT_WIDTH } = options;
  const words = text.split(" ");
  let currentLine = "";
  let currentY = y;

  for (const word of words) {
    const testLine = currentLine ? `${currentLine} ${word}` : word;
    const lineWidth = font.widthOfTextAtSize(testLine, fontSize);

    if (lineWidth > maxWidth) {
      if (currentLine) {
        // Draw current line and move to next
        page.drawText(currentLine, {
          x,
          y: currentY,
          size: fontSize,
          font,
          color: BLACK,
        });
        currentY -= fontSize * 1.2;
        currentLine = word;
      } else {
        // Word is too long, draw it anyway
        page.drawText(word, {
          x,
          y: currentY,
          size: fontSize,
          font,
          color: BLACK,
        });
        currentY -= fontSize * 1.2;
        currentLine = "";
      }
    } else {
      currentLine = testLine;
    }
  }

  // Draw remaining text
  if (currentLine) {
    page.drawText(currentLine, {
      x,
      y: currentY,
      size: fontSize,
      font,
      color: BLACK,
    });
    currentY -= fontSize * 1.2;
  }

  return currentY;
}

/**
 * Draw a horizontal rule
 */
function drawHorizontalRule(page: any, y: number, color: any = GRAY): void {
  page.drawLine({
    start: { x: MARGIN_LEFT, y },
    end: { x: PAGE_WIDTH - MARGIN_RIGHT, y },
    thickness: 1,
    color,
  });
}

/**
 * Check if we need a new page and create one if necessary
 */
function checkAndCreateNewPage(
  doc: any,
  currentPage: any,
  currentY: number,
  minSpaceNeeded: number = 100
): { page: any; y: number } {
  if (currentY < MARGIN_BOTTOM + minSpaceNeeded) {
    const newPage = doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
    return { page: newPage, y: PAGE_HEIGHT - MARGIN_TOP };
  }
  return { page: currentPage, y: currentY };
}

/**
 * Format currency
 */
function formatCurrency(amount: number): string {
  return `$${amount.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

/**
 * Generate a professional cleaning proposal PDF
 */
export async function generateProposalPdf(
  walkthrough: Walkthrough,
  areas: Array<SowArea & { tasks: SowTask[] }>,
  profile: SalespersonProfile | null | undefined
): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const helvetica = await doc.embedFont(StandardFonts.Helvetica);
  const helveticaBold = await doc.embedFont(StandardFonts.HelveticaBold);

  let page = doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  let y = PAGE_HEIGHT - MARGIN_TOP;

  // Helper to draw section header with line
  const drawSectionHeader = (
    title: string,
    currentPage: any,
    currentY: number
  ): { page: any; y: number } => {
    let { page: pg, y: cy } = checkAndCreateNewPage(doc, currentPage, currentY, 150);

    // Draw title
    pg.drawText(title, {
      x: MARGIN_LEFT,
      y: cy,
      size: 14,
      font: helveticaBold,
      color: COMPANY_COLOR,
    });

    cy -= 20;

    // Draw horizontal line
    drawHorizontalRule(pg, cy - 2);
    cy -= 15;

    return { page: pg, y: cy };
  };

  // ==================== HEADER ====================
  // Center the title text
  const titleWidth = helveticaBold.widthOfTextAtSize(
    "MIROLA CLEANING SERVICES",
    28
  );
  const titleX = MARGIN_LEFT + (CONTENT_WIDTH - titleWidth) / 2;

  page.drawText("MIROLA CLEANING SERVICES", {
    x: titleX,
    y,
    size: 28,
    font: helveticaBold,
    color: COMPANY_COLOR,
  });

  y -= 40;

  // Center the subtitle text
  const subtitleWidth = helvetica.widthOfTextAtSize("CLEANING PROPOSAL", 16);
  const subtitleX = MARGIN_LEFT + (CONTENT_WIDTH - subtitleWidth) / 2;

  page.drawText("CLEANING PROPOSAL", {
    x: subtitleX,
    y,
    size: 16,
    font: helvetica,
    color: GRAY,
  });

  y -= 30;
  drawHorizontalRule(page, y);
  y -= 20;

  // ==================== FACILITY INFORMATION ====================
  let result = drawSectionHeader("FACILITY INFORMATION", page, y);
  page = result.page;
  y = result.y;

  const facilityInfo: Array<[string, string]> = [
    ["Facility Name:", walkthrough.facilityName],
    [
      "Address:",
      [
        walkthrough.facilityAddress,
        walkthrough.facilityCity,
        walkthrough.facilityState,
        walkthrough.facilityZip,
      ]
        .filter(Boolean)
        .join(", "),
    ],
  ];

  // Point of Contact
  if (walkthrough.pocName) {
    const pocTitle = walkthrough.pocTitle
      ? ` (${walkthrough.pocTitle})`
      : "";
    facilityInfo.push(["Point of Contact:", `${walkthrough.pocName}${pocTitle}`]);
  }

  if (walkthrough.pocPhone) {
    facilityInfo.push(["Phone:", walkthrough.pocPhone]);
  }

  if (walkthrough.pocEmail) {
    facilityInfo.push(["Email:", walkthrough.pocEmail]);
  }

  if (walkthrough.facilitySchedule) {
    facilityInfo.push(["Facility Schedule:", walkthrough.facilitySchedule]);
  }

  if (walkthrough.cleaningSchedule) {
    facilityInfo.push(["Cleaning Schedule Requested:", walkthrough.cleaningSchedule]);
  }

  if (walkthrough.desiredStart) {
    facilityInfo.push(["Desired Start Date:", walkthrough.desiredStart]);
  }

  for (const [label, value] of facilityInfo) {
    if (value) {
      page.drawText(label, {
        x: MARGIN_LEFT,
        y,
        size: 11,
        font: helveticaBold,
        color: BLACK,
      });

      y = drawWrappedText(page, value, MARGIN_LEFT + 140, y, {
        fontSize: 11,
        font: helvetica,
        maxWidth: CONTENT_WIDTH - 140,
      });

      y -= 8;
    }
  }

  y -= 10;

  // ==================== PCA SUMMARY ====================
  if (walkthrough.pcaSummary) {
    result = drawSectionHeader("PROPERTY CONDITION ASSESSMENT", page, y);
    page = result.page;
    y = result.y;

    y = drawWrappedText(page, walkthrough.pcaSummary, MARGIN_LEFT, y, {
      fontSize: 11,
      font: helvetica,
      maxWidth: CONTENT_WIDTH,
    });

    y -= 15;
  }

  // ==================== STATEMENT OF WORK ====================
  result = drawSectionHeader("STATEMENT OF WORK", page, y);
  page = result.page;
  y = result.y;

  for (const area of areas) {
    ({ page, y } = checkAndCreateNewPage(doc, page, y, 100));

    // Area name as bold header
    page.drawText(area.areaName, {
      x: MARGIN_LEFT,
      y,
      size: 12,
      font: helveticaBold,
      color: BLACK,
    });

    y -= 18;

    // Tasks as numbered list
    for (let i = 0; i < area.tasks.length; i++) {
      ({ page, y } = checkAndCreateNewPage(doc, page, y, 50));

      const taskNumber = `${i + 1}.`;
      page.drawText(taskNumber, {
        x: MARGIN_LEFT + 15,
        y,
        size: 10,
        font: helvetica,
        color: BLACK,
      });

      y = drawWrappedText(page, area.tasks[i].taskText, MARGIN_LEFT + 35, y, {
        fontSize: 10,
        font: helvetica,
        maxWidth: CONTENT_WIDTH - 35,
      });

      y -= 8;
    }

    y -= 5;
  }

  y -= 5;

  // ==================== PRICING ====================
  result = drawSectionHeader("PRICING", page, y);
  page = result.page;
  y = result.y;

  if (walkthrough.priceQuote !== null && walkthrough.priceQuote !== undefined) {
    const priceText = formatCurrency(walkthrough.priceQuote);

    page.drawText("Quote:", {
      x: MARGIN_LEFT,
      y,
      size: 12,
      font: helveticaBold,
      color: BLACK,
    });

    page.drawText(priceText, {
      x: MARGIN_LEFT + 80,
      y,
      size: 14,
      font: helveticaBold,
      color: COMPANY_COLOR,
    });

    y -= 30;
  }

  // ==================== FOOTER ====================
  // Always ensure we're on a page with room for footer
  ({ page, y } = checkAndCreateNewPage(doc, page, y, 80));

  drawHorizontalRule(page, y);
  y -= 20;

  const salespersonName = profile?.fullName || "Mirola Cleaning Services";
  const currentDate = new Date().toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  const footerText = `Prepared by ${salespersonName} | Mirola Cleaning Services`;

  page.drawText(footerText, {
    x: MARGIN_LEFT,
    y,
    size: 9,
    font: helvetica,
    color: GRAY,
    maxWidth: CONTENT_WIDTH,
  });

  y -= 15;

  page.drawText(currentDate, {
    x: MARGIN_LEFT,
    y,
    size: 9,
    font: helvetica,
    color: GRAY,
  });

  // Save and return as buffer
  const pdfBytes = await doc.save();
  return Buffer.from(pdfBytes);
}
