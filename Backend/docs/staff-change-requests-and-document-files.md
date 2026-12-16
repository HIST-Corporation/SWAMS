# Staff change requests and employee document files

Last verified: 2026-12-16. Covers commits `f82459c`, `3f14986`, and `89339c4`.

This feature lets staff ask HR for changes from `/my-record`, lets HR review those requests in
Approvals, and lets HR attach, replace, edit, and remove employee document files on the profile
Documents tab. Files are stored in Postgres and served through the same download route for both
staff-request files and HR-uploaded document files.

## Data model

`prisma/schema.prisma` stores file bytes on the owning row in both tables:

| Model | File columns | Notes |
| --- | --- | --- |
| `StaffChangeRequest` | `fileName`, `fileMime`, `fileSize`, `fileData` | File stays on the pending request until HR decides it. On approval the bytes and metadata are copied to the new `EmployeeDocument`. |
| `EmployeeDocument` | `fileName`, `fileMime`, `fileSize`, `fileData` | One file per document row. A new upload replaces the old file in place. |

Migrations: `20261216120000_staff_change_requests` and `20261216130000_document_files`.

There is no external object storage and no `multer`. The upload routes read raw request bytes with
`express.raw({ type: () => true, limit: 5 MB })`.

## Endpoints

All routes require a signed-in session (`Authorization: Bearer <token>`). `orgId` always comes
from the session, never from the request body.

| Method and path | Who | Purpose |
| --- | --- | --- |
| `GET /people/me/record` | Staff (self) | Own profile summary, compensation, documents, and change requests. |
| `GET /people/change-requests?scope=self\|org&status=` | Staff self; HR with `users.manage` for `scope=org` | List requests; `scope=org` is refused without `users.manage`. |
| `POST /people/change-requests` | Staff (self) | Create a `salary`, `bank_account`, or `document` request with optional note. |
| `PUT /people/change-requests/:id/file` | Request owner, pending document requests only | Attach raw file bytes (headers below). |
| `GET /people/change-requests/:id/file` | Request owner or HR (`users.manage`) | Download the attached request file. |
| `POST /people/change-requests/:id/decision` | HR (`users.manage`) | Approve or reject with optional review note. |
| `POST /people/:id/documents` | HR (`users.manage`) | Create document metadata for an employee. |
| `PATCH /people/:id/documents/:documentId` | HR (`users.manage`) | Edit document name, category, or expiry. |
| `PUT /people/:id/documents/:documentId/file` | HR (`users.manage`) | Attach or replace the file on an employee document. |
| `GET /people/:id/documents/:documentId/file` | HR (`users.manage`) or the employee themselves | Download a stored document file. |
| `DELETE /people/:id/documents/:documentId` | HR (`users.manage`) | Remove the document row and its stored file. |

`GET /people/:id` returns document metadata in `person.documents` only when the session may see
documents, and `access.canSeeDocuments` tells the UI whether to show the Documents tab. The mock
layer in `Frontend/apps/web/src/features/people/mocks/handlers.js` mirrors these routes.

## Upload rules

Both upload routes use the same headers and checks (`staff-record.js` → `readUpload`):

| Header | Use |
| --- | --- |
| `Content-Type: application/octet-stream` | Raw file body. |
| `X-File-Name` | URI-encoded file name. |
| `X-File-Type` | MIME type. |

Limits and validation:

- Maximum size: **5 MB**.
- Allowed types: PDF, JPEG, PNG, WebP, Microsoft Word `.doc`/`.docx`, and plain text.
- File name is decoded, reduced to a safe base name (no path), trimmed, and capped at 200 chars.
- Error codes: `file_name_required`, `invalid_file_type`, `file_required`, `file_too_large`
  (HTTP 413), `invalid_kind` (files only on document requests), and `conflict` (decided request).
- Downloads send the stored MIME type, an `attachment` `Content-Disposition` with a safe ASCII
  fallback and UTF-8 `filename*`, and `Cache-Control: no-store`.

## Employee personal details

`PATCH /people/:id` (`users.manage`) also saves the fields HR edits on the profile **Personal**
tab: `phone`, `address`, and a nested `personal` object with `dateOfBirth`, `citizenshipNo`,
`panNo`, `emergencyName`, and `emergencyPhone`. The columns live on `users` (migration
`20261216150000_personal_details`). Empty values are stored as null. A non-empty `dateOfBirth`
must be a real `YYYY-MM-DD` date; invalid personal input or text over the field limit returns
`422 invalid_personal`. `GET /people/:id`
returns `phone`, `address`, and `personal` only when `access.canSeePersonal` is true; other sessions
receive null for those fields. Only sessions that can open the employee profile can receive these
fields; staff accounts cannot open the profile, and editing needs `users.manage`.

## Approval behavior

`POST /people/change-requests/:id/decision` runs in one Prisma transaction and locks the request
row with `SELECT ... FOR UPDATE`. A second decision on the same request returns
`422 conflict` instead of applying twice. On approval:

- `salary` requests update the employee's compensation.
- `bank_account` requests update the bank account.
- `document` requests create an `EmployeeDocument` and copy any attached file metadata and bytes.
- Audit actions are written to `audit_logs` (`people` entity): `changeRequested`,
  `documentAttached`, `changeApproved` / `changeRejected`, `documentUpdated`,
  `documentFileUpdated`, `documentDeleted`.

## Verification

From `Backend/`:

```bash
npx eslint . --max-warnings 0
node scripts/lint-openapi.mjs
DATABASE_URL=postgresql://swams:swams@localhost:5432/swams_test \
JWT_ACCESS_SECRET=thisisasecretfortestingpurposesonly32chars \
JWT_REFRESH_SECRET=thisisasecretfortestingpurposesonly32chars \
node --test tests/contract-people.test.js
```

Last results: ESLint clean, OpenAPI lint OK (97 paths), `contract-people.test.js` 20/20 passing.
The tests cover request creation, approval copying the file to the employee document, HR and
employee downloads, refusal for other employees, bad file types, empty files, HR document file
attach/replace/download, and staff refusal on HR document uploads.

## Related docs

- [Frontend HR and staff user guide](../../Frontend/docs/frontend/people-and-documents.md)
- [Backend contract matrix](contract.md)
- [OpenAPI spec](../openapi.yaml)
