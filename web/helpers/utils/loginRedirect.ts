/**
CELLA Frontend
Website and Mobile templates that can be used to communicate
with CELLA WMS APIs.
Copyright (C) 2023 KLOCEL <contact@klocel.com>

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU General Public License as published by
the Free Software Foundation, either version 3 of the License, or
(at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU General Public License for more details.

You should have received a copy of the GNU General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.
**/

/**
 * Return to the requested page after the login.
 *
 * Whenever the user lands on the login page — a page opened without a valid session (link,
 * bookmark, page refreshed after the token expired) or any logout (session expired while
 * working, the menu's « Logout ») — they are sent to `/login?redirect=<the page>`; once logged
 * in, the login form sends them back there instead of the home page.
 *
 * The value travels in the URL, so it is untrusted: only a path of this application is
 * followed (`/…`, never `//host` or `/\host`, which a browser reads as another site), and never
 * one of the authentication pages themselves.
 *
 * Paths are `router.asPath`, i.e. without the locale prefix: the router adds the current
 * locale back on the push. SSO keeps the parameter for free: `signIn('oidc')` comes back to
 * `window.location.href` by default, the very `/login?redirect=…` URL, where the login form
 * runs `ssoLogin` and then follows it.
 */

export const LOGIN_REDIRECT_PARAM = 'redirect';

// pages reachable without a session: never a destination to come back to
const AUTH_PAGES = ['/login', '/reset-password', '/forgot-password'];

function isAuthPage(path: string): boolean {
    const pathname = path.split(/[?#]/)[0].replace(/\/+$/, '') || '/';
    return AUTH_PAGES.includes(pathname);
}

// control characters (a newline or tab inside the URL) are never part of a page path
// (a loop rather than a regex: eslint's no-control-regex, and no string spread on the ES5 target)
function hasControlCharacter(value: string): boolean {
    for (let i = 0; i < value.length; i++) {
        const code = value.charCodeAt(i);
        if (code < 0x20 || code === 0x7f) return true;
    }
    return false;
}

/** The redirect target when it is a safe in-app path, `null` otherwise. */
export function getSafeLoginRedirect(value: unknown): string | null {
    const raw = Array.isArray(value) ? value[0] : value;
    if (typeof raw !== 'string' || raw === '') return null;
    // an in-app absolute path only: no scheme, no protocol-relative `//host`, no `/\host`
    if (!raw.startsWith('/') || raw.startsWith('//') || raw.startsWith('/\\')) return null;
    if (hasControlCharacter(raw)) return null;
    if (isAuthPage(raw)) return null;
    return raw;
}

/** `/login`, carrying `currentPath` as the page to come back to when it is worth it. */
export function getLoginPath(currentPath?: string | null): string {
    const target = getSafeLoginRedirect(currentPath);
    // the home page is where the login lands anyway
    if (!target || target === '/') return '/login';
    return `/login?${LOGIN_REDIRECT_PARAM}=${encodeURIComponent(target)}`;
}

/** Where to go once logged in: the page carried by `/login?redirect=…`, the home page otherwise. */
export function getPostLoginPath(query: Record<string, unknown> | undefined | null): string {
    return getSafeLoginRedirect(query?.[LOGIN_REDIRECT_PARAM]) ?? '/';
}
