/**
 * CyclePulse Authentication & Profile Service
 * Primary: Supabase Auth + public.profiles (when supabase-config.js is configured)
 * Fallback: LocalStorage adapter when Supabase credentials are placeholders
 */
(function (global) {
  'use strict';

  const USERS_KEY = 'cyclepulse_users';
  const ACTIVE_USER_KEY = 'cyclepulse_active_user';
  const USER_DATA_PREFIX = 'cyclepulse_data_';
  const ADMIN_CONFIG_KEY = 'cyclepulse_admin_config';
  const ADMIN_SESSION_KEY = 'cyclepulse_admin_session';

  function getSupa() {
    const existing = global.CyclePulse?.Supabase;
    const cfg = global.__SUPABASE_CONFIG__;
    const url = String(existing?.url || cfg?.url || global.SUPABASE_URL || '').trim();
    const anonKey = String(existing?.anonKey || cfg?.anonKey || global.SUPABASE_ANON_KEY || '').trim();
    const isConfigured = Boolean(
      url.startsWith('http') &&
        !url.includes('YOUR_SUPABASE_URL') &&
        anonKey.length > 20 &&
        !anonKey.includes('YOUR_SUPABASE_ANON_KEY')
    );

    let client = existing?.client || global.supabaseClient || null;
    if (isConfigured && !client && global.supabase && typeof global.supabase.createClient === 'function') {
      client = global.supabase.createClient(url, anonKey, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true
        }
      });
      global.supabaseClient = client;
    }

    if (isConfigured) {
      global.CyclePulse = global.CyclePulse || {};
      global.CyclePulse.Supabase = { url, anonKey, client, isConfigured };
    }

    return { url, anonKey, client, isConfigured };
  }

  function hashSecret(plain) {
    const str = 'cp_salt_v1::' + String(plain || '');
    let h1 = 0x811c9dc5;
    let h2 = 0x9e3779b9;
    for (let i = 0; i < str.length; i++) {
      const ch = str.charCodeAt(i);
      h1 ^= ch;
      h1 = Math.imul(h1, 0x01000193);
      h2 ^= ch + (i << 1);
      h2 = Math.imul(h2, 0x85ebca6b);
    }
    return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
  }

  function readJson(key, fallback) {
    try {
      const raw = global.localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (_err) {
      return fallback;
    }
  }

  function writeJson(key, value) {
    try {
      global.localStorage.setItem(key, JSON.stringify(value));
    } catch (_err) {}
  }

  function getUsers() {
    const list = readJson(USERS_KEY, []);
    return Array.isArray(list) ? list : [];
  }

  function saveUsers(users) {
    writeJson(USERS_KEY, users);
  }

  function getUserDataKey(userId) {
    return `${USER_DATA_PREFIX}${userId}`;
  }

  function getUserDataRaw(userId) {
    if (!userId) return null;
    return readJson(getUserDataKey(userId), null);
  }

  function getActiveSession() {
    const session = readJson(ACTIVE_USER_KEY, null);
    if (!session || !session.userId) return null;
    return session;
  }

  // ==================== LOCAL FALLBACK AUTH ====================

  function registerUser({ fullName, email, password, factoryDept }) {
    const cleanName = String(fullName || '').trim();
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanPass = String(password || '');
    const cleanDept = String(factoryDept || '').trim();

    if (!cleanName) return { ok: false, error: 'Full Name is required.' };
    if (!cleanEmail || cleanEmail.length < 3) return { ok: false, error: 'Enter a valid Email or Username.' };
    if (cleanPass.length < 6) return { ok: false, error: 'Password must be at least 6 characters.' };

    const users = getUsers();
    if (users.some((u) => u.email.toLowerCase() === cleanEmail)) {
      return { ok: false, error: 'An account with this Email already exists.' };
    }

    const now = new Date().toISOString();
    const newUser = {
      id: `usr-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      fullName: cleanName.slice(0, 80),
      email: cleanEmail.slice(0, 100),
      passwordHash: hashSecret(cleanPass),
      factoryDept: cleanDept.slice(0, 80),
      role: 'user',
      status: 'Active',
      createdAt: now,
      lastLoginAt: now
    };

    users.push(newUser);
    saveUsers(users);

    const session = {
      userId: newUser.id,
      email: newUser.email,
      fullName: newUser.fullName,
      factoryDept: newUser.factoryDept,
      role: 'user',
      loginAt: now
    };
    writeJson(ACTIVE_USER_KEY, session);
    return { ok: true, user: newUser, session };
  }

  function loginUser({ email, password }) {
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanPass = String(password || '');
    if (!cleanEmail || !cleanPass) return { ok: false, error: 'Enter both Email and Password.' };

    const users = getUsers();
    const user = users.find((u) => u.email.toLowerCase() === cleanEmail);
    if (!user || user.passwordHash !== hashSecret(cleanPass)) {
      return { ok: false, error: 'Invalid Email or Password.' };
    }
    if (user.status === 'Suspended' || user.status === 'suspended') {
      return { ok: false, error: 'This account has been suspended by an administrator.' };
    }

    const now = new Date().toISOString();
    user.lastLoginAt = now;
    saveUsers(users);

    const session = {
      userId: user.id,
      email: user.email,
      fullName: user.fullName,
      factoryDept: user.factoryDept || '',
      role: user.role || 'user',
      loginAt: now
    };
    writeJson(ACTIVE_USER_KEY, session);
    return { ok: true, user, session };
  }

  function logoutUser() {
    try {
      global.localStorage.removeItem(ACTIVE_USER_KEY);
    } catch (_err) {}
  }

  function requireUserAuth(loginPath = './login.html') {
    const rawSession = readJson(ACTIVE_USER_KEY, null);
    if (!rawSession || !rawSession.userId) {
      global.location.replace(loginPath);
      return null;
    }
    const user = getUsers().find((u) => u.id === rawSession.userId);
    if (!user || user.status === 'Suspended' || user.status === 'suspended') {
      logoutUser();
      global.location.replace(`${loginPath}${user ? '?reason=suspended' : ''}`);
      return null;
    }
    return rawSession;
  }

  // ==================== SUPABASE ASYNC AUTH ====================

  async function registerUserAsync({ fullName, email, password, factoryDept }) {
    const supa = getSupa();
    if (!supa.isConfigured) {
      return registerUser({ fullName, email, password, factoryDept });
    }
    if (!supa.client) {
      return { ok: false, error: 'Supabase keys are configured, but the Supabase SDK failed to load. Refresh and try again.' };
    }

    const cleanName = String(fullName || '').trim();
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanPass = String(password || '');
    const cleanDept = String(factoryDept || '').trim();

    if (!cleanName) return { ok: false, error: 'Full Name is required.' };
    if (!cleanEmail || !cleanEmail.includes('@')) {
      return { ok: false, error: 'Please enter a valid email address.' };
    }
    if (cleanPass.length < 6) {
      return { ok: false, error: 'Password must be at least 6 characters.' };
    }

    const { data, error } = await supa.client.auth.signUp({
      email: cleanEmail,
      password: cleanPass,
      options: {
        data: {
          full_name: cleanName,
          factory_name: cleanDept
        }
      }
    });

    if (error) return { ok: false, error: error.message };
    if (!data?.user) return { ok: false, error: 'Sign up failed. Please try again.' };

    // Ensure profile row exists with full_name and factory_name when session is immediately active
    if (data.session) {
      await supa.client.from('profiles').upsert(
        {
          id: data.user.id,
          full_name: cleanName,
          email: cleanEmail,
          factory_name: cleanDept,
          role: 'user',
          status: 'active'
        },
        { onConflict: 'id' }
      );

      const session = {
        userId: data.user.id,
        email: cleanEmail,
        fullName: cleanName,
        factoryDept: cleanDept,
        role: 'user',
        loginAt: new Date().toISOString()
      };
      writeJson(ACTIVE_USER_KEY, session);
      return { ok: true, needsConfirmation: false, session };
    }

    return {
      ok: true,
      needsConfirmation: true,
      message: 'Account created! Please check your email inbox to confirm your address, then sign in.'
    };
  }

  async function loginUserAsync({ email, password }) {
    const supa = getSupa();
    if (!supa.isConfigured) {
      return loginUser({ email, password });
    }
    if (!supa.client) {
      return { ok: false, error: 'Supabase keys are configured, but the Supabase SDK failed to load. Refresh and try again.' };
    }

    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanPass = String(password || '');
    if (!cleanEmail || !cleanPass) return { ok: false, error: 'Enter both Email and Password.' };

    const { data, error } = await supa.client.auth.signInWithPassword({
      email: cleanEmail,
      password: cleanPass
    });

    if (error) return { ok: false, error: error.message };
    if (!data?.user) return { ok: false, error: 'Unable to sign in.' };

    const { data: profile } = await supa.client
      .from('profiles')
      .select('*')
      .eq('id', data.user.id)
      .maybeSingle();

    if (profile && profile.status === 'suspended') {
      await supa.client.auth.signOut();
      return { ok: false, error: 'This account has been suspended by an administrator.' };
    }

    const session = {
      userId: data.user.id,
      email: profile?.email || data.user.email || cleanEmail,
      fullName: profile?.full_name || data.user.user_metadata?.full_name || cleanEmail.split('@')[0],
      factoryDept: profile?.factory_name || data.user.user_metadata?.factory_name || '',
      role: profile?.role || 'user',
      loginAt: new Date().toISOString()
    };
    writeJson(ACTIVE_USER_KEY, session);
    return { ok: true, session };
  }

  async function getActiveSessionAsync() {
    const supa = getSupa();
    if (!supa.isConfigured) {
      const local = getActiveSession();
      if (!local) return null;
      const u = getUsers().find((x) => x.id === local.userId);
      return u && u.status !== 'Suspended' ? local : null;
    }
    if (!supa.client) {
      return null;
    }

    const { data, error } = await supa.client.auth.getSession();
    if (error || !data?.session?.user) {
      logoutUser();
      return null;
    }

    const user = data.session.user;
    const { data: profile } = await supa.client
      .from('profiles')
      .select('*')
      .eq('id', user.id)
      .maybeSingle();

    if (profile && profile.status === 'suspended') {
      await supa.client.auth.signOut();
      logoutUser();
      return { suspended: true };
    }

    const session = {
      userId: user.id,
      email: profile?.email || user.email || '',
      fullName: profile?.full_name || user.user_metadata?.full_name || 'IE User',
      factoryDept: profile?.factory_name || user.user_metadata?.factory_name || '',
      role: profile?.role || 'user',
      loginAt: new Date().toISOString()
    };
    writeJson(ACTIVE_USER_KEY, session);
    return session;
  }

  async function requireUserAuthAsync(loginPath = './login.html') {
    const supa = getSupa();
    if (!supa.isConfigured || !supa.client) {
      return requireUserAuth(loginPath);
    }

    const sess = await getActiveSessionAsync();
    if (!sess) {
      global.location.replace(loginPath);
      return null;
    }
    if (sess.suspended) {
      global.location.replace(`${loginPath}?reason=suspended`);
      return null;
    }
    return sess;
  }

  async function logoutUserAsync() {
    const supa = getSupa();
    logoutUser();
    if (supa.isConfigured && supa.client) {
      try {
        await supa.client.auth.signOut();
      } catch (_err) {}
    }
  }

  // ==================== ADMIN AUTH & MANAGEMENT ====================

  function getAdminConfig() {
    const saved = readJson(ADMIN_CONFIG_KEY, null);
    if (saved && saved.email && saved.passwordHash) return saved;
    const defaults = {
      email: 'admin@cyclepulse.app',
      passwordHash: hashSecret('admin123'),
      updatedAt: new Date().toISOString()
    };
    writeJson(ADMIN_CONFIG_KEY, defaults);
    return defaults;
  }

  function getAdminSession() {
    const sess = readJson(ADMIN_SESSION_KEY, null);
    const cfg = getAdminConfig();
    if (!sess || sess.email !== cfg.email || sess.role !== 'admin') return null;
    return sess;
  }

  function loginAdmin({ email, password }) {
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanPass = String(password || '');
    const cfg = getAdminConfig();

    if (cleanEmail !== cfg.email.toLowerCase() || hashSecret(cleanPass) !== cfg.passwordHash) {
      return { ok: false, error: 'Invalid administrator credentials.' };
    }

    const session = { role: 'admin', email: cfg.email, loginAt: new Date().toISOString() };
    writeJson(ADMIN_SESSION_KEY, session);
    return { ok: true, session };
  }

  async function loginAdminAsync({ email, password }) {
    const supa = getSupa();
    if (!supa.isConfigured) {
      return loginAdmin({ email, password });
    }
    if (!supa.client) {
      return { ok: false, error: 'Supabase keys are configured, but the Supabase SDK failed to load. Refresh and try again.' };
    }

    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanPass = String(password || '');
    const { data, error } = await supa.client.auth.signInWithPassword({
      email: cleanEmail,
      password: cleanPass
    });

    if (error) return { ok: false, error: error.message };
    if (!data?.user) return { ok: false, error: 'Sign in failed.' };

    const { data: profile, error: profErr } = await supa.client
      .from('profiles')
      .select('*')
      .eq('id', data.user.id)
      .maybeSingle();

    if (profErr || !profile || profile.role !== 'admin' || profile.status !== 'active') {
      await supa.client.auth.signOut();
      return { ok: false, error: 'Access denied: this account does not have active admin privileges in profiles.' };
    }

    return { ok: true, session: { role: 'admin', userId: profile.id, email: profile.email, fullName: profile.full_name } };
  }

  async function getAdminSessionAsync() {
    const supa = getSupa();
    if (!supa.isConfigured) {
      return getAdminSession();
    }
    if (!supa.client) {
      return null;
    }

    const { data } = await supa.client.auth.getSession();
    if (!data?.session?.user) return null;

    const { data: profile } = await supa.client
      .from('profiles')
      .select('*')
      .eq('id', data.session.user.id)
      .maybeSingle();

    if (!profile || profile.role !== 'admin' || profile.status !== 'active') {
      return null;
    }
    return { role: 'admin', userId: profile.id, email: profile.email, fullName: profile.full_name };
  }

  async function logoutAdminAsync() {
    const supa = getSupa();
    logoutAdmin();
    if (supa.isConfigured && supa.client) {
      try {
        await supa.client.auth.signOut();
      } catch (_err) {}
    }
  }

  function updateAdminPassword(newPassword) {
    const clean = String(newPassword || '');
    if (clean.length < 4) return { ok: false, error: 'Password must be at least 4 characters.' };
    const cfg = getAdminConfig();
    cfg.passwordHash = hashSecret(clean);
    cfg.updatedAt = new Date().toISOString();
    writeJson(ADMIN_CONFIG_KEY, cfg);
    return { ok: true };
  }

  function logoutAdmin() {
    try {
      global.localStorage.removeItem(ADMIN_SESSION_KEY);
    } catch (_err) {}
  }

  function setUserStatus(userId, nextStatus) {
    const users = getUsers();
    const target = users.find((u) => u.id === userId);
    if (!target) return false;
    target.status = nextStatus === 'Suspended' || nextStatus === 'suspended' ? 'Suspended' : 'Active';
    saveUsers(users);
    if (target.status === 'Suspended') {
      const active = readJson(ACTIVE_USER_KEY, null);
      if (active && active.userId === userId) logoutUser();
    }
    return true;
  }

  function deleteUser(userId) {
    const users = getUsers();
    const filtered = users.filter((u) => u.id !== userId);
    if (filtered.length === users.length) return false;
    saveUsers(filtered);
    try {
      global.localStorage.removeItem(getUserDataKey(userId));
    } catch (_err) {}
    const active = readJson(ACTIVE_USER_KEY, null);
    if (active && active.userId === userId) logoutUser();
    return true;
  }

  global.CyclePulse = global.CyclePulse || {};
  global.CyclePulse.Auth = {
    USERS_KEY,
    ACTIVE_USER_KEY,
    USER_DATA_PREFIX,
    ADMIN_CONFIG_KEY,
    ADMIN_SESSION_KEY,
    getSupabase: getSupa,
    hashSecret,
    getUsers,
    getUserDataKey,
    getUserDataRaw,
    getActiveSession,
    registerUser,
    loginUser,
    logoutUser,
    requireUserAuth,
    registerUserAsync,
    loginUserAsync,
    getActiveSessionAsync,
    requireUserAuthAsync,
    logoutUserAsync,
    getAdminConfig,
    getAdminSession,
    loginAdmin,
    loginAdminAsync,
    getAdminSessionAsync,
    logoutAdminAsync,
    updateAdminPassword,
    logoutAdmin,
    setUserStatus,
    deleteUser
  };
})(window);
