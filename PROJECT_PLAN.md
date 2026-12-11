# Free Zone Licensing & Services Platform — Development Plan

**Status:** planning only. No development has started.
**Prepared:** 10 Dec 2026
**Based on:** `UAE Free Zone — System & Flow Understanding.pdf` (review of the public site, the customer portal and the staging admin) and the admin screenshots in `screenshot/`.

---

## 1. What we are building

One platform with four front ends that share one backend:

| App | Users | Purpose |
| --- | --- | --- |
| **Customer portal** | Founders, company users, employees | Form a company, raise and pay for requests, track them, download documents |
| **Partner portal** | Channel partners (consultants) | File requests for their clients, track commissions |
| **Back-office admin** | Free zone staff (licensing, compliance, PRO, finance, mPlus, sales) | Work task queues, approve, issue documents, configure the platform |
| **Public APIs** | The marketing website | Activity search, name check, cost calculator, document QR verification |

**Core idea:** everything a customer does is a **request**. A request runs through a configurable **process** made of **stages**. Each stage creates **tasks** for a staff **queue**. Build this engine once, and each new service (visa renewal, name change, PO box and so on) becomes configuration rather than new code.

### Guiding principles

1. **Configure, don't code.** Services, forms, fees, stages, statuses, templates and notifications live in the database and are edited in the admin.
2. **One company record.** The licence, shareholders, visas, documents and requests all hang off one company.
3. **Pay, then fulfil.** Every request has a price. Payment, or a verified bank transfer, releases it to the back office.
4. **Audit everything.** Every state change, task action, data edit and integration call is logged with who, when and before/after values.
5. **Bilingual from day one.** English and Arabic, with right-to-left (RTL) layouts.
6. **UAE data residency.** All data and files are stored in a UAE cloud region.
7. **Integrations behind adapters.** Every external system first has a manual fallback, where staff type in the result, so go-live never waits on a government API.

---

## 2. Recommended technology

**Recommendation:** TypeScript end to end, built as a **modular monolith**. That means one deployable backend, split internally into strict modules that can be pulled out into services later if needed. A team of about 8 moves fastest this way. It also keeps request, payment and company updates in one database transaction.

| Layer | Choice | Why |
| --- | --- | --- |
| Monorepo | **Turborepo + pnpm** | Customer, partner and admin apps and the API share types, UI components and validation rules |
| Frontend | **Next.js (React, TypeScript)** | Server rendering for the portals, a mature ecosystem, good i18n support |
| UI kit | **Tailwind CSS + shadcn/ui (Radix)** | Accessible components that you own and can brand; RTL through Tailwind logical properties |
| Data tables | **TanStack Table + TanStack Query** | Back-office grids with server-side filters, sorting and saved views |
| Admin CRUD speed-up | **Refine** (headless admin framework) | Generates the 40+ master-data screens (list, create, edit, show) with little code |
| Fixed forms | **React Hook Form + Zod** | The same Zod schemas validate on the client and the API |
| Admin-built forms | **JSON Schema forms**, rendered with our own components; a simpler **in-house builder** for the editor (decided over SurveyJS Creator) | The form builder is a core requirement: staff design service forms without developers |
| Backend | **NestJS** (Node.js, TypeScript) | Built-in modules, dependency injection, guards for role-based access control (RBAC), OpenAPI generation |
| Database | **PostgreSQL 16+** | Relational core, JSONB for dynamic form answers, full-text search and pg_trgm for activity search |
| ORM | **Prisma** (raw SQL for JSONB-heavy queries) | Typed queries, migrations |
| Workflow engine | **In-house process engine** (tables for process, stage, transition, task template, queue and SLA) | It matches the request, stage and task model one-to-one and is easy to expose in an admin builder. BPMN engines such as Camunda are heavier than this needs |
| Jobs and timers | **Redis + BullMQ** | SLA timers, reminders, renewals, retries on integration calls, PDF generation |
| Identity | **Keycloak** (OIDC) | Separate realms for customers, partners and staff; MFA; **UAE PASS** as an identity provider; staff single sign-on through Microsoft Entra ID |
| Files | **S3-compatible storage in a UAE region** + ClamAV scan + signed URLs | KYC documents need encryption at rest and short-lived links |
| Document output | **Handlebars HTML templates → PDF through Gotenberg** (headless Chromium) + QR codes | Staff edit templates in the admin; every issued document carries a verification QR code |
| E-signature | **UAE PASS digital signature** and/or **Adobe Acrobat Sign** | Signing the MoA and resolutions |
| Notifications | Email (Amazon SES or SMTP), SMS (a UAE gateway), **WhatsApp Cloud API**, in-app (WebSocket) | The channels customers can pick in their preferences |
| Reporting | In-app operational reports + **Metabase** (embedded) for graphical reports | Avoids hand-building 37 charts |
| Hosting | **AWS me-central-1 (UAE)** or **Azure UAE North**; containers on ECS Fargate or AKS | Data residency; managed Postgres and Redis |
| Infrastructure as code and CI/CD | **Terraform + GitHub Actions** | Repeatable dev, staging, UAT and production environments |
| Observability | **OpenTelemetry → Grafana (Loki, Tempo, Prometheus)** + **Sentry** | Traces through integrations, error alerts, SLA dashboards |
| Testing | Vitest/Jest, **Playwright** (end to end), **k6** (load) | The formation wizard and payment flows need end-to-end coverage |

