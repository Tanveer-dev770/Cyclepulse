/**
 * CyclePulse History & Reference Records Archive Module
 * Renders the History / Saved Projects Tab and the "Load from History" quick modal.
 */
(function (global) {
  'use strict';

  const { Constants, Store, IEMath } = global.CyclePulse;
  const { MODULE_META } = Constants;
  const { escapeHtml } = IEMath;

  let activeModuleFilter = 'ALL';

  function renderHistoryCards(ctx) {
    const host = document.getElementById('history-records-grid');
    if (!host) return;

    const filtered = ctx.historyRecords.filter((rec) =>
      activeModuleFilter === 'ALL' ? true : rec.module === activeModuleFilter
    );

    if (filtered.length === 0) {
      host.innerHTML = `
        <div class="col-span-full rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <p class="text-sm font-semibold text-slate-700">No history records in this category yet.</p>
          <p class="mt-1 text-xs text-slate-500">Use "Save to History" on any active workspace to archive completed sessions.</p>
        </div>
      `;
      return;
    }

    host.innerHTML = filtered
      .map((rec) => {
        const meta = MODULE_META[rec.module] || { label: rec.module, badgeColor: '#0F172A' };
        return `
          <article class="rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-xs flex flex-col justify-between gap-4 hover:border-slate-300 transition-colors">
            <div class="space-y-2.5">
              <div class="flex items-center justify-between gap-2">
                <span
                  class="inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider text-white"
                  style="background-color: ${meta.badgeColor};"
                >${escapeHtml(meta.label)}</span>
                ${
                  rec.isReference
                    ? '<span class="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-bold text-slate-600"><i data-lucide="lock" class="h-3 w-3"></i> Reference</span>'
                    : '<span class="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-0.5 text-[10px] font-bold text-blue-700">Saved Session</span>'
                }
              </div>

              <div>
                <h3 class="text-base font-bold text-slate-900">${escapeHtml(rec.title)}</h3>
                <p class="mt-1 text-xs text-slate-500 leading-relaxed">${escapeHtml(rec.subtitle)}</p>
              </div>

              <div class="text-[11px] font-mono-tabular text-slate-400">
                Date: ${escapeHtml(rec.date || '—')}
              </div>
            </div>

            <div class="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100">
              <div class="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  data-history-view="${escapeHtml(rec.id)}"
                  class="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition-colors"
                >
                  <i data-lucide="eye" class="h-3.5 w-3.5 text-slate-500"></i>
                  View
                </button>
                <button
                  type="button"
                  data-history-duplicate="${escapeHtml(rec.id)}"
                  class="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] hover:bg-blue-700 px-2.5 py-1.5 text-xs font-semibold text-white transition-colors"
                >
                  <i data-lucide="copy" class="h-3.5 w-3.5"></i>
                  Duplicate
                </button>
                <button
                  type="button"
                  data-history-pdf="${escapeHtml(rec.id)}"
                  class="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg bg-[#0F172A] hover:bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-white transition-colors"
                  title="Download PDF Report"
                >
                  <i data-lucide="file-text" class="h-3.5 w-3.5"></i>
                  <span>PDF</span>
                </button>
                <button
                  type="button"
                  data-history-csv="${escapeHtml(rec.id)}"
                  class="min-h-[40px] inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition-colors"
                  title="Export CSV"
                >
                  <i data-lucide="file-spreadsheet" class="h-3.5 w-3.5 text-emerald-600"></i>
                  CSV
                </button>
              </div>
              ${
                !rec.isReference
                  ? `<button
                      type="button"
                      data-history-delete="${escapeHtml(rec.id)}"
                      class="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                      aria-label="Delete archived record ${escapeHtml(rec.title)}"
                    >
                      <i data-lucide="trash-2" class="h-4 w-4"></i>
                    </button>`
                  : ''
              }
            </div>
          </article>
        `;
      })
      .join('');
  }

  function renderLoadModalList(ctx) {
    const listHost = document.getElementById('load-history-modal-list');
    if (!listHost) return;

    listHost.innerHTML = ctx.historyRecords
      .map((rec) => {
        const meta = MODULE_META[rec.module] || { label: rec.module, badgeColor: '#0F172A' };
        return `
          <div class="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div class="min-w-0">
              <div class="flex flex-wrap items-center gap-2">
                <span class="rounded px-1.5 py-0.5 text-[10px] font-bold uppercase text-white" style="background-color: ${meta.badgeColor};">${escapeHtml(meta.label)}</span>
                <span class="text-[11px] font-mono-tabular text-slate-400">${escapeHtml(rec.date)}</span>
              </div>
              <div class="mt-1 text-sm font-bold text-slate-900 truncate">${escapeHtml(rec.title)}</div>
              <div class="text-xs text-slate-500 truncate">${escapeHtml(rec.subtitle)}</div>
            </div>
            <div class="flex flex-wrap items-center gap-1.5 shrink-0">
              <button
                type="button"
                data-history-view="${escapeHtml(rec.id)}"
                class="min-h-[40px] rounded-lg border border-slate-300 bg-white hover:bg-slate-100 px-2.5 py-1.5 text-xs font-semibold text-slate-700"
              >
                View
              </button>
              <button
                type="button"
                data-history-duplicate="${escapeHtml(rec.id)}"
                class="min-h-[40px] rounded-lg bg-[#2563EB] hover:bg-blue-700 px-2.5 py-1.5 text-xs font-semibold text-white"
              >
                Duplicate
              </button>
              <button
                type="button"
                data-history-pdf="${escapeHtml(rec.id)}"
                class="min-h-[40px] rounded-lg bg-[#0F172A] hover:bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-white"
              >
                PDF
              </button>
            </div>
          </div>
        `;
      })
      .join('');
  }

  function render(ctx) {
    renderHistoryCards(ctx);
    renderLoadModalList(ctx);

    document.querySelectorAll('[data-history-filter]').forEach((btn) => {
      const isAct = btn.dataset.historyFilter === activeModuleFilter;
      btn.classList.toggle('bg-slate-900', isAct);
      btn.classList.toggle('text-white', isAct);
      btn.classList.toggle('bg-white', !isAct);
      btn.classList.toggle('text-slate-700', !isAct);
    });
  }

  function handleHistoryActionClick(e) {
    const viewBtn = e.target.closest('[data-history-view]');
    if (viewBtn) {
      const id = viewBtn.dataset.historyView;
      Store.viewHistoryRecord(id);
      document.getElementById('dialog-load-history')?.close();
      global.CyclePulse.App?.showToast('Inspecting archived record in read-only mode.');
      return;
    }

    const dupBtn = e.target.closest('[data-history-duplicate]');
    if (dupBtn) {
      const id = dupBtn.dataset.historyDuplicate;
      const cloned = Store.duplicateHistoryToActive(id);
      document.getElementById('dialog-load-history')?.close();
      if (cloned) {
        global.CyclePulse.App?.showToast(`Duplicated "${cloned.title}" into your active workspace.`);
      }
      return;
    }

    const delBtn = e.target.closest('[data-history-delete]');
    if (delBtn) {
      const id = delBtn.dataset.historyDelete;
      Store.deleteUserHistoryRecordAsync(id).then((deleted) => {
        if (deleted) global.CyclePulse.App?.showToast('Archived record removed.');
      });
    }
  }

  function bindEvents() {
    document.querySelectorAll('[data-history-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeModuleFilter = btn.dataset.historyFilter || 'ALL';
        render(Store.getViewContext());
        if (global.lucide) global.lucide.createIcons();
      });
    });

    document.getElementById('history-records-grid')?.addEventListener('click', handleHistoryActionClick);
    document.getElementById('load-history-modal-list')?.addEventListener('click', handleHistoryActionClick);
  }

  function init() {
    bindEvents();
  }

  global.CyclePulse = global.CyclePulse || {};
  global.CyclePulse.History = { init, render };
})(window);
