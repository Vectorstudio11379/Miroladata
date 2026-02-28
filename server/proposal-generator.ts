import { PDFDocument, StandardFonts, rgb, PDFPage, PDFFont } from "pdf-lib";
import { Walkthrough, SowArea, SowTask, SalespersonProfile, CleaningScheduleEntry } from "@shared/schema";

const PAGE_WIDTH = 612;
const PAGE_HEIGHT = 792;
const MARGIN_LEFT = 60;
const MARGIN_RIGHT = 60;
const MARGIN_TOP = 60;
const MARGIN_BOTTOM = 60;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN_LEFT - MARGIN_RIGHT;

const RED = rgb(0.78, 0.12, 0.12);
const BLACK = rgb(0, 0, 0);
const DARK_GRAY = rgb(0.25, 0.25, 0.25);
const GRAY = rgb(0.45, 0.45, 0.45);
const WHITE = rgb(1, 1, 1);

function sanitizeText(text: string): string {
  return text
    .replace(/[\u2014\u2013]/g, "-")
    .replace(/[\u2018\u2019\u201A]/g, "'")
    .replace(/[\u201C\u201D\u201E]/g, '"')
    .replace(/\u2026/g, "...")
    .replace(/\u2022/g, "-")
    .replace(/\u00A0/g, " ")
    .replace(/\u2032/g, "'")
    .replace(/\u2033/g, '"')
    .replace(/\u2010\u2011/g, "-")
    .replace(/\u00B7/g, "-")
    .replace(/\u2019/g, "'")
    .replace(/[^\x00-\xFF]/g, "");
}

const CADENCE_LABELS: Record<string, string> = {
  every: "Weekly",
  every_other: "Bi-Weekly",
  "1st_and_3rd": "1st & 3rd Week",
  "2nd_and_4th": "2nd & 4th Week",
  once_a_month: "Monthly",
};

function formatSchedule(schedule: CleaningScheduleEntry[] | string | null | undefined): string {
  if (!schedule) return "";
  if (typeof schedule === "string") return schedule;
  if (!Array.isArray(schedule) || schedule.length === 0) return "";
  const cadences = [...new Set(schedule.map(s => s.cadence))];
  if (cadences.length === 1) {
    return CADENCE_LABELS[cadences[0]] || cadences[0];
  }
  return schedule.map(s => `${s.day}: ${CADENCE_LABELS[s.cadence] || s.cadence}`).join(", ");
}

function getTaskCadence(schedule: CleaningScheduleEntry[] | string | null | undefined): string {
  if (!schedule) return "";
  if (typeof schedule === "string") return schedule;
  if (!Array.isArray(schedule) || schedule.length === 0) return "";
  const cadences = [...new Set(schedule.map(s => s.cadence))];
  if (cadences.length === 1) return CADENCE_LABELS[cadences[0]] || cadences[0];
  return "Per Schedule";
}

function wrapText(text: string, font: PDFFont, fontSize: number, maxWidth: number): string[] {
  const words = sanitizeText(text).split(" ");
  const lines: string[] = [];
  let currentLine = "";

  for (const word of words) {
    const testLine = currentLine ? `${currentLine} ${word}` : word;
    const width = font.widthOfTextAtSize(testLine, fontSize);
    if (width > maxWidth && currentLine) {
      lines.push(currentLine);
      currentLine = word;
    } else {
      currentLine = testLine;
    }
  }
  if (currentLine) lines.push(currentLine);
  return lines;
}

function drawCenteredText(page: PDFPage, text: string, y: number, font: PDFFont, fontSize: number, color: any) {
  const safe = sanitizeText(text);
  const width = font.widthOfTextAtSize(safe, fontSize);
  const x = (PAGE_WIDTH - width) / 2;
  page.drawText(safe, { x, y, size: fontSize, font, color });
}

function drawWrapped(page: PDFPage, text: string, x: number, y: number, font: PDFFont, fontSize: number, color: any, maxWidth: number): number {
  const lines = wrapText(text, font, fontSize, maxWidth);
  let cy = y;
  for (const line of lines) {
    page.drawText(line, { x, y: cy, size: fontSize, font, color });
    cy -= fontSize * 1.4;
  }
  return cy;
}

function drawCenteredWrapped(page: PDFPage, text: string, y: number, font: PDFFont, fontSize: number, color: any, maxWidth: number): number {
  const lines = wrapText(text, font, fontSize, maxWidth);
  let cy = y;
  for (const line of lines) {
    const w = font.widthOfTextAtSize(line, fontSize);
    const x = (PAGE_WIDTH - w) / 2;
    page.drawText(line, { x, y: cy, size: fontSize, font, color });
    cy -= fontSize * 1.4;
  }
  return cy;
}

