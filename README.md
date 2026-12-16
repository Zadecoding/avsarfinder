# AvsarFinder — Every Opportunity. One Destination.

**AvsarFinder** is India's Universal Government Opportunity Discovery Engine. Citizens enter their educational qualifications and basic eligibility details once, and AvsarFinder continuously discovers, monitors, parses, and deterministically matches relevant government jobs, welfare schemes, scholarships, apprenticeships, fellowships, and research grants across Central Ministries, all 28 States, all 8 Union Territories, PSUs, and public universities.

## Key Capabilities

1. **Unlimited Dynamic Source Registry (No Hardcoded Limits)**:
   - Discovers new `.gov.in`, `.nic.in`, `.ac.in`, and authorized portals via configurable search APIs, outbound official link graphs, XML sitemaps, RSS/Atom feeds, Open Government Data India (`data.gov.in`), and API Setu.
   - Tracks parent-child `source_relationships` and auto-promotes validated official domains.
2. **Deterministic 4-Tier Eligibility Engine**:
   - Evaluates education level, stream/degree, marks percentage, exact age at cutoff, explicit category age relaxation, state/domicile, gender, family income ceiling, experience, and additional certifications.
   - Classifies into **Eligible**, **Potentially Eligible**, **Requires More Info**, or **Not Eligible** with criterion-by-criterion explanations and never assumes eligibility from missing data.
3. **Natural Language & Full-Text Search**:
   - Converts natural language queries (e.g., *"Show me all government opportunities available for a 12th pass student in Bihar"*) into structured filters backed by PostgreSQL `tsvector` + `pg_trgm` indexes.
4. **Security & Crawling Ethics**:
   - Strict SSRF protection (blocks loopback, private IPs, cloud metadata, and unsafe redirects), `robots.txt` compliance, per-host rate limiting, CAPTCHA/anti-bot respect (never bypasses challenges), and prompt-injection sanitization for untrusted webpages and PDFs.
5. **Freshness & Transparency**:
   - Displays publication date, deadline, last checked timestamp, verification status, change version history (`opportunity_versions`), and direct official source links.
6. **Configurable Google AdSense Architecture**:
   - Policy-compliant placements managed from the Super Admin panel; never injected inside qualification forms or eligibility breakdown blocks; no fabricated publisher IDs.

## Local Development

```bash
npm install
cp .env.example .env.local
# Configure Supabase and desired Search/Gov API keys in .env.local
npm run dev
```

## Quality Checks

```bash
npm run typecheck
npm run test
npm run lint
npm run build
```

See [DEPLOYMENT.md](./DEPLOYMENT.md) for Supabase SQL migrations, search provider setup, admin bootstrapping, and Vercel deployment instructions.
