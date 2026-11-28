import dns from 'node:dns/promises';
import net from 'node:net';

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  '0.0.0.0',
  'metadata.google.internal',
  'metadata.goog',
  '169.254.169.254',
]);

export function isPrivateOrReservedIp(ip: string): boolean {
  const cleaned = ip.replace(/^\[|\]$/g, '').toLowerCase();

  // IPv4-mapped IPv6 (e.g. ::ffff:127.0.0.1)
  if (cleaned.startsWith('::ffff:')) {
    const v4Part = cleaned.slice(7);
    if (net.isIPv4(v4Part)) {
      return isPrivateOrReservedIp(v4Part);
    }
  }

  if (net.isIPv4(cleaned)) {
    const octets = cleaned.split('.').map(Number);
    if (octets.length !== 4 || octets.some((o) => Number.isNaN(o))) return true;
    const [a, b] = octets;
    if (a === 0) return true; // 0.0.0.0/8
    if (a === 10) return true; // 10.0.0.0/8
    if (a === 127) return true; // 127.0.0.0/8 loopback
    if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
    if (a === 192 && b === 168) return true; // 192.168.0.0/16
    if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
    if (a >= 224) return true; // Multicast & reserved
    return false;
  }

  if (net.isIPv6(cleaned)) {
    if (cleaned === '::' || cleaned === '::1') return true;
    if (cleaned.startsWith('fc') || cleaned.startsWith('fd')) return true; // Unique local fc00::/7
    if (
      cleaned.startsWith('fe8') ||
      cleaned.startsWith('fe9') ||
      cleaned.startsWith('fea') ||
      cleaned.startsWith('feb')
    ) {
      return true; // Link-local fe80::/10
    }
    return false;
  }

  return true;
}

/**
 * Pure synchronous URL syntax + hostname validation (unit-testable without network).
 */
export function parseAndValidateBaseUrlSyntax(rawUrl: string): URL {
  if (!rawUrl || typeof rawUrl !== 'string') {
    throw new Error('Custom endpoint Base URL is required.');
  }
  const trimmed = rawUrl.trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Custom endpoint Base URL is not a valid URL.');
  }

  if (parsed.protocol !== 'https:') {
    throw new Error('Custom endpoint Base URL must use HTTPS.');
  }

  if (parsed.username || parsed.password) {
    throw new Error('Custom endpoint Base URL must not embed credentials.');
  }

  const host = parsed.hostname.toLowerCase();
  if (
    BLOCKED_HOSTNAMES.has(host) ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localhost')
  ) {
    throw new Error('Private, loopback, or internal hostnames are not permitted.');
  }

  if (net.isIP(host) && isPrivateOrReservedIp(host)) {
    throw new Error('Private or reserved IP addresses are not permitted.');
  }

  return parsed;
}

/**
 * Full async validation including DNS resolution check to prevent private IP rebinding.
 */
export async function validateExternalEndpointUrl(rawUrl: string): Promise<string> {
  const parsed = parseAndValidateBaseUrlSyntax(rawUrl);
  const host = parsed.hostname.toLowerCase();

  if (!net.isIP(host)) {
    let records: Array<{ address: string }>;
    try {
      records = await dns.lookup(host, { all: true });
    } catch {
      throw new Error(`Could not resolve custom endpoint host "${host}".`);
    }
    if (!records.length) {
      throw new Error(`No DNS records found for "${host}".`);
    }
    for (const rec of records) {
      if (isPrivateOrReservedIp(rec.address)) {
        throw new Error('Custom endpoint resolves to a private or restricted IP address.');
      }
    }
  }

  return parsed.toString().replace(/\/+$/, '');
}
