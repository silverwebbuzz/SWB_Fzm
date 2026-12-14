# Manual test script with test data

Step-by-step tests for the whole company-formation journey:
- The customer applies on the portal and pays.
- Staff work every stage in the back office.
- The documents are issued and checked by QR code.
- The side flows: bank transfer, staff asking for changes, rejection, cancellation, staff actions, validation, business rules and Arabic.

Every value to type is given. Files to upload are in `docs/testing/sample-files/`. Each scenario says what you should see; tick it, or write what happened in the results table at the end.

> **Run number.** Company names must be unique, so every name below contains **NN**. Replace NN with a new two-digit number each time you run the script (01, then 02 …). Use the same NN everywhere in one run.

---

## 0. Before you start (once)

| What | Where | Value |
|---|---|---|
| Customer portal | http://localhost:3200 | `customer@swb.local` / `Customer@12345` |
| Back office | http://localhost:3100 | `admin@swb.local` / `Admin@12345` (Super Admin) |
| Emails | http://localhost:8125 (Mailpit) | every email the system sends lands here |
| Test card page | opens by itself when you pay by card | buttons **Pay now** and **Decline** |

Use a normal browser window for the back office and a **private window** for the portal, so both stay signed in.

**0.1 Billing settings.** Back office → Settings → Billing. Fill in, Save, and reload to check they stay:

| Field | Value |
|---|---|
| VAT rate (%) | 5 |
| Tax registration number (TRN) | 100123456700003 |
| Bank name | Emirates NBD |
| Account name | SWB Free Zone Authority |
| IBAN | AE070331234567890123456 |
| SWIFT | EBILAEAD |

**0.2 Business rules.** Back office → Settings → Business rules → Company formation. Leave the defaults:
- all three formation types ticked
- 3 preferred names
- all three translation methods ticked
- reserved name on, guided selection on, immigration questions on
- passport special page **off**

**0.3 Staff actions on tasks.** Admin is Super Admin, so it can work any task directly. Open the request from **Requests**, find the open task box, and press the action button. Add a comment when the action asks for one. If a task shows **Claim**, you may claim it first; it is not required for Super Admin.

---

## Scenario A. New company, paid by card, all stages to completion (about 30 min)

The main path. Uses every part of the wizard: two shareholders, one of them a company; a new director; a beneficial owner through the company shareholder; an extra activity; an add-on; and a promo code.

### A1. Start
1. Portal → **New company**. The page says "Apply online in 9 steps" and shows the card **Company – New**. Click **Start**.
2. The wizard opens on **Formation package**. The side list shows 9 steps; steps 2–9 have a lock.

### A2. Step 1: Formation package
| Part | Choose |
|---|---|
| 01 Formation type | **Standard formation** |
| 02 Company type | **Free Zone Company (FZCO)** (1 to 50 shareholders) |
| 03 Licence package | **Flexi desk, 1 visa (sample)**: AED 14,900 |
| 04 Visas needed now | **1** |
| 04 Establishment card | **ticked** |
| 05 Add-ons | **VAT registration** (AED 1,250) |

Expected: the Total under the step list grows as you choose. Press **Save and continue**.

### A3. Step 2: Business activities
1. 01 Method: **Help me select my business activities**.
2. 02 Sector **Trading**, group **G46 - Wholesale trade**. Tick:
   - **4610.01 - General trading**
   - **4651.01 - Computer equipment trading**
   - **4649.11 - Perfumes and cosmetics trading**
3. Group **G47 - Retail trade**: tick **4791.01 - E-commerce**.
4. 03 Your selections shows 4 activities and "3 included in your package · each extra one AED 1,000". Make **4610.01 General trading** the main activity (radio).
5. 04 About the business:

| Field | Value |
|---|---|
| What will the company do? | `Import, export and online sale of computer equipment, perfumes and general goods to customers in the GCC.` |
| Expected yearly turnover | AED 500,000 to 2 million |
| Source of funds | Personal savings |
| Countries | United Arab Emirates, Saudi Arabia, India |
| Website | `https://desertfalcon.example` |

Save and continue.

