# MIRODATA

## Overview
MIRODATA is a comprehensive lead management web application designed for Mirola Enterprises. Its primary goal is to improve operational efficiency, data quality, and decision-making by centralizing lead processing, offering robust organizational tools, and consolidating all key operational data. The platform features spreadsheet-like data editing, automated CSV screening, intelligent duplicate detection, and dedicated modules for managing sales, cleaning operations, partner relationships, and team performance, ultimately aiming to support diverse business functions and facilitate better insights across the enterprise.

## User Preferences
I want iterative development and detailed explanations of your thought process. Ask me before making any major changes.

## System Architecture
**Core Architectural Decisions & Features:**
-   **Frontend:** Built with React, TypeScript, and Vite, utilizing Wouter for routing, TanStack Query for state management, and Shadcn UI for components. The UI features a dark theme with red accents and white text.
-   **Backend:** Developed with Express.js, using session-based authentication with bcrypt, and PapaParse for CSV processing.
-   **Database:** PostgreSQL with Drizzle ORM.
-   **Access Control:** Implements Role-Based Access Control (RBAC) with granular permissions and account request workflows.
-   **Data Management:** Features section-based data organization, inline spreadsheet-like editing, configurable CSV operations, and a rules engine for data screening.
-   **Sheet Cleaner (Background Job):** CSV curation runs as a non-blocking background job (`server/cleaner-job-runner.ts`) with paginated row loading (500/page), batched DB writes (50/batch), `setImmediate()` event-loop yields, SSE progress broadcasting (`cleaner_job_progress` event), memory monitoring, cancellation support, and structured `[CLEANER]` logging. The HTTP endpoint returns immediately; progress is tracked via SSE + polling fallback.
-   **Duplicate Detection:** Multi-location-aware duplicate detection to segregate clean and flagged data.
-   **Hierarchical Data Organization:** Data sheets are organized into Collections with many-to-many relationships and navigated via a hierarchical sidebar grouped by STATES and BUSINESSES.
-   **Operational Modules:** Includes dedicated modules for Accounts, Partners, Complaints, Sales, and a Sales Calendar with timezone conversion.
-   **Team Management:** Manages a Nigerian Team hierarchy with differentiated access, misconduct tracking, and fired members management.
-   **Activity Monitoring:** Mirowatch provides comprehensive logging and a real-time feed of user actions.
-   **Partner Onboarding:** Features a questionnaire system with document uploads, a Partner Package System with e-signature, and an admin approval workflow.
-   **Geospatial Visualization (Miromap):** Displays operational points on Google Maps with color-coded markers and server-side geocoding with caching.
-   **Proposal PDF Generation:** Utilizes `pdf-lib` for generating shareable PDF proposals with a defined status flow, custom scheduling, and multiple price quotes. It integrates a wizard-based UI for generation and sending, with auto-save/resume via localStorage so users can refresh or close and continue where they left off. Proposals include salesperson assignment (visible to all users, falls back to user list when no salesperson profiles exist) and support for a second point of contact (POC2) with name, title, phone, and email.
-   **Meeting Outcome Tracking:** Allows tracking of meeting outcomes ("Held"/"Not Held") with notes, visible on the Sales Calendar and a dedicated "Not Held" tab.
-   **Duplicate Account Prevention:** Prevents duplicate cleaning accounts upon winning a walkthrough via facility name and address checks, offering options for new, previous, or inactive wins.
-   **Address Autocomplete:** Integrates Google Places API for address and business name autocomplete.
-   **Communication & AI Integration:**
    -   **Call Logging:** Modules for Sales, Nigerian, and Ops call logs with MP3 attachments, outcome tracking, and AI transcription/summarization. Recordings are stored in Object Storage and served via local disk caching with full byte-range support.
    -   **AI Transcription & Summarization:** Automatic transcription and AI-generated summaries for call recordings.
    -   **MiroBrain (AI Business Advisor):** A multi-model AI council chat interface (GPT-5.2, Claude Sonnet 4.6, DeepSeek) providing synthesized, permission-aware insights from a shared knowledge base.
    -   **Miroscrape (AI Lead Scraper):** AI-powered lead scraping with keyword expansion, validation, enrichment, quality scoring, and DM name extraction, running as optimized background jobs. Features persistent Multi-Zip jobs via `scrape_jobs` DB table with per-zip structured logging, crash-resilient resume capability, configurable concurrency (default 5, max 25 parallel zips), cross-zip deduplication cache, and server startup recovery that marks interrupted jobs as resumable. Includes crash-proofing: global HTTP fetch semaphore (30 max concurrent, 100 max queued), memory-aware backpressure (400/500/600MB thresholds for pause/degrade/abort), DB-based result reconstruction instead of in-memory accumulation, periodic health monitoring during active jobs, and emergency stop on uncaught exceptions. Enhanced with: `googleApiFetch()` wrapper providing exponential backoff retry (1s/2s/4s, 3 retries) with Retry-After header support, 15s per-request timeout, and semaphore protection for all Google API calls; circuit breaker (5 consecutive failures → 30s open, half-open probe, adaptive cooldown up to 120s); adaptive throttling (>30% error rate triggers progressive delays); `setImmediate()` event-loop yields between batches; structured logging (`[SCRAPE API]`, `[SCRAPE JOB]`, `[SCRAPE MEM]`, `[SCRAPE CB]`, `[SCRAPE THROTTLE]` prefixes); admin health endpoints (`/api/miroscrape/health`, `/api/miroscrape/api-health`) for real-time diagnostics; and Google API key/billing validation at scrape start.
