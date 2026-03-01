# MiroScrape — Complete Recreation Prompt

This document contains the full architecture, logic, and implementation details needed to recreate MiroScrape as a standalone Replit application.

---

## Overview

MiroScrape is an AI-powered lead scraping tool that finds businesses via Google Places API, validates them with AI, enriches them with contact info (email, DM name, socials) from websites and Google reviews, scores lead quality, and saves structured results to a database. It supports single-zip, multi-zip (background jobs), and batch queue modes with full crash-resilience, resume capability, and real-time progress streaming.

---

## Tech Stack

- **Frontend**: React + TypeScript + Vite, Shadcn UI, TanStack Query, Wouter
- **Backend**: Express.js + TypeScript
- **Database**: PostgreSQL + Drizzle ORM
- **AI**: OpenAI API (GPT-4o-mini for enrichment, GPT-5.2 for keyword expansion), AIML API (DeepSeek for validation)
- **External APIs**: Google Places API (New + Legacy), Google Geocoding API
- **Real-time**: Server-Sent Events (SSE) for progress streaming

---

## Database Schema

### 1. `scrape_sessions`
Tracks individual scraping sessions (one per zip code).

```sql
id              SERIAL PRIMARY KEY
userId          INTEGER REFERENCES users(id)
state           TEXT          -- US state abbreviation (e.g. "NJ")
zipCode         TEXT          -- 5-digit zip code
businessType    TEXT          -- e.g. "daycare", "gym"
expandedKeywords TEXT[]       -- AI-generated keyword list
totalResults    INTEGER
status          TEXT DEFAULT 'running'  -- running | completed | failed
createdAt       TIMESTAMP DEFAULT NOW()
```

### 2. `scraped_leads`
Stores extracted business data per session.

```sql
id              SERIAL PRIMARY KEY
sessionId       INTEGER REFERENCES scrape_sessions(id)
businessName    TEXT
address         TEXT
city            TEXT
state           TEXT
zipCode         TEXT
phone           TEXT
email           TEXT
website         TEXT
dmName          TEXT          -- Decision Maker first name
instagram       TEXT
facebook        TEXT
linkedin        TEXT
source          TEXT DEFAULT 'google_places'
placeId         TEXT          -- Google Place ID (for dedup)
rating          REAL
totalRatings    INTEGER
businessStatus  TEXT          -- OPERATIONAL, CLOSED_PERMANENTLY, etc.
googleTypes     TEXT          -- Comma-separated Google place types
qualityScore    INTEGER       -- 1-10 computed score
createdAt       TIMESTAMP DEFAULT NOW()
```

### 3. `scrape_queue`
Manages batch queue items (sequential task execution).

```sql
id              SERIAL PRIMARY KEY
userId          INTEGER REFERENCES users(id)
state           TEXT
zipCodes        TEXT[]
businessType    TEXT
status          TEXT DEFAULT 'pending'  -- pending | running | completed | failed | stopped
priority        INTEGER
jobId           TEXT          -- Links to scrape_jobs
sessionIds      INTEGER[]
totalResults    INTEGER
error           TEXT
createdAt       TIMESTAMP DEFAULT NOW()
startedAt       TIMESTAMP
completedAt     TIMESTAMP
```

### 4. `scrape_jobs`
Tracks large multi-zip background jobs with per-zip progress.

```sql
id              SERIAL PRIMARY KEY
userId          INTEGER REFERENCES users(id)
state           TEXT
businessType    TEXT
zipCodes        TEXT[]        -- All zip codes in this job
completedZips   TEXT[]        -- Successfully completed zips
failedZips      TEXT[]        -- Permanently failed zips
sessionIds      INTEGER[]     -- One session ID per completed zip
totalResults    INTEGER
duplicatesRemoved INTEGER
status          TEXT          -- running | completed | failed | paused | stopped
concurrency     INTEGER       -- User-chosen parallel zip count
error           TEXT
zipLogs         JSONB         -- Per-zip structured logs [{zip, status, startTime, endTime, leadsFound, error, sessionId}]
startedAt       TIMESTAMP
completedAt     TIMESTAMP
createdAt       TIMESTAMP DEFAULT NOW()
```

### 5. `keyword_feedback`
Stores user feedback on AI-generated keywords to improve future expansions.

```sql
id              SERIAL PRIMARY KEY
businessType    TEXT
keyword         TEXT
useful          BOOLEAN
userId          INTEGER REFERENCES users(id)
createdAt       TIMESTAMP DEFAULT NOW()
```

---

## Architecture Overview

### Pipeline (per zip code)

