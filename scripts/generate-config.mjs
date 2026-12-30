/**
 * Generates supabase-config.js from process.env (Vercel) or .env (local),
 * and builds the clean static output directory `public/` for Vercel deployment.
 */
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const envPath = path.join(root, '.env');
const publicDir = path.join(root, 'public');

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

const envChecks = [
  { key: 'VITE_SUPABASE_URL', source: 'process.env.VITE_SUPABASE_URL', val: process.env.VITE_SUPABASE_URL },
  { key: 'SUPABASE_URL', source: 'process.env.SUPABASE_URL', val: process.env.SUPABASE_URL },
  { key: 'NEXT_PUBLIC_SUPABASE_URL', source: 'process.env.NEXT_PUBLIC_SUPABASE_URL', val: process.env.NEXT_PUBLIC_SUPABASE_URL },
  { key: 'VITE_SUPABASE_URL', source: '.env:VITE_SUPABASE_URL', val: fileEnv.VITE_SUPABASE_URL },
  { key: 'SUPABASE_URL', source: '.env:SUPABASE_URL', val: fileEnv.SUPABASE_URL }
];
const keyChecks = [
  { key: 'VITE_SUPABASE_ANON_KEY', source: 'process.env.VITE_SUPABASE_ANON_KEY', val: process.env.VITE_SUPABASE_ANON_KEY },
  { key: 'SUPABASE_ANON_KEY', source: 'process.env.SUPABASE_ANON_KEY', val: process.env.SUPABASE_ANON_KEY },
  { key: 'VITE_SUPABASE_PUBLISHABLE_KEY', source: 'process.env.VITE_SUPABASE_PUBLISHABLE_KEY', val: process.env.VITE_SUPABASE_PUBLISHABLE_KEY },
  { key: 'NEXT_PUBLIC_SUPABASE_ANON_KEY', source: 'process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY', val: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY },
  { key: 'VITE_SUPABASE_ANON_KEY', source: '.env:VITE_SUPABASE_ANON_KEY', val: fileEnv.VITE_SUPABASE_ANON_KEY },
  { key: 'SUPABASE_ANON_KEY', source: '.env:SUPABASE_ANON_KEY', val: fileEnv.SUPABASE_ANON_KEY }
];

const matchedUrl = envChecks.find((entry) => entry.val && String(entry.val).trim());
const matchedKey = keyChecks.find((entry) => entry.val && String(entry.val).trim());

const supabaseUrl = matchedUrl ? String(matchedUrl.val).trim() : 'YOUR_SUPABASE_URL';
const supabaseAnonKey = matchedKey ? String(matchedKey.val).trim() : 'YOUR_SUPABASE_ANON_KEY';
const urlSource = matchedUrl ? matchedUrl.source : 'none';
const keySource = matchedKey ? matchedKey.source : 'none';

const isConfigured =
  supabaseUrl.startsWith('http') &&
  !supabaseUrl.includes('YOUR_SUPABASE_URL') &&
  supabaseAnonKey.length > 20 &&
  !supabaseAnonKey.includes('YOUR_SUPABASE_ANON_KEY');

const configContent = `/**
 * CyclePulse Supabase Configuration (Auto-generated from process.env / .env)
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
`;

// Write supabase-config.js to root (for local static opening)
fs.writeFileSync(path.join(root, 'supabase-config.js'), configContent, 'utf8');

// Assemble clean static `public/` directory for Vercel Static Build
fs.rmSync(publicDir, { recursive: true, force: true });
fs.mkdirSync(publicDir, { recursive: true });

const staticFiles = [
  'index.html',
  'login.html',
  'admin.html',
  'manifest.json',
  'sw.js',
  'supabase-config.js'
];

for (const file of staticFiles) {
  const src = path.join(root, file);
  if (fs.existsSync(src)) {
    fs.copyFileSync(src, path.join(publicDir, file));
  }
}

for (const dir of ['css', 'icons', 'js']) {
  const srcDir = path.join(root, dir);
  if (fs.existsSync(srcDir)) {
    fs.cpSync(srcDir, path.join(publicDir, dir), { recursive: true });
  }
}

console.log(
  `Generated supabase-config.js (configured: ${isConfigured}, urlSource: ${urlSource}, keySource: ${keySource}) and built public/ directory.`
);
