/**
 * Role model for the two fixed accounts.
 * - dream@example.com  -> Developer (full read/write access)
 * - normal@example.com -> Viewer (read-only; local date/filter/sort/PDF allowed)
 *
 * Pure module (no import.meta.env / DOM dependencies) so it is unit-testable in Node
 * and importable from both React and repository adapters.
 */

export const DEVELOPER_EMAIL = 'dream@example.com';
export const VIEWER_EMAIL = 'normal@example.com';

export const ROLES = Object.freeze({
  DEVELOPER: 'developer',
  VIEWER: 'viewer',
});

export const LOGIN_ACCOUNTS = Object.freeze([
  Object.freeze({
    username: 'dream',
    email: DEVELOPER_EMAIL,
    role: ROLES.DEVELOPER,
    roleLabel: 'Developer',
    accessLabel: 'Full access',
    description: 'Mark absences, set & assign proxies, manage teachers and routines',
  }),
  Object.freeze({
    username: 'normal',
    email: VIEWER_EMAIL,
    role: ROLES.VIEWER,
    roleLabel: 'Viewer',
    accessLabel: 'Read-only',
    description: 'View records, browse dates and filters, download summary PDF',
  }),
]);

export function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

export function isDeveloperEmail(email) {
  return normalizeEmail(email) === DEVELOPER_EMAIL;
}

/** Fail closed: only the exact developer email gets developer rights; everyone else is a viewer. */
export function roleForEmail(email) {
  return isDeveloperEmail(email) ? ROLES.DEVELOPER : ROLES.VIEWER;
}

export function canWriteWithRole(role) {
  return role === ROLES.DEVELOPER;
}

// Session-level mirror used by non-React repository modules.
// Defaults to viewer (fail closed) until AuthContext resolves the signed-in user.
let sessionRole = ROLES.VIEWER;

export function setSessionRole(role) {
  sessionRole = canWriteWithRole(role) ? ROLES.DEVELOPER : ROLES.VIEWER;
  return sessionRole;
}

export function getSessionRole() {
  return sessionRole;
}

export function assertWriteAllowed() {
  if (!canWriteWithRole(sessionRole)) {
    const err = new Error(
      'Read-only mode: the viewer account cannot add, edit, save, or delete data. Sign in with dream@example.com to make changes.'
    );
    err.code = 'app/read-only';
    throw err;
  }
}