### A4. Step 3: Company information
| Part | Value |
|---|---|
| 01 Reserved name? | **No** |
| 02 Primary language | **English** (note: "3 names must be provided") |
| 03 Name choice 1 | `Desert Falcon NN General Trading` |
| 03 Name choice 2 | `Sand Oryx NN Trading` |
| 03 Name choice 3 | `Blue Gazelle NN Trading` |
| 04 Translation | **Phonetic sound** |
| 05 Share capital (AED) | `50000` |
| 05 Number of shares | `50` (value of one share: AED 1,000) |
| 06 Office type | **Flexi desk** |
| 06 Company email | `info@desertfalconNN.example` |
| 06 Company phone | `+971 4 555 0100` |
| 06 Mailing address | `PO Box 12345, Dubai` |

Expected: each name shows "✓ Available" under it. Save and continue.

### A5. Step 4: Shareholder information
1. 01 Number of shareholders: **2**. Two panels appear.
2. **Shareholder 1**: "Is this an existing user?" **No**, then **Individual**.

| Field | Value |
|---|---|
| Passport copy | `passport-asha-mehta.pdf` |
| Special page of the passport | `passport-asha-mehta-special-page.pdf` |
| First name / Last name | `Asha` / `Mehta` |
| Full name (in Arabic) | `آشا ميهتا` (copy and paste) |
| Email | `asha.mehta@example.com` |
| Mobile | **IN +91**, `98200 11111` |
| Date of birth | 14/03/1986 |
| Nationality / Place of birth | India / India |
| Address line | `Flat 12, Sea View, Marine Drive` |
| Country / City | India / `Mumbai` |
| Passport number | `Z1234567` |
| Passport issuing location | `Mumbai` |
| Passport issuing date / expiry date | 10/06/2021 / 09/06/2031 |
| Passport issuance country | India |
| Visited the UAE before? | Yes |
| Valid UAE residence visa? | No |
| Inside or outside the UAE? | Outside the UAE |
| Share (%) | `60` |

3. **Shareholder 2**: **Company**.

| Field | Value |
|---|---|
| Certificate of incorporation | `certificate-of-incorporation-gulf-ventures.pdf` |
| Company name | `Gulf Ventures Holding Ltd` |
| Registration number | `GV-778899` |
| Country of incorporation | United Kingdom |
| Email | `info@gulfventures.example` |
| Mobile | **GB +44**, `20 7946 0001` |
| Address line / Country / City | `10 King Street` / United Kingdom / `London` |
| Share (%) | `40` |

Expected: "Total of shares: 100%" in grey. Save and continue.

### A6. Step 5: Managers & directors
1. 01 Manager: choose **Asha Mehta**.
2. 02 Directors: tick **Asha Mehta**, then **Add a new director** and fill the dialog. Save the dialog.

| Field | Value |
|---|---|
| Passport copy | `passport-omar-haddad.pdf` |
| Name | `Omar` `Haddad` |
| Email | `omar.haddad@example.com` |
| Mobile | **JO +962**, `79 555 0101` |
| Date of birth | 02/11/1980 |
| Nationality / Place of birth | Jordan / Jordan |
| Address / Country / City | `Al Rabia, Street 5` / Jordan / `Amman` |
| Passport | `N7654321`, issued `Amman` 15/01/2022, expires 14/01/2032, issuance country Jordan |
| UAE questions | Visited: Yes · Residence visa: Yes · Inside the UAE |

3. 03 Ultimate beneficial owners: **Asha Mehta is already ticked** (she owns 60%). The note says the owners of each company shareholder must be declared.
4. **Add a new beneficial owner**:

| Field | Value |
|---|---|
| Passport copy | `passport-daniel-brooks.pdf` |
| Name | `Daniel` `Brooks` |
| Email | `daniel.brooks@example.com` |
| Mobile | **GB +44**, `7700 900123` |
| Date of birth | 21/07/1975 |
| Nationality / Place of birth | United Kingdom / United Kingdom |
| Address / Country / City | `22 Baker Street` / United Kingdom / `London` |
| Passport | `533380006`, issued `London` 01/09/2020, expires 01/09/2030, issuance country United Kingdom |
| UAE questions | Visited: No · Residence visa: No · Outside the UAE |