> **If the team is stronger in PHP:** Laravel + Filament (admin) + Inertia/React is a reasonable alternative with the same architecture. Do not mix the two; pick one stack.

### Architecture

```mermaid
flowchart TB
  subgraph Front["Front ends (Next.js)"]
    CP[Customer portal]
    PP[Partner portal]
    AD[Back-office admin]
    WEB[Website widgets: activity search, calculator, QR verify]
  end

  subgraph API["NestJS modular monolith"]
    IAM[Identity & Access]
    MST[Masters]
    ENG[Process & Workflow Engine]
    FRM[Forms & Service Catalogue]
    FORM[Company Formation]
    CORP[Corporate Services]
    IMM[Employee & Immigration]
    PAY[Payments & Billing]
    DOC[Documents]
    CMP[Compliance & Risk]
    PRT[Partners]
    NTF[Notifications]
    RPT[Reporting]
    HUB[Integration Hub]
  end

  subgraph Data["Data (UAE region)"]
    PG[(PostgreSQL)]
    RD[(Redis / BullMQ)]
    S3[(Object storage)]
  end

  subgraph Ext["External systems"]
    UP[UAE PASS]
    PG2[Payment gateway]
    WC[World-Check One]
    BK[Banks: ENBD, Mashreq, Wio]
    GOV[GDRFA / ICP via GSB, DUL, FTA e-invoicing]
    CRM[Zoho CRM]
    WA[WhatsApp, SMS, email]
  end

  Front --> KC[Keycloak] --> API
  API --> Data
  HUB --> Ext
```

---

## 3. Module catalogue

Each module owns its tables and exposes services to the others only through defined interfaces. The phases in section 4 deliver these modules.

