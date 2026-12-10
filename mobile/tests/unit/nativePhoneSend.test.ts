import test from 'node:test';
import assert from 'node:assert/strict';
import { NATIVE_TIMEOUT_SECONDS, nativeAuthModule, sendNativeCode, type NativeAuth, type NativeSnapshot } from '../../src/features/onboarding/nativePhoneSend';

const P = '+910000000000';
function fake(emit: (ok: (s: NativeSnapshot) => void, bad?: (e: { code?: string }) => void) => void): () => NativeAuth {
  return () => ({ verifyPhoneNumber: () => ({ on: (_e, ok, bad) => { setImmediate(() => emit(ok, bad)); return undefined; } }) });
}

test('resolves with the verification id when the SMS is sent', async () => {
  assert.equal(await sendNativeCode(fake(ok => ok({ state: 'sent', verificationId: 'vid-1' })), P), 'vid-1');
});

test('an error snapshot rejects with the Firebase code', async () => {
  await assert.rejects(sendNativeCode(fake(ok => ok({ state: 'error', error: { code: 'auth/too-many-requests' } })), P), { code: 'auth/too-many-requests' });
});

test('the error callback rejects with its code', async () => {
  await assert.rejects(sendNativeCode(fake((_ok, bad) => bad?.({ code: 'auth/invalid-phone-number' })), P), { code: 'auth/invalid-phone-number' });
});

test('a throwing module rejects instead of hanging', async () => {
  await assert.rejects(sendNativeCode(() => { throw Object.assign(new Error('x'), { code: 'auth/internal-error' }); }, P), { code: 'auth/internal-error' });
});

test('no answer times out as a network error', async () => {
  await assert.rejects(sendNativeCode(fake(() => undefined), P, 20), { code: 'auth/network-request-failed' });
});

test('nativeAuthModule is null when the native module is not available', () => {
  assert.equal(nativeAuthModule(), null);
});

test('asks for the longest auto-retrieval timeout', async () => {
  let seen: number | undefined;
  const na = (): NativeAuth => ({ verifyPhoneNumber: (_p, t) => { seen = t; return { on: (_e, ok) => { setImmediate(() => ok({ state: 'sent', verificationId: 'v' })); return undefined; } }; } });
  await sendNativeCode(na, P);
  assert.equal(seen, 120);
  assert.equal(NATIVE_TIMEOUT_SECONDS, 120);
});

test('a verified snapshot with a code is handed to onAutoRead, also after the send resolved', async () => {
  const reads: Array<{ verificationId: string; code: string }> = [];
  let emit: (s: NativeSnapshot) => void = () => undefined;
  const na = (): NativeAuth => ({ verifyPhoneNumber: () => ({ on: (_e, ok) => { emit = ok; setImmediate(() => ok({ state: 'sent', verificationId: 'v1' })); return undefined; } }) });
  assert.equal(await sendNativeCode(na, P, 1000, r => reads.push(r)), 'v1');
  assert.equal(reads.length, 0);
  emit({ state: 'verified', verificationId: 'v1', code: '482913' });
  assert.deepEqual(reads, [{ verificationId: 'v1', code: '482913' }]);
});

test('instant verification without a code, or a malformed code, is not auto-read', async () => {
  const reads: unknown[] = [];
  let emit: (s: NativeSnapshot) => void = () => undefined;
  const na = (): NativeAuth => ({ verifyPhoneNumber: () => ({ on: (_e, ok) => { emit = ok; setImmediate(() => ok({ state: 'sent', verificationId: 'v1' })); return undefined; } }) });
  await sendNativeCode(na, P, 1000, r => reads.push(r));
  emit({ state: 'verified', verificationId: 'v1', code: null });
  emit({ state: 'verified', verificationId: 'v1', code: 'abc' });
  emit({ state: 'timeout', verificationId: 'v1' });
  assert.equal(reads.length, 0);
});

test('a throwing onAutoRead does not break the listener', async () => {
  let emit: (s: NativeSnapshot) => void = () => undefined;
  const na = (): NativeAuth => ({ verifyPhoneNumber: () => ({ on: (_e, ok) => { emit = ok; setImmediate(() => ok({ state: 'sent', verificationId: 'v1' })); return undefined; } }) });
  await sendNativeCode(na, P, 1000, () => { throw new Error('x'); });
  assert.doesNotThrow(() => emit({ state: 'verified', verificationId: 'v1', code: '482913' }));
});
