# MIRODATA

## Overview
MIRODATA is a comprehensive lead management web application for Mirola Enterprises. Its core purpose is to enhance efficiency, data quality, and decision-making by streamlining lead processing, providing robust organizational tools, and centralizing operational data. Key capabilities include spreadsheet-like data editing, automated CSV screening, intelligent duplicate detection, and extensive modules for managing sales, cleaning operations, partner relationships, and team performance. The platform aims to support various business functions and foster better insights.

## User Preferences
I want iterative development and detailed explanations of your thought process. Ask me before making any major changes.

## System Architecture
**Frontend:**
-   **Frameworks:** React, TypeScript, Vite
-   **Routing:** Wouter
-   **State Management:** TanStack Query
-   **UI Library:** Shadcn UI
-   **Styling:** Dark theme with red accents (primary color hsl 0 78% 50%) and white text.

**Backend:**
-   **Framework:** Express.js
-   **Authentication:** Session-based with bcrypt
-   **CSV Processing:** PapaParse

**Database:**
-   **Type:** PostgreSQL
-   **ORM:** Drizzle ORM

**Core Architectural Decisions & Features:**
-   **Role-Based Access Control (RBAC):** Granular permissions (NONE/VIEW/EDIT) for sections, subsections, and tables, including account request and approval workflows. Physical sales VIEW access shows all walkthroughs (not just user's own). Daily Reports has its own `daily_reports` subsection under ADMIN. MiroMap has layer-level permissions (`miromap_accounts`, `miromap_partners`, `miromap_walkthroughs`, `miromap_meetings`, `miromap_nigerian_team`) under TOOLS — if none are set, all layers show (backward compatible).
-   **Data Management:** Section-based data organization, inline spreadsheet-like editing, configurable CSV upload/export, and configurable screening rules engine.
-   **Duplicate Detection:** Multi-location-aware duplicate detection and segregation of clean vs. flagged data.
-   **Collections System:** Categorizes data sheets (`STATE_DATA_SHEETS`, `BUSINESS_DATA_SHEETS`) with many-to-many relationships.
-   **Multi-Step Data Cleaning:** Sheet Cleaner module for CSV data cleaning with anomaly checks.
-   **Operational Modules:** Dedicated modules for Accounts, Partners, Complaints, Sales, and Sales Calendar management.
-   **Team Management:** Nigerian Team hierarchy (Executive, Commander, Agent) with differentiated access, Misconduct Tracker, and Fired Members management.
-   **Activity Monitoring:** Mirowatch provides comprehensive logging and real-time feed of user actions.
-   **Partner Onboarding:** Questionnaire system with document uploads and workflow for US team partners; Partner Package System with e-signature for account-specific onboarding. Partners tab in Manage Team shows three groups: Questionnaire Pending (amber), Awaiting Approval (yellow), and Approved (green) with account counts.
-   **Geospatial Visualization:** Miromap displays operational points (buildings, cleaners, sales, team members) using Google Maps with color-coded markers. Walkthroughs with addresses appear as green markers. Server-side geocoding with in-memory cache; markers arrive pre-geocoded with lat/lng from `/api/admin/map-data`.
-   **Proposal PDF Generation:** `server/proposal-generator.ts` uses pdf-lib with StandardFonts (WinAnsi encoding). All text is sanitized via `sanitizeText()` to replace Unicode characters (em-dashes, smart quotes, bullets, etc.) with safe ASCII equivalents. Meeting time is not included in proposals. Public share links: each generated PDF gets a unique `proposalShareToken` (UUID); public endpoint `GET /api/public/proposal/:token` serves the PDF without authentication for WhatsApp sharing.
-   **Walkthrough Status Flow:** draft → proposal_ready (manual "Finish Proposal" button) → proposal_generated (on PDF generation) → sent → won/lost. "Finish Proposal" is a workflow gate: Generate PDF, Email, WhatsApp, and Mark as Won actions are locked until proposal is finished. "Unfinish Proposal" reverts to draft. Draft walkthroughs are excluded from MiroMap.
-   **Duplicate Account Detection:** When marking a walkthrough as Won, the system checks for existing cleaning accounts by facility name + address (case-insensitive). If found, links to existing account instead of creating a duplicate. Transfer dialog shows preview of match status.
-   **Address Autocomplete:** Uncontrolled input component using Google Places API. Searches both addresses and business names (e.g., "Planet Fitness"). Auto-fills facility name from place selection in booking forms. Uses refs to avoid React state conflicts with Google autocomplete widget.
-   **Communication & AI Integration:**
    -   **Call Logging:** Sales Follow-Up Log, Nigerian Follow-Up Log, and Ops Call Log with MP3 attachments, outcome tracking, and statistics. Nigerian Follow-Up Log is a separate module for Nigerian team appointment setters to log their outreach calls, with AI transcription/summarization of recordings. Includes Leader Call Review Tracker: automatic listen-time tracking when the setter leader plays recordings, leader feedback on individual calls, and a review stats dashboard (calls reviewed, listening hours, feedback given, total setter calling hours).
    -   **AI Call Transcription & Summarization:** Automatic transcription (OpenAI) and AI-generated summaries (GPT-5.2) for call recordings. Video files (MP4, MOV, AVI, etc.) are automatically converted to audio via ffmpeg before transcription. Large audio files are compressed to fit the 24MB API limit.
    -   **MiroBrain (AI Business Advisor):** Multi-model AI council chat interface (GPT-5.2, Claude Sonnet 4.6, DeepSeek) for synthesized insights. Features a shared knowledge base with file attachments (audio/video transcribed, text extracted, images analyzed via GPT vision, PDFs parsed via pdf-parse, spreadsheets via xlsx, presentations via PPTX XML extraction, code/data files read as text), URL learning (YouTube transcription via yt-dlp, Google Drive file download/processing, web page content extraction), automatic URL content fetching in chat messages, and usage logging. Supports "Teacher/Student" permission model for knowledge base management. ChatGPT-style session sidebar with searchable chat history, individual session loading/deletion, and fresh empty chat on page open. **Permission-aware personalization:** User context (name, role, permissions) injected into system prompt; `buildStatsContext` filters business data based on user's actual permissions (accounts/revenue require OPERATIONS access, partners require manage_partners, complaints require OPERATIONS complaints, sales require SALES, team/Nigerian team require ADMIN access). Responses always end with a personal follow-up question to build rapport. **Context budgeting:** Token estimator (~chars/4) with 200K token budget; conversation history messages truncated to 4K chars each, added most-recent-first until budget exhausted; knowledge base limits 15K/entry, 80K total; frontend sends max 20 history messages (each truncated to 4K). Token limit errors caught gracefully — shows friendly "start new chat" message instead of raw API error.
    -   **Miroscrape (AI Lead Scraper):** AI-powered lead scraping (OpenAI GPT-5.2, Google Places API) with intelligent keyword expansion, business-type validation, contact enrichment, geo-verification, AI quality scoring, and DM name extraction. Runs as background jobs with real-time progress tracking. **Batch Queue:** Users can define multiple scraping tasks (e.g., "daycares in FL" + "gyms in FL") that run sequentially in the background. Each task produces its own separate result set. `scrape_queue` table tracks queue items with status progression (pending → running → completed/failed). Queue auto-advances to the next task on completion. Frontend "Batch Queue" tab lets users build task lists and monitor progress with 5-second polling.
-   **Real-time Features:** MiroChat with Server-Sent Events (SSE) for typing indicators, read receipts, and notifications. Setter Feedback System uses SSE for notifications.
-   **Telephony Integration:** RingCentral integration for click-to-call, SMS, call log sync, voicemail sync, and automated transcription/summarization of call recordings. Auto-sync runs every 5 minutes for all connected RingCentral accounts (calls, SMS, voicemails). Call logs auto-link to setters (phone matching), cleaning accounts (facility phone), and partners (phone). Call logs tab has search by phone/contact, direction filter, and date range filter (today/7d/30d). SMS tab syncs inbound messages alongside outbound. Voicemail tab shows received voicemails with transcription, unread badges, and duration. Sales Team page has admin "Sync Calls" button for manual sync.
-   **Billing & Payments:** Stripe-powered automated billing system; Nigerian Payment Tracker with receipt uploads, categorization, and statistics.
-   **Task Management:** Admin-assigned task system with priority, due dates, status tracking, and watcher notifications via SSE.
-   **Daily Reports:** Nigerian team daily report submission system. Admin/executives assign which members must submit, members submit end-of-day reports (one per day enforced), admin view shows stats (reports today, members assigned, missing today), search/filter by member/month/year, expandable report cards. Tables: `daily_reports`, `daily_report_assignments`.
-   **Zero-Booking Alert System:** Setter Leader sees a one-time serious GIF popup listing setters with zero bookings yesterday, followed by a persistent amber dashboard banner until today's first booking arrives. Individual setters with zero bookings yesterday see a motivational blue dashboard banner that auto-dismisses once they log their first booking today. Dashboard auto-refreshes every 60 seconds to pick up new bookings.
-   **Setter Idle Alert System:** Server-side `setInterval` (every 2 minutes) checks if any active Nigerian appointment setter has gone 10+ minutes without logging a follow-up call. Alerts are de-duplicated (10-min cooldown per setter via in-memory Map). For each idle setter: creates a red `IDLE_ALERT` activity log entry in Mirowatch (category `NIGERIAN_FOLLOWUP`) and sends a notification to all admin users via `broadcastNotification` SSE.
-   **Account Assignment:** Cleaning accounts can be assigned to either a Partner or a US Team Member (mutually exclusive). `cleaning_accounts.assignedUserId` (nullable) references users table. Assignment UI shows Partner/US Team Member toggle. US Team members shown with orange "(US Team)" badge.
-   **Geo-Tagging for US Team Members:** US team members (role `team_member`) have geo-fenced Start Clean/End Clean controls on assigned accounts (150m radius enforced). `active_cleans` table has both `partnerId` (nullable) and `userId` (nullable) columns. Endpoints: `POST /api/team/start-clean`, `POST /api/team/end-clean`, `GET /api/team/active-cleans`, `POST /api/team/check-geo`. Final walkthrough uploads by team members require geo-verification before upload. `GeoDenialDialog` component shows distance when denied.
-   **Final Walkthroughs:** Video upload supports partner OR US team member submitters. Uses disk-based multer storage with 1GB limit and 15-minute request timeout for large uploads. **Chunked upload** for files >50MB: `init-upload` → sequential 5MB chunk uploads with 3x retry → `complete-upload` (stream-piped reassembly). Direct XHR for files ≤50MB. Server-side validation: 1GB max file size, 250 max chunks, 3 concurrent sessions per user, 1-hour auto-expiry, completion lock to prevent double-finalize. Accepts `video/*,.mov,.mp4,.m4v,.avi,.mkv,.webm`. Non-admin users can upload when: account is assigned to them, partner matches, OR they are self-submitting (assignedUserId in form matches their userId). `finalWalkthroughs.assignedUserId` (nullable) added alongside nullable `partnerId`.
-   **Partner Questionnaire:** Session expiry detection (401 → "Your session expired" message), scroll-to-field validation with red ring highlights on missing required fields.
-   **Security & Performance:** Backend includes security middleware (helmet, express-rate-limit, hpp) and optimized scraping processes.

## External Dependencies
-   **Vite:** Frontend build tool.
-   **Wouter:** Frontend routing library.
-   **TanStack Query:** Data fetching and caching library.
-   **Shadcn UI:** UI component library.
-   **Express.js:** Backend web framework.
-   **bcrypt:** Password hashing library.
-   **express-session:** Session management middleware with PostgreSQL-backed store (`connect-pg-simple`) for persistence across restarts/deployments.
-   **PostgreSQL:** Relational database.
-   **Drizzle ORM:** TypeScript ORM.
-   **PapaParse:** CSV parsing library.
-   **@vis.gl/react-google-maps:** React components for Google Maps.
-   **Google Maps API:** Maps display, geocoding, Places address autocomplete, Distance Matrix API.
-   **OpenAI API:** AI transcription (gpt-4o-mini-transcribe) and generation (GPT-5.2).
-   **AIML API:** Multi-model AI access (GPT-5.2, Claude Sonnet 4.6, DeepSeek, Gemini 2.5 Pro, o3, Llama 4).
-   **Stripe:** Payment processing.
-   **RingCentral API:** Telephony integration.
-   **Recharts:** React charting library.
-   **helmet:** Security middleware.
-   **express-rate-limit:** API rate limiting.
-   **express-validator:** Input validation.
-   **hpp:** HTTP Parameter Pollution protection.
-   **yt-dlp:** YouTube audio/video download tool (system dependency) for MiroBrain URL learning.
-   **Open-Meteo API:** Free weather data and geocoding for MiroBrain (no API key required).