| # | Module | What it covers | Key entities |
| --- | --- | --- | --- |
| M01 | **Identity & Access** | Login, registration, email verification, MFA, UAE PASS, staff SSO, roles with parent and group, permissions, multiple users per company, staff availability and leave | User, Role, Permission, CompanyUser, StaffProfile, Leave |
| M02 | **Masters & reference data** | Activities, categories, divisions, approval authorities, countries, designations, legal forms, packages, holidays, enquiry types, bank lookups, KPIs | Activity, ActivityCategory, ApprovalAuthority, Country, Package, Holiday … |
| M03 | **Process & workflow engine** | Process definitions, stages, transitions, task templates, queues, auto-assignment, SLA and ageing, need-more-info loop, reopen, fast track, suspend and cancel | Process, Stage, Transition, Request, Task, Queue, SLA, ActivityLog |
| M04 | **Forms & service catalogue** | Form builder (JSON Schema), field permissions per stage, validations, service categories (Corporate, Employee, mPlus, Facility), service-to-process flows, initial process | Service, ServiceFlow, FormDefinition, FormVersion, Submission |
| M05 | **Customer portal shell** | Dashboard with start cards and widgets, request tracking table and filters, profile, preferences, manage users, zone bank details, help and support | — (uses M01, M03, M04) |
| M06 | **Company formation** | Name reservation, pre-approval, the 14-step formation wizard (Standard, Fawri, Redomiciliation), shareholders, directors, manager, UBO, nominee, visa allocation, office facility | Company, NameReservation, Shareholder, Director, Manager, UBO, LicenceActivity |
| M07 | **Back-office workspace** | Staff dashboard, task tabs (Open, Individual, Future, Unassigned, On hold, Closed), request page (details, submission, tasks, documents, notes, logs), request list row actions, cancellation queue, company register | — (UI over M03 and M06) |
| M08 | **Documents & templates** | Document, email and WhatsApp templates; automatic generation per stage; QR verification; generated, user and supporting documents; e-signature | Template, GeneratedDocument, DocumentVerification, SignatureEnvelope |
| M09 | **Payments & billing** | Fee rules, price matrix, promo codes, late fees, cart, invoices with VAT, receipts, gateway payments, bank transfer proof and verification, refunds, instalments and buy-now-pay-later, ERP export | FeeRule, PriceMatrix, Invoice, Payment, Refund, PromoCode |
| M10 | **Corporate services** | Renewals (reminders, grace period, fines), amendments (name, activity, shareholders, directors, manager, capital, address), NOCs and letters, branch or subsidiary, UBO register updates, liquidation and deregistration | Licence, Amendment, Renewal, Letter |
| M11 | **Employee & immigration** | Establishment card, visa quota, employees, visa new, renew and cancel, entry permit and change of status, medical and Emirates ID, dependants, return permit, GDRFA and ICP status | Employee, Visa, VisaQuota, EstablishmentCard, Dependant |
| M12 | **mPlus services & facilities** | Add-on catalogue (Core, Accounting, Residency, Assist, PRO tabs, about 40 services, all configured through M04), facility and meeting-room bookings | FacilityBooking (services are configuration) |
| M13 | **Partner portal & commissions** | Consultant companies and tiers, filing on behalf of clients, client list, commission rules, statements, payout tracking | Partner, PartnerTier, CommissionRule, CommissionStatement |
| M14 | **Compliance, risk & enforcement** | KYC review, World-Check screening and ongoing screening, risk scoring (country, activity, category), enhanced due diligence (EDD), security approval, violations, enforcement schedules, inspections | RiskProfile, ScreeningCase, Violation, Inspection |
| M15 | **Integration hub** | One adapter per external system, outbox and retries, webhooks, a call log per system, a secrets store | IntegrationCall, Webhook, Credential |
| M16 | **Notifications** | Event-driven email, SMS, WhatsApp and in-app messages, user channel preferences, template variables | Notification, Preference |
| M17 | **Reporting & analytics** | About 28 operational reports (turnaround times, queue time, KYC results, revenue per service) and about 37 graphical reports | Report views, Metabase dashboards |
| M18 | **CMS, help & support** | FAQs, tutorials, CMS help pages, events and blogs feed, enquiries, feedback, appointment booking | FAQ, Tutorial, Enquiry, Appointment |
| M19 | **Data migration** | Import companies, visas, UBOs and nominees from the legacy system; reconciliation reports | MigrationBatch |

### Request and task states (the heart of M03)

