/**
 * CyclePulse Application Bootstrap, Dashboard-First Home View, Responsive Sidebar/Bottom Nav, & Modals
 */
(function (global) {
  'use strict';

  const { Constants, Auth, Store, IEMath, Bulletin, Harmonic, Canvas, Downtime, Vsm, History, Export, PdfExport } = global.CyclePulse;
  const { MODULE_META } = Constants;
  const { escapeHtml } = IEMath;

  let toastTimer = null;
  let sidebarOpen = false;
  let currentSession = null;

  function showToast(message, tone = 'info') {
    const toast = document.getElementById('cp-toast');
    if (!toast) return;

    toast.textContent = message;
    toast.classList.remove(
      'hidden',
      'bg-slate-900',
      'text-white',
      'bg-amber-100',
      'text-amber-900',
      'border-amber-300'
    );

    if (tone === 'warning') {
      toast.classList.add('bg-amber-100', 'text-amber-900', 'border', 'border-amber-300');
    } else {
      toast.classList.add('bg-slate-900', 'text-white');
    }

    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toast.classList.add('hidden');
    }, 3200);
  }

  function setSidebarOpen(open) {
    sidebarOpen = Boolean(open);
    const sidebar = document.getElementById('app-sidebar');
    const backdrop = document.getElementById('sidebar-backdrop');
    if (sidebar) sidebar.classList.toggle('-translate-x-full', !sidebarOpen);
    if (backdrop) backdrop.classList.toggle('hidden', !sidebarOpen);
  }

  function renderUserHeader(session) {
    const nameEl = document.getElementById('header-user-name');
    const deptEl = document.getElementById('header-user-dept');
    const sideNameEl = document.getElementById('sidebar-user-name');
    const sideDeptEl = document.getElementById('sidebar-user-dept');
    if (nameEl) nameEl.textContent = session.fullName;
    if (deptEl) deptEl.textContent = session.factoryDept || session.email;
    if (sideNameEl) sideNameEl.textContent = session.fullName;
    if (sideDeptEl) sideDeptEl.textContent = session.factoryDept || session.email;
  }

  function renderTopBarHeader(ctx) {
    const titleEl = document.getElementById('topbar-view-title');
    const subEl = document.getElementById('topbar-view-subtitle');
    const saveHistBtn = document.getElementById('btn-save-to-history');
    const saveCloudBtn = document.getElementById('btn-save-cloud');
    const syncPill = document.getElementById('cloud-sync-pill');

    const mod = ctx.effectiveModule;
    if (mod === 'history') {
      if (titleEl) titleEl.textContent = 'History & Saved Projects';
      if (subEl) subEl.textContent = 'Archived factory examples & your saved sessions (read-only)';
    } else {
      const meta = MODULE_META[mod] || MODULE_META.home;
      if (titleEl) titleEl.textContent = meta.label;
      if (subEl) subEl.textContent = meta.subtitle || '';
    }

    const isEditableModule = !ctx.isReadOnly && mod !== 'history' && mod !== 'home';
    if (saveHistBtn) saveHistBtn.classList.toggle('hidden', !isEditableModule);
    if (saveCloudBtn) saveCloudBtn.classList.toggle('hidden', !isEditableModule);

    if (syncPill) {
      const map = {
        local: { text: 'Local Cache', cls: 'bg-slate-100 text-slate-600' },
        syncing: { text: 'Syncing...', cls: 'bg-blue-50 text-blue-700' },
        synced: { text: 'Cloud Synced', cls: 'bg-emerald-50 text-emerald-700' },
        offline: { text: 'Offline Cache', cls: 'bg-amber-50 text-amber-800' }
      };
      const st = map[ctx.syncStatus] || map.local;
      syncPill.textContent = st.text;
      syncPill.className = `hidden md:inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-semibold ${st.cls}`;
    }
  }

  function renderReadOnlyBanner(ctx) {
    const banner = document.getElementById('readonly-history-banner');
    const titleEl = document.getElementById('readonly-history-title');

    if (banner) {
      banner.classList.toggle('hidden', !ctx.isReadOnly);
    }
    if (titleEl && ctx.viewingRecord) {
      titleEl.textContent = `${ctx.viewingRecord.title} (${MODULE_META[ctx.viewingRecord.module]?.label || ctx.viewingRecord.module})`;
    }
  }

  function renderHomeView(ctx) {
    const welcomeEl = document.getElementById('home-welcome-title');
    const subEl = document.getElementById('home-welcome-sub');
    const summaryHost = document.getElementById('home-workspace-summary');

    if (welcomeEl && currentSession) {
      welcomeEl.textContent = `Welcome, ${currentSession.fullName}`;
    }
    if (subEl && currentSession) {
      subEl.textContent = currentSession.factoryDept
        ? `${currentSession.factoryDept} · Choose a quick action below to start or continue your line study.`
        : 'Choose a quick action below to start a new study or inspect factory examples.';
    }

    if (!summaryHost) return;
    const all = ctx.analytics;
    const items = [
      {
        mod: 'bulletin',
        title: 'SMV Sheet',
        stat: `${all.bulletin.totalOperations} operations`,
        detail: all.bulletin.totalOperations > 0 ? `Pair SMV: ${all.bulletin.totalPairSmv.toFixed(4)} min` : 'No operations added yet',
        icon: 'clipboard-list',
        color: 'text-blue-600 bg-blue-50'
      },
      {
        mod: 'harmonic',
        title: 'Line Balance (Harmonic)',
        stat: `${all.harmonic.processes.length} processes`,
        detail: all.harmonic.processes.length > 0 ? `BPT: ${all.harmonic.bpt.toFixed(2)}s · LBR: ${all.harmonic.lbr.toFixed(1)}%` : 'No processes added yet',
        icon: 'bar-chart-3',
        color: 'text-emerald-600 bg-emerald-50'
      },
      {
        mod: 'layout',
        title: 'Factory Layout',
        stat: `${all.layout.totalStations} stations`,
        detail: all.layout.totalStations > 0 ? `${all.layout.totalManpower} MP · ${all.layout.lineEfficiency.toFixed(1)}% Eff` : 'Blank floor canvas',
        icon: 'layout-grid',
        color: 'text-indigo-600 bg-indigo-50'
      },
      {
        mod: 'downtime',
        title: 'Downtime Log',
        stat: `${all.downtime.events.length} events`,
        detail: all.downtime.events.length > 0 ? `${all.downtime.totalPairLossTarget.toFixed(2)} pairs lost` : 'No stops logged yet',
        icon: 'alert-triangle',
        color: 'text-amber-600 bg-amber-50'
      },
      {
        mod: 'vsm',
        title: 'Flow Efficiency (VSM)',
        stat: `${all.vsm.totalLeadTimeSec.toFixed(1)}s lead`,
        detail: all.vsm.totalLeadTimeSec > 0 ? `Org. Efficiency: ${all.vsm.orgEfficiencyPct.toFixed(1)}%` : 'No VSM times entered yet',
        icon: 'pie-chart',
        color: 'text-teal-600 bg-teal-50'
      }
    ];

    summaryHost.innerHTML = items
      .map(
        (it) => `
          <button
            type="button"
            data-dataset-tab="${it.mod}"
            class="min-h-[84px] text-left rounded-2xl border border-slate-200 bg-white hover:border-blue-300 hover:shadow-sm p-4 transition-all flex items-start gap-3"
          >
            <div class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${it.color}">
              <i data-lucide="${it.icon}" class="h-5 w-5"></i>
            </div>
            <div class="min-w-0">
              <div class="text-sm font-bold text-slate-900">${it.title}</div>
              <div class="font-mono-tabular text-xs font-semibold text-blue-700 mt-0.5">${it.stat}</div>
              <div class="text-xs text-slate-500 truncate mt-0.5">${it.detail}</div>
            </div>
          </button>
        `
      )
      .join('');
  }

  function renderTopKpiBar(ctx) {
    const strip = document.getElementById('top-kpi-strip');
    const wrapper = document.getElementById('top-kpi-section');
    if (!strip || !wrapper) return;

    if (ctx.effectiveModule === 'history' || ctx.effectiveModule === 'home') {
      wrapper.classList.add('hidden');
      return;
    }
    wrapper.classList.remove('hidden');

    const card = (label, value, sub, toneClass = 'bg-white border-[#E2E8F0]', valClass = 'text-[#0F172A]', clickableId = '') => `
      <div ${clickableId ? `data-focus-station="${escapeHtml(clickableId)}" role="button" tabindex="0"` : ''} class="rounded-xl border ${toneClass} px-3.5 py-2.5 flex flex-col justify-between ${clickableId ? 'cursor-pointer hover:bg-[#FEE2E2] transition-colors' : ''}">
        <span class="text-[11px] font-semibold uppercase tracking-wider text-slate-500">${label}</span>
        <div class="font-mono-tabular text-base sm:text-lg font-bold ${valClass} mt-0.5 truncate">${value}</div>
        <span class="text-[11px] font-mono-tabular text-slate-400 truncate">${sub}</span>
      </div>
    `;

    const mod = ctx.effectiveModule;
    const all = ctx.analytics;
    const data = ctx.getModuleData(mod);
    let cardsHtml = '';

    if (mod === 'bulletin') {
      const b = all.bulletin;
      const bn = b.slowestOp;
      cardsHtml =
        card('Active Style', escapeHtml(data.modelName), `${b.totalOperations} operations`, 'bg-slate-50/90 border-[#E2E8F0]', 'text-slate-900 font-sans text-sm sm:text-base') +
        card('Total Workers', `${b.totalManpower} ops`, `${b.totalMachines} machines`) +
        card('Pair SMV', `${b.totalPairSmv.toFixed(4)} m`, `Time per pair (${b.ratingPct}% / +${b.allowancePct}%)`, 'bg-white border-[#E2E8F0]', 'text-blue-700') +
        card('Target (100%)', `${b.target100PairsHr.toFixed(2)}`, 'pairs/hour full speed') +
        card('Target (80%)', `${b.target80PairsHr.toFixed(2)}`, 'pairs/hour shift goal', 'bg-emerald-50/60 border-emerald-200', 'text-emerald-800') +
        card(
          'Slowest Step',
          bn && bn.avgCt > 0 ? `Op ${bn.no} · ${bn.avgCt.toFixed(1)}s` : 'None',
          `${b.bottlenecks.length} bottleneck(s)`,
          'bg-[#FEE2E2]/70 border-[#EF4444]/60',
          'text-[#991B1B]'
        );
    } else if (mod === 'harmonic') {
      const h = all.harmonic;
      cardsHtml =
        card('Style Name', escapeHtml(h.modelName), `${h.processes.length} processes`, 'bg-slate-50/90 border-[#E2E8F0]', 'text-slate-900 font-sans text-sm sm:text-base') +
        card('Total Workers', `${h.totalOperators}`, 'Operators on line') +
        card('Harmonic Total', `${h.totalHarmonicAvg.toFixed(2)} s`, 'Sum of harmonic averages') +
        card('Pitch Time (BPT)', `${h.bpt.toFixed(2)} s`, `Target range: ${h.lcl.toFixed(2)}–${h.ucl.toFixed(2)}s`, 'bg-white border-[#E2E8F0]', 'text-blue-700') +
        card('Balance Rate', `${h.lbr.toFixed(2)}%`, 'Higher % = better balance') +
        card(
          'Bottleneck',
          h.bottleneckProcess ? `#${h.bottleneckProcess.no} · ${h.bottleneckProcess.graphTime.toFixed(2)}s` : 'None',
          h.bottleneckProcess ? escapeHtml(h.bottleneckProcess.name) : 'Add processes below',
          'bg-[#FEE2E2]/70 border-[#EF4444]/60',
          'text-[#991B1B]'
        );
    } else if (mod === 'layout') {
      const l = all.layout;
      const bn = l.slowestEffectiveStation;
      cardsHtml =
        card('Target Pitch', `${l.targetPitchSec.toFixed(1)} s`, `${l.totalStations} stations · ${l.phases.length} phases`, 'bg-slate-50/90 border-[#E2E8F0]', 'text-[#0F172A]') +
        card('Total Workers', `${l.totalManpower}`, `${l.directManpower} direct + ${l.supportTotal} support`) +
        card('Output Goal', `${l.target80Hr.toFixed(0)} prs/hr`, `100%: ${l.capacity100Hr.toFixed(0)}/hr (${l.target80Shift.toLocaleString()}/shift)`, 'bg-white border-[#E2E8F0]', 'text-emerald-700') +
        card('Total Line Time', `${l.totalCycleTime.toFixed(1)} s`, `Total SMV: ${l.totalSmv.toFixed(2)} min`) +
        card('Line Efficiency', `${l.lineEfficiency.toFixed(1)}%`, `Balance across stations`) +
        card(
          'Bottleneck',
          bn ? `#${bn.no} · ${bn.effectiveCt.toFixed(2)}s/op` : 'None',
          `${l.bottleneckStations.length} slow station(s)`,
          'bg-[#FEE2E2]/70 border-[#EF4444]/60',
          'text-[#991B1B]',
          bn?.id || ''
        );
    } else if (mod === 'downtime') {
      const d = all.downtime;
      cardsHtml =
        card('Style / Date', escapeHtml(d.modelName), `Date: ${d.date || '—'}`, 'bg-slate-50/90 border-[#E2E8F0]', 'text-slate-900 font-sans text-sm sm:text-base') +
        card('Style SMV', `${d.pairSmv.toFixed(4)} m`, `Minutes per pair`) +
        card('Stops Logged', `${d.events.length}`, `Target Eff: ${d.targetEfficiencyPct}%`) +
        card('Lost Man-Min', `${d.totalManMinutesLost.toLocaleString()} min`, 'Minutes × Idle Workers', 'bg-amber-50/70 border-amber-300', 'text-amber-800') +
        card('Pairs Lost (100%)', `${d.totalPairLoss100.toFixed(2)} prs`, 'Full-speed pair loss') +
        card(`Pairs Lost (${d.targetEfficiencyPct}%)`, `${d.totalPairLossTarget.toFixed(2)} prs`, 'Planned pair loss', 'bg-[#FEE2E2]/70 border-[#EF4444]/60', 'text-[#991B1B]');
    } else {
      const v = all.vsm;
      cardsHtml =
        card('VSM Study', escapeHtml(v.modelName), 'Value Stream Mapping', 'bg-slate-50/90 border-[#E2E8F0]', 'text-slate-900 font-sans text-sm sm:text-base') +
        card('Total Lead Time', `${v.totalLeadTimeSec.toFixed(1)} s`, 'All 4 categories') +
        card('Value Added (○)', `${v.categories[0].seconds.toFixed(1)} s`, `${v.categories[0].percentage.toFixed(1)}% useful work`, 'bg-emerald-50/60 border-emerald-200', 'text-emerald-800') +
        card('Waste / NVA (⊗)', `${v.categories[1].seconds.toFixed(1)} s`, `${v.categories[1].percentage.toFixed(1)}% non-value`, 'bg-red-50/60 border-red-200', 'text-red-800') +
        card('Check + Move', `${(v.categories[2].seconds + v.categories[3].seconds).toFixed(1)} s`, `Insp ${v.categories[2].seconds}s · Move ${v.categories[3].seconds}s`) +
        card('Flow Efficiency', `${v.orgEfficiencyPct.toFixed(2)}%`, `Value-Added Ratio (~${v.approxEfficiencyPct}%)`, 'bg-blue-50/80 border-blue-300', 'text-blue-800');
    }

    strip.innerHTML = cardsHtml;
  }

  function renderNavigation(ctx) {
    const views = ['home', 'bulletin', 'harmonic', 'layout', 'downtime', 'vsm', 'history'];
    views.forEach((key) => {
      const sec = document.getElementById(`view-${key}`);
      if (sec) sec.classList.toggle('hidden', ctx.effectiveModule !== key);
    });

    document.querySelectorAll('[data-dataset-tab]').forEach((btn) => {
      const isCurrent = btn.dataset.datasetTab === ctx.effectiveModule;
      if (isCurrent) {
        btn.setAttribute('aria-current', 'page');
      } else {
        btn.removeAttribute('aria-current');
      }
    });
  }

  function render(ctx = Store.getViewContext()) {
    renderNavigation(ctx);
    renderTopBarHeader(ctx);
    renderReadOnlyBanner(ctx);
    renderTopKpiBar(ctx);
    renderHomeView(ctx);
    Bulletin.render(ctx);
    Harmonic.render(ctx);
    Canvas.render(ctx);
    Downtime.render(ctx);
    Vsm.render(ctx);
    History.render(ctx);

    if (global.lucide) {
      global.lucide.createIcons();
    }
  }

  function setupDialogs() {
    const newDialog = document.getElementById('dialog-new-record');
    const openNewModal = (defaultMod) => {
      const ctx = Store.getViewContext();
      const modSelect = document.getElementById('new-record-module');
      const titleInput = document.getElementById('new-record-title');
      const chosen = defaultMod || (MODULE_META[ctx.effectiveModule] && ctx.effectiveModule !== 'home' ? ctx.effectiveModule : 'bulletin');
      if (modSelect) modSelect.value = chosen;
      if (titleInput) titleInput.value = '';
      newDialog?.showModal();
    };

    document.getElementById('btn-new-record-modal')?.addEventListener('click', () => openNewModal());

    document.getElementById('form-new-record')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const modKey = document.getElementById('new-record-module')?.value || 'bulletin';
      const title = document.getElementById('new-record-title')?.value?.trim();
      Store.createNewRecord(modKey, title);
      newDialog?.close();
      showToast(`Started new ${MODULE_META[modKey]?.label || modKey}.`);
    });

    const loadDialog = document.getElementById('dialog-load-history');
    document.getElementById('btn-load-history-modal')?.addEventListener('click', () => {
      History.render(Store.getViewContext());
      if (global.lucide) global.lucide.createIcons();
      loadDialog?.showModal();
    });

    const archiveDialog = document.getElementById('dialog-save-history');
    document.getElementById('btn-save-to-history')?.addEventListener('click', () => {
      const ctx = Store.getViewContext();
      if (ctx.isReadOnly || ctx.effectiveModule === 'history' || ctx.effectiveModule === 'home') return;
      const data = ctx.getModuleData(ctx.effectiveModule);
      const titleInput = document.getElementById('archive-record-title');
      if (titleInput) {
        titleInput.value = ctx.effectiveModule === 'layout' ? data.lineName : data.modelName || '';
      }
      archiveDialog?.showModal();
    });

    document.getElementById('form-save-history')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const submitBtn = e.target.querySelector('button[type="submit"]');
      const title = document.getElementById('archive-record-title')?.value?.trim();
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = 'Saving...';
      }
      try {
        const saved = await Store.saveCurrentToHistoryAsync(title);
        archiveDialog?.close();
        if (saved) showToast(`Saved "${saved.title}" to History.`);
      } finally {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = 'Save Snapshot';
        }
      }
    });

    const resetDialog = document.getElementById('dialog-reset-confirm');
    document.getElementById('btn-reset-demo')?.addEventListener('click', () => {
      if (resetDialog && typeof resetDialog.showModal === 'function') {
        resetDialog.showModal();
      } else if (global.confirm('Clear active user workspaces? History & Reference Records remain untouched.')) {
        Store.resetUserWorkspaces();
        Canvas.resetView();
        showToast('Active user workspaces cleared.');
      }
    });

    if (resetDialog) {
      resetDialog.addEventListener('close', () => {
        const val = resetDialog.returnValue;
        resetDialog.returnValue = '';
        if (val === 'confirm') {
          Store.resetUserWorkspaces();
          Canvas.resetView();
          showToast('Active workspaces cleared. Reference History untouched.');
        }
      });
    }

    document.querySelectorAll('[data-close-dialog]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.getElementById(btn.dataset.closeDialog)?.close();
      });
    });

    for (const dlg of [newDialog, loadDialog, archiveDialog, resetDialog]) {
      if (!dlg) continue;
      if (!('closedBy' in HTMLDialogElement.prototype)) {
        let pressedOutside = false;
        const outside = (e) => {
          const r = dlg.getBoundingClientRect();
          return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
        };
        dlg.addEventListener('pointerdown', (e) => { pressedOutside = outside(e); });
        dlg.addEventListener('pointerup', (e) => { if (pressedOutside && outside(e)) dlg.close(); });
      }
    }
  }

  function bindGlobalEvents() {
    document.getElementById('btn-sidebar-toggle')?.addEventListener('click', () => {
      setSidebarOpen(!sidebarOpen);
    });
    document.getElementById('sidebar-backdrop')?.addEventListener('click', () => {
      setSidebarOpen(false);
    });

    // Event delegation for all navigation buttons (sidebar, home cards, mobile bottom bar)
    document.body.addEventListener('click', (e) => {
      const navBtn = e.target.closest('[data-dataset-tab]');
      if (navBtn) {
        const ds = navBtn.dataset.datasetTab;
        if (ds) {
          Store.setActiveModule(ds);
          setSidebarOpen(false);
        }
        return;
      }

      const quickNew = e.target.closest('[data-quick-new-module]');
      if (quickNew) {
        const mod = quickNew.dataset.quickNewModule;
        if (mod) {
          Store.setActiveModule(mod);
          setSidebarOpen(false);
        }
      }
    });

    document.getElementById('btn-duplicate-from-banner')?.addEventListener('click', () => {
      const ctx = Store.getViewContext();
      if (!ctx.viewingRecord) return;
      const cloned = Store.duplicateHistoryToActive(ctx.viewingRecord.id);
      if (cloned) showToast(`Duplicated "${cloned.title}" into your active workspace.`);
    });

    document.getElementById('btn-exit-readonly-banner')?.addEventListener('click', () => {
      Store.exitHistoryView();
      showToast('Returned to active workspace.');
    });

    document.getElementById('top-kpi-strip')?.addEventListener('click', (e) => {
      const target = e.target.closest('[data-focus-station]');
      if (!target) return;
      const stId = target.dataset.focusStation;
      if (!stId) return;
      Store.updateLayoutSelectedStation(stId);
      if (window.innerWidth < 1024) Canvas.openMobileInspector();
    });

    document.getElementById('btn-open-inspector')?.addEventListener('click', () => {
      Canvas.openMobileInspector();
    });

    const handleLogout = async () => {
      await Auth.logoutUserAsync();
      global.location.replace('./login.html');
    };
    document.getElementById('btn-user-logout')?.addEventListener('click', handleLogout);
    document.getElementById('btn-sidebar-logout')?.addEventListener('click', handleLogout);

    document.getElementById('btn-save-cloud')?.addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      const ctx = Store.getViewContext();
      if (ctx.isReadOnly || !MODULE_META[ctx.effectiveModule] || ctx.effectiveModule === 'home') return;
      const prev = btn.innerHTML;
      btn.disabled = true;
      btn.innerHTML = '<span class="inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent"></span><span>Saving...</span>';
      try {
        const res = await Store.saveActiveRecordToCloud(ctx.effectiveModule, { silent: false });
        if (res.ok) showToast(res.mode === 'local' ? 'Saved locally.' : 'Saved to Supabase Cloud!');
        else showToast(res.error || 'Saved locally (offline).', 'warning');
      } finally {
        btn.disabled = false;
        btn.innerHTML = prev;
        if (global.lucide) global.lucide.createIcons();
      }
    });

    const exportMenu = document.getElementById('export-menu-popover');
    exportMenu?.addEventListener('click', (e) => {
      if (e.target.closest('button') && typeof exportMenu.hidePopover === 'function') {
        exportMenu.hidePopover();
      }
    });
  }

  function registerServiceWorker() {
    if ('serviceWorker' in navigator && window.isSecureContext && window.location.protocol !== 'file:') {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
  }

  async function init() {
    const session = await Auth.requireUserAuthAsync('./login.html');
    if (!session) return;
    currentSession = session;

    Store.initForUser(session.userId);
    renderUserHeader(session);

    Bulletin.init();
    Harmonic.init();
    Canvas.init();
    Downtime.init();
    Vsm.init();
    History.init();
    Export.init();
    PdfExport?.init();
    setupDialogs();
    bindGlobalEvents();

    Store.subscribe(render);
    render(Store.getViewContext());
    registerServiceWorker();

    // Hydrate from Supabase PostgreSQL in background while UI stays immediately responsive
    await Store.syncFromCloud(session.userId);
  }

  global.CyclePulse = global.CyclePulse || {};
  global.CyclePulse.App = { init, render, showToast };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(window);
