# MIRODATA

## Overview
MIRODATA is a lead management web application for Mirola Enterprises. It features spreadsheet-like editing, automatic CSV screening with custom rules, smart duplicate detection, clean/flagged row separation, and section-based organization.

## Theme
Black and red with white accents. Dark sidebar, red primary color (hsl 0 78% 50%), black/dark backgrounds.

## Architecture
- **Frontend**: React + TypeScript with Vite, Wouter routing, TanStack Query, Shadcn UI
- **Backend**: Express.js with session-based auth (bcrypt + express-session)
- **Database**: PostgreSQL with Drizzle ORM
- **CSV Processing**: PapaParse for server-side CSV parsing

## Key Features
- Username/password authentication with Admin and Team Member roles
- Separate login flows for Admin and Team Member
- Account request system: team members request accounts (choosing US or Nigerian team), admin approves/declines with permission assignment (US) or Nigerian team details (Nigerian)
- Both US and Nigerian team members get full user accounts with login + permissions; Nigerian members additionally get a nigerian_team_members record for salary/payroll tracking
- US-to-Nigerian team switching: admin can move US team members to Nigerian team with a dialog collecting salary and details
- Section-based organization (DATA_SHEETS for leads, CLEANING_OPS for operations)
- Granular permissions: NONE/VIEW/EDIT per section, subsection, or per table
- Virtual section permissions for TOOLS and ADMIN (stored with sectionId=null, subsection prefix like tools_section, admin_manage_team)
- Tables within sections with spreadsheet-like inline cell editing
- CSV upload with column mapping
- Per-table screening rules engine (equals, in_list, not_empty, regex_match, min_digits, contains)
- Multi-location-aware duplicate detection (TRUE_DUPLICATE, POSSIBLE_DUPLICATE)
- Clean vs Flagged row views
- Export to CSV

## Project Structure
- `shared/schema.ts` - Database schema and TypeScript types
- `server/routes.ts` - All API endpoints
- `server/storage.ts` - Database storage layer
- `server/rules-engine.ts` - Screening rules and duplicate detection logic
- `server/seed.ts` - Database seed data
- `server/db.ts` - Database connection
- `client/src/App.tsx` - Main React app with routing
- `client/src/lib/auth.tsx` - Auth context provider
- `client/src/pages/` - Page components (dashboard, section-view, table-view, admin-users, login, etc.)
- `client/src/components/app-sidebar.tsx` - Sidebar navigation

## Seed Account
- Admin: username MIROLA / password 424242

## Default Table Columns
business_name, phone, town, state, zip_code, email, dm_name, website, instagram, facebook, linkedin, curator_name

## Collections System
- Collections organize data sheets into groups (many-to-many: a sheet can belong to multiple collections)
- Two collection types: STATE_DATA_SHEETS and BUSINESS_DATA_SHEETS
- Schema: `collections` table + `collection_sheets` join table with unique constraints
- Sidebar shows collections as expandable submenus under "Data Sheets"
- Admin can create/delete collections and add/remove sheets from collections
- When creating a new table, admin can optionally assign it to collections

## Sheet Cleaner Module
- CSV cleaning pipeline with multi-step workflow: Upload → Configure → Run → Review → Save
- Schema: `cleaning_jobs`, `cleaning_job_rows`, `business_type_keywords` tables
- Three cleaning checks: Wrong State, Duplicate Detection (multi-location aware), Wrong Business Type (keyword-based)
- Results grouped into "mistake buckets" with filtering by status and bucket type
- Clean rows can be saved to new or existing data sheets
- Routes: `/api/cleaner/jobs/*` for job lifecycle, `/api/cleaner/keywords` for business type keyword management
- Engine: `server/cleaner-engine.ts` with check functions
- Frontend: `/cleaner` route with `client/src/pages/sheet-cleaner.tsx` multi-step UI
- Sidebar: "Sheet Cleaner" under Tools section

## Accounts/Buildings Module
- Dedicated account management system
- Schema: `cleaning_accounts` table with name, address, financials, contact info, status
- Financial tracking: gross revenue, labor cost, auto-calculated profit and margin
- Dashboard shows totals across all accounts (revenue, labor, profit)
- Cleaning schedule: `cleaningSchedule` JSONB field stores array of {day, cadence} entries
  - Days: Monday-Sunday toggleable buttons
  - Cadence per day: every week, every other week, 1st & 3rd week, 2nd & 4th week, once a month
- Scope of work PDF: `scopeOfWorkFile` field stores filename, files saved in `uploads/scope-of-work/`
  - Upload/download/delete routes: `/api/cleaning-accounts/:id/scope-pdf`