```mermaid
stateDiagram-v2
  [*] --> Unsubmitted
  Unsubmitted --> Submitted: customer submits
  Submitted --> PaymentReview: payment or transfer proof
  PaymentReview --> InReview: payment approved
  InReview --> NeedMoreInfo: task returned
  NeedMoreInfo --> InReview: customer resubmits
  InReview --> SecurityApproval
  SecurityApproval --> UnderProcess: approved
  SecurityApproval --> Rejected: rejected
  UnderProcess --> Completed: documents generated
  Completed --> Released
  InReview --> Rejected
  Submitted --> CancellationRequested
  CancellationRequested --> Cancelled: accepted
  Released --> [*]
```

These are the default stages for **Company new**. Every other service gets its own stages through configuration.

---

## 4. Phases

**Assumed team:** 1 product owner or business analyst, 1 UI/UX designer, 2 frontend developers, 3 backend developers, 1 QA engineer, and a part-time DevOps engineer. Durations are rough estimates for planning and should be re-estimated at the end of Phase 0.

| Phase | Name | Modules | Duration | Release |
| --- | --- | --- | --- | --- |
| 0 | Discovery & design | — | 4 weeks | Signed-off scope + UI kit |
| 1 | Platform foundation | M01, M16 (basic), infrastructure | 5 weeks | Internal |
| 2 | Configuration core | M02, M03, M04, M08 (templates) | 6 weeks | Internal |
| 3 | Company formation MVP | M05, M06, M07 (basic), M08, M09 (basic) | 8 weeks | **R1 – pilot** |
| 4 | Back office & corporate services | M07 (full), M10 | 6 weeks | Internal |
| 5 | Employee & immigration | M11 | 6 weeks | Internal |
| 6 | mPlus, billing & partners | M12, M09 (full), M13, M18 | 6 weeks | **R2** |
| 7 | Compliance & integrations | M14, M15 | 8 weeks | Internal |
| 8 | Reporting & analytics | M17 | 4 weeks (runs in parallel with Phase 7) | — |
| 9 | Migration, hardening & launch | M19 + security, performance, UAT | 6 weeks | **R3 – go-live** |

Roughly **12 months** to full go-live, with a working company-formation pilot at about **month 6**.

```mermaid
gantt
  title Delivery plan (indicative)
  dateFormat YYYY-MM-DD
  axisFormat %b %Y
  section Plan
  P0 Discovery & design        :p0, 2027-01-04, 4w
  Integration agreements (long lead) :crit, agr, 2027-01-04, 26w
  section Build
  P1 Foundation                :p1, after p0, 5w
  P2 Configuration core        :p2, after p1, 6w
  P3 Formation MVP             :p3, after p2, 8w
  R1 Pilot                     :milestone, r1, after p3, 0d
  P4 Back office & corporate   :p4, after p3, 6w
  P5 Immigration               :p5, after p4, 6w
  P6 mPlus, billing, partners  :p6, after p5, 6w
  R2 Release                   :milestone, r2, after p6, 0d
  P7 Compliance & integrations :p7, after p6, 8w
  P8 Reporting                 :p8, after p6, 4w
  P9 Migration & launch        :p9, after p7, 6w
  R3 Go-live                   :milestone, r3, after p9, 0d
```

### Phase 0 — Discovery & design (4 weeks)

**Goal:** lock scope, the data model and the look and feel before any code.

- Confirm the open decisions in section 7, especially single-tenant against multi-tenant.
- Workshops with each back-office team (licensing, compliance, PRO, finance, mPlus) to map their real stages and tasks.
- Entity-relationship model for Company, Request, Task and Licence; a list of state machines.
- Final list of services for R1, R2 and R3, with fee rules and required documents.
- **Design:** brand, design tokens, a component library in Figma, and wireframes, then high-fidelity designs, for the formation wizard, request tracking, the staff task list and the request page (section 5).
- **Start integration agreements now** (see section 6). Government access takes months.

