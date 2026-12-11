import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LINK_COPY, existingAccountHintFor, existingAccountMessage, linkErrorCopy, parseSessionResponse, setExistingAccountHint,
} from '../../src/features/onboarding/partnerLinkRules';

test('link errors map to calm copy', () => {
  assert.equal(linkErrorCopy(400, 'CODE_WRONG').text, LINK_COPY.CODE_WRONG);
  assert.equal(linkErrorCopy(400, 'CODE_EXPIRED').text, 'That code has expired. Send a new one.');
  assert.equal(linkErrorCopy(400, 'CODE_EXPIRED').restart, true);
  assert.equal(linkErrorCopy(409, 'PHONE_LINKED_ELSEWHERE').text, LINK_COPY.PHONE_LINKED_ELSEWHERE);
  assert.equal(linkErrorCopy(429, '').text, LINK_COPY.TOO_MANY_REQUESTS);
  assert.equal(linkErrorCopy(403, 'NOT_AN_EMAIL_ACCOUNT').text, LINK_COPY.GENERIC);
  assert.equal(linkErrorCopy(502, 'PHONE_CHECK_FAILED').text, LINK_COPY.GENERIC);
  assert.equal(linkErrorCopy(500, '').restart, false);
});

test('session reply: linked, not linked, junk', () => {
  assert.deepEqual(parseSessionResponse(200, { ok: true, linked: true, customToken: 'tok' }), { kind: 'linked', customToken: 'tok' });
  assert.deepEqual(parseSessionResponse(200, { ok: true, linked: true }), { kind: 'none' });
  assert.deepEqual(parseSessionResponse(200, { ok: true, linked: false, existingAccount: { maskedEmail: 'a***@x.com' } }), { kind: 'not-linked', maskedEmail: 'a***@x.com' });
  assert.deepEqual(parseSessionResponse(200, { ok: true, linked: false }), { kind: 'not-linked', maskedEmail: null });
  assert.deepEqual(parseSessionResponse(429, { ok: true, linked: true, customToken: 't' }), { kind: 'none' });
  assert.deepEqual(parseSessionResponse(200, null), { kind: 'none' });
  assert.deepEqual(parseSessionResponse(200, { ok: false }), { kind: 'none' });
});

test('hint is per uid and clearable', () => {
  setExistingAccountHint('u1', 'a***@x.com');
  assert.equal(existingAccountHintFor('u1'), 'a***@x.com');
  assert.equal(existingAccountHintFor('u2'), null);
  assert.equal(existingAccountHintFor(null), null);
  setExistingAccountHint('u1', null);
  assert.equal(existingAccountHintFor('u1'), null);
  assert.match(existingAccountMessage('a***@x.com'), /\(a\*\*\*@x\.com\)/);
});
