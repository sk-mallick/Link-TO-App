const dns = require('dns').promises;
const net = require('net');

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata.google.internal',
  '169.254.169.254',
]);

function isPrivateIPv4(ip) {
  const parts = ip.split('.').map((n) => parseInt(n, 10));
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) return true;
  const [a, b] = parts;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local & cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 0 && parts[2] === 0) return true; // 192.0.0.0/24
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 198 && (b === 18 || b === 19)) return true; // benchmark
  if (a >= 224) return true; // multicast & reserved
  return false;
}

function isPrivateIPv6(ip) {
  const normalized = ip.toLowerCase();
  if (normalized === '::' || normalized === '::1') return true;
  if (normalized.startsWith('::ffff:')) {
    const v4 = normalized.slice(7);
    if (net.isIPv4(v4)) return isPrivateIPv4(v4);
  }
  if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true; // unique local
  if (/^fe[89ab][0-9a-f]:/i.test(normalized) || normalized.startsWith('fe80')) return true; // link-local
  return false;
}

function isPrivateIp(ip) {
  const clean = (ip || '').split('%')[0];
  if (net.isIPv4(clean)) return isPrivateIPv4(clean);
  if (net.isIPv6(clean)) return isPrivateIPv6(clean);
  return true;
}

/**
 * Validates and normalizes an external HTTP/HTTPS URL, protecting against SSRF
 * to localhost, private subnets, link-local metadata endpoints, and unsafe schemes.
 */
async function assertSafeExternalUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') {
    throw new Error('Website URL is required');
  }

  let candidate = rawUrl.trim();
  if (!candidate) throw new Error('Website URL is required');

  // Reject unsafe schemes explicitly before auto-prefixing https://
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(candidate) && !/^https?:\/\//i.test(candidate)) {
    throw new Error('Only http:// and https:// URLs are supported');
  }
  if (!/^https?:\/\//i.test(candidate)) {
    candidate = 'https://' + candidate;
  }

  let parsed;
  try {
    parsed = new URL(candidate);
  } catch {
    throw new Error('Please enter a valid website URL');
  }

  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new Error('Only HTTP and HTTPS protocols are permitted');
  }

  if (parsed.username || parsed.password) {
    throw new Error('URLs containing embedded credentials are not allowed');
  }

  const hostname = parsed.hostname.toLowerCase();
  if (!hostname || hostname.length > 253) {
    throw new Error('Invalid website hostname');
  }

  if (
    BLOCKED_HOSTNAMES.has(hostname) ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal')
  ) {
    throw new Error('Local and internal network addresses are blocked for security');
  }

  if (net.isIP(hostname) && isPrivateIp(hostname)) {
    throw new Error('Private IP addresses are blocked for security');
  }

  // DNS resolution check (guards against domains resolving to loopback/private IPs)
  try {
    const records = await dns.lookup(hostname, { all: true });
    if (!records || records.length === 0) {
      throw new Error(`Could not resolve domain "${hostname}"`);
    }
    for (const rec of records) {
      if (isPrivateIp(rec.address)) {
        throw new Error(`Domain "${hostname}" resolves to a private network address and cannot be accessed`);
      }
    }
  } catch (err) {
    if (err.message.includes('cannot be accessed') || err.message.includes('Could not resolve')) {
      throw err;
    }
    // ENOTFOUND / EAI_AGAIN -> clear user-facing error
    throw new Error(`Website host "${hostname}" could not be resolved`);
  }

  return parsed;
}

/**
 * Synchronous lightweight rate limiter middleware per client IP
 */
function createRateLimiter({ windowMs = 60000, max = 60 } = {}) {
  const hits = new Map();

  // Periodic cleanup of expired windows
  setInterval(() => {
    const cutoff = Date.now() - windowMs;
    for (const [ip, timestamps] of hits.entries()) {
      const fresh = timestamps.filter((t) => t > cutoff);
      if (fresh.length === 0) hits.delete(ip);
      else hits.set(ip, fresh);
    }
  }, windowMs).unref();

  return (req, res, next) => {
    const ip = req.ip || req.socket?.remoteAddress || 'unknown';
    const now = Date.now();
    const cutoff = now - windowMs;
    const recent = (hits.get(ip) || []).filter((t) => t > cutoff);

    if (recent.length >= max) {
      return res.status(429).json({
        error: 'Too many requests. Please wait a moment before trying again.',
      });
    }

    recent.push(now);
    hits.set(ip, recent);
    next();
  };
}

module.exports = { assertSafeExternalUrl, createRateLimiter };