```
1. AI Keyword Expansion (one-time per job)
   └── GPT-5.2 generates 5-10 search terms from business type
       Input: "daycare"
       Output: ["daycare", "child care center", "preschool", "nursery", "early learning center", ...]

2. Geocode Zip Code
   └── Google Geocoding API → lat/lng coordinates
       Fallback: Places API text search if geocoding fails

3. Search Google Places (per keyword)
   ├── Try New Places API first (places:searchText)
   │   Field mask: id, displayName, formattedAddress, location, phone, website, rating, reviews, types, addressComponents
   │   Location bias: circle around zip center, 24,140m (~15 miles) radius
   │   Max 20 results per keyword
   │
   └── Fallback to Legacy Text Search API if New API not enabled
       Supports pagination (up to 3 pages via next_page_token, 2s delay between pages)
       + getPlaceDetails for each result (to get phone, reviews, etc.)

4. Deduplication
   └── By Google Place ID (per-zip) + business_name|phone key (cross-zip)

5. Filtering Pipeline
   ├── Remove CLOSED_PERMANENTLY businesses
   ├── Geo-filter: Remove leads >15 miles from zip center
   ├── Zip prefix filter: Lead's zip must start with search zip
   └── Google Type pre-filter: Remove leads whose Google types don't match expected category

6. AI Validation (DeepSeek)
   └── Batches of 25 leads validated against business type
       Checks: name match, phone validity, business activity, confidence (high/medium/low)
       Low-confidence non-matches are removed

7. Enrichment (per lead, batches of 10)
   ├── Website scraping (homepage + contact/about/team pages)
   │   ├── Regex extraction: emails, DM names, socials (Instagram, Facebook, LinkedIn)
   │   └── AI extraction (GPT-4o-mini): when regex finds nothing
   │
   ├── Google Review analysis
   │   ├── Owner response signature extraction ("Thanks! - John")
   │   └── Self-identifying reviewers ("my business", "I own")
   │
   └── LinkedIn profile scraping (owner/founder name extraction)

8. Quality Scoring (1-10)
   Base: 5
   +1: rating ≥ 4.5 | +0.5: rating ≥ 4.0 | -1: rating < 3.0
   +1: 50+ ratings | +0.5: 10+ ratings | -0.5: 0 ratings
   +1: has email | +0.5: has DM name | +0.5: has phone | +0.5: has website
   +0.5: high AI confidence | -1: low confidence
   +0.5: within 3 miles | -0.5: over 10 miles
   -1: CLOSED_TEMPORARILY

9. Save to Database
   └── Sort by quality score descending, bulk insert to scraped_leads
```

---

## Stability & Crash-Proofing Systems

### Global Fetch Semaphore
- Max 30 concurrent HTTP requests across all jobs
- Queue depth: 100 (rejects with error if exceeded)
- Applied to ALL outgoing requests (Google API + website fetching)

### Google API Fetch Wrapper (`googleApiFetch`)
All Google API calls go through this wrapper which provides:
- **Exponential backoff retry**: 1s → 2s → 4s (3 retries) for HTTP 429/500/502/503
- **Retry-After header support**: Respects Google's suggested retry delay (capped at 10s)
- **15-second timeout**: AbortController per request
- **Semaphore integration**: Uses the global fetch slot system
- **Structured logging**: `[SCRAPE API]` prefix with request label

### Circuit Breaker
State machine: Closed → Open → Half-Open → Closed

- **Closed** (normal): All requests pass through. Track consecutive failures.
- **Open** (tripped): After 5 consecutive failures, reject all requests for 30s. Log `[SCRAPE CB] CIRCUIT_OPEN`.
- **Half-Open** (probe): After cooldown, allow 1 request. Success → Closed. Failure → Open with doubled cooldown.
- Cooldown: 30s base, doubles on repeated failures, max 120s.

### Adaptive Throttling
Sliding 60-second window tracking success/failure rates:
- Error rate > 30%: Add 500ms delay between requests, log `[SCRAPE THROTTLE] DEGRADED`
- Error rate > 50%: Double delay (up to 2s max)
- Error rate < 10%: Remove delay, log `[SCRAPE THROTTLE] NORMAL`

### Memory Backpressure (in multi-zip job runner)
Monitors heap usage between zip batches:
- **300MB warn**: Pause 5s for GC, cap concurrency at 3
- **400MB degrade**: Force concurrency to 1 (sequential)
- **500MB abort**: Graceful stop, save partial results, clear fetch queue
- **GC between batches**: `global.gc?.()` + 1s pause after every batch
- Requires `--expose-gc` Node.js flag

### Event-Loop Yields
`setImmediate()` yields inserted between:
- Keyword search batches
- AI validation batches
- Enrichment batches

This prevents CPU monopolization during large scrapes.

---

## Multi-Zip Background Job System (`scrape-jobs.ts`)