- Routes: `/api/cleaning-accounts` for CRUD operations
- Frontend: `/accounts` route with `client/src/pages/accounts.tsx`

## Partners Module
- Partner management system for cleaning partners/team
- Schema: `partners` table with name, phone, email, region, status, pay rate, notes
- Routes: `/api/partners` for CRUD operations
- Frontend: `/partners` route with `client/src/pages/partners.tsx`

## Complaints Module
- Complaint tracking linked to accounts and partners
- Schema: `complaints` table with dateOfComplaint, accountId/accountName, partnerId/partnerName, complaintType, severity, description, status, resolutionNotes
- Account dropdown with search/filter on complaint creation
- Partner dropdown with search/filter on complaint creation
- Routes: `/api/complaints` for CRUD operations
- Frontend: `/complaints` route with `client/src/pages/complaints.tsx`

## Sheet Cleaner Engine Notes
- `flexField` uses `FLEX_FIELD_EXCLUDES` map to prevent fuzzy column matching from picking up unrelated fields
  - "zip_code_tracking" is excluded when searching for zip/zip_code (it's a tracking field, not the business's actual zip)
  - "name_of_curator", "curator_name", "dm_name" are excluded when searching for "name"
- `checkWrongState` uses positive-evidence approach: only flags rows with actual evidence of wrong state (wrong town, wrong area code), not rows with missing data
- `checkWrongBusinessType` uses RELATED_TYPES map for cross-referencing categories (DENTAL ↔ DENTIST OFFICE, DAYCARE ↔ ADULT DAYCARE)
- DENTAL keywords include professional abbreviations: dds, d.d.s, dmd, d.m.d, oral surgery, denture, etc.
- "DENTIST OFFICE" is an explicit keyword category (alias of DENTAL) to avoid fuzzy-match-only reliance
- RunningStep uses `removeQueries` (not just `invalidateQueries`) for row cache to prevent stale-while-revalidate after re-runs

## Sales Module - Appointment Setting
- Sales section (section_type "SALES") with Appointment Setting and Physical Sales (placeholder) subsections
- Schema: `sales_appointment_members` (id, name, active, userId FK to users, startDate, terminatedAt) + `sales_appointment_daily_stats` (id, member_id, date, bookings, dms, emails, people_spoken_to, dials, dm_names, callbacks, avg_call_time_seconds) with unique(member_id, date)
- Appointment setters are linked to real user accounts via userId FK; members are added via Sales Team page (not directly from Appointment Setting)
- Date-aware member visibility: members only appear in stats from their startDate onward and stop appearing after terminatedAt
- Deactivation (not deletion): removing a setter sets active=false + terminatedAt=today, preserving historical stats
- Start date is set when adding a setter via the Sales Team page
- Derived metrics computed client-side: total_deliverables = bookings + emails + dm_names + callbacks; percentages = metric / people_spoken_to (display "—" when 0)
- Weekly totals: Mon-Sun weeks, summed per member and team
- Cumulative totals: Week 1, Week 1–2, Week 1–3, etc. with both team and individual breakdowns
- Cumulative percentages use cumulative numerators/denominators (not averaged daily %)
- Charts: bar charts for bookings, deliverables, people spoken to, dials per week
- CSV import: upload CSV with columns (name/member, date, bookings, dms, etc.), auto-creates members if not found, skips team total rows
- Permissions: SALES section-level (NONE/VIEW/EDIT) checked via checkSalesAccess helper
- Routes: `/api/sales/appointment/members` CRUD, `/api/sales/appointment/stats` (with from/to query), `/api/sales/appointment/stats/batch`, `/api/sales/appointment/stats/import-csv`
- Frontend: `/sales/appointments` with tabs (Daily Entry, Weekly Summary, Cumulative Summary, Charts)
- Physical Sales: `/sales/physical` full walkthrough management module
- Walkthrough History: `walkthrough_history` table tracks key events (created, proposal_generated, email_drafted, status_changed, won, transferred_to_account) with timestamps; auto-logged on walkthrough actions
- Won Deal Workflow: "Mark as Won & Transfer" creates a cleaning account from walkthrough data (facility, POC, schedule, pricing), links via `accountId` FK on walkthroughs table
- Routes: GET `/api/sales/walkthroughs/:id/history`, POST `/api/sales/walkthroughs/:id/transfer-to-account`

