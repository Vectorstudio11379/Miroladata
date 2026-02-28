import { storage } from "./storage";
import { DEFAULT_LEAD_COLUMNS, CLEANERS_COLUMNS, COMPLAINTS_COLUMNS, ACCOUNTS_COLUMNS } from "@shared/schema";

export async function ensureAdminSection() {
  const sections = await storage.getSections();
  const adminSection = sections.find(s => s.sectionType === "ADMIN");
  if (!adminSection) {
    const admin = await storage.getUser(1);
    await storage.createSection({
      name: "Admin",
      description: "Administrative tools and modules",
      sectionType: "ADMIN",
      createdById: admin?.id ?? null,
    });
    console.log("Created ADMIN section for HR Interviews permissions");
  }
}

export async function seedDatabase() {
  if (process.env.NODE_ENV === "production") {
    console.log("[SEED] Skipped — seed is disabled in production");
    return;
  }
  const existingUsers = await storage.getAllUsers();
  if (existingUsers.length > 0) return;

  const admin = await storage.createUser({
    username: "MIROLA",
    password: "424242",
    name: "Admin",
    role: "admin",
  });

  const dataSection = await storage.createSection({
    name: "Data Sheets",
    description: "Lead data sheets for outreach campaigns",
    sectionType: "DATA_SHEETS",
    createdById: admin.id,
  });

  const cleaningSection = await storage.createSection({
    name: "Cleaning Ops",
    description: "Cleaning operations management",
    sectionType: "CLEANING_OPS",
    createdById: admin.id,
  });

  await storage.createSection({
    name: "Sales",
    description: "Sales tracking and appointment setting",
    sectionType: "SALES",
    createdById: admin.id,
  });

  const leadsTable = await storage.createTable({
    sectionId: dataSection.id,
    name: "NJ Daycares",
    columns: DEFAULT_LEAD_COLUMNS,
    sheetCategory: "BUSINESS_SHEET",
    state: "NJ",
    businessType: "Daycare",
    duplicateMode: "STANDARD",
  });

  await storage.createRule({
    tableId: leadsTable.id,
    fieldName: "state",
    ruleType: "equals",
    ruleValue: "NJ",
    action: "FLAG",
    message: "State must be NJ",
    isActive: true,
  });

  await storage.createRule({
    tableId: leadsTable.id,
    fieldName: "zip_code",
    ruleType: "regex_match",
    ruleValue: "^\\d{5}$",
    action: "FLAG",
    message: "ZIP code must be exactly 5 digits",
    isActive: true,
  });

  await storage.createRule({
    tableId: leadsTable.id,
    fieldName: "phone",
    ruleType: "min_digits",
    ruleValue: "10",
    action: "FLAG",
    message: "Phone must contain at least 10 digits",
    isActive: true,
  });

  const sampleRows = [
    {
      business_name: "Sunshine Daycare Center",
      phone: "(201) 555-0142",
      town: "Newark",
      state: "NJ",
      zip_code: "07102",
      email: "info@sunshinedaycare.com",
      dm_name: "Maria Garcia",
      website: "https://www.sunshinedaycare.com",
      instagram: "@sunshinedaycare",
      facebook: "facebook.com/sunshinedaycare",
      linkedin: "",
      curator_name: "Admin",
    },
    {
      business_name: "Little Stars Academy",
      phone: "(973) 555-0198",
      town: "Jersey City",
      state: "NJ",
      zip_code: "07302",
      email: "admin@littlestarsacademy.com",
      dm_name: "David Chen",
      website: "https://littlestarsacademy.com",
      instagram: "@littlestars",
      facebook: "",
      linkedin: "linkedin.com/company/littlestarsacademy",
      curator_name: "Admin",
    },
    {
      business_name: "Happy Kids Learning Center",
      phone: "(609) 555-0234",
      town: "Trenton",
      state: "NJ",
      zip_code: "08608",
      email: "contact@happykidslearning.com",
      dm_name: "Lisa Thompson",
      website: "https://www.happykidslearning.com",
      instagram: "",
      facebook: "facebook.com/happykidslearning",
      linkedin: "",
      curator_name: "Admin",
    },
    {
      business_name: "Bright Futures Daycare",
      phone: "(856) 555-0321",
      town: "Camden",
      state: "NJ",
      zip_code: "08101",
      email: "hello@brightfutures.com",
      dm_name: "Robert Wilson",
      website: "https://brightfutures.com",
      instagram: "@brightfuturesdaycare",
      facebook: "",
      linkedin: "",
      curator_name: "Admin",
    },
    {
      business_name: "Rainbow Child Care",
      phone: "(732) 555-0456",
      town: "Edison",
      state: "NJ",
      zip_code: "08817",
      email: "info@rainbowchildcare.org",
      dm_name: "Jennifer Park",
      website: "https://www.rainbowchildcare.org",
      instagram: "@rainbowchildcare",
      facebook: "facebook.com/rainbowchildcare",
      linkedin: "linkedin.com/company/rainbowchildcare",
      curator_name: "Admin",
    },
  ];

  for (const rowData of sampleRows) {
    await storage.createRow({
      tableId: leadsTable.id,
      data: rowData,
      status: "clean",
      flagReasons: [],
      curatorName: "Admin",
    });
  }

  await storage.createTable({
    sectionId: cleaningSection.id,
    name: "Cleaners",
    columns: CLEANERS_COLUMNS,
    duplicateMode: "STANDARD",
  });

  await storage.createTable({
    sectionId: cleaningSection.id,
    name: "Complaints",
    columns: COMPLAINTS_COLUMNS,
    duplicateMode: "STANDARD",
  });

  await storage.createTable({
    sectionId: cleaningSection.id,
    name: "Accounts/Buildings",
    columns: ACCOUNTS_COLUMNS,
    duplicateMode: "STANDARD",
  });

  console.log("Database seeded successfully");
  console.log("  Admin: MIROLA / 424242");
}
