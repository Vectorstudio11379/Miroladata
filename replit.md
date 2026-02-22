# MIRODATA

## Overview
MIRODATA is a lead management web application that replaces Google Sheets for lead lists. It features spreadsheet-like editing, automatic CSV screening with custom rules, smart duplicate detection, and clean/flagged row separation.

## Theme
Black and red with white accents. Dark sidebar, red primary color (hsl 0 78% 50%), black/dark backgrounds.

## Architecture
- **Frontend**: React + TypeScript with Vite, Wouter routing, TanStack Query, Shadcn UI
- **Backend**: Express.js with session-based auth (bcrypt + express-session)
- **Database**: PostgreSQL with Drizzle ORM
- **CSV Processing**: PapaParse for server-side CSV parsing

## Key Features
- Email/password authentication with Admin and Curator roles
- Project management (campaigns) with screening rule configuration
- Tables within projects with spreadsheet-like inline cell editing
- CSV upload with column mapping
- Screening rules engine (equals, in_list, not_empty, regex_match, min_digits, contains)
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
- `client/src/pages/` - Page components (dashboard, project-view, table-view, etc.)
- `client/src/components/app-sidebar.tsx` - Sidebar navigation

## Seed Accounts
- Admin: admin@leadops.com / admin123
- Curator: curator@leadops.com / curator123

## Default Table Columns
business_name, phone, town, state, zip_code, email, dm_name, website, instagram, facebook, linkedin, tracking, last_audit_date, curator_name
