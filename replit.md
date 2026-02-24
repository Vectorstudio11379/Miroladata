# MIRODATA

## Overview
MIRODATA is a lead management web application for Mirola Enterprises. It provides spreadsheet-like editing, automated CSV screening, smart duplicate detection, and robust organization features for managing leads and operational data. Its purpose is to streamline lead processing, improve data quality, and support various business operations including sales, cleaning services, and partner management, ultimately aiming to enhance efficiency and decision-making for Mirola Enterprises.

## User Preferences
I want iterative development and detailed explanations of your thought process. Ask me before making any major changes.

## System Architecture
**Frontend:**
-   **Framework:** React + TypeScript with Vite
-   **Routing:** Wouter
-   **State Management/Data Fetching:** TanStack Query
-   **UI Library:** Shadcn UI
-   **Styling:** Black and red theme with white accents (dark sidebar, red primary color hsl 0 78% 50%, black/dark backgrounds).

**Backend:**
-   **Framework:** Express.js
-   **Authentication:** Session-based with bcrypt and express-session.
-   **CSV Processing:** PapaParse for server-side parsing.

**Database:**
-   **Type:** PostgreSQL
-   **ORM:** Drizzle ORM

**Core Features:**
-   **Authentication & Authorization:** Username/password authentication with Admin and Team Member roles, separate login flows, account request system with admin approval, and granular permissions (NONE/VIEW/EDIT) per section/subsection/table, including virtual sections for tools and admin.
-   **Data Management:** Section-based organization (e.g., `DATA_SHEETS`, `CLEANING_OPS`), spreadsheet-like inline cell editing, CSV upload with column mapping, and export to CSV.
-   **Data Quality:** Per-table screening rules engine (e.g., equals, in_list, regex_match), multi-location-aware duplicate detection (`TRUE_DUPLICATE`, `POSSIBLE_DUPLICATE`), and separation of clean vs. flagged rows.
-   **Collections System:** Organizes data sheets into `STATE_DATA_SHEETS` and `BUSINESS_DATA_SHEETS` categories with many-to-many relationships.
-   **Sheet Cleaner Module:** A multi-step CSV cleaning pipeline with checks for wrong state, duplicates, and wrong business type, allowing saving clean rows to new or existing sheets.
-   **Accounts/Buildings Module:** Dedicated management system for cleaning accounts with financial tracking, configurable cleaning schedules, scope of work PDF uploads, and sensitive billing/payment information (card holder, last 4, card type, expiration, billing address, notes) protected by the `sensitive_details` subsection permission under CLEANING_OPS. Billing fields are stripped from API responses for users without VIEW access and edit is blocked without EDIT access. Frontend shows a Billing & Payment card with show/hide toggle for authorized users.
-   **Partners Module:** Manages cleaning partners with contact information, region, status, and pay rates.
-   **Complaints Module:** Tracks complaints linked to accounts and partners, including complaint type, severity, and resolution notes.
-   **Sales Module - Appointment Setting:** Manages sales appointment setters and tracks daily stats (bookings, DMs, emails, etc.), calculates weekly and cumulative totals, and includes CSV import for stats. Includes a physical sales module for walkthrough management and a workflow to transfer won deals to cleaning accounts.
-   **Sales Calendar Module:** Booking management for appointment setters to log meetings with facility details, POC information, and multi-file MP3 recording attachments.
-   **Home Dashboard:** Default landing page providing KPI strips, permission-aware panels for Operations, Appointments, Sales, and Data, and alerts.
-   **Nigerian Team Hierarchy:** 3-tier hierarchy (Executive, Commander, Agent) with differentiated access to team management and salary information. Salary is only visible for subordinates (lower hierarchy level) — same-level peers cannot see each other's salary, and only admins and executives see salary totals. Includes a Misconduct Tracker subsection for logging and managing team member misconduct (lateness, insubordination, etc.) with type categorization, action tracking, per-member stats, and deletion capability. Permission-controlled via `misconduct` subsection under ADMIN. Fired members (both US and Nigerian) require `fired_members` subsection permission under ADMIN to view, reinstate, or permanently delete.
-   **Mirowatch (Activity Monitoring):** Comprehensive activity logging for all team member actions, categorizing actions, and providing a filterable, paginated real-time feed with statistics.
-   **Partner Questionnaire System:** Onboarding questionnaire for US team partners, including document uploads (stored as base64 in database for persistence across deploys) and a status flow (draft, submitted, approved/declined), blocking app access until approval for "Partner" role. Partners get a dedicated "partner" user role with an amber badge in the US Team Members admin view.
-   **Miromap:** Admin-only live Google Map showing color-coded markers for buildings (gold), cleaners/partners (red), sales proposals (green), meetings (light blue), and Nigerian team members (purple). Uses `@vis.gl/react-google-maps` with client-side geocoding. Accessible from dashboard card, no sidebar entry.
-   **Address Autocomplete:** Google Places-powered address autocomplete integrated into all address forms (accounts, physical sales, sales calendar, partner questionnaire, Nigerian team members). Reusable `AddressAutocomplete` component auto-fills city/state/zip fields.
-   **Sales Follow-Up Log:** Call logging for sales reps to track follow-up calls linked to walkthrough proposals. Includes MP3 recording attachments, call outcome tracking, follow-up scheduling, and statistics (total calls, weekly/monthly counts, outcome breakdown, pending follow-ups). Also includes a Meeting History tab showing all walkthroughs with mileage pay info and win rate. **Auto-mileage calculation:** When a walkthrough is created or its facility address is updated, the system automatically calculates driving distance from the salesperson's home address (from their profile) to the facility using Google Maps Distance Matrix API, then computes mileage pay using the salesperson's `payRatePerMile` (default $1.50/mi). Results auto-populate `distanceMiles` and `mileagePay` on the walkthrough and display in Meeting History.
-   **Ops Call Log:** Operations call logging for tracking inbound/outbound calls with clients (accounts) and partners. Includes MP3 recording attachments, call nature categorization, comprehensive statistics dashboard (direction breakdown, contact type split, per-account/per-partner call counts, nature breakdown).
-   **AI Call Transcription & Notes:** Automatic transcription of uploaded MP3 recordings using OpenAI (gpt-4o-mini-transcribe) via Replit AI Integrations, with AI-generated key points and next steps summaries (gpt-5.2). Processes asynchronously after upload with real-time polling. Available in both Ops Call Log and Sales Follow-Up Log. Includes re-analyze capability. Pipeline in `server/transcribe.ts`.
-   **Partner Package System:** Per-account onboarding package for partners containing: video tour (stored on disk in `uploads/partner-packages/`), partner agreement PDF, key holder agreement PDF, and account info graphic (PDFs/images stored as base64 in DB). Admin uploads package items via the account detail view. When a partner is assigned an account with a package, they must complete all items (watch video, sign both agreements with e-signature, acknowledge graphic) before accessing their dashboard. E-signature uses an HTML5 Canvas-based signature pad capturing drawn signature as base64, typed name, and auto-dated timestamp. Schema: `partner_packages` (per account) and `partner_package_completions` (per partner per account). Components: `SignaturePad` (`client/src/components/signature-pad.tsx`), `PartnerPackageGate` (`client/src/components/partner-package-gate.tsx`).
-   **Final Walkthroughs:** Post-cleaning video upload system. Partners upload MP4 walkthrough videos linked to their assigned accounts via the partner portal. Admin-facing page under Cleaning Ops with filtering by partner and account. Videos stored in `uploads/walkthroughs/` with HTTP range request support for seeking. Permission-controlled via `final_walkthroughs` subsection.
-   **MiroBrain (AI Business Advisor):** Built-in AI-powered business advisor under Tools section. Chat interface that analyzes real-time app data (leads, accounts, partners, complaints, sales pipeline, team stats, revenue) and provides actionable insights, risk identification, feature suggestions, and growth strategies. Uses OpenAI gpt-5.2 via Replit AI Integrations with SSE streaming. Stats gathering in `server/mirobrain.ts`, routes at `/api/mirobrain/chat` and `/api/mirobrain/stats`. Permission-controlled via `mirobrain` subsection under TOOLS.
-   **Miroscrape (AI Lead Scraper):** AI-powered lead scraping tool under Tools section. Enter state, zip code, and business type to find all matching businesses. Uses OpenAI gpt-5.2 for intelligent keyword expansion (e.g., "gym" → "fitness center", "health club") that learns from user feedback. Searches via Google Places API (Text Search + Place Details) with deduplication. Results filtered to exact zip code. Extracts business name, phone, town/city, email, DM name, website, Instagram, Facebook, and LinkedIn (social links scraped from business websites). Results displayed in a sheet-format table with CSV export and save-to-sheet options (save to existing sheet or create new). Search history with session management. Schema: `scrape_sessions`, `scraped_leads`, `keyword_feedback` tables. Engine in `server/miroscrape.ts`, SSE streaming routes at `/api/miroscrape/*`. Permission-controlled via `miroscrape` subsection under TOOLS.
-   **Automated Billing System:** Stripe-powered billing for cleaning accounts. Each account can have a Stripe customer with saved payment methods (cards). Admins configure billing schedules with flexible timing: specific day of month (e.g., 1st, 15th) or specific weekday of month (e.g., last Monday, first Friday). A daily cron job (8 AM) automatically processes due charges. Manual one-time charges also supported. Full billing history with success/failure tracking. Uses Stripe SetupIntents for secure card tokenization and PaymentIntents for charges. Schema: `billing_schedules`, `billing_history` tables, `stripeCustomerId` on cleaning accounts. Backend: `server/billing.ts` (Stripe utils, schedule calculator, charge processor). UI: `client/src/components/account-billing.tsx` integrated into account detail view under sensitive_details permission. Cron: `node-cron` in `server/index.ts`.

