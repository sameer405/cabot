/**
 * PostHog Analytics Configuration (auto-generated)
 *
 * Usage: import { initPostHog, posthog } from './posthog';
 *
 * For JavaScript projects:
 * - Remove `as any` cast on the window assignment (line: `(window as any).posthogStatus`)
 * - Use import path './posthog.js' instead of './posthog'
 */

import posthog from 'posthog-js';

const POSTHOG_KEY = import.meta.env.VITE_PUBLIC_POSTHOG_KEY;
const POSTHOG_HOST = import.meta.env.VITE_PUBLIC_POSTHOG_HOST || 'https://us.i.posthog.com';

export function initPostHog() {
  if (typeof window !== 'undefined' && POSTHOG_KEY) {
    posthog.init(POSTHOG_KEY, {
      api_host: POSTHOG_HOST,
      person_profiles: 'always',
      capture_pageview: false,        // CRITICAL: Capture after identify, not before
      capture_pageleave: true,
      autocapture: true,
      capture_exceptions: true,       // Capture JS errors and promise rejections
      persistence: 'localStorage',    // Cross-browser compatible (Firefox/Safari)
      disable_cookie: true,           // Disable cookies for Firefox/Safari compatibility

      // Session Replay
      disable_session_recording: false,
      enable_recording_console_log: true,
      session_recording: {
        maskAllInputs: false,
        maskTextSelector: '[data-ph-mask]',
        recordCrossOriginIframes: true,
      },

      session_idle_timeout_seconds: 1800,
      capture_performance: true,

      // Verification callbacks — log in all environments so silent failures are visible
      loaded: (ph) => {
        console.log('[PostHog] SDK loaded successfully, distinct_id:', ph.get_distinct_id());
      },
    });
  } else if (typeof window !== 'undefined' && !POSTHOG_KEY) {
    console.warn('[PostHog] VITE_PUBLIC_POSTHOG_KEY not set — PostHog disabled. Check your .env file and restart the dev server.');
  }
}

export function getSessionId() {
  return posthog.get_session_id();
}

export function resetSession() {
  if (posthog.sessionManager) {
    posthog.sessionManager.resetSessionId();
  }
}

// Diagnostic function — call from browser console: posthogStatus()
// or from a debug component to check integration health
export function getPostHogStatus() {
  const status = {
    sdkLoaded: typeof posthog !== 'undefined',
    initialized: posthog.__loaded ?? false,
    distinctId: posthog.get_distinct_id?.() ?? 'N/A',
    apiKey: POSTHOG_KEY ? `${POSTHOG_KEY.substring(0, 8)}...` : 'NOT SET',
    host: POSTHOG_HOST,
    sessionId: posthog.get_session_id?.() ?? 'N/A',
    identifiedUser: posthog.get_property?.('$user_id') ?? 'anonymous',
  };
  console.table(status);
  return status;
}

// Expose to browser console for easy debugging
if (typeof window !== 'undefined') {
  (window as any).posthogStatus = getPostHogStatus;    // Remove type cast for JS projects
}

export { posthog };