5. In the owners list, set Daniel Brooks to **Through Gulf Ventures Holding Ltd**. Save and continue.

### A7. Steps 6–7
- Additional remarks: **Yes**, then `Please issue the licence before 31 December.` Save and continue.
- Terms & conditions: read the text, tick the box, Save and continue.

### A8. Step 8: Review application
Check every section. Each has **Edit**.

Expected fees:

| Item | Amount |
|---|---|
| Licence package: Flexi desk, 1 visa (sample) | AED 14,900.00 |
| Registration fee | AED 1,000.00 |
| Additional activity (each) × 1 | AED 1,000.00 |
| Establishment (immigration) card (no VAT) | AED 2,000.00 |
| VAT registration | AED 1,250.00 |
| **Subtotal** | **AED 20,150.00** |
| VAT 5% | AED 907.50 |
| **Total** | **AED 21,057.50** |

Press **Confirm and go to payment** (no promo code yet).

### A9. Step 9: Payment, change answers, then card
1. Payment shows invoice **INV-2026-…**, status Unpaid, the same fees, "Choose your payment method".
2. Click **Change my answers**. You are back on Review and the invoice is withdrawn.
3. Promo code: `WELCOME10`. Press **Confirm and go to payment** again. The new invoice shows:
   - discount AED 2,015.00
   - VAT AED 816.75
   - **Total AED 18,951.75**
4. Choose **Card** → **Pay AED 18,951.75**. The test card page opens. Click **Pay now**.
5. Expected:
   - You return to the portal with "Payment received".
   - Requests lists **REQ-2026-…** at **Name review**.
   - Invoices shows the invoice **Paid**, with Invoice PDF and Receipt PDF.
   - Mailpit has the "request received" email.

### A10. Back office: work every stage
Open Back office → **Requests** → the new request (applicant "Sample Customer", Company formation).

| # | Stage (task) | What to do | Expected |
|---|---|---|---|
| 1 | Name booking (Check the proposed names) | First press **Fast track**, reason `VIP investor`. Then **Name approved** | "Fast track" badge on the request; the task's due time gets shorter. Moves to Payment review |
| 2 | Payment review (Verify the payment) | nothing: a card payment completes it by itself | Moves to CS0 verification |
| 3 | CS0 verification (Verify KYC documents) | **Put on hold**, reason `Waiting for compliance advice` → **Resume** → **Do later** until tomorrow → Tasks → **Future** tab shows it → **Bring back** → **KYC verified** | Each step is logged in the request history |
| 4 | Security approval | **Send back** to CS0 verification, reason `Check Daniel Brooks again` → on CS0, **KYC verified** again → Security approval **Approve** | Request returns to CS0 with a new task, then moves on |
| 5 | Under process (Issue the licence) | **Issue the licence** | Company becomes **Active** with licence number SWB-2026-NNNNN, issue and expiry dates |
| 6 | Documents issued (Check and release the documents) | **Release to the customer** | Request **Completed**; Mailpit has the "request completed" email |

While the request is open, the request page also shows:
- the application (names, people with passport links, activities)
- the **Billing** card with the invoice and the card payment

### A11. Customer sees the result
1. Portal → Requests → the request: **Completed**, with progress and history. Staff-only notes are not shown.
2. Portal → **Companies** → Desert Falcon NN General Trading: status Active, licence number, the four people, the four activities (General trading as main).
3. **Documents**: five PDFs: Commercial licence, Certificate of Formation, Memorandum of Association, Share register, Lease agreement. Each is black and white with the SWB logo and a QR code.
4. Open http://localhost:3200/verify/CODE (the code printed under the QR), or scan it: "valid", with the company and licence number.
5. http://localhost:3200/verify/WRONG123: "no document has this code".

### A12. Back office sees every answer
Back office → **Companies** → the company:
- naming: English, Phonetic sound
- remarks: "Please issue the licence before 31 December."
- Asha: Arabic name, place of birth India, passport issued Mumbai 10/06/2021, address, UAE answers, special-page link
- Daniel Brooks: beneficial owner through Gulf Ventures Holding Ltd