function newPage(doc: PDFDocument): { page: PDFPage; y: number } {
  const page = doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  return { page, y: PAGE_HEIGHT - MARGIN_TOP };
}

function ensureSpace(doc: PDFDocument, page: PDFPage, y: number, needed: number): { page: PDFPage; y: number } {
  if (y < MARGIN_BOTTOM + needed) {
    return newPage(doc);
  }
  return { page, y };
}

function drawSectionTitle(page: PDFPage, title: string, y: number, font: PDFFont): number {
  const safe = sanitizeText(title);
  const width = font.widthOfTextAtSize(safe, 16);
  const x = (PAGE_WIDTH - width) / 2;
  page.drawText(safe, { x, y, size: 16, font, color: RED });
  return y - 30;
}

function formatCurrency(amount: number): string {
  return `$${amount.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export async function generateProposalPdf(
  walkthrough: Walkthrough,
  areas: Array<SowArea & { tasks: SowTask[] }>,
  profile: SalespersonProfile | null | undefined
): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  const cleaningScheduleText = walkthrough.customSchedule || formatSchedule(walkthrough.cleaningSchedule as any);
  const taskCadence = walkthrough.customSchedule || getTaskCadence(walkthrough.cleaningSchedule as any);

  // ============ PAGE 1: COVER ============
  {
    const { page, y: startY } = newPage(doc);
    let y = startY - 80;

    drawCenteredText(page, "JANITORIAL", y, bold, 36, RED);
    y -= 44;
    drawCenteredText(page, "SERVICE", y, bold, 36, RED);
    y -= 44;
    drawCenteredText(page, "PROPOSAL", y, bold, 36, RED);
    y -= 60;
    drawCenteredText(page, "FOR", y, font, 18, GRAY);
    y -= 50;

    const facilityLines = wrapText(walkthrough.facilityName, bold, 24, CONTENT_WIDTH);
    for (const line of facilityLines) {
      const w = bold.widthOfTextAtSize(line, 24);
      page.drawText(line, { x: (PAGE_WIDTH - w) / 2, y, size: 24, font: bold, color: BLACK });
      y -= 32;
    }
  }

  // ============ PAGE 2: CLIENT'S OVERVIEW ============
  {
    const { page, y: startY } = newPage(doc);
    let y = startY;

    y = drawSectionTitle(page, "CLIENT'S OVERVIEW", y, bold);
    y -= 10;

    const overviewItems: Array<[string, string]> = [];

    if (walkthrough.facilitySchedule) {
      overviewItems.push(["FACILITY'S OPERATING SCHEDULE:", walkthrough.facilitySchedule]);
    }

    if (cleaningScheduleText) {
      overviewItems.push(["CLEANING SCHEDULE:", cleaningScheduleText]);
    }

    if (walkthrough.pocName) {
      overviewItems.push(["MAIN POINT OF CONTACT NAME:", walkthrough.pocName]);
    }

    if (walkthrough.pocEmail) {
      overviewItems.push(["MAIN POINT OF CONTACT EMAIL:", walkthrough.pocEmail]);
    }

    if (walkthrough.pocPhone) {
      overviewItems.push(["MAIN POINT OF CONTACT PHONE NO:", walkthrough.pocPhone]);
    }

    if (walkthrough.poc2Name) {
      overviewItems.push(["SECONDARY CONTACT NAME:", walkthrough.poc2Name]);
    }

    if (walkthrough.poc2Email) {
      overviewItems.push(["SECONDARY CONTACT EMAIL:", walkthrough.poc2Email]);
    }

    if (walkthrough.poc2Phone) {
      overviewItems.push(["SECONDARY CONTACT PHONE NO:", walkthrough.poc2Phone]);
    }

    for (const [label, value] of overviewItems) {
      page.drawText(sanitizeText(label), { x: MARGIN_LEFT, y, size: 11, font: bold, color: DARK_GRAY });
      y -= 18;
      page.drawText(sanitizeText(value), { x: MARGIN_LEFT, y, size: 12, font, color: BLACK });
      y -= 30;
    }
  }

  // ============ PAGE 3: PERSONAL CLEANING ASSESSMENT ============
  if (walkthrough.pcaSummary) {
    const { page, y: startY } = newPage(doc);
    let y = startY;

    y = drawSectionTitle(page, "PERSONAL CLEANING ASSESSMENT", y, bold);
    y -= 10;

    page.drawText("INITIAL ASSESSMENT:", { x: MARGIN_LEFT, y, size: 11, font: bold, color: DARK_GRAY });
    y -= 22;

    y = drawWrapped(page, walkthrough.pcaSummary, MARGIN_LEFT, y, font, 11, BLACK, CONTENT_WIDTH);
  }

  // ============ PAGES 4+: STATEMENT OF WORK ============
  if (areas.length > 0) {
    let { page, y } = newPage(doc);
    y = drawSectionTitle(page, "STATEMENT OF WORK", y, bold);
    y -= 10;

    let areaCount = 0;
    const totalAreas = areas.length;
    const AREAS_PER_PAGE_FIRST = 4;
    const AREAS_PER_PAGE_CONT = 5;

    for (const area of areas) {
      const tasksNeededSpace = 30 + area.tasks.length * 18 + 20;
      ({ page, y } = ensureSpace(doc, page, y, tasksNeededSpace));

      if (y < MARGIN_BOTTOM + tasksNeededSpace) {
        ({ page, y } = newPage(doc));
        y = drawSectionTitle(page, "STATEMENT OF WORK (CONT'D)", y, bold);
        y -= 10;
      }

      page.drawText(sanitizeText(area.areaName.toUpperCase() + ":"), {
        x: MARGIN_LEFT,
        y,
        size: 12,
        font: bold,
        color: BLACK,
      });
      y -= 20;

      for (const task of area.tasks) {
        ({ page, y } = ensureSpace(doc, page, y, 20));
        if (y < MARGIN_BOTTOM + 20) {
          ({ page, y } = newPage(doc));
          y = drawSectionTitle(page, "STATEMENT OF WORK (CONT'D)", y, bold);
          y -= 10;
        }

        const cadenceSuffix = taskCadence ? ` (${taskCadence})` : "";
        const taskLine = `   ${task.taskText}${cadenceSuffix}`;
        const lines = wrapText(taskLine, font, 10, CONTENT_WIDTH - 20);
        for (const line of lines) {
          page.drawText(line, { x: MARGIN_LEFT + 15, y, size: 10, font, color: BLACK });
          y -= 14;
        }
      }

      y -= 12;
      areaCount++;
    }
  }

  // ============ WHO IS CLEANING YOUR BUILDING? ============
  {
    const { page, y: startY } = newPage(doc);
    let y = startY;

    y = drawSectionTitle(page, "WHO IS CLEANING YOUR BUILDING?", y, bold);
    y -= 15;

    const sections = [
      {
        title: "Experienced Professionals:",
        body: "Mirola Cleaning Services employs janitorial experts with an average of 10 years' experience, dedicated to creating safe and healthy environments for all clients.",
      },
      {
        title: "Compliance & Safety:",
        body: "All cleaning partners are thoroughly vetted, background-checked, and required to maintain valid liability insurance at all times.",
      },
      {
        title: "Rigorous Training:",
        body: "Before any of our janitorial professionals enters a building they go through a comprehensive training and onboarding process. This ensures that they have all the necessary knowledge and training to provide a high level service.",
      },
    ];

    for (const section of sections) {
      page.drawText(section.title, { x: MARGIN_LEFT, y, size: 12, font: bold, color: BLACK });
      y -= 18;
      y = drawWrapped(page, section.body, MARGIN_LEFT, y, font, 10, DARK_GRAY, CONTENT_WIDTH);
      y -= 25;
    }
  }

  // ============ NO RISK TO GET STARTED ============
  {
    const { page, y: startY } = newPage(doc);
    let y = startY;

    y = drawSectionTitle(page, "NO RISK TO GET STARTED", y, bold);
    y -= 15;

    page.drawText("Risk Free Trial Period:", { x: MARGIN_LEFT, y, size: 12, font: bold, color: BLACK });
    y -= 18;
    y = drawWrapped(page, "Within the first 60 days of the start date the client is able to terminate services at any point with no questions asked.", MARGIN_LEFT, y, font, 10, DARK_GRAY, CONTENT_WIDTH);
    y -= 30;

    page.drawText("Flexible Contract Terms:", { x: MARGIN_LEFT, y, size: 12, font: bold, color: BLACK });
    y -= 18;
    y = drawWrapped(page, "After the initial 60 days the client is still free to terminate the service without repercussion with a 30 day notice.", MARGIN_LEFT, y, font, 10, DARK_GRAY, CONTENT_WIDTH);
  }

  // ============ WHAT SETS OUR SERVICES APART? ============
  {
    const { page, y: startY } = newPage(doc);
    let y = startY;

    y = drawSectionTitle(page, "WHAT SETS OUR SERVICES APART?", y, bold);
    y -= 15;

    const differentiators = [
      {
        title: "Rigorous Quality Control",
        body: "We assign quality control managers to inspect your premises after each cleaning, ensuring accountability and maintaining the highest performance standards.",
      },
      {
        title: "Exceptional Communication and Issue Resolution",
        body: "We prioritize strong relationships through effective communication. Our representatives are available via phone, text, or email to address concerns, and all feedback is documented to prevent future issues and ensure prompt resolution.",
      },
      {
        title: "Exemplary Hygiene Standards",
        body: "We ensure the highest cleanliness standards with a two-rag system; blue for surfaces and glass, red for toilets and heavy cleaning, minimizing cross-contamination. Worn or soiled toilet brushes and plungers are replaced at no additional cost, maintaining a hygienic and welcoming environment.",
      },
      {
        title: "Our Promise to You",
        body: "Joining the Mirola family means securing a dedicated partner focused on the highest standards of care for your staff, clientele, and building. We go beyond cleaning to deliver exceptional service, ensuring your satisfaction and building a lasting, impactful partnership.",
      },
    ];

    for (const d of differentiators) {
      page.drawText(d.title, { x: MARGIN_LEFT, y, size: 12, font: bold, color: BLACK });
      y -= 18;
      y = drawWrapped(page, d.body, MARGIN_LEFT, y, font, 10, DARK_GRAY, CONTENT_WIDTH);
      y -= 25;
    }
  }

  // ============ MONTHLY PRICING ============
  {
    const { page, y: startY } = newPage(doc);
    let y = startY;

    y = drawSectionTitle(page, "MONTHLY PRICING IS AS FOLLOWS", y, bold);
    y -= 30;

    const quotes = (walkthrough.quotes as {label: string, amount: number}[] | null);
    if (quotes && Array.isArray(quotes) && quotes.length > 0) {
      for (const q of quotes) {
        if (q.label) {
          const labelText = sanitizeText(q.label);
          const labelWidth = bold.widthOfTextAtSize(labelText, 14);
          page.drawText(labelText, { x: (PAGE_WIDTH - labelWidth) / 2, y, size: 14, font: bold, color: DARK_GRAY });
          y -= 25;
        }
        const priceText = formatCurrency(q.amount);
        const priceWidth = bold.widthOfTextAtSize(priceText, 32);
        page.drawText(priceText, {
          x: (PAGE_WIDTH - priceWidth) / 2,
          y,
          size: 32,
          font: bold,
          color: RED,
        });
        y -= 50;
      }
      drawCenteredText(page, "Plus 6% Sales Tax", y, font, 14, GRAY);
      y -= 30;
    } else if (walkthrough.priceQuote !== null && walkthrough.priceQuote !== undefined) {
      const priceText = formatCurrency(walkthrough.priceQuote);
      const priceWidth = bold.widthOfTextAtSize(priceText, 32);
      page.drawText(priceText, {
        x: (PAGE_WIDTH - priceWidth) / 2,
        y,
        size: 32,
        font: bold,
        color: RED,
      });
      y -= 45;

      drawCenteredText(page, "Plus 6% Sales Tax", y, font, 14, GRAY);
      y -= 30;
    }
  }

  // ============ RELEVANT REFERENCES ============
  {
    const { page, y: startY } = newPage(doc);
    let y = startY;

    y = drawSectionTitle(page, "RELEVANT REFERENCES", y, bold);
    y -= 15;

    const references = [
      "Jo-Ann, 908-850-1323 (Owner of The Learning Experience of Mansfield)",
      "Yesha Shah, 732-902-1414 (Owner of Kids r Kids Daycare)",
      "Marina, 866-503-6005 (Manager of Americord Industries)",
      "Shibra, 732-246-2511 (Manager Of Helping Hands Relief DC & Office)",
    ];

    for (const ref of references) {
      y = drawWrapped(page, ref, MARGIN_LEFT, y, font, 11, BLACK, CONTENT_WIDTH);
      y -= 15;
    }

    y -= 10;
    page.drawText("More can be provided on request", { x: MARGIN_LEFT, y, size: 10, font, color: GRAY });
  }

  // ============ THANK YOU PAGE ============
  {
    const { page, y: startY } = newPage(doc);
    let y = startY - 150;

    drawCenteredText(page, "THANK YOU, WE LOOK", y, bold, 24, RED);
    y -= 34;
    drawCenteredText(page, "FORWARD TO THE", y, bold, 24, RED);
    y -= 34;
    drawCenteredText(page, "OPPORTUNITY TO SERVE", y, bold, 24, RED);
    y -= 34;
    drawCenteredText(page, "YOU!", y, bold, 24, RED);
  }

  const pdfBytes = await doc.save();
  return Buffer.from(pdfBytes);
}
