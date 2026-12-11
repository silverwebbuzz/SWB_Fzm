# Test checklist: back office (Phases 1 and 2)

**Scope:** everything built in Phase 1 (sections 1–11) and Phase 2 (sections 12–28). Sections 22–28 cover the screens added after comparing with the reference admin screenshots. Tick each item as you test it.

**Before you start**
- Run `docker compose up --build` and wait until http://localhost:3100 loads.
- Back office: http://localhost:3100. Sign in as `admin@swb.local` / `Admin@12345` (Super Admin).
- Mailpit (every email lands here): http://localhost:8125
- Keycloak admin: http://localhost:8180/admin (`kcadmin` / `kcadmin_local_pw`)
- To start again from empty data: `docker compose down -v`, then `docker compose up --build`.

---

## 1. Sign-in and sign-out

- [ ] Open http://localhost:3100/dashboard while signed out: you are sent to the sign-in page.
- [ ] "Sign in with staff account" opens the black-and-white Keycloak page with the SWB logo.
- [ ] A wrong password shows an error on the Keycloak page.
- [ ] A correct sign-in lands on the dashboard.
- [ ] After sign-in you return to the page you first asked for (for example, open `/users` while signed out, sign in, and you land on Staff users).
- [ ] "Forgot Password?" on the Keycloak page sends a reset email to Mailpit.
- [ ] Sign out (avatar menu → Sign out) returns to the sign-in page with "You have signed out".
- [ ] After sign-out, the browser's back button does not show back-office data.
- [ ] Five wrong passwords in a row temporarily lock the account (brute-force protection).

## 2. Dashboard

- [ ] Greeting shows the user's first name and the time of day (Dubai time).
- [ ] Cards show Active staff, Invites pending, Deactivated, On leave today, Audit events today.
- [ ] Clicking a card opens the matching filtered list.
- [ ] Recent activity lists the latest audit events.
- [ ] "On leave today" lists staff on leave, or "Everyone is in today".
- [ ] The Work cards show open, unassigned, overdue and on-hold tasks and requests by status, and each opens the matching list.

## 3. Staff users

**List**
- [ ] Shows name, email, roles, status, availability and last sign-in.
- [ ] Search by name, email or designation works.
- [ ] Status filter (Active / Invited / Inactive) and role filter work.
- [ ] Paging works once there are more than 20 users.

**Invite**
- [ ] "Invite staff": fill the details, tick one or more roles, submit.
- [ ] Required fields and a bad email or phone show errors.
- [ ] An email that already exists is rejected.
- [ ] The new user appears with status **Invited**.
- [ ] Mailpit receives the "Update Your Account" email.
- [ ] Open the email link, set a password, sign in as the new user: their status becomes **Active**.
- [ ] The new user sees a "Welcome" notification.

**Detail page**
- [ ] Details tab: edit name, phone, designation, availability and "Works task queues", then save.
- [ ] The email field cannot be edited.
- [ ] Roles tab: change roles and save. The user gets a "Your roles were updated" notification.
- [ ] Actions → Resend invite (Invited users only) sends a new email.
- [ ] Actions → Send password reset sends an email.
- [ ] Actions → Deactivate, then confirm:
  - [ ] Status becomes Inactive.
  - [ ] That user is signed out at once and can no longer sign in ("Account deactivated").
- [ ] Actions → Reactivate lets them sign in again.
- [ ] You cannot deactivate your own account (the option is hidden).
- [ ] Leave tab and Activity tab show this user's leave and audit history.

## 4. Roles & permissions

- [ ] The list shows 7 starter roles: Super Admin, System Administrator, Operations Lead, Licensing, Compliance (CS0), Finance, PRO.
- [ ] "New role": the name fills in the code automatically, then pick a team, "Reports to" and permissions, and save.
- [ ] A duplicate or invalid code is rejected.
- [ ] Edit a role: "Select all / Clear all" per module works, and saving updates it.
- [ ] The code cannot change after creation.
- [ ] Super Admin shows every permission locked and cannot be deleted.
- [ ] A role that has users cannot be deleted ("Remove this role from N user(s) first").
- [ ] An empty, non-system role can be deleted.
- [ ] A role cannot report to itself or to a role below it.