-   **Real-time Features:** MiroChat uses Server-Sent Events (SSE) for typing indicators, read receipts, notifications, and setter feedback.
-   **Telephony Integration:** RingCentral integration for click-to-call, SMS, fax, call log/voicemail sync, automated transcription, and an analytics dashboard. Includes webhook support for real-time events (calls, SMS, voicemail, fax), API retry logic with exponential backoff, structured API logging, recording status verification, scope/permission validation, health diagnostics endpoint (`/api/ringcentral/health`), `RcError` class for human-readable frontend error messages, automatic webhook renewal (every ~60min), and `getConnectedUserIds` filtering to skip expired sessions. Enhanced with: telephony session polling (10s interval during active calls) for media state verification, stuck-call detection (hold/proceeding stuck >15s/60s) with auto-recovery and UI warnings, auto call recording when both parties connect, recording pause/resume controls, E.164 SMS validation with sender capability checks, carrier filtering/opt-out detection, dedicated health sub-endpoints (`/health/tokens`, `/health/media`, `/health/sms`), and structured lifecycle logging (`[RC CALL]`, `[RC SMS]`, `[RC RECORDING]` prefixes). ActiveCallBar shows recording indicator, media warnings (yellow bar), and "Fix Audio" recovery button.
-   **Billing & Payments:** Stripe-powered automated billing and a Nigerian Payment Tracker.
-   **Task Management:** Admin-assigned task system with priorities, due dates, status tracking, and SSE notifications.
-   **User Preferences:** A per-user preference system for notification sounds, accessible via a dedicated preferences page.
-   **Daily Reports:** A Nigerian team daily report submission system with admin oversight and statistics.
-   **HR Interviews Module:** Allows uploading interview recordings with candidate metadata, featuring AI transcription/summarization, and chunked uploads for large files to Object Storage.
-   **HR Application Screener:** Multi-job applicant screening module supporting manual Google Sheets TSV paste import, repeatable batch imports, per-job question schema mapping, AI-powered 1-10 scoring with customizable rubrics, duplicate detection (email/phone), single-job and cross-job screening views, and comprehensive filtering (status, rating, location, gender, batch). Tables: `screener_jobs`, `screener_rubrics`, `screener_batches`, `screener_applicants`. Route: `/admin/application-screener`.
-   **Alert Systems:** Zero-Booking Alert System and Setter Idle Alert System to notify about team performance.
-   **Account Assignment:** Cleaning accounts can be assigned to either a Partner or a US Team Member.
-   **Geo-Tagging for US Team Members:** US team members have geo-fenced Start/End Clean controls on assigned accounts.
-   **Final Walkthroughs:** Video upload functionality to Replit Object Storage with chunked uploads, an approval workflow, FFmpeg transcoding, and geo-verification.
-   **Unified Video Serving:** A single utility handles serving all videos from disk or Object Storage with range support.
-   **Clean Session Enforcement:** Active cleans are ended only by submitting a final walkthrough with server-side geo-verification.
-   **Mobile Sidebar Auto-Close:** Mobile-specific UX improvement for sidebar navigation.
-   **Partner Activity Notifications:** Configurable real-time SSE notifications for partner actions.
-   **Security & Performance:** Backend includes security middleware (helmet, express-rate-limit, hpp) and optimized scraping processes.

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