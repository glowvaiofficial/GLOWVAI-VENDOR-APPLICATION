import assert from 'node:assert/strict';
import test from 'node:test';
import { EMPTY_PAYOUT, payoutBody, payoutProblem } from '../../src/features/profile/payoutForm';

const bank = { ...EMPTY_PAYOUT, holderName: 'A B', bankName: 'HDFC', ifsc: 'hdfc0001234', accountNumber: '1234 5678 9012' };

test('a complete bank account is accepted and cleaned', () => {
  assert.equal(payoutProblem(bank), null);
  assert.deepEqual(payoutBody(bank), { holderName: 'A B', bankName: 'HDFC', ifsc: 'HDFC0001234', accountNumber: '123456789012' });
});
test('a UPI ID alone is enough', () => {
  const d = { ...EMPTY_PAYOUT, holderName: 'A B', upiVpa: 'ab@okhdfc' };
  assert.equal(payoutProblem(d), null);
  assert.deepEqual(payoutBody(d), { holderName: 'A B', upiVpa: 'ab@okhdfc' });
});
test('empty, bad IFSC, short account and bad UPI are refused with a clear message', () => {
  assert.match(payoutProblem(EMPTY_PAYOUT) ?? '', /holder/);
  assert.match(payoutProblem({ ...EMPTY_PAYOUT, holderName: 'A B' }) ?? '', /bank account or a UPI/);
  assert.match(payoutProblem({ ...bank, ifsc: 'BAD' }) ?? '', /IFSC/);
  assert.match(payoutProblem({ ...bank, accountNumber: '123' }) ?? '', /9 to 18/);
  assert.match(payoutProblem({ ...bank, upiVpa: 'nope' }) ?? '', /UPI/);
});
