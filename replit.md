# MIRODATA

## Overview
MIRODATA is a comprehensive lead management web application designed for Mirola Enterprises. Its primary goal is to improve operational efficiency, data quality, and decision-making by centralizing lead processing, offering robust organizational tools, and consolidating all key operational data. The platform features spreadsheet-like data editing, automated CSV screening, intelligent duplicate detection, and dedicated modules for managing sales, cleaning operations, partner relationships, and team performance. MIRODATA aims to support diverse business functions and facilitate better insights across the enterprise.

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
-   **Role-Based Access Control (RBAC):** Granular permissions for sections, subsections, and tables (NONE/VIEW/EDIT), including account request workflows.
-   **Data Management:** Section-based data organization, inline spreadsheet-like editing, configurable CSV operations, and a configurable screening rules engine.
-   **Duplicate Detection:** Multi-location-aware duplicate detection for segregating clean and flagged data.
-   **Collections System:** Categorizes data sheets using many-to-many relationships.
-   **Hierarchical Data Sheet Navigation:** Sidebar organizes sheets in two views — **STATES** (grouped by state abbreviation, e.g., NJ → all sheets for NJ) and **BUSINESSES** (grouped by business type, e.g., Daycare → all daycare sheets across states). Same sheets appear in both views. State normalization via `GET /api/state-abbreviations` endpoint. Context-aware sheet creation pre-fills state/businessType from the sub-group.
-   **Multi-Step Data Cleaning:** A Sheet Cleaner module for CSV data cleaning with anomaly checks.
-   **Operational Modules:** Dedicated modules for Accounts, Partners, Complaints, Sales, and Sales Calendar. Sales Calendar bookings store a source timezone with the walkthrough time; displayed times auto-convert to the viewer's local browser timezone.
-   **Team Management:** Manages Nigerian Team hierarchy (Executive, Commander, Agent) with differentiated access, Misconduct Tracker, and Fired Members management.
-   **Activity Monitoring:** Mirowatch provides comprehensive logging and a real-time feed of user actions.
-   **Partner Onboarding:** Features a questionnaire system with document uploads for US team partners and a Partner Package System with e-signature for account-specific onboarding. Admins can reverse a declined questionnaire to approve it after the fact.
-   **Geospatial Visualization (Miromap):** Displays operational points (buildings, cleaners, sales, team members) using Google Maps with color-coded markers. Server-side geocoding is utilized with an in-memory cache.
-   **Proposal PDF Generation:** Uses `pdf-lib` for generating proposals, sanitizing text to ASCII, and generating unique `proposalShareToken` for public sharing via WhatsApp. Includes a status flow (draft → proposal_ready → proposal_generated → sent → won/lost) with UI workflow gates. Supports custom free-text schedules for unconventional cleaning arrangements and multiple named price quotes per proposal (e.g., "3 days/week: $X" and "5 days/week: $Y"). The first quote serves as the primary price for backward compatibility. Consolidated "Generate Proposal" button runs PDF generation then email draft generation sequentially with progress labels ("Generating PDF..." → "Generating Email..."). Post-generation actions (view/edit email, WhatsApp send, mark sent) appear after completion. The Actions card uses a 4-step wizard flow: (1) Finish Proposal → (2) Generate Proposal & Email → (3) Review Email Draft (inline editing with "Looks Good" confirmation) → (4) Send via WhatsApp + Mark as Sent. Each step only becomes active after the prior step completes, with numbered indicators and green checkmarks for completed steps.
-   **Meeting Outcome Tracking:** Every booked meeting can be marked as "Held" or "Not Held" with optional notes. Meetings without outcomes remain on the dashboard as pending. The Sales Calendar shows color-coded outcome indicators (green=held, red=not held, amber=pending). A dedicated "Not Held" tab lists all meetings that didn't happen with reasons. Schema columns: `meeting_outcome`, `outcome_notes`, `outcome_marked_at`, `outcome_marked_by` on `sales_bookings`.
-   **Duplicate Account Detection:** Prevents duplicate cleaning accounts upon winning a walkthrough by checking facility name + address. Transfer dialog offers "New Win" (creates account) vs "Previous Win" (marks won without account creation) vs "Previously Held Account" (creates inactive account for historical tracking, marks walkthrough as lost) options.
-   **Address Autocomplete:** Integrates Google Places API for address and business name autocomplete in booking forms.
-   **Communication & AI Integration:**
    -   **Call Logging:** Modules for Sales, Nigerian, and Ops call logs with MP3 attachments, outcome tracking, and statistics. Includes AI transcription/summarization of recordings for Nigerian Follow-Up Log, and a Leader Call Review Tracker. Recordings stored in Object Storage (`.private/recordings/`) for persistence across deployments, with range-request streaming for seeking support and local disk fallback.
    -   **AI Call Transcription & Summarization:** Automatic transcription (OpenAI) and AI-generated summaries (GPT-5.2) for call recordings, including video-to-audio conversion.
    -   **MiroBrain (AI Business Advisor):** A multi-model AI council chat interface (GPT-5.2, Claude Sonnet 4.6, DeepSeek) for synthesized insights. Features a shared knowledge base (processing audio/video, text, images, PDFs, spreadsheets, presentations, code, web content, YouTube). It uses a "Teacher/Student" permission model for knowledge base management and provides permission-aware personalization via user context in system prompts. Context budgeting is implemented with token estimation and truncation. Role-aware topic restrictions prevent the AI from discussing business areas the user doesn't have access to (e.g., appointment setters only get appointment-setting advice, not revenue/account information).
    -   **Miroscrape (AI Lead Scraper):** AI-powered lead scraping (OpenAI GPT-5.2, Google Places API) with keyword expansion, business-type validation, contact enrichment, geo-verification, AI quality scoring, and DM name extraction. Runs as background jobs with a batch queue system. Optimized with: ZIP_CONCURRENCY=10 (parallel zip processing), single-pass unified enrichment (website pages fetched once and cached for both regex extraction and AI analysis), concurrent AI validation batches, and geocode caching.