## 5. Permissions really apply

Create a test role with only **Dashboard** + **Staff users → see**, give it to a test user, and sign in as that user in a private window.

- [ ] The sidebar shows only Dashboard and Staff users.
- [ ] There is no "Invite staff" button and no Actions menu, and the fields are read-only.
- [ ] Typing `/roles` or `/audit` in the address bar shows no data, because the API refuses it.
- [ ] Add a permission to the role. After a page reload, the new menu item appears.
- [ ] A user without Super Admin cannot tick the Super Admin role.
- [ ] Removing Super Admin from the last active super admin is refused.

## 6. Leave

- [ ] "Add leave": pick a staff member, type, dates and note, then save.
- [ ] An end date before the start date is rejected.
- [ ] Leave that overlaps existing leave for the same person is rejected.
- [ ] Leave covering today shows "On leave" in Staff users and on the dashboard.
- [ ] The "Today" button and the from/to date filters work, and so does search.
- [ ] Removing a leave entry asks for confirmation, then removes it.
- [ ] The staff member gets a "Leave recorded" notification.

## 7. Audit log

- [ ] Every action above appears: sign-in, sign-out, user created, updated, roles changed, deactivated, role created, updated and deleted, leave created and deleted, file uploaded.
- [ ] Filters by text, action, record type and date range work.
- [ ] Clicking a row opens the detail, with a before/after table where changed values are in bold.
- [ ] A refused sign-in (for example, a Keycloak user with no staff account) is logged as `auth.login_denied`.
- [ ] There is no way to edit or delete audit entries.

## 8. Notifications

- [ ] The bell shows an unread count.
- [ ] The bell list opens, and clicking an item marks it read and opens its link.
- [ ] The Notifications page has All and Unread tabs, and "Mark all as read" works.

## 9. My profile

- [ ] Edit name and phone, then save.
- [ ] Upload a photo (PNG, JPG or WebP up to 10 MB): it shows in the top bar and user list, in greyscale.
- [ ] A PDF or a file over 10 MB is refused as a photo.
- [ ] Remove the photo.
- [ ] The "Mark me as away" toggle shows as Away in Staff users.
- [ ] Language and appearance (light, dark, system) can be changed here.
- [ ] "Manage sign-in security" opens the Keycloak account page (password, two-step sign-in).

## 10. Look and feel

- [ ] The whole app is black and white only, in both light and dark mode.
- [ ] Logo: the full logo shows when the sidebar is open, and only the icon when it is collapsed.
- [ ] The sidebar collapses and expands, and remembers the choice after a reload.
- [ ] "Soon" items (Companies, Reports) are greyed out and not clickable.
- [ ] ⌘K / Ctrl+K opens the search menu: jump to pages, Invite staff, New role, Add leave, theme, language, sign out.
- [ ] Language switch (ع / EN):
  - [ ] Arabic flips the layout right-to-left with an Arabic font.
  - [ ] The choice is remembered on the next sign-in.
- [ ] Dark mode toggle works on every page.
- [ ] Toast messages appear after saves and errors.

## 11. Security checks

- [ ] Calling the API without signing in returns 401 for any data, for example http://localhost:4100/api/users.
- [ ] The session cookie `swb_sid` is HttpOnly (browser dev tools → Application → Cookies).
- [ ] After 8 hours of inactivity, or 24 hours in total, the session ends and you are asked to sign in again.
- [ ] Changing data from another website is blocked: POST, PATCH, PUT or DELETE requests without the app's own header are refused.

---

# Phase 2: configuration core

