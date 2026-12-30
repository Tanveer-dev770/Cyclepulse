/**
 * Generates supabase-config.js from .env or process.env (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY)
 * so static HTML pages (login.html, index.html, admin.html) stay synced without committing credentials.
 */
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const envPath = path.join(root, '.env');

function parseEnvFile(filePath) {
  const result = {};
  if (!fs.existsSync(filePath)) return result;
  const lines = fs.readFileSync(filePath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    result[key] = val;
  }
  return result;
}

const fileEnv = parseEnvFile(envPath);
const supabaseUrl = process.env.VITE_SUPABASE_URL || fileEnv.VITE_SUPABASE_URL || 'YOUR_SUPABASE_URL';
const supabaseAnonKey =
  process.env.VITE_SUPABASE_ANON_KEY || fileEnv.VITE_SUPABASE_ANON_KEY || 'YOUR_SUPABASE_ANON_KEY';

const content = `/**
 * CyclePulse Supabase Configuration (Auto-generated from .env / environment variables)
 * Do not commit this file with live keys; see supabase-config.example.js and .gitignore.
 */
(function (global) {
  'use strict';

  const SUPABASE_URL = ${JSON.stringify(supabaseUrl)};
  const SUPABASE_ANON_KEY = ${JSON.stringify(supabaseAnonKey)};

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
`;

fs.writeFileSync(path.join(root, 'supabase-config.js'), content, 'utf8');
console.log(`Generated supabase-config.js (configured: ${!supabaseUrl.includes('YOUR_SUPABASE_URL')})`);