**Exit criteria:** signed-off scope document, clickable Figma prototype, approved architecture and estimates.

### Phase 1 — Platform foundation (5 weeks)

- Monorepo, environments (dev, staging, UAT, production), CI/CD, Terraform, secrets store.
- Keycloak: customer, partner and staff realms; registration with email verification; forgot password; MFA.
- RBAC: roles with parent and group, a permission matrix, multiple roles per user.
- Audit log framework, file upload service (virus scan, encryption, signed URLs).
- i18n (English and Arabic), RTL layouts, light and dark themes.
- App shells: the customer, partner and admin layouts with navigation and notifications.
- Basic email notifications.

**Exit criteria:** a user can register, log in and see an empty dashboard in English and Arabic; staff log in with SSO; every action is audited.

### Phase 2 — Configuration core (6 weeks)

- **Masters (M02):** a generic master-data framework, then activities (2,500+ with categories, divisions and approval authorities), countries, designations, packages, holidays and promo codes.
- **Process engine (M03):** process, stages, transitions, task templates, queues, auto-assignment by availability, leave and task counter, SLA timers, need-more-info loop, activity log.
- **Form builder (M04):** JSON Schema forms, field permissions per stage, validations, versioning, service-to-process flows.
- **Templates (M08):** document, email and WhatsApp templates with variables.
- Admin screens for all of the above.

**Exit criteria:** an admin can build a "dummy service" with a form, three stages and a document template, with no code, and run a request through it end to end.

### Phase 3 — Company formation MVP (8 weeks) → R1 pilot

- **Customer portal (M05):** dashboard start cards, request tracking with filters, profile, preferences, manage users, help and support.
- **Formation (M06):** name reservation, pre-approval, the 14-step wizard (package → activities → company info → visa allocation → immigration card → office → shareholders → manager → directors → UBO → nature of business → add-ons → review → payment) with save-and-continue-later.
- **Payments (M09 basic):** fee calculation from the package and activities, gateway checkout, bank transfer proof, payment review task, invoice and receipt.
- **Back office (M07 basic):** the Company new stages (name booking → payment review → CS0 verification → security approval → under process → completed and released), task list and request page.
- **Documents (M08):** licence, Certificate of Formation, MoA, share register and lease generated as PDFs with QR verification.

**Exit criteria:** a real pilot customer forms a company online and downloads verified documents. Staff run it entirely from task queues.

### Phase 4 — Back office & corporate services (6 weeks)

- **Back office (M07 full):** staff dashboard (tasks on hold, team tasks, team activity), task tabs, request list row actions (update master data, reopen task, fast track), cancellation queue, company register with row actions (assign agent, change customer, change name, price matrix, initiate inspection), notes.
- **Corporate (M10):** company profile, renewals (reminders, grace period, late fees), amendments (name, activities, shareholders, directors, manager, capital, address), NOCs and letters, branch or subsidiary, UBO register and changes, liquidation and deregistration.

**Exit criteria:** a company can renew and amend online; staff can manage the full company register.

### Phase 5 — Employee & immigration (6 weeks)

- Establishment card and E-Channel, visa quota against usage.
- Employees: investor, partner and employee visas (new, renew, cancel), entry permit or change of status, medical and Emirates ID bookings, dependants, return permit.
- GDRFA and ICP status fields on tasks, entered manually for now; adapters come in Phase 7.

**Exit criteria:** a visa runs from application to issue, with every government step tracked.

### Phase 6 — mPlus, billing & partners (6 weeks) → R2

- **mPlus (M12):** catalogue tabs (Core, Accounting, Residency, Assist, PRO) built through configuration; facility and meeting-room bookings.
- **Billing (M09 full):** cart, promo codes, refunds, instalments and buy-now-pay-later, VAT invoices, credit notes, ERP or accounting export.
- **Partners (M13):** partner sign-up and agreement, tiers, filing on behalf of clients, client list, commission rules and statements.
- **CMS & support (M18):** FAQs, tutorials, help pages, events and blogs feed, enquiries, feedback.