**Exit test:** an admin builds a dummy service with a form, three stages and a document template, with no code, and runs a request through it end to end. Sections 12–19 walk through that in order.

**Diagram:** open [docs/testing/workflow.html](docs/testing/workflow.html) in a browser for the same flow as a picture: the accounts, the build order and the request's path, with a check list per step.

**Before you start**
- Task work needs staff who can receive tasks. Invite two users (section 3). Give one the **Licensing Officer** role and the other **Operations Lead**, and tick "Works task queues" for both. Sign in as each once so they become Active.
- Use a private window for the second user.

## 12. Settings

- [ ] Configuration → Settings shows the tenant name, time zone, working days and working hours.
- [ ] Change the working hours and save. An end time before the start time is refused.
- [ ] Holidays are added in Masters → Holidays (next section), not here.
- [ ] Email configuration: set a sender name and a reply-to address, save. The next email in Mailpit shows that sender name and reply-to.
- [ ] Document header and footer: enter some HTML (for example `<strong>{{ tenant.name }}</strong>`), save. A document template's preview and the next generated PDF use it. Clear both fields to go back to the standard layout.
- [ ] Saving settings keeps everything else (initial processes, seed version) intact.

## 13. Masters

- [ ] Masters groups the lists in sections like the reference admin: Activity management, General, People, Documents, Notes and reasons, FAQ/CMS and enquiries, Banking, Others, and Templates (links to the templates list). Each list shows its item count.
- [ ] The search box filters the lists by name.
- [ ] The new built-in lists have starter items: document types, note categories and subcategories, rejection reasons, enquiry types, FAQ and tutorial categories, FAQs, tutorials, banks, bank branches, KPIs, facilities, contact directory.
- [ ] Legal forms and designations have a Risk level field (used by risk scoring).
- [ ] Open Countries: search and the status filter work, and paging works.
- [ ] Click an item, change its Arabic name, save. Mark one inactive: it no longer appears in form pickers.
- [ ] The Fields tab of a built-in list is locked.
- [ ] "Export CSV" downloads every item. "Import" → "Download a template" gives a CSV with the right columns.
- [ ] Import a CSV with one bad row: the check lists the row and its problem, and nothing is saved.
- [ ] Fix the file and import again: the new and updated counts are shown, and the items appear.
- [ ] "New list": create a custom list in a section of your choice, add fields (text, choice, a reference to another list), save, then add items. Its section can be changed on the Fields tab.
- [ ] A custom list with items cannot be deleted; an empty one can.
- [ ] Add a holiday for a working day this week: task due dates (section 18) skip it.

## 14. Queues

- [ ] Queues lists licensing, compliance, finance, PRO and managers, with their roles, member counts and open tasks.
- [ ] Create a queue with one or more roles. A queue with no roles shows "No roles" in bold.
- [ ] The code cannot change after creation.

## 15. Templates

- [ ] Templates lists documents, emails and WhatsApp texts. The type filter works.
- [ ] "New template" → type Document. The editor shows the body, the variable list and a live A4 preview.
- [ ] Click a variable to insert it at the cursor. The preview updates as you type.
- [ ] A misspelt variable, for example `{{ aplicant.name }}`, is reported as unknown.
- [ ] `{{ data.someField }}` shows as `[someField]` in the preview.
- [ ] HTML typed into an email body is shown as text, not run.
- [ ] Add an Arabic version on the العربية tab. Leaving it empty uses the English text.
- [ ] Save: the version number goes up when the content changes.

## 16. Forms

- [ ] "New form" opens the builder on an empty draft.
- [ ] Add sections and fields of several types: short text, email, date, dropdown (with options), file upload, "From a master list" (pick Countries).
- [ ] The preview on the right updates as you edit and can be filled in.
- [ ] Rules: a required field, a max length, a number range and a date with "today" as the earliest date.
- [ ] Conditional field: "Show this field" when a dropdown has a given value. It appears and disappears in the preview.
- [ ] A dropdown with no options, or a master field with no list, shows "Fix before publishing", and Publish is disabled.
- [ ] Save draft, then Publish. The published version becomes read only. "New draft" starts version 2 from it.
- [ ] Discard draft removes version 2. Version 1 stays published.

