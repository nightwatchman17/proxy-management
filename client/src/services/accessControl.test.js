import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEVELOPER_EMAIL,
  VIEWER_EMAIL,
  ROLES,
  LOGIN_ACCOUNTS,
  roleForEmail,
  isDeveloperEmail,
  canWriteWithRole,
  setSessionRole,
  getSessionRole,
  assertWriteAllowed,
} from '../auth/roles.js';

test('role resolution maps dream to developer and fails closed to viewer for everyone else', () => {
  assert.equal(roleForEmail('dream@example.com'), ROLES.DEVELOPER);
  assert.equal(roleForEmail('  DREAM@Example.com  '), ROLES.DEVELOPER);
  assert.equal(isDeveloperEmail('Dream@Example.com'), true);

  assert.equal(roleForEmail('normal@example.com'), ROLES.VIEWER);
  assert.equal(roleForEmail('other@example.com'), ROLES.VIEWER);
  assert.equal(roleForEmail('dream@evil.com'), ROLES.VIEWER);
  assert.equal(roleForEmail('dream@example.com.evil'), ROLES.VIEWER);
  assert.equal(roleForEmail(''), ROLES.VIEWER);
  assert.equal(roleForEmail(null), ROLES.VIEWER);
  assert.equal(roleForEmail(undefined), ROLES.VIEWER);

  assert.equal(canWriteWithRole(ROLES.DEVELOPER), true);
  assert.equal(canWriteWithRole(ROLES.VIEWER), false);
  assert.equal(canWriteWithRole('admin'), false);
});

test('login screen exposes exactly the two expected username options in order', () => {
  assert.equal(LOGIN_ACCOUNTS.length, 2);
  assert.deepEqual(LOGIN_ACCOUNTS.map((a) => a.username), ['dream', 'normal']);
  assert.deepEqual(LOGIN_ACCOUNTS.map((a) => a.email), [DEVELOPER_EMAIL, VIEWER_EMAIL]);
  assert.deepEqual(LOGIN_ACCOUNTS.map((a) => a.role), [ROLES.DEVELOPER, ROLES.VIEWER]);
  assert.equal(LOGIN_ACCOUNTS[0].accessLabel, 'Full access');
  assert.equal(LOGIN_ACCOUNTS[1].accessLabel, 'Read-only');
});

test('session role mirror and assertWriteAllowed guard writes (default fail-closed)', () => {
  setSessionRole(ROLES.VIEWER);
  assert.equal(getSessionRole(), ROLES.VIEWER);
  assert.throws(
    () => assertWriteAllowed(),
    (err) => err.code === 'app/read-only' && /read-only/i.test(err.message)
  );

  // Unknown / null roles also stay read-only
  setSessionRole('something-else');
  assert.equal(getSessionRole(), ROLES.VIEWER);
  assert.throws(() => assertWriteAllowed(), (err) => err.code === 'app/read-only');

  setSessionRole(ROLES.DEVELOPER);
  assert.equal(getSessionRole(), ROLES.DEVELOPER);
  assert.doesNotThrow(() => assertWriteAllowed());

  // Reset to fail-closed viewer for other tests sharing the process.
  setSessionRole(ROLES.VIEWER);
  assert.equal(getSessionRole(), ROLES.VIEWER);
});
