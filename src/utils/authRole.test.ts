import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeAccountRole, resolveAccountRole } from './authRole.ts';

test('normalizeAccountRole accepts court and defaults all other values to citizen', () => {
  assert.equal(normalizeAccountRole('court'), 'court');
  assert.equal(normalizeAccountRole('citizen'), 'citizen');
  assert.equal(normalizeAccountRole(null), 'citizen');
  assert.equal(normalizeAccountRole(undefined), 'citizen');
  assert.equal(normalizeAccountRole('admin'), 'citizen');
});

test('resolveAccountRole assigns court for new accounts requesting court role', () => {
  assert.equal(
    resolveAccountRole({
      profileExists: false,
      requestedRole: 'court',
    }),
    'court'
  );
});

test('resolveAccountRole defaults new accounts to citizen when requestedRole is citizen or omitted', () => {
  assert.equal(
    resolveAccountRole({
      profileExists: false,
      requestedRole: 'citizen',
    }),
    'citizen'
  );
  assert.equal(
    resolveAccountRole({
      profileExists: false,
      requestedRole: null,
    }),
    'citizen'
  );
});

test('resolveAccountRole preserves existing stored role and never overwrites it on login', () => {
  assert.equal(
    resolveAccountRole({
      profileExists: true,
      existingRole: 'court',
      requestedRole: 'citizen',
    }),
    'court'
  );
  assert.equal(
    resolveAccountRole({
      profileExists: true,
      existingRole: 'citizen',
      requestedRole: 'court',
    }),
    'citizen'
  );
});

