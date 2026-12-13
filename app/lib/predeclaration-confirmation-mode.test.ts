import assert from 'node:assert/strict';
import test from 'node:test';
import { isEarlyPredeclarationConfirmationEnabled } from './predeclaration-confirmation-mode.ts';

test('allows early confirmation by default in development', () => {
  assert.equal(
    isEarlyPredeclarationConfirmationEnabled({ NODE_ENV: 'development' }),
    true,
  );
});

test('allows disabling early confirmation in development', () => {
  assert.equal(
    isEarlyPredeclarationConfirmationEnabled({
      NODE_ENV: 'development',
      ALLOW_EARLY_PREDECLARATION_CONFIRMATION: 'false',
    }),
    false,
  );
});

test('allows explicitly enabled early confirmation outside production', () => {
  assert.equal(
    isEarlyPredeclarationConfirmationEnabled({
      NODE_ENV: 'test',
      ALLOW_EARLY_PREDECLARATION_CONFIRMATION: 'true',
    }),
    true,
  );
});

test('does not allow early confirmation in production', () => {
  assert.equal(
    isEarlyPredeclarationConfirmationEnabled({
      NODE_ENV: 'production',
      ALLOW_EARLY_PREDECLARATION_CONFIRMATION: 'true',
    }),
    false,
  );
});
