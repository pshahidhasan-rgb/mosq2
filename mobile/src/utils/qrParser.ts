import { DEFAULT_SERVER_URL } from '../constants/theme';
import type { ParsedQrTarget } from '../types/session';

const RAW_SESSION_ID_REGEX = /^[a-zA-Z0-9][a-zA-Z0-9_-]{1,63}$/;

export function normalizeServerUrl(url?: string | null): string {
  const raw = (url || DEFAULT_SERVER_URL).trim();
  if (!raw) return DEFAULT_SERVER_URL;
  const withScheme = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  return withScheme.replace(/\/+$/, '');
}

/**
 * Parses QR code text, deep-link URLs, or manual session codes into a structured target.
 * Supports:
 *  - https://187.52.124.4.sslip.io/join.html?session=mnn-lvdwj1&lang=en
 *  - https://187.52.124.4.sslip.io/join?session=mnn-lvdwj1
 *  - https://187.52.124.4.sslip.io/s/mnn-lvdwj1
 *  - noorpath://join?session=mnn-lvdwj1&lang=ar&host=https://187.52.124.4.sslip.io
 *  - noorpath://session/mnn-lvdwj1
 *  - Raw session IDs like "mnn-lvdwj1"
 */
export function parseQrTarget(
  rawInput: string,
  defaultHost: string = DEFAULT_SERVER_URL
): ParsedQrTarget | null {
  const input = (rawInput || '').trim();
  if (!input) return null;

  const normalizedDefaultHost = normalizeServerUrl(defaultHost);

  // 1. Raw session ID (e.g. "mnn-lvdwj1")
  if (RAW_SESSION_ID_REGEX.test(input)) {
    return {
      sessionId: input,
      serverBaseUrl: normalizedDefaultHost,
    };
  }

  // 2. noorpath:// (primary) or mishkah:// (legacy fallback) custom scheme
  if (/^(?:noorpath|mishkah):\/\//i.test(input)) {
    try {
      const parsed = new URL(input);
      const hostParam = parsed.searchParams.get('host');
      const langParam = parsed.searchParams.get('lang') || undefined;
      const querySession = parsed.searchParams.get('session');

      let sessionId = querySession ? querySession.trim() : '';
      if (!sessionId) {
        const cleanPath = `${parsed.hostname || ''}${parsed.pathname || ''}`.replace(/^\/+/, '');
        if (cleanPath.startsWith('session/')) {
          sessionId = cleanPath.slice('session/'.length).split('/')[0] || '';
        } else if (parsed.pathname && parsed.pathname !== '/' && parsed.pathname !== '/join') {
          sessionId = parsed.pathname.replace(/^\/+/, '').split('/')[0] || '';
        }
      }

      if (!sessionId || !RAW_SESSION_ID_REGEX.test(sessionId)) {
        return null;
      }

      return {
        sessionId,
        language: langParam,
        serverBaseUrl: hostParam ? normalizeServerUrl(hostParam) : normalizedDefaultHost,
      };
    } catch {
      return null;
    }
  }

  // 3. HTTP / HTTPS URLs
  if (/^https?:\/\//i.test(input)) {
    try {
      const parsed = new URL(input);
      const pathname = (parsed.pathname || '').replace(/\/+$/, '');
      const langParam = parsed.searchParams.get('lang') || undefined;
      const querySession = parsed.searchParams.get('session');
      let sessionId = querySession ? querySession.trim() : '';

      const isKnownJoinPath =
        pathname === '/join.html' ||
        pathname === '/join' ||
        pathname.startsWith('/s/');

      if (!isKnownJoinPath && !sessionId) {
        return null;
      }

      if (!sessionId && pathname.startsWith('/s/')) {
        sessionId = pathname.slice('/s/'.length).split('/')[0] || '';
      }

      if (!sessionId || !RAW_SESSION_ID_REGEX.test(sessionId)) {
        return null;
      }

      return {
        sessionId,
        language: langParam,
        serverBaseUrl: `${parsed.protocol}//${parsed.host}`,
      };
    } catch {
      return null;
    }
  }

  return null;
}