---

## Scenario B. Arabic name, fast-track, one-person company, bank transfer, changes asked, then cancelled (about 25 min)

### B1. Application
Portal → New company → Start.

| Step | Value |
|---|---|
| 1 Formation type | **Fast-track formation** (+ AED 2,500) |
| 1 Company type | **Free Zone Establishment (FZE)** (shows "One shareholder") |
| 1 Package | **Flexi desk, no visa (sample)**: AED 12,500. Visas: "Your package does not include visas" |
| 1 Establishment card / Add-ons | not ticked / none |
| 2 Method | **I know the activities I need**. Search `foodstuff`, tick **4630.02 Foodstuff trading** (main) |
| 2 Description | `Trading of rice, spices, dates and other packaged foodstuff to supermarkets in the UAE.` |
| 2 Turnover / Funds | Up to AED 500,000 / Income from another business |
| 2 Countries | United Arab Emirates, Oman |
| 3 Reserved name? | No |
| 3 Language | **Arabic** |
| 3 Names (copy and paste) | `واحة النخيل NN للتجارة` · `نجمة الخليج NN للتجارة` · `قمر الصحراء NN للتجارة` |
| 3 Translation | **I will provide my own translation**, Company name in English: `Palm Oasis NN Trading` |
| 3 Capital / Shares | `10000` / `10` |
| 3 Office / Email / Phone | Shared office / `hello@palmoasisNN.example` / `+971 50 123 4567` |
| 4 Shareholders | 1, Individual, share `100`, details below |
| 5 | Manager: Khalid · Director: tick Khalid · Owners: Khalid already ticked |
| 6 Remarks | No |
| 7 Terms | ticked |

Khalid Al Mansoori:
- **Passport copy:** `passport-khalid-al-mansoori.pdf`
- **Name:** Khalid Al Mansoori; Arabic `خالد المنصوري`
- **Contact:** `khalid.almansoori@example.com`, **AE +971** `50 765 4321`
- **Born:** 20/05/1990 in the United Arab Emirates; nationality United Arab Emirates
- **Address:** `Villa 7, Street 21, Al Barsha`, United Arab Emirates, `Dubai`
- **Passport:** `A9876543`, issued `Dubai` 01/02/2023, expires 31/01/2033, issuance country United Arab Emirates
- **UAE questions:** Visited Yes · Residence visa Yes · Inside the UAE

Expected:
- the Arabic name fields are right-to-left
- the title of the application is **Palm Oasis NN Trading**
- Review fees: package 12,500 + registration 1,000 + Fawri fast-track 2,500 = subtotal **16,000.00**, VAT 800.00, **Total AED 16,800.00**

### B2. Pay by bank transfer, transfer not received, new proof
1. Payment → **Bank transfer**. The bank details from step 0.1 show with the amount and a reference.
2. With no file chosen, **Send the proof** stays off.
3. Upload `bank-transfer-proof.pdf`, reference `TT-PALM-NN`, **Send the proof**. Invoice: **Being checked**. Request: Name review.
4. Back office: Name booking → **Name approved**. Payment review → **Transfer not received**, comment `No transfer with this reference reached our account.`
5. Portal:
   - the request shows **Action needed** with the comment
   - the invoice is **Unpaid** again
   - Mailpit has the "information requested" email
6. Portal → the request → pay again → Bank transfer → upload `bank-transfer-proof-2.pdf`, reference `TT-PALM-NN-2`, Send.
7. Back office: Payment review → **Payment received**. The invoice becomes **Paid** and the request moves to CS0 verification.

### B3. Staff ask for a change
1. Back office: CS0 verification → **Ask the applicant**, comment `Please give Khalid's full Arabic name as in the passport: خالد أحمد المنصوري`.
2. Portal:
   - the request shows **Action needed** and the comment
   - opening the application shows "We asked you to change something"
3. Shareholder information → Khalid → Full name (in Arabic): `خالد أحمد المنصوري`. Save and continue through the steps to Review → **Send the changes**.
4. Back office: the request is back at CS0 verification with the new Arabic name on the application.