**Exit criteria:** all customer-facing services are live; partners can onboard and track commissions.

### Phase 7 — Compliance & integrations (8 weeks)

- **Compliance (M14):** KYC review screens, risk scoring configuration, EDD tasks, World-Check screening and ongoing screening, violations, enforcement schedules, inspections.
- **Integration hub (M15)**, in order of how ready each system is:
  1. Payment gateway (production), UAE PASS (login and signing), WhatsApp Cloud API, SMS.
  2. World-Check One, Zoho CRM sync, Acrobat Sign.
  3. Bank account opening: Emirates NBD, Mashreq NEOBiz, Wio.
  4. Government, once agreements are signed: GDRFA and ICP through the Government Service Bus, the Dubai Unified Licence data feed, and FTA e-invoicing through an accredited provider.
- A call log per system, with retries and alerts.

**Exit criteria:** every integration has a sandbox-tested adapter, a manual fallback and a log screen.

### Phase 8 — Reporting & analytics (4 weeks, parallel)

- Operational reports: transaction log, KYC accepted and rejected, average time per process, queue time, turnaround by authority, SLA achievement, revenue per service.
- Graphical dashboards in Metabase: revenue by source and product, new companies per month, renewals and cancellations, visas issued and active.
- KPI management.

### Phase 9 — Migration, hardening & launch (6 weeks) → R3 go-live

- Migrate legacy companies, visas, UBOs and documents, with reconciliation reports.
- Security: vulnerability assessment and penetration test (VAPT), OWASP review, data-protection review against the UAE PDPL.
- k6 load tests on the wizard, payments and task lists.
- UAT with every back-office team, training, runbooks.
- Go-live, then 4 weeks of hypercare.

---

## 5. Design references

### 5.1 What the current admin teaches us

From the staging admin screenshots (`screenshot/`):

| Seen | Keep | Improve |
| --- | --- | --- |
| Collapsible left sidebar with icon-only mode | ✔ Same pattern | Group items under Work, Companies, Configuration, Reports; add a search command (Ctrl/Cmd + K) |
| Welcome banner with "Tasks on hold" and "Team tasks" counts | ✔ Counts on the dashboard | Make each count a link to a filtered task list; add SLA-breach and due-today counts |
| Open tasks + Team activity side by side | ✔ | Use a dense table (task, company, stage, age, SLA badge, assignee) instead of loose text blocks |
| **Masters** page as a large grid of cards (Activity Management, Important, Templates, FAQ & CMS, Others) | Group masters by section | 40+ cards are slow to scan. Use a searchable, grouped list or a two-pane layout (sections on the left, records on the right) |
| Bank-specific masters (Mashreq and ENBD lookups) mixed into the general masters | — | Move them under **Integrations → Bank mappings** |
| Strong green and blue gradient branding | — | Create your **own brand**. Do not reuse another free zone's logo, colours or names |

### 5.2 Reference sources by screen type