## 17. Processes

- [ ] "New process" opens the builder on a draft.
- [ ] Build three stages: **Review** (task in the licensing queue, Automatic, SLA 4 hours, decisions "Looks good" / "Need more info" (Ask applicant for more info) / "Reject" (Go to stage Rejected)), **Approval** (task in the managers queue, decisions "Approve" / "Reject"), and end stages **Issued** (Completed) and **Rejected** (Rejected).
- [ ] Set Review's "When all tasks are done, go to" to Approval, and Approval's to Issued.
- [ ] On Issued, "Generate documents" with your document template, and "Send emails" with `request_completed`.
- [ ] On Review, add "Fields staff can edit" and "Hidden fields" from the form's field keys.
- [ ] The check panel reports problems live: a stage with no tasks, a stage nothing leads to, a queue or template that does not exist. Publish stays disabled until they are fixed.
- [ ] The Flow panel shows where each decision leads.
- [ ] Publish the process.

## 18. Services

- [ ] "New service": choose a category, link the form and the process, save.
- [ ] The readiness checklist shows what is missing: an unpublished form or process, process errors, stage fields that are not on the form, unknown template variables, and queues with no staff.
- [ ] Activate works only once the blocking items pass (the others are warnings). While active, the form and process cannot be changed.
- [ ] An inactive service can still be test-run with "Test run".

## 19. Requests: end to end

- [ ] Requests → "New request": choose the service, enter an applicant name and email, start the draft.
- [ ] Save draft keeps partial answers. Submit with a required field empty shows the field errors.
- [ ] Submit: status **In progress**, stage Review. A task is auto-assigned to the Licensing Officer, with a due time in working hours.
- [ ] Mailpit has the "request received" email.
- [ ] As the Licensing Officer: Tasks → My tasks shows it. Open it: hidden fields are not shown, and only the editable fields can be changed.
- [ ] Choose "Need more info" without a comment: refused. Add a comment and tick the fields to fix:
  - [ ] Status **Need more info**, the task is **On hold**, and Mailpit has the email with your comment.
- [ ] As admin: only the marked fields can be changed. Update them and send the request back. The task is open again.
- [ ] As the officer: "Looks good". The request moves to Approval and the task goes to the Operations Lead.
- [ ] The officer cannot act on the lead's task.
- [ ] As the lead: "Approve". Status **Completed**, the PDF appears under Documents and opens, and Mailpit has the completion email.
- [ ] The Activity panel shows every step. Internal events are marked as such.
- [ ] Repeat and choose "Reject": status **Rejected**.
- [ ] Cancel a running request with a reason: open tasks close and the status is **Cancelled**. Delete a draft request.

## 20. Tasks and SLA

- [ ] Tasks tabs: My tasks, Team, Unassigned, On hold, Closed, with counts. The queue filter and search work.
- [ ] A Manual-assignment task lands in Unassigned. "Claim" takes it, "Release" returns it.
- [ ] "Reassign" lists queue members with their open-task count, leave and away status.
- [ ] Mark the officer as away or on leave: new tasks go to another member, or stay unassigned if nobody is available.
- [ ] A task past its due time shows Overdue within 5 minutes (the SLA check runs every 5 minutes) and is counted on the dashboard.

## 21. Versions and tenants

- [ ] Publish a new version of the form or process while a request is running. The running request keeps the old version (shown on the request page). New requests use the new one.
- [ ] Optional, multi-tenant: create a second tenant with `pnpm tenant:create` (see README → Tenants). Its host shows only its own data, and a session from one tenant is refused on the other's host.

## 22. Dashboard (reference layout)

