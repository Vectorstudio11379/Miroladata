# MIRODATA

## Overview
MIRODATA is a comprehensive lead management web application designed for Mirola Enterprises. Its primary goal is to improve operational efficiency, data quality, and decision-making by centralizing lead processing, offering robust organizational tools, and consolidating all key operational data. The platform features spreadsheet-like data editing, intelligent duplicate detection, and dedicated modules for managing sales, cleaning operations, partner relationships, and team performance, ultimately aiming to support diverse business functions and facilitate better insights across the enterprise.

## User Preferences
I want iterative development and detailed explanations of your thought process. Ask me before making any major changes.

## System Architecture
**Core Architectural Decisions & Features:**
-   **Frontend:** Built with React, TypeScript, and Vite, utilizing Wouter for routing, TanStack Query for state management, and Shadcn UI for components. The UI features a dark theme with red accents and white text.
-   **Backend:** Developed with Express.js, using session-based authentication with bcrypt, and PapaParse for CSV processing.
-   **Database:** PostgreSQL with Drizzle ORM.
-   **Access Control:** Implements Role-Based Access Control (RBAC) with granular permissions, account request workflows, and position-based feature gating. Users have a `position` field (Appointment Setter, Virtual Assistant, Data Curator, Lead Appointment Setter, Human Resources, Data Caller, or custom) stored on the `users` table, set during registration and editable by admins. `checkTableAccess` cascades subsection permissions to table visibility: users with `state_sheets` or `business_sheets` subsection access automatically see matching DATA_SHEETS tables (STATE_SHEET or BUSINESS_SHEET respectively) without needing per-table permission grants.
-   **Phone Number OTP Signup:** US-only phone signup via FraudLabsPro SMS API. Users enter their phone number, receive a 6-digit OTP via SMS, and verify to authenticate. Uses existing express-session auth. Phone users get auto-generated username (`user_<digits>`), random hashed password, and `team_member` role. Returning users with the same phone are logged in directly. Rate-limited: 3 OTP sends per phone per hour, 5 verify attempts per phone per 10 minutes. Tables: `otp_verifications` (phone_number, transaction_id, verified, created_at). Users table has optional `phone_number` column (unique). Phone verification is integrated into the Request Account form under "US Team" — users must verify their phone before submitting the account request. Nigerian team signup does not require phone verification.
-   **Data Management:** Features section-based data organization, inline spreadsheet-like editing with permission-gated access (EDIT required for double-click editing, email field validation), configurable CSV operations, a rules engine for data screening, a synced top horizontal scrollbar for wide tables, a per-row notes system with author tracking and timestamps (`row_notes` table), and an audit trail (`updated_by` column on `rows` table) recording who last edited each row.
-   **Duplicate Detection:** Multi-location-aware duplicate detection to segregate clean and flagged data.
-   **Hierarchical Data Organization:** Data sheets are organized into Collections with many-to-many relationships and navigated via a hierarchical sidebar grouped by STATES and BUSINESSES.
-   **Operational Modules:** Includes dedicated modules for Accounts, Partners, Complaints, Sales, and a Sales Calendar with timezone conversion.
-   **Break-Ins (Subcontractor Training & Qualification):** Full training checklist module under Operations with 7 sections (Standards & Expectations, Restroom Cleaning, Office Rooms, Kitchen/Break Room, Reception/Entrance, Janitorial Closet, Final Quality Walkthrough), per-item pass/notes, trainer initials per section, comments/corrections, manager signature, and approval workflow. Statuses: draft, completed, approved, needs_corrections, scheduled. Linked to partners and accounts with cross-reference cards on both profile pages. JSONB `checklist_data` column on `break_ins` table. Route: `/ops/break-ins`. Sidebar permission: `canSee("CLEANING_OPS", "cleaning_calendar")`.
-   **Team Management:** Manages a Nigerian Team hierarchy with differentiated access, misconduct tracking, and fired members management.
-   **Activity Monitoring:** Mirowatch provides comprehensive logging and a real-time feed of user actions.
-   **Partner Onboarding:** Features a questionnaire system with document uploads, a Partner Package System with e-signature, and an admin approval workflow.
-   **Geospatial Visualization (Miromap):** Displays operational points on Google Maps with color-coded markers and server-side geocoding with caching.
-   **Proposal PDF Generation:** Utilizes `pdf-lib` for generating shareable PDF proposals with a defined status flow, custom scheduling, and multiple price quotes. It integrates a wizard-based UI for generation and sending, with auto-save/resume via localStorage so users can refresh or close and continue where they left off. Proposals include salesperson assignment (only users marked as Sales Staff via `isSalesStaff` flag appear in the dropdown; admin can toggle Sales Staff on/off in Admin → Team) and support for a second point of contact (POC2) with name, title, phone, and email.
-   **Meeting Outcome Tracking:** Allows tracking of meeting outcomes ("Held"/"Not Held") with notes, visible on the Sales Calendar and a dedicated "Not Held" tab.
-   **Duplicate Account Prevention:** Prevents duplicate cleaning accounts upon winning a walkthrough via facility name and address checks, offering options for new, previous, or inactive wins.
-   **Address Autocomplete:** Integrates Google Places API for address and business name autocomplete.
-   **Communication & AI Integration:**
    -   **Call Logging:** Modules for Sales, Nigerian, and Ops call logs with MP3 attachments, outcome tracking, and AI transcription/summarization. Recordings are stored in Object Storage and served via local disk caching with full byte-range support.
    -   **AI Transcription & Summarization:** Automatic transcription and AI-generated summaries for call recordings.
    -   **MiroBrain (AI Business Advisor):** A multi-model AI council chat interface (GPT-5.2, Claude Sonnet 4.6, DeepSeek) providing synthesized, permission-aware insights from a shared knowledge base.