### Job Lifecycle
```
createJob(userId, state, zipCodes, businessType, concurrency)
  → runJob(jobId)
    → expandKeywords (one-time)
    → for each batch of zips (batch size = concurrency):
        → memory check (warn/degrade/abort)
        → Promise.allSettled(batch.map(processZip))
        → global.gc() + 1s pause
        → retry failed zips (one retry pass)
    → cross-zip deduplication
    → buildResult from DB (reconstruct, don't accumulate in memory)
    → finishJob(completed/stopped/failed)
```

### Per-Zip Processing (`processZip`)
```
1. Create scrape_session in DB
2. Call runScrape(sessionId, state, zip, businessType, userId, onProgress, preExpandedKeywords)
3. On success: record completed zip + session ID
4. On failure: log error, record in zipLogs, add to failedZips
5. 120-second timeout via Promise.race
```

### Concurrency Control
- User selects concurrency: 1, 2, 3, 5, 10, 15, or 20 (default: 3)
- Backend enforces max of 20
- Memory-aware degradation can reduce concurrency at runtime

### Resume / Crash Recovery
- On server startup: `markInterruptedJobsAsPaused()` finds all "running" jobs in DB and marks them "paused"
- Users can resume paused jobs from the UI
- Resume: filters out already-completed zips, seeds cross-zip dedup cache from existing sessions, continues

### Result Reconstruction
Results are NOT accumulated in memory. After all zips complete:
- `buildResultFromDB()`: iterates all session IDs, loads leads from DB, deduplicates by `businessName|phone` key
- Returns unified result set with stats

### Batch Queue System
For running multiple state+zip combinations sequentially:
- Queue items stored in `scrape_queue` table
- `startQueueForUser()`: picks next pending item, creates a job, runs it
- On job completion: marks queue item done, auto-starts next pending item
- Items can be stopped mid-execution (partial results saved)

---

## API Endpoints

### Single Zip Search
```
POST /api/miroscrape/search
Body: { state, zipCode, businessType }
Response: { sessionId } (SSE stream for progress)
```

### Multi-Zip Search (Background Job)
```
POST /api/miroscrape/multi-search
Body: { state, zipCodes: string[], businessType, concurrency? }
Response: { jobId, dbJobId }
```

### Job Status & Streaming
```
GET /api/miroscrape/jobs/:jobId/status
GET /api/miroscrape/jobs/:jobId/stream    (SSE)
POST /api/miroscrape/jobs/:jobId/stop
```

### Active & Resumable Jobs
```
GET /api/miroscrape/jobs/active
GET /api/miroscrape/jobs/resumable
POST /api/miroscrape/jobs/:dbJobId/resume
GET /api/miroscrape/jobs/:dbJobId/logs    (per-zip logs)
```

### Search History
```
GET /api/miroscrape/sessions
GET /api/miroscrape/sessions/:id
DELETE /api/miroscrape/sessions/:id
```

### Save to Data Sheet
```
POST /api/miroscrape/save-to-sheet
Body: { sessionId | jobId, tableId?, newTableName?, sectionId? }
```

### Keyword Feedback
```
POST /api/miroscrape/keyword-feedback
Body: { businessType, keyword, useful }
```

### Batch Queue
```
GET /api/miroscrape/queue
POST /api/miroscrape/queue
Body: { tasks: [{ state, zipCodes, businessType }] }
DELETE /api/miroscrape/queue/:id
POST /api/miroscrape/queue/:id/stop
```

### Health & Diagnostics (Admin)
```
GET /api/miroscrape/health
Returns: { circuitBreaker, throttle, apiStats, fetchQueueDepth, memory, activeJobs, jobCounts }

GET /api/miroscrape/api-health
Returns: { geocodingOk, placesOk, billingOk, errors[] }
```

---

## Frontend UI (`miroscrape.tsx`)

### Three Tabs
1. **Single Zip**: State dropdown + zip code input + business type → immediate results
2. **Multi-Zip**: State + textarea for bulk zip paste + business type + concurrency selector → background job with progress polling
3. **Batch Queue**: Build a list of tasks (state + zips + business type), submit as queue → sequential execution

### Key UI Features
- Real-time progress bar (SSE for single, polling every 2s for multi/batch)
- Elapsed time display
- Per-zip log viewer (expandable)
- Resume button for paused/crashed jobs
- Stop button (saves partial results)
- Search history list with view/delete
- Results table with all lead columns
- "Save to Sheet" modal (pick existing table or create new one)
- AI keyword expansion feedback (useful/not useful per keyword)
- Concurrency selector: 1, 2, 3, 5, 10, 15, 20 (default 3)

### Zip Code Parsing
```typescript
function parseZipCodes(input: string): string[] {
  return input
    .split(/[,\n\r\t\s]+/)
    .map(z => z.trim().replace(/\D/g, ""))
    .filter(z => z.length >= 3 && z.length <= 5)
    .map(z => z.padStart(5, "0"));
}
```

