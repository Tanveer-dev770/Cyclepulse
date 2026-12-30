/**
 * CyclePulse Module 3: Interactive Factory Layout & Assembly Line Balancing Canvas
 * Supports blank user layouts (custom phases, add/drag stations, connect arrows, bottleneck heatmap)
 * AND read-only inspection of archived layouts (e.g. Line No. 04).
 */
(function (global) {
  'use strict';

  const { Constants, Store, IEMath } = global.CyclePulse;
  const { PHASE_PALETTE, layoutStationsByPhases } = Constants;
  const { escapeHtml, safeNumber } = IEMath;

  const CARD_WIDTH = 240;
  const DEFAULT_CARD_HEIGHT = 166;
  const MIN_ZOOM = 0.4;
  const MAX_ZOOM = 1.6;

  let zoom = 0.9;
  let panX = 0;
  let panY = 0;
  let connectMode = false;
  let connectSourceId = null;
  let layoutViewMode = 'canvas'; // 'canvas' | 'list'
  let mobileInspectorOpen = false;
  let dragInfo = null;

  function getElements() {
    return {
      viewport: document.getElementById('canvas-viewport'),
      world: document.getElementById('canvas-world'),
      svg: document.getElementById('canvas-edges-svg'),
      nodesLayer: document.getElementById('canvas-nodes-layer'),
      connectBtn: document.getElementById('btn-connect-mode'),
      connectBanner: document.getElementById('connect-mode-banner'),
      zoomLabel: document.getElementById('canvas-zoom-label'),
      inspectorAside: document.getElementById('inspector-panel'),
      inspectorBackdrop: document.getElementById('inspector-mobile-backdrop'),
      inspectorBody: document.getElementById('inspector-body')
    };
  }

  function applyWorldTransform() {
    const { world, zoomLabel } = getElements();
    if (!world) return;
    world.style.transform = `translate(${panX}px, ${panY}px) scale(${zoom})`;
    if (zoomLabel) zoomLabel.textContent = `${Math.round(zoom * 100)}%`;
  }

  function computeEdgePath(fromSt, toSt, cardHeights) {
    const h1 = cardHeights.get(fromSt.id) || DEFAULT_CARD_HEIGHT;
    const h2 = cardHeights.get(toSt.id) || DEFAULT_CARD_HEIGHT;

    const c1x = fromSt.x + CARD_WIDTH / 2;
    const c1y = fromSt.y + h1 / 2;
    const c2x = toSt.x + CARD_WIDTH / 2;
    const c2y = toSt.y + h2 / 2;

    const dx = c2x - c1x;
    const dy = c2y - c1y;

    let x1, y1, x2, y2, cx1, cy1, cx2, cy2;

    if (Math.abs(dy) < 90 && Math.abs(dx) > 40) {
      if (dx >= 0) {
        x1 = fromSt.x + CARD_WIDTH; y1 = c1y; x2 = toSt.x; y2 = c2y;
      } else {
        x1 = fromSt.x; y1 = c1y; x2 = toSt.x + CARD_WIDTH; y2 = c2y;
      }
      const curveOffset = Math.max(32, Math.abs(x2 - x1) * 0.45);
      const dir = x2 >= x1 ? 1 : -1;
      cx1 = x1 + curveOffset * dir; cy1 = y1; cx2 = x2 - curveOffset * dir; cy2 = y2;
    } else {
      if (dy >= 0) {
        x1 = c1x; y1 = fromSt.y + h1; x2 = c2x; y2 = toSt.y;
      } else {
        x1 = c1x; y1 = fromSt.y; x2 = c2x; y2 = toSt.y + h2;
      }
      const curveOffset = Math.max(48, Math.abs(y2 - y1) * 0.45);
      const dir = y2 >= y1 ? 1 : -1;
      cx1 = x1; cy1 = y1 + curveOffset * dir; cx2 = x2; cy2 = y2 - curveOffset * dir;
    }

    return `M ${x1} ${y1} C ${cx1} ${cy1}, ${cx2} ${cy2}, ${x2} ${y2}`;
  }

  function renderEdges(layout, analytics) {
    const { svg, nodesLayer, world } = getElements();
    if (!svg || !nodesLayer) return;

    const cardHeights = new Map();
    nodesLayer.querySelectorAll('.station-card').forEach((el) => {
      cardHeights.set(el.dataset.stationId, el.offsetHeight || DEFAULT_CARD_HEIGHT);
    });

    const stationMap = new Map(analytics.stations.map((st) => [st.id, st]));

    let maxX = 1200;
    let maxY = 720;
    for (const st of analytics.stations) {
      maxX = Math.max(maxX, st.x + CARD_WIDTH + 140);
      maxY = Math.max(maxY, st.y + (cardHeights.get(st.id) || DEFAULT_CARD_HEIGHT) + 140);
    }

    if (world) {
      world.style.width = `${maxX}px`;
      world.style.height = `${maxY}px`;
    }
    svg.setAttribute('width', String(maxX));
    svg.setAttribute('height', String(maxY));
    svg.setAttribute('viewBox', `0 0 ${maxX} ${maxY}`);

    const defs = `
      <defs>
        <marker id="cp-arrow-blue" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse">
          <path d="M 0 1.2 L 9 5 L 0 8.8 z" fill="#2563EB"></path>
        </marker>
      </defs>
    `;

    const pathsHtml = layout.connections
      .map((edge) => {
        const fromSt = stationMap.get(edge.fromStationId);
        const toSt = stationMap.get(edge.toStationId);
        if (!fromSt || !toSt) return '';
        const d = computeEdgePath(fromSt, toSt, cardHeights);
        return `
          <g class="flow-edge-group" data-edge-id="${escapeHtml(edge.id)}" tabindex="0" role="button" aria-label="Flow from ${escapeHtml(fromSt.name)} to ${escapeHtml(toSt.name)}">
            <title>${escapeHtml(fromSt.name)} → ${escapeHtml(toSt.name)}</title>
            <path class="flow-edge-hit" d="${d}"></path>
            <path class="flow-edge-path" d="${d}" marker-end="url(#cp-arrow-blue)"></path>
          </g>
        `;
      })
      .join('');

    svg.innerHTML = defs + pathsHtml;
  }

  function renderListView(layout, analytics, ro) {
    const listHost = document.getElementById('layout-list-view');
    if (!listHost) return;

    if (analytics.stations.length === 0) {
      listHost.innerHTML = `
        <div class="mx-auto max-w-md rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center shadow-xs">
          <h3 class="text-base font-bold text-slate-900">No Stations on Your Line Yet</h3>
          <p class="mt-1 text-sm text-slate-500">Tap below to add your first station, or load Line No. 04 from History.</p>
          <div class="mt-4 flex flex-col sm:flex-row justify-center gap-2.5">
            <button type="button" data-empty-add-station class="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#2563EB] hover:bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white">
              <i data-lucide="plus" class="h-4 w-4"></i> Create First Record
            </button>
            <button type="button" data-empty-open-history class="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-4 py-2.5 text-sm font-semibold text-slate-700">
              <i data-lucide="history" class="h-4 w-4"></i> View Line No. 04
            </button>
          </div>
        </div>
      `;
      return;
    }

    listHost.innerHTML = analytics.phases
      .map((ph, idx) => {
        const group = analytics.stations.filter((s) => s.phase === ph.id);
        if (group.length === 0) return '';
        const styled = { ...PHASE_PALETTE[idx % PHASE_PALETTE.length], ...ph };
        return `
          <div class="space-y-2.5">
            <div class="flex items-center justify-between rounded-xl px-3.5 py-2 text-xs font-bold" style="background-color: ${styled.bgTint}; color: ${styled.textColor}; border: 1px solid ${styled.borderTint};">
              <span>${escapeHtml(styled.name)}</span>
              <span class="font-mono-tabular">${group.length} stations</span>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              ${group
                .map((st) => {
                  const isSelected = layout.selectedStationId === st.id;
                  return `
                    <button
                      type="button"
                      data-list-select-station="${escapeHtml(st.id)}"
                      class="w-full text-left rounded-xl border bg-white p-3.5 shadow-2xs transition-all ${isSelected ? 'ring-2 ring-blue-600' : 'border-slate-200'}"
                      style="border-top: 4px solid ${st.status.accent};"
                    >
                      <div class="flex items-center justify-between gap-2">
                        <span class="font-bold text-sm text-slate-900 truncate">#${escapeHtml(st.no)} ${escapeHtml(st.name)}</span>
                        <span class="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold" style="background-color: ${st.status.badgeBg}; color: ${st.status.badgeText};">
                          ${st.status.key === 'OPTIMAL' ? 'GOOD' : st.status.key === 'IDLE' ? 'SLOW/IDLE' : 'BOTTLENECK'}
                        </span>
                      </div>
                      <div class="mt-2 flex items-center justify-between text-xs text-slate-600 font-mono-tabular">
                        <span>CT: <strong class="text-slate-900">${st.normalizedCt.toFixed(1)}s</strong></span>
                        <span>Eff: <strong class="text-blue-700">${st.effectiveCt.toFixed(2)}s</strong></span>
                        <span>${st.manpower} MP</span>
                      </div>
                    </button>
                  `;
                })
                .join('')}
            </div>
          </div>
        `;
      })
      .join('');
  }

  function renderStations(layout, analytics, ro) {
    const { nodesLayer } = getElements();
    if (!nodesLayer) return;

    if (analytics.stations.length === 0) {
      nodesLayer.innerHTML = `
        <div class="absolute left-6 top-8 sm:left-10 sm:top-12 rounded-2xl border border-dashed border-slate-300 bg-white/95 p-6 shadow-sm max-w-md">
          <h3 class="text-base font-bold text-slate-900">Blank Factory Layout Canvas</h3>
          <p class="mt-1 text-sm text-slate-500 leading-relaxed">
            Create your first station on the floor map, or open <strong>Line No. 04</strong> from History to see a 36-station example.
          </p>
          <div class="mt-4 flex flex-wrap gap-2.5">
            <button type="button" data-empty-add-station class="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl bg-[#2563EB] hover:bg-blue-700 px-4 py-2 text-sm font-semibold text-white">
              <i data-lucide="plus" class="h-4 w-4"></i> Create First Record
            </button>
            <button type="button" data-empty-open-history class="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 px-4 py-2 text-sm font-semibold text-slate-700">
              <i data-lucide="history" class="h-4 w-4"></i> Load Line No. 04
            </button>
          </div>
        </div>
      `;
      return;
    }

    const phaseBannersHtml = analytics.phases
      .map((ph, idx) => {
        const list = analytics.stations.filter((s) => s.phase === ph.id);
        if (list.length === 0) return '';
        const minY = Math.min(...list.map((s) => s.y));
        const styled = { ...PHASE_PALETTE[idx % PHASE_PALETTE.length], ...ph };
        const mpSum = list.reduce((sum, s) => sum + s.manpower, 0);
        return `
          <div
            class="absolute left-10 inline-flex items-center gap-2 rounded-lg border px-3 py-1 text-xs font-bold shadow-2xs pointer-events-none"
            style="top: ${Math.max(8, minY - 34)}px; background-color: ${styled.bgTint}; border-color: ${styled.borderTint}; color: ${styled.textColor};"
          >
            <span>${escapeHtml(styled.name)}</span>
            <span class="font-mono-tabular opacity-80">(${list.length} stations · ${mpSum} MP)</span>
          </div>
        `;
      })
      .join('');

    const cardsHtml = analytics.stations
      .map((st) => {
        const isSelected = layout.selectedStationId === st.id;
        const isSource = connectMode && connectSourceId === st.id;
        const classes = [
          'station-card',
          st.status.cardClass,
          isSelected ? 'is-selected' : '',
          isSource ? 'is-connect-source' : ''
        ]
          .filter(Boolean)
          .join(' ');

        const barWidthPct = Math.min(100, Math.round(st.pitchPct));

        return `
          <article
            class="${classes}"
            data-station-id="${escapeHtml(st.id)}"
            style="left: ${st.x}px; top: ${st.y}px; ${ro ? 'cursor: pointer;' : ''}"
            tabindex="0"
            aria-label="Station ${escapeHtml(st.no)} ${escapeHtml(st.name)}, CT ${st.observedCt}s, Effective ${st.effectiveCt.toFixed(2)}s, ${st.status.label}"
          >
            <div class="p-3.5">
              <div class="flex items-start justify-between gap-1.5">
                <div class="flex items-center gap-1.5 min-w-0">
                  <span
                    class="inline-flex h-5 min-w-[20px] px-1 shrink-0 items-center justify-center rounded text-[11px] font-bold font-mono-tabular"
                    style="background-color: ${st.phaseInfo.bgTint}; color: ${st.phaseInfo.textColor};"
                  >${escapeHtml(st.no)}</span>
                  <h3 class="truncate text-xs font-bold text-slate-900" title="${escapeHtml(st.name)}">${escapeHtml(st.name)}</h3>
                </div>
                <div class="flex items-center gap-1 shrink-0">
                  <span
                    class="inline-flex items-center rounded-full px-2 py-0.5 text-[9px] font-bold tracking-wide"
                    style="background-color: ${st.status.badgeBg}; color: ${st.status.badgeText};"
                  >${st.status.label}</span>
                  ${
                    ro
                      ? ''
                      : `<button
                          type="button"
                          class="btn-delete-station rounded p-0.5 text-slate-400 hover:bg-red-50 hover:text-red-600 transition-colors"
                          data-delete-station="${escapeHtml(st.id)}"
                          aria-label="Delete ${escapeHtml(st.name)}"
                          title="Delete station"
                        >
                          <i data-lucide="trash-2" class="h-3.5 w-3.5"></i>
                        </button>`
                  }
                </div>
              </div>

              <div class="mt-2.5 grid grid-cols-2 gap-2">
                <div class="rounded-lg bg-slate-50 px-2.5 py-1.5 border border-slate-100">
                  <div class="text-[10px] font-medium uppercase tracking-wider text-slate-500">Station CT</div>
                  <div class="font-mono-tabular text-sm font-bold text-slate-900">
                    ${st.normalizedCt.toFixed(1)}<span class="text-[11px] font-normal text-slate-500 ml-0.5">s</span>
                  </div>
                </div>
                <div class="rounded-lg bg-slate-50 px-2.5 py-1.5 border border-slate-100">
                  <div class="text-[10px] font-medium uppercase tracking-wider text-slate-500">Eff. / Op</div>
                  <div class="font-mono-tabular text-sm font-bold text-blue-700">
                    ${st.effectiveCt.toFixed(2)}<span class="text-[11px] font-normal text-slate-500 ml-0.5">s</span>
                  </div>
                </div>
              </div>

              <div class="mt-2 flex items-center justify-between gap-2 text-[11px] text-slate-600">
                <span class="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 font-semibold text-slate-700 font-mono-tabular">
                  <i data-lucide="users" class="h-3 w-3 text-slate-500"></i>
                  ${st.manpower} MP
                </span>
                ${
                  st.offLine
                    ? '<span class="rounded bg-purple-100 px-1.5 py-0.5 text-[10px] font-bold text-purple-800">OFF-LINE</span>'
                    : `<span class="font-mono-tabular text-[11px] font-medium text-slate-500">${st.pitchPct.toFixed(0)}% Pitch</span>`
                }
              </div>

              <div class="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
                <div
                  class="h-full rounded-full transition-all duration-200"
                  style="width: ${barWidthPct}%; background-color: ${st.status.accent};"
                ></div>
              </div>
            </div>
          </article>
        `;
      })
      .join('');

    nodesLayer.innerHTML = phaseBannersHtml + cardsHtml;
  }

  function renderInspector(layout, analytics, ro) {
    const { inspectorBody, inspectorAside, inspectorBackdrop } = getElements();
    if (!inspectorBody) return;

    if (inspectorAside && inspectorBackdrop) {
      if (mobileInspectorOpen) {
        inspectorAside.classList.remove('translate-x-full');
        inspectorBackdrop.classList.remove('hidden');
      } else {
        inspectorAside.classList.add('translate-x-full');
        inspectorBackdrop.classList.add('hidden');
      }
    }

    const selected = analytics.stations.find((st) => st.id === layout.selectedStationId) || null;
    const stationById = new Map(analytics.stations.map((st) => [st.id, st]));

    const activeEl = document.activeElement;
    const activeFieldId = activeEl && inspectorBody.contains(activeEl) && activeEl.id ? activeEl.id : null;
    const selectionStart = activeFieldId && typeof activeEl.selectionStart === 'number' ? activeEl.selectionStart : null;

    const lineSummaryHtml = renderLineSettingsCard(layout, analytics, ro);

    if (!selected) {
      inspectorBody.innerHTML = `
        <div class="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-5 text-center mb-4">
          <i data-lucide="mouse-pointer-click" class="mx-auto h-7 w-7 text-slate-400"></i>
          <p class="mt-2 text-sm font-semibold text-slate-800">No Station Selected</p>
          <p class="mt-1 text-xs text-slate-500">Select any station card to inspect or edit cycle time, manpower, and phase.</p>
        </div>
        ${lineSummaryHtml}
      `;
      return;
    }

    const outgoing = layout.connections.filter((e) => e.fromStationId === selected.id);
    const incoming = layout.connections.filter((e) => e.toStationId === selected.id);

    const phaseOptions = analytics.phases
      .map(
        (ph) => `<option value="${escapeHtml(ph.id)}" ${selected.phase === ph.id ? 'selected' : ''}>${escapeHtml(ph.name)}</option>`
      )
      .join('');

    inspectorBody.innerHTML = `
      <div class="space-y-4">
        <div class="flex items-center justify-between gap-2 pb-3 border-b border-slate-200">
          <div class="min-w-0">
            <span class="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Station #${escapeHtml(selected.no)} · ${escapeHtml(selected.phaseInfo.shortName)}</span>
            <h2 class="text-base font-bold text-slate-900 truncate">${escapeHtml(selected.name)}</h2>
          </div>
          <span
            class="inline-flex shrink-0 items-center rounded-full px-2.5 py-1 text-xs font-bold"
            style="background-color: ${selected.status.badgeBg}; color: ${selected.status.badgeText};"
          >${selected.status.label}</span>
        </div>

        <form id="station-inspector-form" class="space-y-3" novalidate>
          <div>
            <label for="insp-name" class="block text-xs font-semibold text-slate-700 mb-1">Station Name</label>
            <input id="insp-name" type="text" required maxlength="80" ${ro ? 'disabled' : ''} value="${escapeHtml(selected.name)}" class="w-full rounded-lg border border-slate-300 bg-white disabled:bg-slate-50 px-3 py-2 text-sm text-slate-900">
          </div>

          <div class="grid grid-cols-2 gap-3">
            <div>
              <label for="insp-phase" class="block text-xs font-semibold text-slate-700 mb-1">Phase</label>
              <select id="insp-phase" ${ro ? 'disabled' : ''} class="w-full rounded-lg border border-slate-300 bg-white disabled:bg-slate-50 px-2.5 py-2 text-xs font-semibold text-slate-900">
                ${phaseOptions}
              </select>
            </div>
            <div class="flex items-end pb-1.5">
              <label class="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                <input id="insp-offline" type="checkbox" ${ro ? 'disabled' : ''} ${selected.offLine ? 'checked' : ''} class="h-4 w-4 rounded border-slate-300 text-blue-600">
                Off-line Station
              </label>
            </div>
          </div>

          <div class="grid grid-cols-2 gap-3">
            <div>
              <label for="insp-ct" class="block text-xs font-semibold text-slate-700 mb-1">Observed CT (sec)</label>
              <input id="insp-ct" type="number" min="0.1" step="0.5" ${ro ? 'disabled' : ''} value="${selected.observedCt}" class="w-full rounded-lg border border-slate-300 bg-white disabled:bg-slate-50 px-3 py-2 text-sm font-mono-tabular text-slate-900">
            </div>
            <div>
              <label for="insp-mp" class="block text-xs font-semibold text-slate-700 mb-1">Manpower (MP)</label>
              <input id="insp-mp" type="number" min="1" step="1" ${ro ? 'disabled' : ''} value="${selected.manpower}" class="w-full rounded-lg border border-slate-300 bg-white disabled:bg-slate-50 px-3 py-2 text-sm font-mono-tabular text-slate-900">
            </div>
          </div>

          <div class="grid grid-cols-2 gap-3">
            <div>
              <label for="insp-rating" class="block text-xs font-semibold text-slate-700 mb-1">Rating (%)</label>
              <input id="insp-rating" type="number" min="10" max="250" step="5" ${ro ? 'disabled' : ''} value="${selected.rating}" class="w-full rounded-lg border border-slate-300 bg-white disabled:bg-slate-50 px-3 py-2 text-sm font-mono-tabular text-slate-900">
            </div>
            <div>
              <label for="insp-allowance" class="block text-xs font-semibold text-slate-700 mb-1">Allowance (%)</label>
              <input id="insp-allowance" type="number" min="0" max="100" step="1" ${ro ? 'disabled' : ''} value="${selected.allowance}" class="w-full rounded-lg border border-slate-300 bg-white disabled:bg-slate-50 px-3 py-2 text-sm font-mono-tabular text-slate-900">
            </div>
          </div>
        </form>

        <div class="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2">
          <div class="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Station Balancing Metrics</div>
          <div class="flex items-center justify-between text-xs">
            <span class="text-slate-600">Effective CT / Operator</span>
            <span class="font-mono-tabular font-bold text-blue-700">${selected.effectiveCt.toFixed(2)} sec</span>
          </div>
          <div class="flex items-center justify-between text-xs">
            <span class="text-slate-600">Pitch Utilization (${analytics.targetPitchSec}s)</span>
            <span class="font-mono-tabular font-bold" style="color: ${selected.status.badgeText};">${selected.pitchPct.toFixed(1)}%</span>
          </div>
          <div class="flex items-center justify-between text-xs">
            <span class="text-slate-600">Station SMV</span>
            <span class="font-mono-tabular font-semibold text-slate-800">${selected.smv.toFixed(3)} min</span>
          </div>
        </div>

        <div class="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2">
          <div class="flex items-center justify-between">
            <span class="text-xs font-semibold text-slate-700">Flow Connections</span>
            <span class="text-[11px] text-slate-400 font-mono-tabular">${incoming.length} in · ${outgoing.length} out</span>
          </div>
          ${
            incoming.length === 0 && outgoing.length === 0
              ? '<p class="text-xs text-slate-400">No flow arrows connected.</p>'
              : `<ul class="space-y-1.5 text-xs">
                  ${incoming
                    .map((edge) => {
                      const src = stationById.get(edge.fromStationId);
                      return `
                        <li class="flex items-center justify-between gap-2 rounded-md bg-slate-50 px-2.5 py-1.5">
                          <span class="truncate text-slate-700"><span class="text-slate-400">From:</span> ${escapeHtml(src?.name || '')}</span>
                          ${ro ? '' : `<button type="button" data-remove-edge="${escapeHtml(edge.id)}" class="text-slate-400 hover:text-red-600" aria-label="Remove incoming arrow"><i data-lucide="x" class="h-3.5 w-3.5"></i></button>`}
                        </li>
                      `;
                    })
                    .join('')}
                  ${outgoing
                    .map((edge) => {
                      const dst = stationById.get(edge.toStationId);
                      return `
                        <li class="flex items-center justify-between gap-2 rounded-md bg-blue-50/60 px-2.5 py-1.5">
                          <span class="truncate text-slate-700"><span class="text-blue-600 font-medium">To:</span> ${escapeHtml(dst?.name || '')}</span>
                          ${ro ? '' : `<button type="button" data-remove-edge="${escapeHtml(edge.id)}" class="text-slate-400 hover:text-red-600" aria-label="Remove outgoing arrow"><i data-lucide="x" class="h-3.5 w-3.5"></i></button>`}
                        </li>
                      `;
                    })
                    .join('')}
                </ul>`
          }
        </div>

        ${lineSummaryHtml}
      </div>
    `;

    if (activeFieldId) {
      const restored = document.getElementById(activeFieldId);
      if (restored) {
        restored.focus({ preventScroll: true });
        if (selectionStart !== null && restored.type === 'text') {
          restored.setSelectionRange(selectionStart, selectionStart);
        }
      }
    }
  }

  function renderLineSettingsCard(layout, analytics, ro) {
    return `
      <div class="rounded-xl border border-slate-200 bg-white p-3.5 space-y-3">
        <div class="flex items-center justify-between">
          <span class="text-xs font-bold text-slate-800">Line Parameters</span>
          <span class="text-[11px] font-mono-tabular text-slate-500">${analytics.totalStations} stations</span>
        </div>

        <div>
          <label for="layout-line-name" class="block text-[11px] font-medium text-slate-600 mb-1">Line Name</label>
          <input id="layout-line-name" type="text" ${ro ? 'disabled' : ''} value="${escapeHtml(layout.lineName)}" class="w-full rounded-lg border border-slate-300 bg-white disabled:bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-900">
        </div>

        <div class="grid grid-cols-2 gap-2.5">
          <div>
            <label for="layout-pitch-sec" class="block text-[11px] font-medium text-slate-600 mb-1">Target Pitch (sec)</label>
            <input id="layout-pitch-sec" type="number" min="1" step="1" ${ro ? 'disabled' : ''} value="${layout.targetPitchSec}" class="w-full rounded-lg border border-slate-300 bg-white disabled:bg-slate-50 px-2.5 py-1.5 text-sm font-mono-tabular text-slate-900">
          </div>
          <div>
            <label for="layout-shift-hrs" class="block text-[11px] font-medium text-slate-600 mb-1">Shift (hours)</label>
            <input id="layout-shift-hrs" type="number" min="1" step="0.5" ${ro ? 'disabled' : ''} value="${layout.shiftHours}" class="w-full rounded-lg border border-slate-300 bg-white disabled:bg-slate-50 px-2.5 py-1.5 text-sm font-mono-tabular text-slate-900">
          </div>
        </div>

        <div class="rounded-lg bg-slate-50 p-2.5 space-y-1.5 text-xs">
          <div class="flex items-center justify-between">
            <span class="font-semibold text-slate-700">Phases (${analytics.phases.length})</span>
            ${ro ? '' : '<button type="button" id="btn-add-phase" class="text-[11px] font-semibold text-blue-600 hover:underline">+ Add Phase</button>'}
          </div>
          ${analytics.phaseBreakdown
            .map(
              (ph) => `
                <div class="flex items-center justify-between gap-2">
                  <span class="truncate text-slate-600">${escapeHtml(ph.shortName || ph.name)} (${ph.stationCount})</span>
                  <span class="font-mono-tabular font-bold shrink-0" style="color: ${ph.textColor};">${ph.manpower} MP</span>
                </div>
              `
            )
            .join('')}
          <div class="flex items-center justify-between border-t border-slate-200 pt-1.5 text-slate-700">
            <span>Support (QC ${layout.supportTeam.qc} · Feeder ${layout.supportTeam.feeder} · Rel ${layout.supportTeam.reliever})</span>
            <span class="font-mono-tabular font-bold">${analytics.supportTotal} MP</span>
          </div>
        </div>
      </div>
    `;
  }

  function updateToolbarState(ro) {
    const { connectBtn, connectBanner, viewport } = getElements();
    const listViewHost = document.getElementById('layout-list-view');
    const viewToggleBtn = document.getElementById('btn-layout-view-mode');
    const addBtn = document.getElementById('btn-add-station');
    const arrangeBtn = document.getElementById('btn-auto-arrange');

    if (viewport) viewport.classList.toggle('hidden', layoutViewMode === 'list');
    if (listViewHost) listViewHost.classList.toggle('hidden', layoutViewMode !== 'list');
    if (viewToggleBtn) {
      viewToggleBtn.innerHTML =
        layoutViewMode === 'list'
          ? '<i data-lucide="layout-grid" class="h-4 w-4"></i> <span>Canvas View</span>'
          : '<i data-lucide="list" class="h-4 w-4"></i> <span>List View</span>';
    }

    if (addBtn) addBtn.disabled = ro;
    if (arrangeBtn) arrangeBtn.disabled = ro;
    if (connectBtn) {
      connectBtn.disabled = ro;
      const active = connectMode && !ro;
      connectBtn.setAttribute('aria-pressed', String(active));
      connectBtn.classList.toggle('bg-blue-600', active);
      connectBtn.classList.toggle('hover:bg-blue-700', active);
      connectBtn.classList.toggle('text-white', active);
      connectBtn.classList.toggle('border-blue-600', active);
      connectBtn.classList.toggle('bg-white', !active);
      connectBtn.classList.toggle('hover:bg-slate-50', !active);
      connectBtn.classList.toggle('text-slate-700', !active);
      connectBtn.classList.toggle('border-slate-300', !active);
    }
    if (connectBanner) {
      connectBanner.classList.toggle('hidden', !connectMode || ro);
      const msg = connectBanner.querySelector('[data-connect-status]');
      if (msg && connectMode && !ro) {
        if (!connectSourceId) {
          msg.textContent = 'Connect Mode Active: Click a source station card, then a target station card to add or remove a flow arrow.';
        } else {
          const src = Store.getViewContext().getModuleData('layout').stations.find((s) => s.id === connectSourceId);
          msg.textContent = `Source selected: "${src?.name || ''}". Now click the target station card.`;
        }
      }
    }
  }

  function toggleConnection(fromId, toId) {
    if (!fromId || !toId || fromId === toId) return;
    Store.updateWorkspace('layout', (draft) => {
      const idx = draft.connections.findIndex(
        (e) => e.fromStationId === fromId && e.toStationId === toId
      );
      if (idx >= 0) {
        draft.connections.splice(idx, 1);
        global.CyclePulse.App?.showToast('Flow connection removed.');
      } else {
        draft.connections.push({
          id: Store.generateId('edge'),
          fromStationId: fromId,
          toStationId: toId
        });
        global.CyclePulse.App?.showToast('Flow connection added.');
      }
    });
  }

  function addNewStation() {
    const ctx = Store.getViewContext();
    if (ctx.isReadOnly) return;
    const layout = ctx.getModuleData('layout');
    const count = layout.stations.length;
    const defaultPhase = layout.phases?.[0]?.id || '01';
    const newId = Store.generateId('st');

    Store.updateWorkspace('layout', (draft) => {
      draft.stations.push({
        id: newId,
        no: count + 1,
        phase: defaultPhase,
        name: `Station ${count + 1}`,
        observedCt: 15,
        manpower: 1,
        rating: 100,
        allowance: 0,
        offLine: false,
        x: 40 + (count % 6) * 276,
        y: 56 + Math.floor(count / 6) * 192
      });
      draft.selectedStationId = newId;
    });
    mobileInspectorOpen = true;
    global.CyclePulse.App?.showToast('Station added to layout.');
  }

  function addNewPhase() {
    const ctx = Store.getViewContext();
    if (ctx.isReadOnly) return;
    Store.updateWorkspace('layout', (draft) => {
      const nextNum = (draft.phases?.length || 0) + 1;
      const idStr = String(nextNum).padStart(2, '0');
      const style = PHASE_PALETTE[(nextNum - 1) % PHASE_PALETTE.length];
      draft.phases = draft.phases || [];
      draft.phases.push({
        id: idStr,
        name: `Phase ${idStr}: Custom Stage`,
        shortName: `Phase ${idStr}`,
        ...style
      });
    });
    global.CyclePulse.App?.showToast('New phase added. Assign stations to it in the Inspector.');
  }

  function autoArrangeStations() {
    const ctx = Store.getViewContext();
    if (ctx.isReadOnly) return;
    Store.updateWorkspace('layout', (draft) => {
      draft.stations = layoutStationsByPhases(draft.stations, draft.phases);
    });
    zoom = 0.85;
    panX = 0;
    panY = 0;
    applyWorldTransform();
    global.CyclePulse.App?.showToast('Stations arranged by phase.');
  }

  function fitAllStations() {
    const { viewport } = getElements();
    if (!viewport) return;
    const vw = viewport.clientWidth || 1000;
    zoom = Math.max(MIN_ZOOM, Math.min(1, +(vw / 1760).toFixed(2)));
    panX = 0;
    panY = 0;
    viewport.scrollTop = 0;
    viewport.scrollLeft = 0;
    applyWorldTransform();
  }

  function resetView() {
    zoom = 0.9;
    panX = 0;
    panY = 0;
    applyWorldTransform();
  }

  function openMobileInspector() {
    mobileInspectorOpen = true;
    const ctx = Store.getViewContext();
    renderInspector(ctx.getModuleData('layout'), ctx.analytics.layout, ctx.isReadOnly);
    if (global.lucide) global.lucide.createIcons();
  }

  function closeMobileInspector() {
    mobileInspectorOpen = false;
    const { inspectorAside, inspectorBackdrop } = getElements();
    if (inspectorAside) inspectorAside.classList.add('translate-x-full');
    if (inspectorBackdrop) inspectorBackdrop.classList.add('hidden');
  }

  function bindEvents() {
    const { viewport, svg, inspectorBody, inspectorBackdrop } = getElements();

    document.getElementById('btn-add-station')?.addEventListener('click', addNewStation);
    document.getElementById('btn-auto-arrange')?.addEventListener('click', autoArrangeStations);
    document.getElementById('btn-fit-layout')?.addEventListener('click', fitAllStations);
    document.getElementById('btn-reset-view')?.addEventListener('click', resetView);

    document.getElementById('btn-layout-view-mode')?.addEventListener('click', () => {
      layoutViewMode = layoutViewMode === 'canvas' ? 'list' : 'canvas';
      render(Store.getViewContext());
      if (global.lucide) global.lucide.createIcons();
    });

    document.getElementById('layout-list-view')?.addEventListener('click', (e) => {
      if (e.target.closest('[data-empty-add-station]')) {
        addNewStation();
        return;
      }
      if (e.target.closest('[data-empty-open-history]')) {
        Store.viewHistoryRecord('ref-line04-layout');
        return;
      }
      const btn = e.target.closest('[data-list-select-station]');
      if (!btn) return;
      Store.updateLayoutSelectedStation(btn.dataset.listSelectStation);
      openMobileInspector();
    });

    document.getElementById('btn-zoom-in')?.addEventListener('click', () => {
      zoom = Math.min(MAX_ZOOM, +(zoom + 0.1).toFixed(2));
      applyWorldTransform();
    });
    document.getElementById('btn-zoom-out')?.addEventListener('click', () => {
      zoom = Math.max(MIN_ZOOM, +(zoom - 0.1).toFixed(2));
      applyWorldTransform();
    });

    document.getElementById('btn-connect-mode')?.addEventListener('click', () => {
      if (Store.getViewContext().isReadOnly) return;
      connectMode = !connectMode;
      connectSourceId = null;
      render(Store.getViewContext());
      if (global.lucide) global.lucide.createIcons();
    });

    document.getElementById('btn-exit-connect-mode')?.addEventListener('click', () => {
      connectMode = false;
      connectSourceId = null;
      render(Store.getViewContext());
    });

    document.getElementById('btn-close-inspector')?.addEventListener('click', closeMobileInspector);
    inspectorBackdrop?.addEventListener('click', closeMobileInspector);

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && connectMode) {
        connectMode = false;
        connectSourceId = null;
        render(Store.getViewContext());
      }
    });

    svg?.addEventListener('click', (e) => {
      if (Store.getViewContext().isReadOnly) return;
      const group = e.target.closest('.flow-edge-group');
      if (!group) return;
      const edgeId = group.dataset.edgeId;
      Store.updateWorkspace('layout', (draft) => {
        draft.connections = draft.connections.filter((edge) => edge.id !== edgeId);
      });
      global.CyclePulse.App?.showToast('Flow arrow removed.');
    });

    viewport?.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;

      if (e.target.closest('[data-empty-add-station]')) {
        addNewStation();
        return;
      }
      if (e.target.closest('[data-empty-open-history]')) {
        Store.viewHistoryRecord('ref-line04-layout');
        return;
      }

      const ctx = Store.getViewContext();
      const ro = ctx.isReadOnly;

      const deleteBtn = e.target.closest('[data-delete-station]');
      if (deleteBtn && !ro) {
        const stationId = deleteBtn.dataset.deleteStation;
        const targetSt = ctx.getModuleData('layout').stations.find((s) => s.id === stationId);
        Store.updateWorkspace('layout', (draft) => {
          draft.stations = draft.stations.filter((st) => st.id !== stationId);
          draft.connections = draft.connections.filter(
            (edge) => edge.fromStationId !== stationId && edge.toStationId !== stationId
          );
          if (draft.selectedStationId === stationId) {
            draft.selectedStationId = draft.stations[0]?.id || null;
          }
        });
        if (connectSourceId === stationId) connectSourceId = null;
        global.CyclePulse.App?.showToast(`Deleted "${targetSt?.name || 'station'}".`);
        return;
      }

      const card = e.target.closest('.station-card');
      if (card) {
        const stationId = card.dataset.stationId;

        if (connectMode && !ro) {
          if (!connectSourceId) {
            connectSourceId = stationId;
            render(Store.getViewContext());
          } else if (connectSourceId === stationId) {
            connectSourceId = null;
            render(Store.getViewContext());
          } else {
            const fromId = connectSourceId;
            connectSourceId = null;
            toggleConnection(fromId, stationId);
          }
          return;
        }

        if (ro) {
          Store.updateLayoutSelectedStation(stationId);
          if (window.innerWidth < 1024) openMobileInspector();
          return;
        }

        const st = ctx.getModuleData('layout').stations.find((s) => s.id === stationId);
        if (!st) return;

        dragInfo = {
          type: 'card',
          stationId,
          cardEl: card,
          startX: e.clientX,
          startY: e.clientY,
          origX: st.x,
          origY: st.y,
          moved: false
        };
        card.setPointerCapture(e.pointerId);
      }
    });

    viewport?.addEventListener('pointermove', (e) => {
      if (!dragInfo || dragInfo.type !== 'card') return;
      const dx = e.clientX - dragInfo.startX;
      const dy = e.clientY - dragInfo.startY;
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) dragInfo.moved = true;

      if (dragInfo.moved) {
        dragInfo.cardEl.classList.add('is-dragging');
        const nextX = Math.max(16, Math.round((dragInfo.origX + dx / zoom) / 4) * 4);
        const nextY = Math.max(40, Math.round((dragInfo.origY + dy / zoom) / 4) * 4);
        dragInfo.nextX = nextX;
        dragInfo.nextY = nextY;
        dragInfo.cardEl.style.left = `${nextX}px`;
        dragInfo.cardEl.style.top = `${nextY}px`;

        const currentLayout = Store.getViewContext().getModuleData('layout');
        const previewLayout = {
          ...currentLayout,
          stations: currentLayout.stations.map((st) =>
            st.id === dragInfo.stationId ? { ...st, x: nextX, y: nextY } : st
          )
        };
        renderEdges(previewLayout, IEMath.computeLayoutAnalytics(previewLayout));
      }
    });

    const endDrag = () => {
      if (!dragInfo) return;
      const info = dragInfo;
      dragInfo = null;
      info.cardEl?.classList.remove('is-dragging');

      if (info.moved && typeof info.nextX === 'number') {
        Store.updateWorkspace('layout', (draft) => {
          const target = draft.stations.find((st) => st.id === info.stationId);
          if (target) {
            target.x = info.nextX;
            target.y = info.nextY;
          }
          draft.selectedStationId = info.stationId;
        });
      } else {
        Store.updateLayoutSelectedStation(info.stationId);
        if (window.innerWidth < 1024) openMobileInspector();
      }
    };

    viewport?.addEventListener('pointerup', endDrag);
    viewport?.addEventListener('pointercancel', endDrag);

    viewport?.addEventListener(
      'wheel',
      (e) => {
        if (!e.ctrlKey && !e.metaKey) return;
        e.preventDefault();
        const delta = e.deltaY < 0 ? 0.08 : -0.08;
        zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, +(zoom + delta).toFixed(2)));
        applyWorldTransform();
      },
      { passive: false }
    );

    inspectorBody?.addEventListener('input', (e) => {
      const target = e.target;
      const ctx = Store.getViewContext();
      if (ctx.isReadOnly) return;

      if (target.id === 'layout-line-name') {
        Store.updateWorkspace('layout', (d) => { d.lineName = target.value; });
        return;
      }
      if (target.id === 'layout-pitch-sec') {
        const val = safeNumber(target.value, 0, 1);
        if (val >= 1) Store.updateWorkspace('layout', (d) => { d.targetPitchSec = val; });
        return;
      }
      if (target.id === 'layout-shift-hrs') {
        const val = safeNumber(target.value, 0, 1);
        if (val >= 1) Store.updateWorkspace('layout', (d) => { d.shiftHours = val; });
        return;
      }

      const selectedId = ctx.getModuleData('layout').selectedStationId;
      if (!selectedId) return;

      if (target.id === 'insp-name') {
        Store.updateWorkspace('layout', (d) => {
          const st = d.stations.find((s) => s.id === selectedId);
          if (st) st.name = target.value || 'Unnamed Station';
        });
      } else if (target.id === 'insp-ct') {
        const val = safeNumber(target.value, 0, 0.1);
        if (val >= 0.1) {
          Store.updateWorkspace('layout', (d) => {
            const st = d.stations.find((s) => s.id === selectedId);
            if (st) st.observedCt = val;
          });
        }
      } else if (target.id === 'insp-mp') {
        const val = Math.round(safeNumber(target.value, 0, 1));
        if (val >= 1) {
          Store.updateWorkspace('layout', (d) => {
            const st = d.stations.find((s) => s.id === selectedId);
            if (st) st.manpower = val;
          });
        }
      } else if (target.id === 'insp-rating') {
        const val = safeNumber(target.value, 0, 10);
        if (val >= 10) {
          Store.updateWorkspace('layout', (d) => {
            const st = d.stations.find((s) => s.id === selectedId);
            if (st) st.rating = val;
          });
        }
      } else if (target.id === 'insp-allowance') {
        const val = safeNumber(target.value, -1, 0);
        if (val >= 0) {
          Store.updateWorkspace('layout', (d) => {
            const st = d.stations.find((s) => s.id === selectedId);
            if (st) st.allowance = val;
          });
        }
      }
    });

    inspectorBody?.addEventListener('change', (e) => {
      const target = e.target;
      const ctx = Store.getViewContext();
      if (ctx.isReadOnly) return;
      const selectedId = ctx.getModuleData('layout').selectedStationId;
      if (!selectedId) return;

      if (target.id === 'insp-phase') {
        Store.updateWorkspace('layout', (d) => {
          const st = d.stations.find((s) => s.id === selectedId);
          if (st) st.phase = target.value;
        });
      } else if (target.id === 'insp-offline') {
        Store.updateWorkspace('layout', (d) => {
          const st = d.stations.find((s) => s.id === selectedId);
          if (st) st.offLine = target.checked;
        });
      }
    });

    inspectorBody?.addEventListener('click', (e) => {
      if (e.target.closest('#btn-add-phase')) {
        addNewPhase();
        return;
      }
      const removeEdgeBtn = e.target.closest('[data-remove-edge]');
      if (removeEdgeBtn) {
        const edgeId = removeEdgeBtn.dataset.removeEdge;
        Store.updateWorkspace('layout', (d) => {
          d.connections = d.connections.filter((edge) => edge.id !== edgeId);
        });
      }
    });
  }

  function render(ctx) {
    const layout = ctx.getModuleData('layout');
    const a = ctx.analytics.layout;
    const ro = ctx.isReadOnly;

    renderStations(layout, a, ro);
    renderEdges(layout, a);
    renderListView(layout, a, ro);
    renderInspector(layout, a, ro);
    updateToolbarState(ro);
    applyWorldTransform();
  }

  function init() {
    bindEvents();
  }

  global.CyclePulse = global.CyclePulse || {};
  global.CyclePulse.Canvas = {
    init,
    render,
    resetView,
    fitAllStations,
    openMobileInspector,
    closeMobileInspector,
    CARD_WIDTH,
    DEFAULT_CARD_HEIGHT
  };
})(window);
