import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ARRIVAL_HINT, REUSE_WINDOW_MS, RESEND_SECONDS_FIREBASE, RESEND_SECONDS_SHOP, firebaseThrottleCopy, alreadySentNotice, createSendGuard, formatRetryAfter, throttleCopy, wrongCodeCopy,
} from '../../src/features/onboarding/otpGuard';

const P = '+910000000000';
const throttle = (e: unknown) => (e as { throttled?: boolean }).throttled === true;
const throttled = () => Object.assign(new Error('x'), { throttled: true });

function clock() {
  let t = 1_000_000;
  return { now: () => t, advance: (ms: number) => { t += ms; } };
}

test('two quick taps send once (single flight)', async () => {
  const g = createSendGuard();
  let sends = 0;
  let release: () => void = () => undefined;
  const gate = new Promise<void>(r => { release = r; });
  const doSend = async () => { sends += 1; await gate; };
  const a = g.send(P, doSend, throttle);
  const b = g.send(P, doSend, throttle);
  assert.equal(g.isSending(P), true);
  release();
  assert.deepEqual(await Promise.all([a, b]), ['sent', 'sent']);
  assert.equal(sends, 1);
  assert.equal(g.isSending(P), false);
});

test('a code sent under 5 minutes ago is reused, not sent again', async () => {
  const c = clock();
  const g = createSendGuard(c.now);
  let sends = 0;
  const doSend = async () => { sends += 1; };
  assert.equal(await g.send(P, doSend, throttle), 'sent');
  c.advance(REUSE_WINDOW_MS - 1000);
  assert.equal(await g.send(P, doSend, throttle), 'reused');
  assert.equal(sends, 1);
  c.advance(2000);
  assert.equal(await g.send(P, doSend, throttle), 'sent');
  assert.equal(sends, 2);
});

test('another number is not affected, and resend is a real send', async () => {
  const g = createSendGuard();
  let sends = 0;
  const doSend = async () => { sends += 1; };
  await g.send(P, doSend, throttle);
  await g.send('+911111111111', doSend, throttle);
  assert.equal(sends, 2);
  assert.equal(await g.send(P, doSend, throttle, { resend: true }), 'sent');
  assert.equal(sends, 3);
});

test('throttle with a recent code falls back to the code step', async () => {
  const c = clock();
  const g = createSendGuard(c.now);
  await g.send(P, async () => undefined, throttle);
  c.advance(8 * 60 * 1000); // past reuse (5 min), inside 10 min
  assert.equal(await g.send(P, async () => { throw throttled(); }, throttle), 'already-sent');
});

test('throttle without a recent code (or after 10 minutes) rethrows', async () => {
  const c = clock();
  const g = createSendGuard(c.now);
  await assert.rejects(g.send(P, async () => { throw throttled(); }, throttle));
  await g.send(P, async () => undefined, throttle);
  c.advance(11 * 60 * 1000);
  await assert.rejects(g.send(P, async () => { throw throttled(); }, throttle));
  assert.equal(g.isSending(P), false);
});

test('other failures are rethrown and not remembered; forget clears', async () => {
  const g = createSendGuard();
  await assert.rejects(g.send(P, async () => { throw new Error('net'); }, throttle), /net/);
  assert.equal(await g.send(P, async () => undefined, throttle), 'sent');
  g.forget(P);
  assert.equal(await g.send(P, async () => undefined, throttle), 'sent');
});

test('resend countdown left follows the last send', async () => {
  const c = clock();
  const g = createSendGuard(c.now);
  assert.equal(g.resendWaitLeft(P, 30), 0);
  await g.send(P, async () => undefined, throttle);
  c.advance(10_000);
  assert.equal(g.resendWaitLeft(P, 30), 20);
  c.advance(60_000);
  assert.equal(g.resendWaitLeft(P, 30), 0);
});

test('retry-after formatting and copy', () => {
  assert.equal(formatRetryAfter(45), 'in 45 s');
  assert.equal(formatRetryAfter(120), 'in 2 min');
  assert.equal(formatRetryAfter(121), 'in 3 min');
  assert.equal(formatRetryAfter(undefined), 'in about 5 minutes');
  assert.equal(throttleCopy(), 'Too many codes were requested for this number. Please try again in about 5 minutes. If you already got a code, tap \u201cI already have a code\u201d.');
  assert.equal(throttleCopy(90), 'Too many codes were requested for this number. Please try again in 2 min. If you already got a code, tap \u201cI already have a code\u201d.');
  assert.equal(
    firebaseThrottleCopy(),
    'Firebase is limiting new codes for this number. Please don\u2019t tap again for a while (it can take up to an hour). If you already received an SMS, tap \u201cI already have a code\u201d.',
  );
  assert.doesNotMatch(firebaseThrottleCopy(), /5 min/);
  assert.equal(ARRIVAL_HINT, 'Your code can take a few minutes to arrive. Keep this screen open. Don\u2019t tap Resend.');
  assert.equal(RESEND_SECONDS_SHOP, 30);
  assert.equal(RESEND_SECONDS_FIREBASE, 60);
  assert.equal(alreadySentNotice('+91 ••••• 1234'), 'We already sent a code to +91 ••••• 1234. Enter it below.');
  assert.equal(wrongCodeCopy(2), 'That code is not right. You have 2 tries left.');
  assert.equal(wrongCodeCopy(1), 'That code is not right. You have 1 try left.');
  assert.match(wrongCodeCopy(), /not right/);
  assert.doesNotMatch(throttleCopy(), /wait a while/i);
});

test('throttled with no earlier send rejects and reports no pending code', async () => {
  const g = createSendGuard();
  await assert.rejects(g.send(P, async () => { throw throttled(); }, throttle));
  assert.equal(g.hasPending(P), false);
});

test('hasPending is true for 10 minutes after a real send, then false', async () => {
  const c = clock();
  const g = createSendGuard(c.now);
  await g.send(P, async () => undefined, throttle);
  assert.equal(g.hasPending(P), true);
  c.advance(11 * 60 * 1000);
  assert.equal(g.hasPending(P), false);
});
