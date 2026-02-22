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
- Account request system: team members request accounts, admin approves/declines with permission assignment
- Section-based organization (DATA_SHEETS for leads, CLEANING_OPS for operations)
- Granular permissions: NONE/VIEW/EDIT per section or per table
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

## Sidebar Structure
- Dashboard
- Data Sheets (State Data Sheets, Business Data Sheets with sub-items)
- Cleaning Ops (Accounts / Buildings, Complaints, Partners)
- Tools (Sheet Cleaner)
- Admin (Manage Team)

## Sections
- DATA_SHEETS: Lead data sheets with metadata (sheetCategory, state, businessType)
