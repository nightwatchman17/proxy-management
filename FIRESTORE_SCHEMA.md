# Firestore Schema — Proxy Manager

This document defines the Firestore data model used by the Firebase-backed repository adapter
(`client/src/repositories/firebaseStore.js`). Collections map 1:1 to the localStorage state keys.

## Collections

### `teachers`
Teacher directory. One document per teacher.

Document ID: `<auto uid>`

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | string | Yes | Teacher id (matches doc id) |
| `name` | string | Yes | Full name |
| `subjects` | string[] | No | Subjects taught, e.g. `["Math","Physics"]` |
| `active` | boolean | No | Whether teacher is active (default true) |
| `phone` | string | No | |
| `email` | string | No | |
| `position` | string | No | |
| `maxDailyClasses` | number | No | Override daily class limit for this teacher |

### `routines`
Weekly class routine slots. One document per slot.

Document ID: `<auto uid>`

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | string | Yes | Slot id (matches doc id) |
| `teacherId` | string | Yes | Regular teacher for this slot |
| `day` | string | Yes | Day name, e.g. `Sunday` |
| `version` | string | Yes | `JIDSC` or `NDMSC` |
| `className` | string | Yes | Class, e.g. `8A` |
| `section` | string | No | Section, e.g. `A` |
| `subject` | string | Yes | Subject |
| `periodLabel` | string | No | Period label, e.g. `Period 1` |
| `startTime` | string | Yes | `HH:MM` |
| `endTime` | string | Yes | `HH:MM` |
| `room` | string | No | Room number |

### `absences`
Daily absence records. One document per absent teacher per date.

Document ID: `<auto uid>`

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | string | Yes | Absence id (matches doc id) |
| `date` | string | Yes | `YYYY-MM-DD` |
| `teacherId` | string | Yes | Absent teacher id |
| `reason` | string | No | Optional reason |
| `createdAt` | string | Yes | ISO timestamp |

### `assignments`
Saved proxy assignments. One document per assignment.

Document ID: `<auto uid>` (or `plan_*` for unsaved plan rows)

| Field | Type | Required | Notes |
|---|---|---|---|
| `id` | string | Yes | Assignment id (matches doc id) |
| `date` | string | Yes | `YYYY-MM-DD` |
| `routineSlotId` | string | Yes | Routine slot being covered |
| `absentTeacherId` | string | Yes | |
| `absentTeacherName` | string | Yes | |
| `className` | string | Yes | |
| `section` | string | No | |
| `subject` | string | Yes | |
| `periodLabel` | string | No | |
| `startTime` | string | Yes | `HH:MM` |
| `endTime` | string | Yes | `HH:MM` |
| `version` | string | No | |
| `proxyTeacherId` | string | No | Null if unassigned |
| `proxyTeacherName` | string | No | |
| `status` | string | Yes | `ASSIGNED`, `UNASSIGNED`, `APPROVED`, `CANCELLED` |
| `note` | string | No | |
| `generatedAt` | string | No | ISO timestamp |
| `updatedAt` | string | Yes | ISO timestamp |

### `settings`
App settings. Single document with id `config`.

| Field | Type | Required | Notes |
|---|---|---|---|
| `maxDailyClasses` | number | No | Default daily class limit (default 5) |
| `classDedupeMigrated` | boolean | No | Migration flag |
| `currentDate` | string | No | Currently selected working date (`YYYY-MM-DD`), synced across devices |

## Indexes required

See `firestore.indexes.json`. Composite indexes are needed for:
- `absences` on `date` + `teacherId` (ascending, ascending)
- `assignments` on `date` + `status` (ascending, ascending)

## Security rules

See `firestore.rules`. Because this app runs entirely in the browser with no backend
authentication, rules allow read/write to all collections. Secure with Firebase Auth
before exposing to untrusted users.
