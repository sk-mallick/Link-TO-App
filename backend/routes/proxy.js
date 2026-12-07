const express = require('express');
const router = express.Router();
const { smartFetch } = require('../utils/smartFetcher');
const { assertSafeExternalUrl, createRateLimiter } = require('../utils/urlValidator');

const proxyLimiter = createRateLimiter({ windowMs: 60000, max: 180 });

const HEADERS_TO_OMIT = [
  'set-cookie',
  'content-encoding',
  'content-length',
  'transfer-encoding',
];

function isEmbeddingBlocked(headers) {
  const xfo = (headers.get('x-frame-options') || '').trim().toUpperCase();
  if (xfo === 'DENY' || xfo === 'SAMEORIGIN') {
    return `X-Frame-Options: ${xfo}`;
  }
  const csp = headers.get('content-security-policy') || '';
  const faMatch = csp.match(/frame-ancestors\s+([^;]+)/i);
  if (faMatch && /'none'|'self'/i.test(faMatch[1])) {
    return `CSP frame-ancestors ${faMatch[1].trim()}`;
  }
  return null;
}

/**
 * Subresource proxy for scripts, stylesheets, fonts, images, and API calls
 * ALL /api/proxy/p/:host/*
 */
router.all('/p/:host/*', proxyLimiter, async (req, res) => {
  const host = req.params.host;
  const pathPart = req.params[0] || '';
  const queryString = req.url.includes('?') ? req.url.substring(req.url.indexOf('?')) : '';
  const assetUrl = `https://${host}/${pathPart}${queryString}`;

  try {
    await assertSafeExternalUrl(assetUrl);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);

    const response = await smartFetch(assetUrl, {
      method: req.method,
      signal: controller.signal,
      headers: {
        'Accept': req.headers['accept'] || '*/*',
        'Referer': `https://${host}/`,
      },
    });
    clearTimeout(timeout);

    const contentType = response.headers.get('content-type') || 'application/octet-stream';

    for (const [key, val] of response.headers.entries()) {
      if (!HEADERS_TO_OMIT.includes(key.toLowerCase())) {
        res.setHeader(key, val);
      }
    }
    res.setHeader('Access-Control-Allow-Origin', '*');

    if (contentType.includes('text/css')) {
      let cssText = await response.text();
      cssText = cssText.replace(/url\(\s*['"]?\/(?!\/|api\/proxy\/)([^'")]+)['"]?\s*\)/gi, `url('/api/proxy/p/${host}/$1')`);
      return res.status(response.status).send(cssText);
    }

    if (contentType.includes('application/javascript') || contentType.includes('text/javascript')) {
      const jsText = await response.text();
      return res.status(response.status).type('application/javascript').send(jsText);
    }

    res.status(response.status);
    response.body.pipe(res);
  } catch (err) {
    if (err.name === 'AbortError') {
      return res.status(504).send('Asset fetch timed out');
    }
    console.error(`Asset proxy error (${assetUrl}):`, err.message);
    res.status(502).send('Asset proxy error: ' + err.message);
  }
});

/**
 * Main webpage proxy for mobile preview iframe
 * GET /api/proxy?url=https://example.com
 */
