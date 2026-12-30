/**
 * CyclePulse Standalone Administrator Dashboard Controller (admin.html)
 * Connects directly to Supabase (profiles, cyclepulse_records, history_templates)
 * when configured, with localStorage fallback.
 */
(function (global) {
  'use strict';

  const { Constants, IEMath, Auth, Store } = global.CyclePulse;
  const { MODULE_META, createBlankModuleData, createReferenceHistoryRecords } = Constants;
  const { TO_DB_MODULE, FROM_DB_MODULE } = Store;
  const { escapeHtml, computeSingleModuleAnalytics } = IEMath;

  let userSearch = '';
  let toastTimer = null;
  let cachedCloudData = {
    profiles: [],
    records: [],
    templates: []
  };

  function getSupa() {
    return global.CyclePulse?.Supabase || { client: null, isConfigured: false };
  }

  function showToast(msg, tone = 'info') {
    const el = document.getElementById('adm-toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.remove('hidden', 'bg-slate-900', 'bg-amber-100', 'text-amber-900', 'text-white');
    if (tone === 'warning') el.classList.add('bg-amber-100', 'text-amber-900');
    else el.classList.add('bg-slate-900', 'text-white');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add('hidden'), 3200);
  }

  /**
   * Fetches all profiles, records, and templates from Supabase (or localStorage fallback).
   */
  async function loadAdminSnapshot() {
    const supa = getSupa();
    if (!supa.isConfigured || !supa.client) {
      const users = Auth.getUsers().map((u) => ({
        id: u.id,
        full_name: u.fullName,
        email: u.email,
        factory_name: u.factoryDept || '',
        role: u.role || 'user',
        status: String(u.status || 'Active').toLowerCase() === 'suspended' ? 'suspended' : 'active',
        created_at: u.createdAt
      }));

      const records = [];
      for (const u of users) {
        const norm = Store.normalizeUserState(Auth.getUserDataRaw(u.id));
        const ws = norm.workspaces;
        for (const modKey of ['bulletin', 'harmonic', 'layout', 'downtime', 'vsm']) {
          const data = ws[modKey];
          const hasData =
            (modKey === 'bulletin' && data.operations.length > 0) ||
            (modKey === 'harmonic' && data.processes.length > 0) ||
            (modKey === 'layout' && data.stations.length > 0) ||
            (modKey === 'downtime' && data.events.length > 0) ||
            (modKey === 'vsm' && data.valueAddedSec + data.nonValueAddedSec + data.controlInspectionSec + data.transportationSec > 0);
          if (hasData) {
            records.push({
              id: `local-${u.id}-${modKey}`,
              user_id: u.id,
              module_type: TO_DB_MODULE[modKey],
              title: modKey === 'layout' ? data.lineName : data.modelName,
              data_json: data,
              is_archived: false,
              updated_at: norm.moduleUpdatedAt?.[modKey] || norm.updatedAt
            });
          }
        }
        for (const rec of norm.savedArchive || []) {
          records.push({
            id: rec.id,
            user_id: u.id,
            module_type: TO_DB_MODULE[rec.module],
            title: rec.title,
            data_json: rec.data,
            is_archived: true,
            updated_at: rec.archivedAt
          });
        }
      }

      const templates = Store.loadGlobalHistoryRecords().map((r) => ({
        id: r.id,
        module_type: TO_DB_MODULE[r.module],
        title: r.title,
        subtitle: r.subtitle,
        data_json: r.data,
        is_visible: r.visible !== false,
        created_at: r.archivedAt
      }));

      cachedCloudData = { profiles: users, records, templates };
      return cachedCloudData;
    }

    const [profRes, recRes, tmplRes] = await Promise.all([
      supa.client.from('profiles').select('*').order('created_at', { ascending: false }),
      supa.client.from('cyclepulse_records').select('*').order('updated_at', { ascending: false }),
      supa.client.from('history_templates').select('*').order('created_at', { ascending: true })
    ]);

    cachedCloudData = {
      profiles: profRes.data || [],
      records: recRes.data || [],
      templates: tmplRes.data || []
    };
    return cachedCloudData;
  }

  async function renderDashboard() {
    const { profiles, records, templates } = await loadAdminSnapshot();

    const activeCount = profiles.filter((u) => u.status === 'active').length;
    const suspendedCount = profiles.length - activeCount;

    const moduleTotals = { bulletin: 0, harmonic: 0, layout: 0, downtime: 0, vsm: 0 };
    const recordsByUser = new Map();
    const todayStr = new Date().toISOString().slice(0, 10);
    let activeToday = 0;

    for (const rec of records) {
      const modKey = FROM_DB_MODULE[rec.module_type];
      if (modKey && moduleTotals[modKey] !== undefined) moduleTotals[modKey] += 1;

      const list = recordsByUser.get(rec.user_id) || [];
      list.push(rec);
      recordsByUser.set(rec.user_id, list);

      if (String(rec.updated_at || rec.created_at || '').slice(0, 10) === todayStr) {
        activeToday += 1;
      }
    }

    const topModEntry = Object.entries(moduleTotals).sort((a, b) => b[1] - a[1])[0];
    const topModLabel = topModEntry && topModEntry[1] > 0 ? MODULE_META[topModEntry[0]].label : 'No Data Yet';
    const topModSub = topModEntry && topModEntry[1] > 0 ? `${topModEntry[1]} saved record(s)` : 'Waiting for activity';

    const setText = (id, text) => {
      const el = document.getElementById(id);
      if (el) el.textContent = text;
    };

    setText('adm-kpi-users', String(profiles.length));
    setText('adm-kpi-users-sub', `${activeCount} Active · ${suspendedCount} Suspended`);
    setText('adm-kpi-records', String(records.length));
    setText('adm-kpi-top-module', topModLabel);
    setText('adm-kpi-top-module-sub', topModSub);
    setText('adm-kpi-today', String(activeToday));

    // User Management Table
    const usersTbody = document.getElementById('adm-users-tbody');
    if (usersTbody) {
      const q = userSearch.trim().toLowerCase();
      const filtered = profiles.filter((u) => {
        if (!q) return true;
        return (
          String(u.full_name || '').toLowerCase().includes(q) ||
          String(u.email || '').toLowerCase().includes(q) ||
          String(u.factory_name || '').toLowerCase().includes(q) ||
          String(u.id || '').toLowerCase().includes(q)
        );
      });

      if (filtered.length === 0) {
        usersTbody.innerHTML = `
          <tr>
            <td colspan="7" class="py-8 text-center text-sm text-slate-400">
              ${profiles.length === 0 ? 'No registered users found yet.' : 'No users match your search.'}
            </td>
          </tr>
        `;
      } else {
        usersTbody.innerHTML = filtered
          .map((u) => {
            const isActive = u.status === 'active';
            const userRecCount = (recordsByUser.get(u.id) || []).length;
            return `
              <tr>
                <td data-label="User ID" class="font-mono-tabular text-xs text-slate-500">${escapeHtml(String(u.id).slice(0, 12))}…</td>
                <td data-label="Name" class="font-semibold text-slate-900">
                  ${escapeHtml(u.full_name)}
                  ${u.role === 'admin' ? '<span class="ml-1 rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-bold text-blue-800">ADMIN</span>' : ''}
                </td>
                <td data-label="Email" class="text-xs text-slate-700">${escapeHtml(u.email)}</td>
                <td data-label="Factory / Dept" class="text-xs text-slate-600">${escapeHtml(u.factory_name || '—')}</td>
                <td data-label="Saved Records" class="font-mono-tabular font-bold text-blue-700">${userRecCount}</td>
                <td data-label="Status">
                  <span class="inline-flex items-center rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${isActive ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800'}">
                    ${isActive ? 'Active' : 'Suspended'}
                  </span>
                </td>
                <td data-label="Actions" class="text-right whitespace-nowrap space-x-1">
                  <button type="button" data-adm-view-user="${escapeHtml(u.id)}" class="min-h-[38px] rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700">
                    View Data
                  </button>
                  <button type="button" data-adm-toggle-user="${escapeHtml(u.id)}" class="min-h-[38px] rounded-lg border ${isActive ? 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100' : 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'} px-2.5 py-1 text-xs font-semibold">
                    ${isActive ? 'Suspend' : 'Activate'}
                  </button>
                  <button type="button" data-adm-del-user="${escapeHtml(u.id)}" class="min-h-[38px] rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 px-2.5 py-1 text-xs font-semibold text-red-700">
                    Delete
                  </button>
                </td>
              </tr>
            `;
          })
          .join('');
      }
    }

    // Global Templates Table
    const tmplTbody = document.getElementById('adm-templates-tbody');
    if (tmplTbody) {
      if (templates.length === 0) {
        tmplTbody.innerHTML = `
          <tr>
            <td colspan="6" class="py-8 text-center text-sm text-slate-500">
              No templates in <code class="font-mono-tabular">history_templates</code> yet. Click <strong>Seed Default 5</strong> above to populate ST-100 Boots JS, Sandal NH 900 JR, and Line No. 04.
            </td>
          </tr>
        `;
      } else {
        tmplTbody.innerHTML = templates
          .map((rec) => {
            const modKey = FROM_DB_MODULE[rec.module_type] || rec.module_type;
            const meta = MODULE_META[modKey] || { label: rec.module_type, badgeColor: '#0F172A' };
            const isVis = rec.is_visible !== false;
            return `
              <tr>
                <td data-label="Module">
                  <span class="rounded px-2 py-0.5 text-[10px] font-bold uppercase text-white" style="background-color: ${meta.badgeColor};">
                    ${escapeHtml(meta.label)}
                  </span>
                </td>
                <td data-label="Title" class="font-semibold text-slate-900">${escapeHtml(rec.title)}</td>
                <td data-label="Summary" class="text-xs text-slate-500 max-w-xs truncate">${escapeHtml(rec.subtitle || 'Global reference template')}</td>
                <td data-label="Date" class="font-mono-tabular text-xs text-slate-600">${escapeHtml(String(rec.created_at || '').slice(0, 10))}</td>
                <td data-label="Visibility">
                  <button
                    type="button"
                    data-adm-toggle-tmpl="${escapeHtml(rec.id)}"
                    class="min-h-[36px] inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-bold ${isVis ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'}"
                  >
                    ${isVis ? 'Visible' : 'Hidden'}
                  </button>
                </td>
                <td data-label="Actions" class="text-right whitespace-nowrap space-x-1">
                  <button type="button" data-adm-edit-tmpl="${escapeHtml(rec.id)}" class="min-h-[38px] rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700">
                    Edit
                  </button>
                  <button type="button" data-adm-del-tmpl="${escapeHtml(rec.id)}" class="min-h-[38px] rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 px-2.5 py-1 text-xs font-semibold text-red-700">
                    Delete
                  </button>
                </td>
              </tr>
            `;
          })
          .join('');
      }
    }

    if (global.lucide) global.lucide.createIcons();
  }

  function openUserAuditModal(userId) {
    const user = cachedCloudData.profiles.find((u) => u.id === userId);
    if (!user) return;
    const userRecs = cachedCloudData.records.filter((r) => r.user_id === userId);

    document.getElementById('adm-audit-title').textContent = `${user.full_name} — Read-Only Data Audit`;
    document.getElementById('adm-audit-subtitle').textContent = `${user.email} · ${user.factory_name || 'No Factory'} · ${userRecs.length} record(s)`;

    const body = document.getElementById('adm-audit-body');
    if (userRecs.length === 0) {
      body.innerHTML = '<div class="rounded-xl border border-dashed border-slate-300 p-6 text-center text-slate-500">This user has no saved records yet.</div>';
    } else {
      body.innerHTML = userRecs
        .map((rec) => {
          const modKey = FROM_DB_MODULE[rec.module_type] || 'bulletin';
          const norm = Store.normalizeModuleData(modKey, rec.data_json);
          const a = computeSingleModuleAnalytics(modKey, norm);
          let summaryLine = '';
          if (modKey === 'bulletin') summaryLine = `${a.totalOperations} ops · ${a.totalManpower} MP · Pair SMV ${a.totalPairSmv.toFixed(4)}m`;
          else if (modKey === 'harmonic') summaryLine = `${a.processes.length} processes · BPT ${a.bpt.toFixed(2)}s · LBR ${a.lbr.toFixed(2)}%`;
          else if (modKey === 'layout') summaryLine = `${a.totalStations} stations · ${a.totalManpower} MP · Eff ${a.lineEfficiency.toFixed(1)}%`;
          else if (modKey === 'downtime') summaryLine = `${a.events.length} events · ${a.totalManMinutesLost} man-min · ${a.totalPairLossTarget.toFixed(2)} pair loss`;
          else summaryLine = `Lead Time ${a.totalLeadTimeSec.toFixed(1)}s · Org Eff ${a.orgEfficiencyPct.toFixed(2)}%`;

          return `
            <div class="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-1.5">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <div class="font-bold text-slate-900">${escapeHtml(rec.title)} <span class="text-slate-500 font-normal">(${escapeHtml(MODULE_META[modKey]?.label || rec.module_type)})</span></div>
                <span class="rounded-full px-2 py-0.5 text-[10px] font-bold ${rec.is_archived ? 'bg-indigo-100 text-indigo-800' : 'bg-blue-100 text-blue-800'}">${rec.is_archived ? 'Archived' : 'Active Draft'}</span>
              </div>
              <div class="font-mono-tabular text-slate-700">${summaryLine}</div>
              <div class="text-[11px] text-slate-400">Updated: ${escapeHtml(String(rec.updated_at || '').slice(0, 19).replace('T', ' '))}</div>
            </div>
          `;
        })
        .join('');
    }

    document.getElementById('dialog-adm-audit')?.showModal();
  }

  function openTemplateModal(tmplId = '') {
    const existing = tmplId ? cachedCloudData.templates.find((r) => r.id === tmplId) : null;
    const modKey = existing ? FROM_DB_MODULE[existing.module_type] || 'bulletin' : 'bulletin';

    document.getElementById('adm-tmpl-id').value = existing ? existing.id : '';
    document.getElementById('adm-tmpl-module').value = modKey;
    document.getElementById('adm-tmpl-title').value = existing ? existing.title : '';
    document.getElementById('adm-tmpl-subtitle').value = existing ? existing.subtitle || '' : '';
    document.getElementById('adm-tmpl-date').value = existing ? String(existing.created_at || '').slice(0, 10) : new Date().toISOString().slice(0, 10);
    document.getElementById('adm-tmpl-json').value = JSON.stringify(
      existing ? existing.data_json : createBlankModuleData('bulletin', 'New Global Template'),
      null,
      2
    );
    document.getElementById('adm-tmpl-error').classList.add('hidden');
    document.getElementById('dialog-adm-template')?.showModal();
  }

  async function seedDefaultTemplates() {
    const supa = getSupa();
    const defaults = createReferenceHistoryRecords();

    if (!supa.isConfigured || !supa.client) {
      Store.persistGlobalHistory(defaults.map((r) => ({ ...r, visible: true })));
      await renderDashboard();
      showToast('Restored default 5 templates locally.');
      return;
    }

    const payload = defaults.map((r) => ({
      module_type: TO_DB_MODULE[r.module],
      title: r.title,
      data_json: r.data,
      is_visible: true
    }));

    const { error } = await supa.client.from('history_templates').insert(payload);
    if (error) {
      showToast(error.message, 'warning');
      return;
    }
    await renderDashboard();
    showToast('Seeded default 5 reference templates into Supabase.');
  }

  function exportFullSystemBackup() {
    const payload = {
      exportedAt: new Date().toISOString(),
      source: getSupa().isConfigured ? 'supabase' : 'localStorage',
      ...cachedCloudData
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cyclepulse-system-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast('Full system backup JSON downloaded.');
  }

  async function syncAdminView() {
    const supa = getSupa();
    const noteEl = document.getElementById('admin-auth-hint');
    if (noteEl) {
      noteEl.innerHTML = supa.isConfigured
        ? 'Sign in with a Supabase user whose <code class="font-mono-tabular">profiles.role</code> is set to <code class="font-mono-tabular font-bold">admin</code>.'
        : '<strong>Demo Local Mode:</strong> Email <code class="font-mono-tabular font-bold">admin@cyclepulse.app</code> · Password <code class="font-mono-tabular font-bold">admin123</code>';
    }

    const session = await Auth.getAdminSessionAsync();
    const gate = document.getElementById('admin-login-gate');
    const shell = document.getElementById('admin-dashboard-shell');

    if (!session) {
      gate?.classList.remove('hidden');
      shell?.classList.add('hidden');
      if (global.lucide) global.lucide.createIcons();
      return;
    }

    gate?.classList.add('hidden');
    shell?.classList.remove('hidden');
    await renderDashboard();
  }

  function bindEvents() {
    document.getElementById('form-admin-login')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const errEl = document.getElementById('admin-login-error');
      const submitBtn = e.target.querySelector('button[type="submit"]');
      errEl?.classList.add('hidden');

      const email = document.getElementById('admin-email-input')?.value;
      const password = document.getElementById('admin-pass-input')?.value;

      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = 'Verifying Admin...';
      }
      try {
        const res = await Auth.loginAdminAsync({ email, password });
        if (!res.ok) {
          if (errEl) {
            errEl.textContent = res.error;
            errEl.classList.remove('hidden');
          }
          return;
        }
        await syncAdminView();
      } finally {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.innerHTML = '<i data-lucide="shield-check" class="h-4 w-4 text-blue-400"></i> Sign In to Admin Console';
          if (global.lucide) global.lucide.createIcons();
        }
      }
    });

    document.getElementById('btn-admin-logout')?.addEventListener('click', async () => {
      await Auth.logoutAdminAsync();
      await syncAdminView();
    });

    document.getElementById('btn-admin-export-backup')?.addEventListener('click', exportFullSystemBackup);

    document.getElementById('btn-admin-change-pw')?.addEventListener('click', () => {
      document.getElementById('adm-new-pw').value = '';
      document.getElementById('dialog-adm-pw')?.showModal();
    });

    document.getElementById('form-adm-pw')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const pw = document.getElementById('adm-new-pw')?.value;
      const supa = getSupa();
      if (supa.isConfigured && supa.client) {
        const { error } = await supa.client.auth.updateUser({ password: pw });
        if (error) { showToast(error.message, 'warning'); return; }
      } else {
        const res = Auth.updateAdminPassword(pw);
        if (!res.ok) { showToast(res.error, 'warning'); return; }
      }
      document.getElementById('dialog-adm-pw')?.close();
      showToast('Admin password updated.');
    });

    document.getElementById('adm-user-search')?.addEventListener('input', (e) => {
      userSearch = e.target.value;
      renderDashboard();
    });

    document.getElementById('adm-users-tbody')?.addEventListener('click', async (e) => {
      const supa = getSupa();
      const viewBtn = e.target.closest('[data-adm-view-user]');
      if (viewBtn) {
        openUserAuditModal(viewBtn.dataset.admViewUser);
        return;
      }

      const toggleBtn = e.target.closest('[data-adm-toggle-user]');
      if (toggleBtn) {
        const uid = toggleBtn.dataset.admToggleUser;
        const user = cachedCloudData.profiles.find((u) => u.id === uid);
        if (!user) return;
        const next = user.status === 'active' ? 'suspended' : 'active';

        if (supa.isConfigured && supa.client) {
          const { error } = await supa.client.from('profiles').update({ status: next }).eq('id', uid);
          if (error) { showToast(error.message, 'warning'); return; }
        } else {
          Auth.setUserStatus(uid, next === 'suspended' ? 'Suspended' : 'Active');
        }
        await renderDashboard();
        showToast(`User "${user.full_name}" set to ${next}.`);
        return;
      }

      const delBtn = e.target.closest('[data-adm-del-user]');
      if (delBtn) {
        const uid = delBtn.dataset.admDelUser;
        const user = cachedCloudData.profiles.find((u) => u.id === uid);
        if (!user) return;
        if (!global.confirm(`Delete profile & all saved records for "${user.full_name}"?`)) return;

        if (supa.isConfigured && supa.client) {
          const { error } = await supa.client.from('profiles').delete().eq('id', uid);
          if (error) { showToast(error.message, 'warning'); return; }
        } else {
          Auth.deleteUser(uid);
        }
        await renderDashboard();
        showToast(`Deleted "${user.full_name}".`);
      }
    });

    document.getElementById('btn-adm-add-template')?.addEventListener('click', () => openTemplateModal(''));
    document.getElementById('btn-adm-restore-templates')?.addEventListener('click', seedDefaultTemplates);

    document.getElementById('adm-templates-tbody')?.addEventListener('click', async (e) => {
      const supa = getSupa();
      const toggleBtn = e.target.closest('[data-adm-toggle-tmpl]');
      if (toggleBtn) {
        const id = toggleBtn.dataset.admToggleTmpl;
        const target = cachedCloudData.templates.find((r) => r.id === id);
        if (!target) return;
        const nextVis = target.is_visible === false;

        if (supa.isConfigured && supa.client) {
          const { error } = await supa.client.from('history_templates').update({ is_visible: nextVis }).eq('id', id);
          if (error) { showToast(error.message, 'warning'); return; }
        } else {
          const list = Store.loadGlobalHistoryRecords();
          const localT = list.find((r) => r.id === id);
          if (localT) { localT.visible = nextVis; Store.persistGlobalHistory(list); }
        }
        await renderDashboard();
        showToast(`"${target.title}" is now ${nextVis ? 'visible' : 'hidden'} to users.`);
        return;
      }

      const editBtn = e.target.closest('[data-adm-edit-tmpl]');
      if (editBtn) {
        openTemplateModal(editBtn.dataset.admEditTmpl);
        return;
      }

      const delBtn = e.target.closest('[data-adm-del-tmpl]');
      if (delBtn) {
        const id = delBtn.dataset.admDelTmpl;
        if (supa.isConfigured && supa.client) {
          const { error } = await supa.client.from('history_templates').delete().eq('id', id);
          if (error) { showToast(error.message, 'warning'); return; }
        } else {
          const list = Store.loadGlobalHistoryRecords().filter((r) => r.id !== id);
          Store.persistGlobalHistory(list);
        }
        await renderDashboard();
        showToast('Template removed.');
      }
    });

    document.getElementById('adm-tmpl-module')?.addEventListener('change', (e) => {
      if (!document.getElementById('adm-tmpl-id').value) {
        document.getElementById('adm-tmpl-json').value = JSON.stringify(
          createBlankModuleData(e.target.value, 'New Global Template'),
          null,
          2
        );
      }
    });

    document.getElementById('form-adm-template')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const supa = getSupa();
      const errEl = document.getElementById('adm-tmpl-error');
      errEl.classList.add('hidden');

      const id = document.getElementById('adm-tmpl-id').value;
      const mod = document.getElementById('adm-tmpl-module').value;
      const title = document.getElementById('adm-tmpl-title').value.trim();
      const subtitle = document.getElementById('adm-tmpl-subtitle').value.trim();
      const date = document.getElementById('adm-tmpl-date').value || new Date().toISOString().slice(0, 10);
      const rawJson = document.getElementById('adm-tmpl-json').value;

      let parsedData;
      try {
        parsedData = Store.normalizeModuleData(mod, JSON.parse(rawJson));
      } catch (_err) {
        errEl.textContent = 'Invalid JSON payload. Please check syntax.';
        errEl.classList.remove('hidden');
        return;
      }

      if (supa.isConfigured && supa.client) {
        const rowPayload = {
          module_type: TO_DB_MODULE[mod],
          title,
          data_json: parsedData,
          is_visible: true
        };
        const { error } = id
          ? await supa.client.from('history_templates').update(rowPayload).eq('id', id)
          : await supa.client.from('history_templates').insert(rowPayload);
        if (error) {
          errEl.textContent = error.message;
          errEl.classList.remove('hidden');
          return;
        }
      } else {
        const list = Store.loadGlobalHistoryRecords();
        if (id) {
          const idx = list.findIndex((r) => r.id === id);
          if (idx >= 0) list[idx] = { ...list[idx], module: mod, title, subtitle, date, data: parsedData };
        } else {
          list.push({ id: `ref-${Date.now().toString(36)}`, module: mod, title, subtitle, date, isReference: true, visible: true, archivedAt: new Date().toISOString(), data: parsedData });
        }
        Store.persistGlobalHistory(list);
      }

      document.getElementById('dialog-adm-template')?.close();
      await renderDashboard();
      showToast(`Saved template "${title}".`);
    });

    document.querySelectorAll('[data-close-dialog]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.getElementById(btn.dataset.closeDialog)?.close();
      });
    });
  }

  function init() {
    bindEvents();
    syncAdminView();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(window);
