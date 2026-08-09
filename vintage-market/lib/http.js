// Small HTTP helpers over node:http. No framework -- the whole point is that
// this runs anywhere Node runs, including a bare Docker container.

import { randomUUID, timingSafeEqual } from 'node:crypto';

export const json = (res, body, status = 200, headers = {}) => {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(payload),
    'Cache-Control': 'no-store',
    ...headers
  });
  res.end(payload);
};

export const html = (res, body, status = 200, headers = {}) => {
  res.writeHead(status, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    // The admin renders user-supplied item copy; keep the blast radius small.
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    ...headers
  });
  res.end(body);
};

export const redirect = (res, location, status = 303) => {
  res.writeHead(status, { Location: location });
  res.end();
};

export const text = (res, body, status = 200, type = 'text/plain; charset=utf-8') => {
  res.writeHead(status, { 'Content-Type': type });
  res.end(body);
};

/** Read and parse a request body. Caps size so a stray upload cannot OOM the box. */
export async function readBody(req, { limit = 12 * 1024 * 1024 } = {}) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new HttpError(413, 'Request body too large.');
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks);
  const type = req.headers['content-type'] ?? '';

  if (type.includes('application/json')) {
    if (!raw.length) return {};
    try { return JSON.parse(raw.toString('utf8')); }
    catch { throw new HttpError(400, 'Invalid JSON body.'); }
  }
  if (type.includes('application/x-www-form-urlencoded')) {
    return Object.fromEntries(new URLSearchParams(raw.toString('utf8')));
  }
  return { _raw: raw, _text: raw.toString('utf8') };
}

export class HttpError extends Error {
  constructor(status, message, extra = {}) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

/**
 * Public base URL. Behind the reverse proxy on sastx.net the socket says
 * "http" and "localhost", but every share link, canonical tag and QR code we
 * generate has to say the real https host -- otherwise staff paste a link to
 * localhost into Instagram.
 */
export function baseUrl(req) {
  if (process.env.BASE_URL) return process.env.BASE_URL.replace(/\/$/, '');
  const fwdProto = String(req.headers['x-forwarded-proto'] ?? '').split(',')[0].trim();
  const fwdHost = String(req.headers['x-forwarded-host'] ?? '').split(',')[0].trim();
  const proto = fwdProto || 'http';
  const host = fwdHost || req.headers.host || 'localhost';
  return `${proto}://${host}`;
}

export const parseCookies = req => {
  const out = {};
  for (const part of String(req.headers.cookie ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
};

export function setCookie(res, name, value, { maxAge = 60 * 60 * 24 * 30, httpOnly = true, secure = null } = {}) {
  const bits = [`${name}=${encodeURIComponent(value)}`, 'Path=/', `Max-Age=${maxAge}`, 'SameSite=Lax'];
  if (httpOnly) bits.push('HttpOnly');
  // Behind TLS termination the socket is plain http, so trust the proxy header.
  if (secure ?? process.env.FORCE_SECURE_COOKIES === '1') bits.push('Secure');
  const prev = res.getHeader('Set-Cookie');
  const list = prev ? (Array.isArray(prev) ? prev : [prev]) : [];
  res.setHeader('Set-Cookie', [...list, bits.join('; ')]);
}

export const clearCookie = (res, name) =>
  setCookie(res, name, '', { maxAge: 0 });

// --- admin sessions ------------------------------------------------------
//
// In-memory, which is correct for a demo: a container restart logs everyone
// out, and there is nothing on disk to leak. The real build swaps this for
// emailed magic links.

const sessions = new Map();
const SESSION_TTL_MS = 1000 * 60 * 60 * 12;

export function createSession(staff) {
  const id = randomUUID();
  sessions.set(id, { staff, expires: Date.now() + SESSION_TTL_MS });
  return id;
}

export function getSession(id) {
  if (!id) return null;
  const s = sessions.get(id);
  if (!s) return null;
  if (s.expires < Date.now()) { sessions.delete(id); return null; }
  return s.staff;
}

export const destroySession = id => sessions.delete(id);

/** Constant-time compare so the demo PIN cannot be probed by timing. */
export function pinMatches(input, expected) {
  const a = Buffer.from(String(input ?? ''));
  const b = Buffer.from(String(expected ?? ''));
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export const escapeHtml = s => String(s ?? '').replace(/[&<>"']/g, c =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