-   **Real-time Features:** MiroChat with Server-Sent Events (SSE) for typing indicators, read receipts, notifications, and setter feedback.
-   **Telephony Integration:** RingCentral integration for click-to-call, SMS, fax, call log sync, voicemail sync, and automated transcription/summarization. Auto-syncs every 5 minutes (calls, SMS, voicemail, fax) and links call logs to relevant entities. Features persistent sessions with proactive token refresh, session-expired notifications, call recording notifications to admins/setter leaders, SMS conversation threading with chat-style UI, digital fax support (send/receive with file attachments), and a comprehensive analytics dashboard with Recharts charts (daily volume, direction breakdown, call results, hourly distribution).
-   **Billing & Payments:** Stripe-powered automated billing system and a Nigerian Payment Tracker with Former Team Members support (for tracking payments to people who worked before the system existed).
-   **Task Management:** Admin-assigned task system with priorities, due dates, status tracking, and watcher notifications via SSE. Pending tasks are prominently displayed on the dashboard with overdue alerts, priority color-coding, and task count badges in sidebar navigation.
-   **User Preferences:** Per-user preference system (`user_preferences` table) with notification sound settings (bell/chime/ping, enable/disable). Accessible via gear icon in sidebar footer at `/preferences`.
-   **Daily Reports:** Nigerian team daily report submission system with admin oversight and statistics. Configurable per-member work days for report schedules. "Missing Today" only counts members who have previously submitted at least one report and are scheduled for the current day.
-   **HR Interviews Module:** Upload interview video/audio recordings with candidate metadata (name, age, gender, city, state, phone, email, position, notes). Automatic AI transcription (OpenAI Whisper) and summarization (GPT-5.2 with HR-specific prompts). Videos stored in Object Storage at `.private/hr-interviews/`. Searchable/filterable by candidate attributes. Permission-gated under ADMIN virtual section > hr_interviews subsection (uses `checkVirtualSectionAccess`). Frontend shows error state on 403 instead of white screen. Supports chunked uploads for large files (>50MB) via init-upload/upload-chunk/complete-upload endpoints with 5MB chunks, retry logic, and progress bar UI.
-   **Zero-Booking Alert System:** Alerts setter leaders and individual setters about zero bookings with motivational/serious dashboard banners.
-   **Setter Idle Alert System:** Server-side checks for idle Nigerian appointment setters, logging alerts in Mirowatch and notifying admins via SSE.
-   **Account Assignment:** Cleaning accounts can be assigned to either a Partner or a US Team Member (mutually exclusive).
-   **Geo-Tagging for US Team Members:** US team members have geo-fenced Start Clean/End Clean controls on assigned accounts (150m radius) with geo-verification required for final walkthrough uploads.
-   **Final Walkthroughs:** Video upload functionality supporting partners or US team members, with Replit Object Storage for persistent video storage (survives deployments) and chunked uploads for large files (>50MB). Includes approval/denial workflow with review notes, approval statistics per submitter, on-demand FFmpeg transcoding for `.mov` to `.mp4` browser compatibility, and automatic migration of legacy disk-stored videos to object storage on first access. GCS integrity validation disabled (`validation: false`) to prevent checksum mismatch auto-deletes on large video uploads. Retry logic (2 attempts) on storage writes with detailed error logging.
-   **Clean Session Enforcement:** No standalone "End Clean" button — the only way to end an active clean is by submitting a final walkthrough, which auto-ends the clean and records duration. Server-side geo-verification (150m) enforced on all walkthrough upload paths (standard, chunked, partner) for non-admin users.
-   **Mobile Sidebar Auto-Close:** On mobile devices, tapping any sidebar navigation item automatically closes the sidebar drawer so the user can see the navigated page immediately.
-   **Partner Activity Notifications:** Configurable per-event-type notification subscriptions (questionnaire submitted, walkthrough uploaded, clean started/ended). Admins assign which team members receive real-time SSE notifications when partners perform actions. Managed via `partner_notification_preferences` table with toggle matrix UI on the Partners page.
-   **Partner Questionnaire:** Features session expiry detection and scroll-to-field validation.
-   **Security & Performance:** Backend includes security middleware (helmet, express-rate-limit, hpp) and optimized scraping processes.

## External Dependencies
-   **Vite:** Frontend build tool.
-   **Wouter:** Frontend routing library.
-   **TanStack Query:** Data fetching and caching library.
-   **Shadcn UI:** UI component library.
-   **Express.js:** Backend web framework.
-   **bcrypt:** Password hashing library.
-   **express-session:** Session management middleware with PostgreSQL store.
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
-   **yt-dlp:** YouTube audio/video download tool.
-   **Open-Meteo API:** Free weather data and geocoding.