-   **Real-time Features:** MiroChat uses Server-Sent Events (SSE) for typing indicators, read receipts, notifications, and setter feedback.
-   **Telephony Integration:** RingCentral integration with **no in-app dialer** — users make calls directly from the RingCentral desktop/web app. MIRODATA automatically monitors calls via webhooks and the Telephony Session API to auto-record, sync call logs, and process recordings with AI transcription. **Access restricted** to Appointment Setters, Lead Appointment Setters, and Admins via both frontend gating and `requireRcAccess` server middleware. The `RcWidgetProvider` context (`client/src/lib/rc-widget.tsx`) exposes only `rcConnected` status. `click-to-call.tsx` provides phone number copy and SMS functionality (no call button). Features include SMS, fax, call log/voicemail sync, automated AI transcription, analytics dashboard, Bulk SMS (up to 100 recipients per batch via `POST /api/ringcentral/sms/bulk`), and an **All Recordings** tab visible to admins and appointment setter leaders showing call recordings across all users with inline audio playback, user/direction/recording filters, and AI summaries. Admin-only debug endpoints: `GET /api/ringcentral/debug/auth`, `GET /api/ringcentral/debug/audio`. Includes webhook support for real-time events (calls, SMS, voicemail, fax), API retry logic with exponential backoff, structured API logging, recording status verification, scope/permission validation, health diagnostics endpoint (`/api/ringcentral/health`), `RcError` class for human-readable frontend error messages, automatic webhook renewal (every ~60min), and `getConnectedUserIds` filtering to skip expired sessions.
-   **Billing & Payments:** Stripe-powered automated billing and a Nigerian Payment Tracker.
-   **Task Management:** Admin-assigned task system with priorities, due dates, status tracking, and SSE notifications.
-   **User Preferences:** A per-user preference system for notification sounds, accessible via a dedicated preferences page.
-   **Daily Reports:** A Nigerian team daily report submission system with admin oversight and statistics. All Nigerian team members can submit reports without needing explicit admin assignment.
-   **HR Interviews Module:** Allows uploading interview recordings with candidate metadata, featuring AI transcription/summarization, and chunked uploads for large files to Object Storage.
-   **HR Application Screener:** Multi-job applicant screening module supporting manual Google Sheets TSV paste import, repeatable batch imports, per-job question schema mapping, AI-powered 1-10 scoring with customizable rubrics, duplicate detection (email/phone), single-job and cross-job screening views, and comprehensive filtering (status, rating, location, gender, batch). Tables: `screener_jobs`, `screener_rubrics`, `screener_batches`, `screener_applicants`. Route: `/admin/application-screener`.
-   **Post-Call Disposition & Callback Management:** Mandatory checklist (Booking, DM, Email, SP, DM Name, Call Back) for completed calls. Booking checkbox auto-creates sales bookings. Callback checkbox schedules reminders that appear on the dashboard until marked completed. Admin/Leader have full visibility via a "Dispositions" tab in RingCentral with filters by user, plus sub-views for all dispositions, pending callbacks, and bookings. SSE-powered real-time callback notifications with atomic duplicate prevention. Tables: `call_dispositions`, `disposition_bookings`. Role-based access: setters see own data; admin/leader see all.
-   **Alert Systems:** Zero-Booking Alert System and Setter Idle Alert System to notify about team performance.
-   **Account Assignment:** Cleaning accounts can be assigned to either a Partner or a US Team Member.
-   **Geo-Tagging for US Team Members:** US team members have geo-fenced Start/End Clean controls on assigned accounts.
-   **Final Walkthroughs:** Video upload functionality to Replit Object Storage with chunked uploads, an approval workflow, FFmpeg transcoding, and geo-verification.
-   **Unified Video Serving:** A single utility handles serving all videos from disk or Object Storage with range support.
-   **Clean Session Enforcement:** Active cleans are ended only by submitting a final walkthrough with server-side geo-verification.
-   **Mobile Sidebar Auto-Close:** Mobile-specific UX improvement for sidebar navigation.
-   **Partner Activity Notifications:** Configurable real-time SSE notifications for partner actions.
-   **Error Resilience:** Global `ErrorBoundary` (class component) wraps the entire app and also the route tree separately, catching render crashes with a fallback UI. All 35+ page components include `PageError` component integration for API error states with retry buttons. `QueryClient` defaults to `retry: 1` for queries. No page can render blank — every page shows loading skeleton, error with retry, or content.
-   **Security & Performance:** Backend includes security middleware (helmet, express-rate-limit, hpp).