### B4. Customer asks to cancel; staff accept
1. Portal → Requests → the request → **Request cancellation**. Reason `ab`: **Send request** stays off (5 characters minimum). Reason `We decided to set up in another emirate.` → **Send request**.
2. Expected: a banner with your reason and the date; the button is gone.
3. Back office → **Cancellations**: the request is listed. Open it → **Cancel the request**, note `Customer withdrew.`
4. Expected:
   - Portal request: **Cancelled**
   - the company "Palm Oasis NN Trading": Cancelled
   - Back office dashboard: "Cancellations to decide" goes down by one

---

## Scenario C. Reserved name, declined card, cancellation declined, rejected at security (about 15 min)

### C1. Application
| Step | Value |
|---|---|
| 1 | Standard · **Free Zone Company (FZCO)** · **Flexi desk, no visa (sample)** · no card, no add-ons |
| 2 | Method **I know the activities I need**. Search `medical`, tick **4772.01 Medical equipment trading**. It says "needs approval from Ministry of Health and Prevention". Main activity. Description `Supply of medical equipment to private clinics and pharmacies in the UAE.` Turnover Up to AED 500,000 · Funds Investors · Countries United Arab Emirates |
| 3 | Reserved name? **Yes** · Reserved company name `Silver Palm NN Consultancy` · Certificate `name-reservation-certificate.pdf` · Capital `20000` / Shares `20` · Private office · `office@silverpalmNN.example` · `+971 4 555 0199` |
| 4 | 1 shareholder, Individual: Daniel Brooks (data as in A6), share `100` |
| 5 | Manager, director and owner: Daniel Brooks |
| 6–7 | Remarks No · Terms ticked |

Expected Review total: 12,500 + 1,000 = 13,500.00, VAT 675.00, **Total AED 14,175.00**.

### C2. Card declined, then paid
1. Pay by Card → on the test card page click **Decline**. The portal says the payment failed and lets you try again.
2. Pay again → **Pay now**. Paid.

### C3. Cancellation declined, then rejection
1. Back office: Name approved. Payment review completes by itself. CS0 → **KYC verified**.
2. Portal: **Request cancellation**, reason `Testing the cancellation request.`
3. Back office → Cancellations → **Decline**, reason for the customer `Your application is almost finished; we will continue.` Portal: the banner goes away and the request carries on.
4. Back office: Security approval → **Reject**, comment `Applicant did not pass the security check (test).`
5. Expected:
   - Portal request **Rejected**; company Silver Palm NN Consultancy **Rejected**
   - Mailpit has the "request rejected" email

---

## Scenario D. Cancel an application before paying (optional, 10 min)
1. Fill a new application quickly with Scenario B's data, using NN+1 in the names.
2. Confirm and go to payment → on Payment click **Cancel application** → confirm.
3. Expected: you go back to New company, the application is no longer in "Applications in progress", and Invoices shows its invoice **Cancelled**.

---

## Scenario E. Validation: each wrong answer gives a red message (about 20 min)

Use a new application; fix each error before trying the next. Every message appears in **red** under its field, or in the red box at the top of the step. Problem fields have a red border.