| Screen | Look at | What to take from it |
| --- | --- | --- |
| Formation wizard (14 steps) | [GOV.UK Design System – patterns](https://design-system.service.gov.uk/patterns/) ("Question pages", "Check answers", "Task list") | One question group per page, a review page before payment, a task-list overview for long applications |
| Government look, Arabic and RTL | [UAE Design System (AEGOV)](https://designsystem.gov.ae) | UAE government typography, RTL components, accessibility rules |
| Admin components and dashboards | [shadcn/ui Blocks](https://ui.shadcn.com/blocks), [Ant Design Pro](https://pro.ant.design), [Refine examples](https://refine.dev) | Sidebar layouts, data tables, filter bars, detail pages |
| Staff task queue and inbox | Linear (Inbox and Triage), Zendesk agent workspace, Jira Service Management queues | Tabs and saved views, keyboard actions, assignment, SLA badges |
| Request detail page | Stripe Dashboard (payment detail), GitHub pull-request timeline | A header with status and amount, tabs, a vertical activity timeline |
| Form builder | [SurveyJS Creator](https://surveyjs.io), [Form.io](https://form.io) | Drag-and-drop fields, conditional logic, a JSON preview |
| Process builder | Camunda Modeler, n8n canvas, Kissflow | Stages as nodes, transitions as edges, a side panel for stage settings |
| Charts and KPIs | [Tremor](https://tremor.so), Metabase | Clean KPI cards and chart defaults |
| Mobile and onboarding inspiration | [Mobbin](https://mobbin.com) (search "KYC", "onboarding", "checkout") | Document upload, identity steps, payment screens |
| Competitor benchmarks | Public sites of other UAE free zones (for example IFZA, RAKEZ, DMCC, SHAMS, ADGM) | Cost calculators, activity search, package comparison |

### 5.3 Design deliverables in Phase 0

1. **Design tokens:** colour, type scale, spacing and radius, in light and dark themes, plus an RTL check.
2. **A status colour map** used everywhere: Draft (grey), Submitted (blue), Need more info (amber), In progress (blue), Approved and Completed (green), Rejected and Cancelled (red), Suspended (purple).
3. **Core components:** stepper, file upload with preview, data table, filter bar, status badge, timeline, task card, fee summary, empty states.
4. **Key screens at high fidelity:** customer dashboard, formation wizard (3 representative steps + review + payment), request tracking, staff task list, request detail page, masters, and the process and form builders.

---

## 6. Long-lead items to start now

These depend on third parties and can take months, so start them during Phase 0:

| Item | Needed by | Note |
| --- | --- | --- |
| Payment gateway merchant agreement | Phase 3 | Ask the provider for its integration specs and sandbox |
| UAE PASS integration request | Phase 7 (login can launch without it) | Needs a UAE trade licence; staging assessment before production |
| World-Check One licence (LSEG) | Phase 7 | Pilot account first |
| Bank partnerships (ENBD API Souq, Mashreq NEOBiz, Wio) | Phase 7 | Sandbox, then production agreement |
| Government Service Bus, ICP and GDRFA access | Phase 7–9 | Formal letter to Digital Dubai or ICP; manual fallback until approved |
| E-invoicing provider (MoF-accredited, Peppol PINT AE) | Phase 6–7 | Contract with a provider |
| Legal content: licence, MoA, resolution templates; fee schedule; terms | Phase 3 | Owned by the client's legal team |
| Cloud account in a UAE region + data-protection sign-off | Phase 1 | — |

---

## 7. Decisions to make before Phase 1

1. **Who operates the platform?** One free zone (single-tenant), or a product sold to several free zones (**multi-tenant**)? Multi-tenant must be designed in from day one, with a tenant id on every table, per-tenant branding and per-tenant configuration. **Decided (2026-12-10): multi-tenant.**
2. **Team and budget:** confirm the team in section 4, or re-plan the phases to fit.
3. **Arabic at R1,** or English first with Arabic at R2. RTL support is built in Phase 1 either way.
4. **Form builder:** buy SurveyJS Creator or build a simpler builder in-house. **Decided (2026-12-10): build a simpler builder in-house.**
5. **Hosting:** AWS or Azure UAE region, or a government cloud if the client requires one.
6. **Legacy data:** what system and format the migration comes from, and how much history to bring over.
7. **ERP and accounting system** for the finance export (the reviewed system had a "Finance ERP update" task).

---

## 8. Next steps

1. Review this plan and answer the decisions in section 7.
2. Kick off Phase 0: stakeholder workshops, service inventory, Figma design system.
3. Send the integration and agreement requests listed in section 6.
4. Re-estimate the phases after Phase 0 and freeze the R1 scope.