router.get('/', proxyLimiter, async (req, res) => {
  const { url } = req.query;
  if (!url) return res.status(400).send('URL required');

  let parsed;
  try {
    parsed = await assertSafeExternalUrl(url);
  } catch (err) {
    return res.status(400).send(err.message);
  }

  const targetUrl = parsed.href;
  const host = parsed.hostname;
  const targetRoute = (parsed.pathname || '/') + (parsed.search || '') + (parsed.hash || '');

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);

    const response = await smartFetch(targetUrl, {
      signal: controller.signal,
      headers: {
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
      },
    });
    clearTimeout(timeout);

    // Respect security headers: never bypass explicit X-Frame-Options / frame-ancestors restrictions
    const blockedHeader = isEmbeddingBlocked(response.headers);
    if (blockedHeader) {
      return res.status(403).set('X-LTA-Embed-Restricted', blockedHeader).json({
        restricted: true,
        reason: blockedHeader,
        url: targetUrl,
      });
    }

    const contentType = response.headers.get('content-type') || '';

    for (const [key, val] of response.headers.entries()) {
      const k = key.toLowerCase();
      if (!HEADERS_TO_OMIT.includes(k) && k !== 'content-security-policy' && k !== 'x-frame-options') {
        res.setHeader(key, val);
      }
    }
    res.setHeader('Access-Control-Allow-Origin', '*');

    if (contentType.includes('text/html') || contentType.includes('application/xhtml+xml')) {
      let html = await response.text();
      const proxyBase = `/api/proxy/p/${host}/`;

      // 1. Rewrite relative and root-relative URLs in HTML attributes directly to proxyBase
      // Matches href/src/action starting with "./", "/", or plain filename (excluding http:, https:, //, data:, mailto:, tel:, #, /api/proxy)
      html = html.replace(
        /(<(?!base\b)[^>]*\s(?:href|src|poster)=["'])(?!https?:|\/\/|data:|blob:|javascript:|mailto:|tel:|#|\/api\/proxy\/)(?:\.\/|\/)?([^"']*["'])/gi,
        `$1${proxyBase}$2`
      );

      // 2. Keep <base href="/"> so client-side routers (React/Vue/Next) see root basename '/',
      //    while static attributes use /api/proxy/p/:host/ and ESM chunks use import.meta.url.
      if (/<base[^>]*>/i.test(html)) {
        html = html.replace(/<base[^>]*>/i, `<base href="/">`);
      } else if (/<head[^>]*>/i.test(html)) {
        html = html.replace(/<head[^>]*>/i, (match) => `${match}\n<base href="/">`);
      } else {
        html = `<base href="/">` + html;
      }

      // 3. Inject SPA router + cookie + fetch/XHR sandbox bridge BEFORE scripts execute
      const sandboxHelper = `
<script>
  try { window.top = window.self; window.parent = window.self; } catch(e) {}
  try {
    if (window.history && window.history.replaceState) {
      window.history.replaceState(null, '', ${JSON.stringify(targetRoute)});
    }
  } catch(e) {}
  (function() {
    var proxyPrefix = ${JSON.stringify(proxyBase)};
    var targetOrigin = ${JSON.stringify(parsed.origin)};
    function rewriteUrl(u) {
      if (typeof u !== 'string') return u;
      if (!u || u.indexOf(proxyPrefix) === 0 || u.indexOf('/api/proxy') === 0 || u.indexOf('data:') === 0 || u.indexOf('blob:') === 0) return u;
      if (u.indexOf(targetOrigin + '/') === 0) return proxyPrefix + u.slice(targetOrigin.length + 1);
      if (u === targetOrigin) return proxyPrefix;
      if (u.charAt(0) === '/' && u.charAt(1) !== '/') return proxyPrefix + u.slice(1);
      if (u.indexOf('./') === 0) return proxyPrefix + u.slice(2);
      if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(u) && u.charAt(0) !== '#') return proxyPrefix + u;
      return u;
    }
    if (window.fetch) {
      var origFetch = window.fetch.bind(window);
      window.fetch = function(input, init) {
        if (typeof input === 'string') return origFetch(rewriteUrl(input), init);
        return origFetch(input, init);
      };
    }
    if (window.XMLHttpRequest) {
      var origOpen = XMLHttpRequest.prototype.open;
      XMLHttpRequest.prototype.open = function(method, url) {
        var args = Array.prototype.slice.call(arguments);
        args[1] = rewriteUrl(url);
        return origOpen.apply(this, args);
      };
    }
    try {
      if (navigator.serviceWorker) {
        navigator.serviceWorker.register = function() {
          return Promise.resolve({ update: function() { return Promise.resolve(); }, unregister: function() { return Promise.resolve(true); } });
        };
      }
    } catch(e) {}
    var store = { '__test': '1', 'testcookie': '1' };
    try {
      Object.defineProperty(document, 'cookie', {
        get: function() {
          var arr = [];
          for (var k in store) arr.push(k + '=' + store[k]);
          return arr.join('; ');
        },
        set: function(val) {
          if (!val) return;
          var p = val.split(';')[0].split('=');
          if (p.length >= 2) store[p[0].trim()] = p.slice(1).join('=').trim();
        }
      });
    } catch(e) {}
  })();
</script>`;

      if (/<base[^>]*>/i.test(html)) {
        html = html.replace(/(<base[^>]*>)/i, `$1${sandboxHelper}`);
      } else if (/<head[^>]*>/i.test(html)) {
        html = html.replace(/<head[^>]*>/i, (match) => `${match}${sandboxHelper}`);
      } else {
        html = sandboxHelper + html;
      }

      res.status(response.status).send(html);
    } else {
      res.status(response.status);
      response.body.pipe(res);
    }
  } catch (err) {
    if (err.name === 'AbortError') {
      return res.status(504).send('Preview timed out');
    }
    console.error('Proxy error:', err.message);
    res.status(502).send('Proxy error: ' + err.message);
  }
});

module.exports = router;