| Step | Enter | Expected message |
|---|---|---|
| 1 | Package Flexi desk, 1 visa; Visas `2` | "Your package includes up to 1 visas" |
| 1 | Visas `1` | The establishment card ticks itself: "Needed, because the company will sponsor visas." |
| 2 | Tick **1079.01 Packaged food production** (Industrial) | It says it needs an industrial licence and cannot be ticked |
| 2 | Description `Trading` | "Describe the business in at least 30 characters" |
| 2 | Remove all countries | "Choose at least one country" |
| 3 | Name 1 `Falcon Bank` | "\"bank\" needs special approval and cannot be used online" (shown while typing) |
| 3 | Name 1 `Dubai Gold Trading` | "\"dubai\" needs special approval …" |
| 3 | Name 1 `Desert Falcon NN General Trading` (already used in Scenario A) | "A company with this name already exists" |
| 3 | Leave name 2 empty | "Give 3 preferred names" |
| 3 | Names 1 and 2 the same | "Each preferred name must be different" |
| 3 | Language English, name `صقر التجارة` | "Use English letters, digits, spaces and & . , ' ( ) -" |
| 3 | Translation "I will provide my own", no translated name | "Enter the name in Arabic" |
| 3 | Reserved name Yes, no certificate | "Upload the name reservation document" |
| 3 | Capital `50000`, shares `3` | "Share capital must divide evenly into shares" |
| 3 | Capital `500` | "At least AED 1,000" |
| 4 | Empty shareholder, Save and continue | every missing field in red; the panel border turns red |
| 4 | Shares 60 + 30 | "Shares must add up to 100% (now 90%)"; "Total of shares: 90%" in red |
| 4 | Passport issuing date tomorrow | "The issue date cannot be in the future" |
| 4 | Passport expiry 01/01/2024 | "The passport has expired" |
| 4 | Date of birth 01/01/2015 | "Must be 18 or older" |
| 4 | Full name (in Arabic) `Asha` | "Use Arabic letters" |
| 4 | Both shareholders with email `same@example.com` | "Each person needs their own email address" |
| 4 | Company type FZE, then Number of shareholders `2` | The number stays at 1 and **Add shareholder** is off |
| 5 | No manager chosen | "Choose exactly one manager" |
| 5 | No director ticked | "Add at least one director" |
| 5 | Untick the 60% shareholder as owner | "Owns 25% or more, so must be declared as a beneficial owner" |
| 5 | Company shareholder, nobody "through" it | "Declare who ultimately owns Gulf Ventures Holding Ltd" |
| 6 | Remarks Yes, empty text | an error asking for the remarks |
| 7 | Terms not ticked | "Accept the terms and conditions to continue" |
| 8 | Promo `WRONG10` | a red message under the fees table |

---

## Scenario F. Business rules change the wizard (about 15 min)

Back office → Settings → Business rules → **Company formation**. Change one rule, save, reload the portal wizard, check, then **put the rule back**.

| Change | Expected on the portal |
|---|---|
| Untick **Fast-track (Fawri) formation** | Step 1 offers Standard and Re-domiciliation only |
| Try to untick all formation types | Save refused: at least one is needed |
| Preferred names asked for `1` | Step 3 has one name field; the note says one name |
| Preferred names `5` | Save refused (1 to 3) |
| Untick **Customer gives their own translation** | That card disappears from step 3 |
| Turn off **Customers can use a reserved name** | The Yes/No question disappears from step 3 |
| Turn off **Help customers choose activities** | Step 2 offers search only |
| Most activities per application `2` | A third activity cannot be ticked |
| Turn on **Passport special page required** | The upload loses "(optional)"; saving without it gives an error |
| Turn off **Ask immigration questions** | The UAE questions box disappears |
| Change the **Terms and conditions** text | Step 7 shows the new text (the Arabic text in Arabic) |
| Requests → turn off **Customers can ask to cancel** | "Request cancellation" disappears from open requests |

---

## Scenario G. Arabic, dark mode and small screens (about 10 min)
1. Portal → language switch **ع**:
   - every screen turns right-to-left, with Arabic labels and Arabic step names
   - the mobile number still reads left to right
2. Walk Scenario A's request and company pages in Arabic. Dates, amounts (AED) and the Arabic terms show properly.
3. Dark mode (moon icon): pages stay readable; error messages are a lighter red.
4. Narrow the window to phone width: the step list becomes a row you can scroll sideways; forms become one column.

---

## Results

| Scenario | Date | Run NN | Pass / Fail | Notes (step, what happened) |
|---|---|---|---|---|
| 0 Setup | | | | |
| A Card, full flow | | | | |
| B Arabic, bank transfer, changes, cancelled | | | | |
| C Reserved name, declined card, rejected | | | | |
| D Cancel before paying | | | | |
| E Validation | | | | |
| F Business rules | | | | |
| G Arabic, dark, small screen | | | | |

**Not built yet (do not test):**
- the Name Reservation and Pre-approval services
- unsubmitted drafts in Request Tracking
- the "manual link" and "cash" payment methods
- a real card gateway (the test page stands in)
