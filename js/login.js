/**
 * CyclePulse User Login & Sign Up Controller (login.html)
 * Connects to Supabase Auth + profiles when configured, with local fallback cache.
 */
(function (global) {
  'use strict';

  const Auth = global.CyclePulse.Auth;

  function showMessage(type, msg) {
    const errEl = document.getElementById('auth-error-banner');
    const okEl = document.getElementById('auth-success-banner');
    if (errEl) {
      errEl.textContent = type === 'error' && msg ? msg : '';
      errEl.classList.toggle('hidden', type !== 'error' || !msg);
    }
    if (okEl) {
      okEl.textContent = type === 'success' && msg ? msg : '';
      okEl.classList.toggle('hidden', type !== 'success' || !msg);
    }
  }

  function setButtonLoading(btn, loading, loadingText) {
    if (!btn) return;
    if (loading) {
      btn.dataset.prevHtml = btn.innerHTML;
      btn.disabled = true;
      btn.innerHTML = `<span class="inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent"></span><span>${loadingText}</span>`;
    } else {
      btn.disabled = false;
      if (btn.dataset.prevHtml) btn.innerHTML = btn.dataset.prevHtml;
      if (global.lucide) global.lucide.createIcons();
    }
  }

  function switchTab(mode) {
    showMessage('error', '');
    const isSignIn = mode === 'signin';
    const tabIn = document.getElementById('tab-signin');
    const tabUp = document.getElementById('tab-signup');
    const formIn = document.getElementById('form-signin');
    const formUp = document.getElementById('form-signup');

    if (tabIn && tabUp) {
      tabIn.setAttribute('aria-selected', String(isSignIn));
      tabUp.setAttribute('aria-selected', String(!isSignIn));

      tabIn.classList.toggle('bg-white', isSignIn);
      tabIn.classList.toggle('text-[#0F172A]', isSignIn);
      tabIn.classList.toggle('font-bold', isSignIn);
      tabIn.classList.toggle('border-[#2563EB]', isSignIn);
      tabIn.classList.toggle('text-slate-500', !isSignIn);
      tabIn.classList.toggle('border-transparent', !isSignIn);

      tabUp.classList.toggle('bg-white', !isSignIn);
      tabUp.classList.toggle('text-[#0F172A]', !isSignIn);
      tabUp.classList.toggle('font-bold', !isSignIn);
      tabUp.classList.toggle('border-[#2563EB]', !isSignIn);
      tabUp.classList.toggle('text-slate-500', isSignIn);
      tabUp.classList.toggle('border-transparent', isSignIn);
    }

    formIn?.classList.toggle('hidden', !isSignIn);
    formUp?.classList.toggle('hidden', isSignIn);
  }

  function wirePasswordToggle(btnId, inputId) {
    const btn = document.getElementById(btnId);
    const input = document.getElementById(inputId);
    btn?.addEventListener('click', () => {
      if (!input) return;
      const showing = input.type === 'text';
      input.type = showing ? 'password' : 'text';
      btn.setAttribute('aria-pressed', String(!showing));
      btn.textContent = showing ? 'Show' : 'Hide';
    });
  }

  async function init() {
    const supa = Auth.getSupabase();
    const modeNotice = document.getElementById('auth-supabase-status');
    if (modeNotice) {
      if (supa.isConfigured && supa.client) {
        modeNotice.innerHTML = '<span class="inline-block h-2 w-2 rounded-full bg-emerald-500 mr-1.5"></span>Connected to Supabase Cloud Auth';
      } else if (supa.isConfigured && !supa.client) {
        modeNotice.innerHTML = '<span class="inline-block h-2 w-2 rounded-full bg-red-500 mr-1.5"></span>Supabase configured, but SDK failed to load. Check network access and refresh.';
      } else {
        modeNotice.innerHTML = '<span class="inline-block h-2 w-2 rounded-full bg-amber-500 mr-1.5"></span>Local Cache Mode (Add keys in <code class="font-mono-tabular">supabase-config.js</code> for cloud sync)';
      }
    }

    const demoBtn = document.getElementById('btn-demo-ie-user');
    if (demoBtn && supa.isConfigured) {
      demoBtn.classList.add('hidden');
    }

    const existing = await Auth.getActiveSessionAsync();
    if (existing && !existing.suspended) {
      global.location.replace('./index.html');
      return;
    }

    const params = new URLSearchParams(global.location.search);
    if (params.get('reason') === 'suspended') {
      showMessage('error', 'Your session ended because this account was suspended by an administrator.');
    }

    document.getElementById('tab-signin')?.addEventListener('click', () => switchTab('signin'));
    document.getElementById('tab-signup')?.addEventListener('click', () => switchTab('signup'));

    wirePasswordToggle('btn-toggle-signin-pw', 'signin-password');
    wirePasswordToggle('btn-toggle-signup-pw', 'signup-password');

    document.getElementById('form-signin')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      showMessage('error', '');
      const submitBtn = e.target.querySelector('button[type="submit"]');
      const email = document.getElementById('signin-email')?.value;
      const password = document.getElementById('signin-password')?.value;

      setButtonLoading(submitBtn, true, 'Signing in...');
      try {
        const res = await Auth.loginUserAsync({ email, password });
        if (!res.ok) {
          showMessage('error', res.error);
          return;
        }
        global.location.replace('./index.html');
      } finally {
        setButtonLoading(submitBtn, false);
      }
    });

    document.getElementById('form-signup')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      showMessage('error', '');
      const submitBtn = e.target.querySelector('button[type="submit"]');
      const fullName = document.getElementById('signup-name')?.value;
      const email = document.getElementById('signup-email')?.value;
      const factoryDept = document.getElementById('signup-dept')?.value;
      const password = document.getElementById('signup-password')?.value;

      setButtonLoading(submitBtn, true, 'Creating account...');
      try {
        const res = await Auth.registerUserAsync({ fullName, email, password, factoryDept });
        if (!res.ok) {
          showMessage('error', res.error);
          return;
        }
        if (res.needsConfirmation) {
          showMessage('success', res.message);
          e.target.reset();
          return;
        }
        global.location.replace('./index.html');
      } finally {
        setButtonLoading(submitBtn, false);
      }
    });

    demoBtn?.addEventListener('click', () => {
      showMessage('error', '');
      const demoEmail = 'engineer@cyclepulse.app';
      const demoPass = 'demo1234';
      let res = Auth.loginUser({ email: demoEmail, password: demoPass });
      if (!res.ok && res.error?.includes('Invalid')) {
        res = Auth.registerUser({
          fullName: 'Demo IE Engineer',
          email: demoEmail,
          password: demoPass,
          factoryDept: 'Footwear IE Line A'
        });
      }
      if (!res.ok) {
        showMessage('error', res.error);
        return;
      }
      global.location.replace('./index.html');
    });

    if (global.lucide) global.lucide.createIcons();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(window);
