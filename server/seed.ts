import { storage } from "./storage";

export async function seedDatabase() {
  const existingUsers = await storage.getAllUsers();
  if (existingUsers.length > 0) return;

  const admin = await storage.createUser({
    email: "admin@leadops.com",
    password: "admin123",
    name: "Sarah Mitchell",
    role: "admin",
  });

  const curator = await storage.createUser({
    email: "curator@leadops.com",
    password: "curator123",
    name: "James Rodriguez",
    role: "curator",
  });

  const project = await storage.createProject({
    name: "NJ Daycares",
    description: "New Jersey daycare centers lead list for outreach campaign",
    duplicateMode: "STANDARD",
    createdById: admin.id,
  });

  await storage.createRule({
    projectId: project.id,
    fieldName: "state",
    ruleType: "equals",
    ruleValue: "NJ",
    action: "FLAG",
    message: "State must be NJ",
    isActive: true,
  });

  await storage.createRule({
    projectId: project.id,
    fieldName: "zip_code",
    ruleType: "regex_match",
    ruleValue: "^\\d{5}$",
    action: "FLAG",
    message: "ZIP code must be exactly 5 digits",
    isActive: true,
  });

  await storage.createRule({
    projectId: project.id,
    fieldName: "phone",
    ruleType: "min_digits",
    ruleValue: "10",
    action: "FLAG",
    message: "Phone must contain at least 10 digits",
    isActive: true,
  });

  const table = await storage.createTable({
    projectId: project.id,
    name: "Daycare Leads",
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
      tracking: "",
      last_audit_date: "",
      curator_name: curator.name,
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
      tracking: "active",
      last_audit_date: "2025-01-15",
      curator_name: curator.name,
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
      tracking: "",
      last_audit_date: "",
      curator_name: curator.name,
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
      tracking: "pending",
      last_audit_date: "2025-02-01",
      curator_name: curator.name,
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
      tracking: "active",
      last_audit_date: "2025-01-20",
      curator_name: curator.name,
    },
  ];

  for (const rowData of sampleRows) {
    await storage.createRow({
      tableId: table.id,
      data: rowData,
      status: "clean",
      flagReasons: [],
      curatorName: curator.name,
    });
  }

  const project2 = await storage.createProject({
    name: "NY Restaurants",
    description: "New York restaurant leads for marketing campaign",
    duplicateMode: "STRICT",
    createdById: admin.id,
  });

  console.log("Database seeded successfully");
  console.log("  Admin: admin@leadops.com / admin123");
  console.log("  Curator: curator@leadops.com / curator123");
}
