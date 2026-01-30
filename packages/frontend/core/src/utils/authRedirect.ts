/**
 * Forsion unified login integration.
 * Handles token from redirect, validation against backend, and redirect to login page.
 */

import { openDB } from 'idb';

const TOKEN_KEY = 'auth_token';
const IDB_NAME = 'affine-token';
const IDB_STORE = 'tokens';

declare global {
  interface Window {
    __FORSION_AUTH_URL__?: string;
  }
}

function getAuthBaseUrl(): string {
  if (typeof window !== 'undefined' && window.__FORSION_AUTH_URL__) {
    return window.__FORSION_AUTH_URL__;
  }
  return 'http://localhost:3001/auth';
}

/**
 * Write token to IndexedDB for worker access.
 */
async function writeTokenToIDB(endpoint: string, token: string): Promise<void> {
  try {
    const db = await openDB(IDB_NAME, 1, {
      upgrade(database) {
        if (!database.objectStoreNames.contains(IDB_STORE)) {
          database.createObjectStore(IDB_STORE, { keyPath: 'endpoint' });
        }
      },
    });
    await db.put(IDB_STORE, { endpoint, token });
  } catch (e) {
    console.warn('Failed to write token to IndexedDB:', e);
  }
}

/**
 * Remove token from IndexedDB.
 */
async function removeTokenFromIDB(endpoint: string): Promise<void> {
  try {
    const db = await openDB(IDB_NAME, 1, {
      upgrade(database) {
        if (!database.objectStoreNames.contains(IDB_STORE)) {
          database.createObjectStore(IDB_STORE, { keyPath: 'endpoint' });
        }
      },
    });
    await db.delete(IDB_STORE, endpoint);
  } catch (e) {
    console.warn('Failed to remove token from IndexedDB:', e);
  }
}

/**
 * Get all possible backend origins for token storage.
 * Returns both the frontend origin and the backend URL for dev mode.
 */
function getBackendOrigins(): string[] {
  if (typeof window === 'undefined') return [];
  
  const origins = [window.location.origin];
  
  // In dev mode, also add the backend URL for socket connections
  // This ensures the token is available for both HTTP and WebSocket requests
  if (BUILD_CONFIG.debug) {
    const backendUrl = 'http://localhost:3010';
    if (!origins.includes(backendUrl)) {
      origins.push(backendUrl);
    }
  }
  
  return origins;
}

/**
 * Initialize auth: read token from URL (return from login page) and persist to localStorage and IndexedDB.
 * Call on app startup.
 * 
 * This function is async to ensure tokens are written to IndexedDB before WebSocket connections are made.
 */
export async function initAuth(): Promise<boolean> {
  if (typeof window === 'undefined') return false;

  const urlParams = new URLSearchParams(window.location.search);
  const tokenFromUrl = urlParams.get('token');

  if (tokenFromUrl) {
    localStorage.setItem(TOKEN_KEY, tokenFromUrl);
    // Also write to IndexedDB for worker access (for all possible endpoints)
    // IMPORTANT: Wait for all writes to complete before returning
    const origins = getBackendOrigins();
    await Promise.all(origins.map(origin => writeTokenToIDB(origin, tokenFromUrl)));
    urlParams.delete('token');
    const newUrl = urlParams.toString()
      ? `${window.location.pathname}?${urlParams}`
      : window.location.pathname;
    window.history.replaceState({}, '', newUrl);
    return true;
  }

  // If token exists in localStorage, ensure it's also in IndexedDB
  const existingToken = localStorage.getItem(TOKEN_KEY);
  if (existingToken) {
    const origins = getBackendOrigins();
    // IMPORTANT: Wait for all writes to complete before returning
    await Promise.all(origins.map(origin => writeTokenToIDB(origin, existingToken)));
  }

  return !!existingToken;
}

/**
 * Redirect to Forsion unified login page.
 * @param appName - App identifier for analytics (e.g. 'notebase')
 */
export function redirectToLogin(appName?: string): void {
  const currentUrl = encodeURIComponent(window.location.href);
  let authUrl = `${getAuthBaseUrl()}?redirect=${currentUrl}`;
  if (appName) {
    authUrl += `&app=${appName}`;
  }
  window.location.href = authUrl;
}

/**
 * Validate token against backend (e.g. Notebase GET /api/auth/session).
 * If invalid, clear token and redirect to login.
 * @param apiBaseUrl - Backend base URL (e.g. Notebase server URL)
 * @param appName - App identifier for redirect
 * @returns true if valid, false if redirected to login
 */
export async function validateAndRedirect(
  apiBaseUrl: string,
  appName?: string
): Promise<boolean> {
  const token = localStorage.getItem(TOKEN_KEY);
  if (!token) {
    redirectToLogin(appName);
    return false;
  }

  try {
    const sessionUrl =
      apiBaseUrl === ''
        ? '/api/auth/session'
        : `${apiBaseUrl.replace(/\/$/, '')}/api/auth/session`;
    const res = await fetch(sessionUrl, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = (await res.json()) as { user?: unknown };
    if (res.ok && data.user) {
      return true;
    }
    localStorage.removeItem(TOKEN_KEY);
    redirectToLogin(appName);
    return false;
  } catch {
    // Network error: allow offline use
    return true;
  }
}

/**
 * Clear auth and redirect to login.
 */
export function logout(appName?: string): void {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem('current_username');
  // Also remove from IndexedDB (for all possible endpoints)
  const origins = getBackendOrigins();
  origins.forEach(origin => removeTokenFromIDB(origin));
  redirectToLogin(appName);
}

/**
 * Get current JWT token.
 * Returns null in worker context or when localStorage is unavailable.
 */
export function getToken(): string | null {
  if (typeof localStorage === 'undefined') return null;
  return localStorage.getItem(TOKEN_KEY);
}