---

## Key Implementation Details

### Google Type Categories
Used for pre-filtering leads by expected business type:
```
food, fitness, medical, education, childcare, automotive, retail, beauty,
lodging, finance, legal, realestate, cleaning, construction, religious, entertainment
```
Each category maps to specific Google place types (e.g., fitness → gym, health, fitness_center, yoga_studio, etc.)

### Email Extraction
- Regex-based extraction from HTML
- Filters out junk emails (sentry, wixpress, googleapis, schema.org, etc.)
- Filters file extensions (.png, .jpg, .css, .js)
- Prioritizes info@, contact@, hello@, admin@, office@

### DM Name Extraction (Multi-Layer)
1. **Regex from website HTML**: Owner/founder/CEO patterns with name capture groups
2. **Google Review owner responses**: Signature patterns ("Thanks! - John", "- Mike, Owner")
3. **Self-identifying reviewers**: Reviews containing "my business", "I own"
4. **AI extraction (GPT-4o-mini)**: Processes combined website + review content
5. **LinkedIn**: Extracts founder/owner names from LinkedIn company/profile pages
6. All names are validated (capitalization, length, not HTML/CSS terms) and reduced to first name only

### Social Media Extraction
- Instagram: Regex for instagram.com/{handle}, filters out system pages (explore, reels, etc.)
- Facebook: Regex for facebook.com/{page}, filters system pages (sharer, login, etc.)
- LinkedIn: Regex for linkedin.com/company/{name} or linkedin.com/in/{name}

### Website Scraping
- Fetches homepage + up to 2 additional pages (contact, about, team, etc.)
- Discovers pages via HTML link href matching (contact|about|team|staff|leadership|owner patterns)
- 5-second timeout per page
- User-Agent spoofing for compatibility
- HTML stripped to text for AI processing (removes script, style, nav, footer, header tags)

---

## Structured Logging Prefixes

```
[SCRAPE API]      — Google API calls, retries, enrichment
[SCRAPE JOB]      — Job lifecycle (start, complete, fail, stop, resume)
[SCRAPE ZIP]      — Per-zip progress
[SCRAPE CB]       — Circuit breaker state changes
[SCRAPE THROTTLE] — Throttling state changes
[SCRAPE MEM]      — Memory monitoring and warnings
```

---

## Node.js Runtime Requirements

```bash
node --expose-gc --max-old-space-size=768 server/index.ts
```

- `--expose-gc`: Enables `global.gc()` for explicit garbage collection between zip batches
- `--max-old-space-size=768`: Caps V8 heap at 768MB to force more aggressive GC

---

## Environment Variables Required

```
GOOGLE_MAPS_API_KEY     — Google Cloud API key with Geocoding API + Places API (New) enabled + billing active
AIML_API_KEY            — AIML API key for DeepSeek validation model
OPENAI_API_KEY          — OpenAI API key for GPT keyword expansion and enrichment
DATABASE_URL            — PostgreSQL connection string
```

---

## Google Cloud Console Setup

Enable these APIs:
1. **Geocoding API** — for zip code → lat/lng
2. **Places API (New)** — primary search (preferred)
3. **Places API** (Legacy) — fallback search
4. Billing must be active on the project

---

## Storage Interface Methods Needed

```typescript
// Sessions
createScrapeSession(data): Promise<ScrapeSession>
getScrapeSession(id): Promise<ScrapeSession | null>
updateScrapeSession(id, updates): Promise<ScrapeSession | null>
getScrapeSessions(userId?): Promise<ScrapeSession[]>
deleteScrapeSession(id): Promise<void>

// Leads
createScrapedLead(data): Promise<ScrapedLead>
createScrapedLeads(data[]): Promise<void>  // bulk insert
getScrapedLeads(sessionId): Promise<ScrapedLead[]>
deleteScrapedLeads(sessionId): Promise<void>

// Jobs
createScrapeJob(data): Promise<ScrapeJob>
updateScrapeJob(id, updates): Promise<ScrapeJob | null>
getScrapeJob(id): Promise<ScrapeJob | null>
getPausedScrapeJobs(): Promise<ScrapeJob[]>

// Queue
createScrapeQueueItem(data): Promise<ScrapeQueueItem>
updateScrapeQueueItem(id, updates): Promise<ScrapeQueueItem | null>
getScrapeQueueItems(userId?): Promise<ScrapeQueueItem[]>
deleteScrapeQueueItem(id): Promise<void>

// Keyword Feedback
getKeywordFeedback(businessType): Promise<{keyword, useful}[]>
createKeywordFeedback(data): Promise<void>
```
