# MIRODATA

## Overview
MIRODATA is a comprehensive lead management web application designed for Mirola Enterprises. Its primary purpose is to enhance efficiency and decision-making by streamlining lead processing, improving data quality, and providing robust organizational tools. Key capabilities include spreadsheet-like data editing, automated CSV screening, intelligent duplicate detection, and extensive features for managing sales, cleaning operations, and partner relationships. The platform aims to centralize Mirola's operational data, supporting various business functions and fostering better insights.

## User Preferences
I want iterative development and detailed explanations of your thought process. Ask me before making any major changes.

## System Architecture
**Frontend:**
-   **Framework:** React + TypeScript with Vite
-   **Routing:** Wouter
-   **State Management/Data Fetching:** TanStack Query
-   **UI Library:** Shadcn UI
-   **Styling:** Dark theme (black/dark backgrounds, dark sidebar) with red accents (primary color hsl 0 78% 50%) and white text.

**Backend:**
-   **Framework:** Express.js
-   **Authentication:** Session-based with bcrypt.
-   **CSV Processing:** PapaParse for server-side parsing.

**Database:**
-   **Type:** PostgreSQL
-   **ORM:** Drizzle ORM

**Core Features:**
-   **Authentication & Authorization:** Role-based access (Admin, Team Member) with granular permissions (NONE/VIEW/EDIT) for sections, subsections, and tables, including account request and approval.
-   **Data Management:** Section-based data organization, inline spreadsheet-like editing, CSV upload with column mapping, and CSV export.
-   **Data Quality:** Configurable screening rules engine per table, multi-location-aware duplicate detection, and segregation of clean vs. flagged data.
-   **Collections System:** Categorizes data sheets (`STATE_DATA_SHEETS`, `BUSINESS_DATA_SHEETS`) with many-to-many relationships.
-   **Sheet Cleaner Module:** Multi-step CSV cleaning pipeline with checks for data anomalies, allowing clean rows to be saved.
-   **Accounts/Buildings Module:** Manages cleaning accounts, financial tracking, configurable schedules, scope of work PDFs, and sensitive billing information with permission-based access control.
-   **Partners Module:** Manages cleaning partners including contact information, region, status, and pay rates.
-   **Complaints Module:** Tracks complaints linked to accounts and partners with details on type, severity, and resolution.
-   **Sales Module:** Manages sales appointment setting, daily stats tracking, and a physical sales module for walkthroughs, including a workflow to transfer won deals to cleaning accounts.
-   **Sales Calendar Module:** Booking management for appointment setters, facility details, POC info, and MP3 recording attachments.
-   **Home Dashboard:** Provides KPIs, permission-aware panels for various operations, and alerts.
-   **Nigerian Team Hierarchy:** 3-tier hierarchy (Executive, Commander, Agent) with differentiated access to team and salary management. Includes a Misconduct Tracker and management of fired members.
-   **Mirowatch (Activity Monitoring):** Comprehensive logging and real-time feed of all team member actions with filtering and statistics.
-   **Partner Questionnaire System:** Onboarding for US team partners, including document uploads (base64 storage) and status workflow. Blocks app access until approval for "Partner" role.
-   **Miromap:** Google Map display for visualizing various operational points (buildings, cleaners, sales, meetings, team members) with color-coded markers. Accessible to any authenticated user with the MiroMap permission (not admin-only).
-   **Address Autocomplete:** Google Places-powered address autocomplete integrated across all relevant forms.
-   **Sales Follow-Up Log:** Call logging for sales reps with MP3 recording attachments, outcome tracking, follow-up scheduling, and statistics. Includes automated mileage calculation for walkthroughs using Google Maps Distance Matrix API.
-   **Ops Call Log:** Call logging for operations with clients and partners, including MP3 attachments, categorization, and a comprehensive statistics dashboard.
-   **AI Call Transcription & Notes:** Automatic transcription of MP3 recordings (OpenAI gpt-4o-mini-transcribe) with AI-generated key points and next steps summaries (gpt-5.2) via Replit AI Integrations, processed asynchronously.
-   **Partner Package System:** Account-specific onboarding packages for partners (video tours, agreements, info graphics) that must be completed before dashboard access. Includes HTML5 Canvas e-signature.
-   **Final Walkthroughs:** System for partners to upload post-cleaning MP4 walkthrough videos, viewable by admins.
-   **MiroBrain (AI Business Advisor):** Multi-model AI council chat interface that queries GPT-5.2, Claude Sonnet 4.6, and DeepSeek in parallel, synthesizes the best insights, and streams a comprehensive response. Falls back to single-model (Replit OpenAI) if AIML API is unavailable. Shows phase indicators and model attribution. Supports file attachments (MP3, MP4, PDF, TXT, CSV, DOC) — audio/video files are transcribed via OpenAI, text files are extracted, and all content is fed to the AI as reference material alongside the user's question. **Teacher/Student permission model**: only users with "MiroBrain Teacher" EDIT permission can upload files; uploads are stored in `mirobrain_knowledge` table as a shared knowledge base that is automatically injected into ALL users' MiroBrain conversations. Teachers can view and delete knowledge entries via a collapsible Knowledge Base panel. **Usage logging**: all MiroBrain queries and responses are logged to `mirobrain_usage_logs` table and viewable in Mirowatch's dedicated "MiroBrain" tab with stats, user filtering, search, and expandable Q&A entries.
-   **Miroscrape (AI Lead Scraper):** AI-powered lead scraping tool (OpenAI gpt-5.2, Google Places API) with multi-zip support, intelligent keyword expansion, AI-powered business-type validation (DeepSeek with Google metadata: types, rating, status, location), multi-page AI contact enrichment (GPT-4o-mini scanning homepage + contact/about/team/staff/leadership pages), Google Place type pre-filtering, coordinate-based geo-verification (haversine distance), closed business filtering, and AI quality scoring (1-10) with colored badges. Enhanced DM name extraction pipeline: Google review owner response signature parsing, expanded website page scanning (team/staff/leadership/our-story pages), AI enrichment with review context, and final DM resolution step using Replit OpenAI integration for leads still missing DM names. `scraped_leads` table includes `googleTypes` and `qualityScore` columns. Results sorted by quality score. Multi-zip scraping runs as background jobs (`server/scrape-jobs.ts`) that persist even if the user closes the page; users can reconnect to see live progress or stop the job. Performance-optimized: 3 zip codes processed concurrently, parallel keyword searches (3 at a time), larger AI batches (25 validation, 20 email extraction, 10 enrichment), parallel sub-page fetching. Real-time progress bar tracks zip completion with per-zip sub-phase messages. Duplicate zip code detection with user notification. Dual horizontal scrollbar on results table.
-   **AIML API Integration:** Reusable client module (`server/aiml-client.ts`) providing access to multiple AI models (GPT-5.2, Claude Sonnet 4.6, DeepSeek, Gemini 2.5 Pro, o3, Llama 4) via `https://api.aimlapi.com/v1`. Used by MiroBrain and Miroscrape. Key stored as `AIML_API_KEY` env var.
-   **Automated Billing System:** Stripe-powered billing for cleaning accounts with configurable schedules, one-time charges, and full transaction history.
-   **MiroChat Real-Time Features:** Enhanced chat with Server-Sent Events (SSE) for typing indicators, read receipts, and real-time notifications.
-   **Nigerian Payment Tracker:** Full payment logging system for US and Nigerian regions with receipt uploads, categorization, currency selection, and comprehensive interactive statistics using Recharts.
-   **Nigerian Team Privacy:** Granular privacy controls ensuring only relevant information is visible based on hierarchy level.
-   **Task Management:** Admin-assigned task system with US/Nigerian team selection, priority levels (low/medium/high/urgent), due dates, status tracking (pending/in_progress/completed), watcher-based completion notifications via SSE, and a dashboard panel showing pending tasks with quick-complete buttons.
-   **RingCentral Integration:** Full telephony integration via OAuth2 (popup-based auth flow). Features: click-to-call buttons on phone numbers across Accounts, Partners, and MiroScrape pages; RingOut call initiation; SMS messaging; call log sync from RingCentral API; SMS history. Dedicated `/ringcentral` page with dialer, call logs, SMS, and stats tabs. OAuth2 tokens stored in `ringcentral_tokens` table. Module: `server/ringcentral.ts`. Auto-links synced calls to appointment setters by phone number matching (`linkedSetterId` column). Auto-transcribes recordings using OpenAI gpt-4o-mini-transcribe with AI-generated key points/next steps (gpt-5.2). Setter profile dialog on Sales Team page shows full call history with recordings, transcriptions, and AI insights. Recording proxy endpoint: `GET /api/ringcentral/recordings/:callLogId/audio`.
-   **Appointment Setter Leader Role:** Dedicated `isAppointmentSetterLeader` flag on `nigerian_team_members` table (moved from US team). Admins assign via Nigerian Team tab in Manage Team page. Leaders see zero-booking alerts on their dashboard and a GIF popup on login when team members had no bookings yesterday. Only leaders see these alerts, not all admins. Dashboard checks both `nigerianMember?.isAppointmentSetterLeader` and legacy `user.isAppointmentSetterLeader` for backward compatibility. The setter leader flag does NOT auto-grant tool access; all permissions must be explicitly set by an admin.
-   **Permission Inheritance:** No section-level blanket permissions. Each subsection must be individually set to NONE/VIEW/EDIT. A section only appears in the sidebar when the user has at least one subsection with access. The PermissionEditor UI shows only individual subsection toggles grouped under collapsible section headers.
-   **Nigerian Team Privacy:** Granular field-level privacy based on hierarchy. Higher-rank members: all fields hidden. Same-rank peers: can see phone, email, birthday, position, startDate; salary, address, and notes are hidden. Lower-rank members: all fields visible. Self: always sees everything. Admins bypass all redaction.
-   **Manage Team Page:** Single page (`/admin/users`) with permission-gated tabs: Requests, Team (US), Nigerian Team, Fired Members, Partners, Credentials. Each tab independently gated by its specific permission (`manage_team`, `nigerian_team`, `fired_members`, `manage_partners`). Nigerian Team and Fired Members are embedded components from their respective files.
-   **MiroScrape Save Enhancements:** Save dialog now includes State vs Business data sheet selection when creating new sheets. After saving, users are prompted to clean data with MiroClean — selecting "Yes" navigates directly to the Sheet Cleaner with data pre-loaded and ready for configuration.
-   **Sheet Cleaner Table Import:** Sheet Cleaner accepts `?tableId=X` query param to import data from an existing table, skipping the CSV upload step. Backend endpoint: `POST /api/cleaner/import-from-table`.
-   **Physical Sales Attachments:** Walkthroughs support file attachments (PDF, images, Word docs). Files stored in `uploads/walkthrough-attachments/` with metadata in `attachments` jsonb column. Upload, download, and delete endpoints available.
-   **Setter Feedback System:** Appointment Setter Leaders and admins can leave feedback on individual bookings (via Sales Calendar booking detail dialog) and daily stats entries (via Appointment Setting page). Feedback is stored in `setter_feedback` table with `targetType` (booking/daily_stats) and `targetId`. Recipients receive real-time notifications via SSE. Unread feedback is highlighted with badges and colored backgrounds. Setters can view all their feedback history in a dedicated "My Feedback" tab on the Appointment Setting page. Clicking unread items marks them as read.
-   **Setter Command Center:** Live dashboard page (`/sales/command-center`) showing today's team-wide KPIs (dials, bookings, deliverables, people spoken to, emails, DM names, callbacks, DMs) in card layout, per-member breakdown table sorted by bookings, and a chronological feed of today's bookings. Auto-refreshes every 30 seconds. Permission-gated by `setter_command_center` subsection under SALES.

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
-   **Google Maps API:** Maps display, geocoding, Places address autocomplete, Distance Matrix API.
-   **helmet:** Security middleware for HTTP headers.
-   **express-rate-limit:** API rate limiting.
-   **express-validator:** Input validation for auth routes.
-   **hpp:** HTTP Parameter Pollution protection.
-   **Recharts:** React charting library.