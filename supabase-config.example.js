/**
 * CyclePulse Supabase Configuration Template
 * Copy to supabase-config.js (or run `npm run sync:env` from .env).
 */
(function (global) {
  'use strict';

  const SUPABASE_URL = 'YOUR_SUPABASE_URL';
  const SUPABASE_ANON_KEY = 'YOUR_SUPABASE_ANON_KEY';

  const isConfigured =
    typeof SUPABASE_URL === 'string' &&
    SUPABASE_URL.startsWith('http') &&
    !SUPABASE_URL.includes('YOUR_SUPABASE_URL') &&
    typeof SUPABASE_ANON_KEY === 'string' &&
    SUPABASE_ANON_KEY.length > 20 &&
    !SUPABASE_ANON_KEY.includes('YOUR_SUPABASE_ANON_KEY');

  let supabaseClient = null;
  if (isConfigured && global.supabase && typeof global.supabase.createClient === 'function') {
    supabaseClient = global.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true
      }
    });
  }

  global.SUPABASE_URL = SUPABASE_URL;
  global.SUPABASE_ANON_KEY = SUPABASE_ANON_KEY;
  global.supabaseClient = supabaseClient;

  global.CyclePulse = global.CyclePulse || {};
  global.CyclePulse.Supabase = {
    url: SUPABASE_URL,
    anonKey: SUPABASE_ANON_KEY,
    client: supabaseClient,
    isConfigured
  };
})(window);
