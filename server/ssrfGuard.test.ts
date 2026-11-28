import test from 'node:test';
import assert from 'node:assert/strict';
import { isPrivateOrReservedIp, parseAndValidateBaseUrlSyntax } from './ssrfGuard';

test('isPrivateOrReservedIp blocks loopback, RFC1918, metadata, and IPv6 local addresses', () => {
  assert.equal(isPrivateOrReservedIp('127.0.0.1'), true);
  assert.equal(isPrivateOrReservedIp('169.254.169.254'), true);
  assert.equal(isPrivateOrReservedIp('10.0.1.5'), true);
  assert.equal(isPrivateOrReservedIp('172.16.0.1'), true);
  assert.equal(isPrivateOrReservedIp('192.168.1.10'), true);
  assert.equal(isPrivateOrReservedIp('::1'), true);
  assert.equal(isPrivateOrReservedIp('::ffff:127.0.0.1'), true);
  assert.equal(isPrivateOrReservedIp('8.8.8.8'), false);
});

test('parseAndValidateBaseUrlSyntax enforces HTTPS and rejects internal hostnames', () => {
  assert.throws(() => parseAndValidateBaseUrlSyntax('http://openrouter.ai/api/v1'), /HTTPS/);
  assert.throws(() => parseAndValidateBaseUrlSyntax('https://localhost:8080/v1'), /not permitted/);
  assert.throws(() => parseAndValidateBaseUrlSyntax('https://169.254.169.254/latest'), /not permitted/);
  assert.throws(() => parseAndValidateBaseUrlSyntax('https://metadata.google.internal/v1'), /not permitted/);

  const valid = parseAndValidateBaseUrlSyntax('https://openrouter.ai/api/v1');
  assert.equal(valid.hostname, 'openrouter.ai');
});
