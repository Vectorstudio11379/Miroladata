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
-   **Miromap:** Admin-only Google Map display for visualizing various operational points (buildings, cleaners, sales, meetings, team members) with color-coded markers.
-   **Address Autocomplete:** Google Places-powered address autocomplete integrated across all relevant forms.
-   **Sales Follow-Up Log:** Call logging for sales reps with MP3 recording attachments, outcome tracking, follow-up scheduling, and statistics. Includes automated mileage calculation for walkthroughs using Google Maps Distance Matrix API.
-   **Ops Call Log:** Call logging for operations with clients and partners, including MP3 attachments, categorization, and a comprehensive statistics dashboard.
-   **AI Call Transcription & Notes:** Automatic transcription of MP3 recordings (OpenAI gpt-4o-mini-transcribe) with AI-generated key points and next steps summaries (gpt-5.2) via Replit AI Integrations, processed asynchronously.
-   **Partner Package System:** Account-specific onboarding packages for partners (video tours, agreements, info graphics) that must be completed before dashboard access. Includes HTML5 Canvas e-signature.
-   **Final Walkthroughs:** System for partners to upload post-cleaning MP4 walkthrough videos, viewable by admins.
-   **MiroBrain (AI Business Advisor):** AI-powered chat interface (OpenAI gpt-5.2 via Replit AI Integrations) providing insights and strategies based on real-time app data.
-   **Miroscrape (AI Lead Scraper):** AI-powered lead scraping tool (OpenAI gpt-5.2, Google Places API) that finds businesses based on location and type, with intelligent keyword expansion and results displayed in a sheet format.
-   **Automated Billing System:** Stripe-powered billing for cleaning accounts with configurable schedules, one-time charges, and full transaction history.
-   **MiroChat Real-Time Features:** Enhanced chat with Server-Sent Events (SSE) for typing indicators, read receipts, and real-time notifications.
-   **Nigerian Payment Tracker:** Full payment logging system for US and Nigerian regions with receipt uploads, categorization, currency selection, and comprehensive interactive statistics using Recharts.
-   **Nigerian Team Privacy:** Granular privacy controls ensuring only relevant information is visible based on hierarchy level.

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