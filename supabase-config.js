/**
 * CyclePulse Supabase Configuration (Auto-generated from process.env / .env)
 */
(function (global) {
  'use strict';

  const SUPABASE_URL = "https://rtqetjrbdbqjvpoqtmwf.supabase.co";
  const SUPABASE_ANON_KEY = "sb_publishable_lNfahO63P4z2M_32zQfoRA_usu6WGbA";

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
  global.__SUPABASE_CONFIG__ = {
    url: SUPABASE_URL,
    anonKey: SUPABASE_ANON_KEY,
    isConfigured
  };

  global.CyclePulse = global.CyclePulse || {};
  global.CyclePulse.Supabase = {
    url: SUPABASE_URL,
    anonKey: SUPABASE_ANON_KEY,
    client: supabaseClient,
    isConfigured
  };
})(window);