## Removed Features
-   **MiroScrape (AI Lead Scraper):** Removed from this app. A comprehensive recreation prompt is available at `miroscrape-recreation-prompt.md` for rebuilding as a standalone Replit app.
-   **MiroClean (Sheet Cleaner):** Removed from this app. CSV curation background job feature.

## External Dependencies
-   **Vite:** Frontend build tool.
-   **Wouter:** Frontend routing library.
-   **TanStack Query:** Data fetching and caching library.
-   **Shadcn UI:** UI component library.
-   **Express.js:** Backend web framework.
-   **bcrypt:** Password hashing library.
-   **express-session:** Session management middleware.
-   **PostgreSQL:** Relational database.
-   **Drizzle ORM:** TypeScript ORM.
-   **PapaParse:** CSV parsing library.
-   **Google Maps Platform:** Maps display, geocoding, Places API, Distance Matrix API.
-   **OpenAI API:** AI transcription and generation.
-   **AIML API:** Multi-model AI access.
-   **Stripe:** Payment processing.
-   **RingCentral API:** Telephony integration.
-   **Recharts:** React charting library.
-   **Security Middleware:** helmet, express-rate-limit, hpp.
-   **express-validator:** Input validation.
-   **yt-dlp:** YouTube audio/video download tool.
-   **Open-Meteo API:** Weather data and geocoding.