- [ ] The dashboard opens with a black "Hello, name" banner showing My tasks, Tasks on hold, Team tasks and My overdue. Each number opens the matching task list.
- [ ] Open tasks lists the open tasks in your queues (task, request number, applicant, due, assignee or "Unassigned"). "View all" opens the Team tab.
- [ ] Team activity lists the latest steps on your team's requests; each request number opens the request.
- [ ] As the Licensing Officer, only requests from your queues appear in Team activity.

## 23. Document groups

- [ ] Configuration → Document groups lists the sample "Individual KYC" group.
- [ ] Open it: add a document (Masters → Document types), mark it required or optional, add a note, reorder with the arrows, save. The same document cannot be added twice.
- [ ] Each document shows its accepted files (PDF, image or both) and whether it asks for an expiry date.
- [ ] On a service, choose the group under "Required documents" and save. The readiness panel shows how many document types are active.
- [ ] Start a request on that service: the form ends with a "Required documents" section with one upload per document, plus an expiry date where asked.
- [ ] Submit without a required document: refused with the field marked. A PDF uploaded for an image-only document is refused.
- [ ] Change the group afterwards: the running request keeps its original list; a new request gets the new one.
- [ ] A group used by a service cannot be deleted.

## 24. Request notes

- [ ] On a request page, Activity has an "Add an internal note" box with a note category and, after choosing one, its subcategories.
- [ ] Add a note: it appears at the top of the activity with a "Note" badge and the category, and is marked internal.
- [ ] A Licensing Officer can add notes on requests in their queues.

## 25. Initial processes

- [ ] Configuration → Initial processes lists the customer journeys (name reservation, formation, renewal, amendment, deregistration, employee visa, visa renewal, visa cancellation) and the phase that uses each.
- [ ] Choose a service for one journey and save; reload: the choice is kept. Set it back to "Not set".

## 26. Record fields (employee and company fields)

- [ ] Configuration → Record fields has Employee and Company tabs.
- [ ] Add fields of several types, tick "Group update" on one, save. Reload: fields and the group-update mark are kept.
- [ ] A reference field must point to an existing master list.

## 27. Risk configuration

- [ ] Compliance → Risk configuration has Company risk and Visa risk tabs, using the default rules at first.
- [ ] Change a factor weight: the share column updates. Save, reload: kept.
- [ ] Invalid rules are refused, for example a category limit lower than the one before it.
- [ ] Calculator (company): choose the activity "Precious metals and jewellery trading" (high risk): category High. Choose only "Software development" with screening "No match": category Low.
- [ ] Choose "Software development" and screening "Confirmed match": with "Any high factor puts the record in the highest category" on, the result is High and says it was moved up; with it off, Medium.
- [ ] A Licensing Officer cannot open Risk configuration; a Compliance Officer can view and change it.

## 28. Templates from Masters

- [ ] Masters → Templates → "Email templates" opens the templates list filtered to email.

---

## Not built yet (do not test)

- Companies, reports, chained processes (one service runs one process), and a "Future" tab for tasks.
- Sending WhatsApp messages: they are prepared and logged only.
- Customer and partner portals, payments, visas, integrations (UAE PASS, banks, World-Check, GDRFA, MOFA, Zoho, payment gateway, SMS, Adobe Sign).
- Risk scores are not yet applied to requests automatically: the calculator shows the result; scoring on real companies and visas comes with those records (Phases 4–5) and screening with World-Check (Phase 7).
- Record fields appear on company and employee records once those records exist (Phases 4–5). Initial processes are used by the customer portal (Phase 3).
- Enforcement (violations, schedules, reports), IDN process mapping, meeting bookings, CMS pages and the integration settings tiles are in later phases.
- Real client IP addresses in the audit log. Locally it shows the admin container's IP.

## Known local-only settings

HTTP without HTTPS, test passwords, and Keycloak in development mode. These must change before any shared or live environment; see README.md.