-   **MiroChat Real-Time Features:** Enhanced chat system with Server-Sent Events (SSE) for real-time communication. Typing indicators with throttled sending and auto-expiry, read receipts with single/double checkmarks, admin privacy toggle for hiding read receipts. SSE broadcasting system in `server/sse.ts`. Notification bell in sidebar header with real-time badge count and popover dropdown. Frontend SSE hook in `client/src/hooks/use-sse.ts` with auto-reconnection. Admin credentials panel (Credentials tab in Manage Team) for viewing all usernames and resetting passwords. Schema: `notifications` table, `hideReadReceipts` boolean on users table.
-   **Nigerian Payment Tracker:** Full payment logging system under the Nigerian Team section for tracking all outgoing payments across US and Nigerian regions. US payments track employees and partners; Nigerian payments track team members. Both support outsider payments. Features receipt screenshot uploads (base64), payment categorization (salary, bonus, reimbursement, equipment, transport, data allowance, commission, etc.), currency selection (NGN/USD), and comprehensive interactive statistics with multiple chart types (pie charts, bar charts, line graphs, area charts) with chart-type toggle buttons. Stats include: total paid, monthly trends, per-recipient ranking, category breakdown, recipient type split, currency breakdown, top/bottom recipients, region summary. Schema: `nigerian_payments` table with `paymentRegion` (us/nigerian), `userId` (US employees), `partnerId` (partners). Uses Recharts for data visualization. Permission-controlled via `nigerian_payments` subsection under ADMIN — agents cannot access.
-   **Nigerian Team Privacy:** Same-hierarchy-level members can only see each other's name and birthday. Address, phone, email, position, salary, notes, and start date are hidden for peers at the same or higher hierarchy level. Self-view is unrestricted. Admins see everything.

## External Dependencies
-   **Vite:** Frontend build tool.
-   **Wouter:** Frontend routing library.
-   **TanStack Query:** Data fetching and caching library.
-   **Shadcn UI:** UI component library.
-   **Express.js:** Backend web framework.
-   **bcrypt:** Password hashing library.
-   **express-session:** Session management middleware.
-   **PostgreSQL:** Relational database.
-   **Drizzle ORM:** TypeScript ORM for PostgreSQL.
-   **PapaParse:** CSV parsing library.
-   **@vis.gl/react-google-maps:** React components for Google Maps integration.
-   **Google Maps API:** Used for map display, geocoding, and Places address autocomplete.
-   **helmet:** Sets secure HTTP headers (clickjacking, XSS, HSTS protection).
-   **express-rate-limit:** Rate limiting — 500 req/15min general API, 20 req/15min for auth endpoints.
-   **express-validator:** Input validation and sanitization on auth routes (login, registration, password reset).
-   **hpp:** HTTP Parameter Pollution protection.
-   **Recharts:** React charting library for data visualizations (pie, bar, line, area charts).