## Sales Calendar Module
- Booking management for appointment setters to log booked meetings
- Schema: `sales_bookings` (id, appSetterName, facilityName, facilityAddress, facilityType, facilityPhone, facilityEmail, walkthroughDate, walkthroughTime, pocName, pocPosition, reasonForBooking, notes, status, createdBy) + `sales_booking_recordings` (id, bookingId, filename, originalName)
- Booking statuses: scheduled, completed, cancelled, rescheduled
- Multi-file MP3 recording attachments per booking (stored in uploads/recordings/)
- Calendar UI with month navigation, booking form with all facility/POC details
- Dashboard integration: meetings today count in KPI strip, booked meetings today in Sales panel
- Routes: `/api/sales/bookings` CRUD, `/api/sales/bookings/:id/recordings` for upload/download/delete
- Frontend: `/sales/calendar` with calendar view and booking management

## Home Dashboard
- Route: / (default landing page after login)
- API: GET /api/dashboard returns permission-aware aggregated data
- KPI strip: Due Today, Active Accounts, Complaints (7d), Bookings Yesterday, Meetings This Week, Flagged (7d)
- Four panels: Operations (cleanings due today with schedule logic), Appointments (yesterday snapshot), Sales (pipeline focus), Data (lead quality)
- Alerts section: unresolved complaints, proposals not sent, accounts needing schedule
- Permission-aware: panels hidden based on user's section access (uses checkSectionAccess)
- Schedule "due today" logic: uses cleaningSchedule JSONB field cadence types (every, every_other, 1st_and_3rd, 2nd_and_4th, once_a_month)
- Motivational messages from MIROLA ENTERPRISES

## Sidebar Structure
- Dashboard
- Operations (Accounts / Buildings, Complaints, Partners, Cleaning Calendar)
- Sales (Appointment Setting, Physical Sales, Sales Calendar, Sales Team)
- Data Sheets (State Data Sheets, Business Data Sheets with sub-items)
- Tools (Sheet Cleaner, Mirowatch)
- Admin (Manage Team)

## Nigerian Team Hierarchy
- 3-tier hierarchy: Executive (highest), Commander (middle), Agent (lowest)
- `hierarchyLevel` field on `nigerian_team_members` table (default: "agent")
- Executives can see all details about all team members
- Commanders can see all details EXCEPT salary of members ranked above them (Executives)
- Agents get the label but no access to team management (won't have nigerian_team VIEW permission)
- Backend filters salary to null for members ranked above the requesting user
- Hierarchy level set during Nigerian account approval and editable via edit dialog
- Hierarchy badge shown on Nigerian team cards (gold for Executive, blue for Commander, gray for Agent)

## Permissions System
- DB sections (DATA_SHEETS, CLEANING_OPS, SALES): permissions stored with sectionId reference
- Virtual sections (TOOLS, ADMIN): permissions stored with sectionId=null, subsection key prefixed (e.g., tools_section, tools_sheet_cleaner, admin_section, admin_manage_team, admin_nigerian_team)
- SUBSECTIONS map in shared/schema.ts defines all subsections for both DB and virtual sections
- Frontend uses `virtual_` prefix in permMap keys to distinguish from DB section permissions
- `buildPermListFromMap` / `initMapFromPerms` handle both DB and virtual permission serialization
- Backend `requireVirtualAccess(type, subsection, level)` middleware for route guards
- `checkVirtualSectionAccess` helper checks virtual section permissions with inheritance

## Mirowatch (Activity Monitoring)
- Comprehensive activity logging across all team member actions
- Schema: `activity_logs` table with userId, userName, action, category, targetType, targetId, targetName, details (JSONB), ipAddress, duration, createdAt
- Middleware: `server/activity-logger.ts` intercepts mutating requests (POST/PATCH/DELETE) and exports, logs successful operations
- Route mappings define human-readable action descriptions per endpoint
- Actions tracked: CREATE, UPDATE, DELETE, LOGIN, LOGOUT, IMPORT_CSV, EXPORT, FIRE, REINSTATE, APPROVE, DECLINE, UPLOAD, RUN, SAVE, CONFIGURE, UPDATE_PERMISSIONS, ROLE_CHANGE, BATCH_UPDATE, ADD_SHEET, REMOVE_SHEET
- Categories: AUTH, DATA_SHEETS, CLEANING_OPS, SALES, TOOLS, ADMIN
- API: GET `/api/mirowatch/logs` (paginated, filterable), GET `/api/mirowatch/stats` (aggregates), GET `/api/mirowatch/users`
- Protected by requireVirtualAccess("TOOLS", "mirowatch", "VIEW")
- Frontend: `/mirowatch` route with `client/src/pages/mirowatch.tsx`
- Features: real-time feed (30s auto-refresh), filters (user, action, category, search), stats cards, expandable log details, pagination
- Sidebar: Under Tools section, requires canSee("TOOLS", "mirowatch")

## Sections
- DATA_SHEETS: Lead data sheets with metadata (sheetCategory, state, businessType)
- SALES: Sales tracking (Appointment Setting module)
