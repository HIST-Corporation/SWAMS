# HR staff records, documents, and staff requests

Last verified: 2026-12-16. Covers commits `f82459c`, `3f14986`, and `89339c4`.

This guide explains where HR edits employee details and documents, and how staff send change
requests. The app defaults to the real backend; add `?mock=1` in development to use the matching
mock API.

## Where HR edits staff details and documents

Sign in as HR (for example `sarah@swams.com`) and use the **People** group in the sidebar.

| What you want to change | Where to go | Steps | Notes |
| --- | --- | --- | --- |
| Position / designation, department, team, employment type, work site, name, email, joining date | **People → Employee directory** (`/people`) → open the employee → **Edit record** | Change the fields in the dialog and press Save. | Requires `users.manage`. This is the place to update a staff member's position (`Designation`). |
| Employment status (`active`, `on_leave`, `notice`, `former`, `archived`) | Employee profile → **Change status** | Choose the new status, effective date, and required reason; press Apply change. | Recorded as a lifecycle transition; history is kept. |
| Personal details: phone, address, date of birth, citizenship number, PAN number, emergency contact name and phone | Employee profile → **Personal** tab → **Edit personal details** | Change the fields in the form and press **Save personal details**. | Requires `users.manage` to edit. Only sessions that can open the employee profile can read these fields; staff accounts cannot read the profile Personal tab. |
| Employee documents and document files | Employee profile → **Documents** tab (`/people/:id?tab=documents`) | See below. | Requires `users.manage`. Also visible to the employee on their own profile. |
| Document expiry, category, or name | Profile → **Documents** tab → **Edit** on the document row | Update the fields and press **Save changes**. | The form shows the current file name. |
| Attach a file to a new document | Profile → **Documents** tab → **Add document** | Fill Document name (required), Category, optional Expires on, choose an optional file, then press **Save document**. | Categories: Contract, Identity, Certificate, Policy, Other. |
| Replace a document file | Profile → **Documents** tab → **Edit** → choose a file | Pick the new file; the form shows the current file and the selected replacement; press **Save changes**. | The new file replaces the old file on the same document row. |
| Download a document file | Profile → **Documents** tab → **Download** on a row with a file | The file downloads with its original name. | HR can download any employee document file; the employee can download their own. |
| Remove a document | Profile → **Documents** tab → **Remove** | Confirm the action. | Removes the document row and its stored file. |
| Staff change requests | **Approvals** (`/approvals`) → **Staff change requests** | Review the request; download its file if one is attached; press **Approve** or **Reject** with an optional review note. | Approval applies salary, bank account, or document changes to the employee's record. |
| Salary and payroll setup | **Payroll & salary** (`/payroll`) and the profile **Compensation** tab | Use the payroll workspace tabs for salary structures and employees; the profile tab shows current compensation and history. | Staff cannot edit salary directly; they send a salary request from My record. |
| Onboarding and offboarding checklists | **People → Onboarding & offboarding** (`/people/checklists`) or the profile **Checklists** tab | Open an employee's checklist and tick or reopen items. | HR only. |
| Employee account setup | Employee profile → **New setup link** | Create a fresh one-time password setup link. | Shown once and can be emailed. |
| Employee document register | **People → Employee documents** (`/people/documents`) | Filter by category to see all employees' document rows. | Read-only overview; edit from the employee profile Documents tab. |
| Recruitment | **People → Recruitment** (`/recruitment`) | Manage jobs, candidates, interviews, and hiring. | Hiring creates the employee record. |

The Documents tab lets HR:

1. Press **Add document** to create a document with or without a file.
2. Press **Edit** on any row to change its name, category, expiry, or replace its file.
3. Press **Download** when the row has a file; press **Remove** to delete the document.

The **Edit record** form edits the directory and employment fields listed in the table above.
The **Personal** tab fields (phone, address, date of birth, citizenship number, PAN number,
emergency contact name and phone) have their own **Edit personal details** button on the Personal
tab. HR saves them with `PATCH /people/:id` (`phone`, `address`, and a nested `personal` object).
Other profile viewers without personal access do not receive these fields.

## File rules

- Maximum size: **5 MB**.
- Allowed types: PDF, JPEG, PNG, WebP, Word `.doc`/`.docx`, and plain text.
- Files are saved with the document row or request row in Postgres. The request file is copied to
  the new document when HR approves a document request.
- The upload uses the `X-File-Name`, `X-File-Type`, and raw `application/octet-stream` body
  headers on `PUT /people/change-requests/:id/file` and
  `PUT /people/:id/documents/:documentId/file`.

## Staff flow: My record and requests

1. Staff open **My record** (`/my-record`) from the sidebar.
2. They see their details, compensation, own documents, and **My requests**.
3. They choose a request kind — Salary change, Bank account change, or Document change — fill the
   fields, optionally attach a file for a document change, and press **Send request**.
4. If the request is created but the file upload fails, the app remembers the request in
   `sessionStorage` under `swams.myRecord.pendingRetry` (`{ id, personId }`). The form stays in
   document retry mode and pressing **Send request** again uploads the file to the same pending
   request instead of creating a second one. The saved retry clears when the request is decided,
   missing, belongs to another user, or already has a file.
5. Staff can download files attached to their own pending or approved requests and their own
   document files.

## HR document upload retry behavior

- On **Add document**, if the document record saves but the file upload fails, the form switches to
  Edit mode for that same document and keeps the chosen file. Pressing **Save changes** retries the
  file without creating a duplicate document.
- On **Edit**, if the metadata saves but the replacement file upload fails, the form stays open on
  the same document with the chosen file. Pressing **Save changes** retries the upload.
- Reopening Add or Edit clears the previous file input selection. Cancel is disabled while a save
  is in progress.

## Permissions and navigation

- HR needs `users.manage` to edit employee records, manage documents and files, review staff
  requests, and manage checklists. See the role permission matrix for the full role list.
- HR sidebar items: **Approvals**, **Employee directory**, **Employee documents**, **Onboarding &
  offboarding**, and **Payroll & salary** (with the matching permission).
- Staff sidebar item: **My record** (`/my-record`).
- English and Nepali labels live in `packages/i18n/locales/{en,ne}/people.json` and `common.json`.

## Verification

From `Frontend/`:

```bash
pnpm exec eslint apps/web/src/features/people packages/i18n --max-warnings 0
pnpm vitest run apps/web/src/features/people/components/ProfileDocuments.test.jsx \
  apps/web/src/features/people/mocks/handlers.test.js packages/i18n --reporter=dot
node scripts/check-mock-contract.mjs
```

Last results: ESLint clean, 150 focused tests passing (including `ProfileDocuments.test.jsx` for
edit, replace, stale-input clearing, and upload retry, and `ProfileSections.test.jsx` for editing
Personal tab fields and error feedback), mock contract check OK.

The real browser flow was checked on 2026-12-16 as HR Sarah with the real backend: add document +
file (201 + 200), edit and replace file (200 + 200), and download from the profile Documents tab
(200). Staff request + file upload, HR approval, and profile download were also checked earlier on
2026-12-16.

## Related docs

- [Backend storage and API details](../../../Backend/docs/staff-change-requests-and-document-files.md)
- [HR administration implementation record](hr-administration.md)
- [Role permission matrix](role-permission-matrix.md)
- [OpenAPI spec](../../../Backend/openapi.yaml)
