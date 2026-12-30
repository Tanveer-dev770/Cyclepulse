/**
 * CyclePulse State Store (Supabase PostgreSQL Sync + LocalStorage Offline Cache)
 *
 * Maps frontend module keys <-> Supabase schema `module_type`:
 *  - bulletin  <-> 'smv'
 *  - harmonic  <-> 'line_balancing'
 *  - layout    <-> 'layout'
 *  - downtime  <-> 'downtime'
 *  - vsm       <-> 'vsm'
 */
(function (global) {
  'use strict';

  const {
    HISTORY_STORAGE_KEY,
    MODULE_META,
    DEFAULT_PHASES,
    PHASE_PALETTE,
    createBlankModuleData,
    createBlankUserState,
    createReferenceHistoryRecords
  } = global.CyclePulse.Constants;
  const { safeNumber, computeSingleModuleAnalytics } = global.CyclePulse.IEMath;
  const Auth = global.CyclePulse.Auth;

  const TO_DB_MODULE = {
    bulletin: 'smv',
    harmonic: 'line_balancing',
    layout: 'layout',
    downtime: 'downtime',
    vsm: 'vsm'
  };

  const FROM_DB_MODULE = {
    smv: 'bulletin',
    line_balancing: 'harmonic',
    layout: 'layout',
    downtime: 'downtime',
    vsm: 'vsm'
  };

  let activeUserId = null;
  let userState = createBlankUserState();
  let globalHistoryRecords = loadGlobalHistoryRecords();
  let syncStatus = 'local'; // 'local' | 'syncing' | 'synced' | 'offline'
  let syncTimer = null;
  const listeners = new Set();

  function getSupa() {
    return global.CyclePulse?.Supabase || { client: null, isConfigured: false };
  }

  function cloneDeep(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function normalizeModuleData(moduleKey, raw) {
    const blank = createBlankModuleData(moduleKey);
    if (!raw || typeof raw !== 'object') return blank;

    if (moduleKey === 'bulletin') {
      const ops = Array.isArray(raw.operations)
        ? raw.operations.map((op, i) => ({
            id: String(op.id || `op-${i + 1}`),
            no: String(op.no || i + 1),
            name: String(op.name || `Operation ${i + 1}`).slice(0, 100),
            machineType: String(op.machineType || 'Manual').slice(0, 60),
            manpower: Math.max(0, Math.round(safeNumber(op.manpower, 1, 0))),
            avgCt: safeNumber(op.avgCt, 0, 0)
          }))
        : [];
      const opIds = new Set(ops.map((o) => o.id));
      const rawTs = raw.timeStudy && typeof raw.timeStudy === 'object' ? raw.timeStudy : {};
      return {
        modelName: String(raw.modelName || blank.modelName).slice(0, 80),
        sectionName: String(raw.sectionName || blank.sectionName).slice(0, 80),
        date: String(raw.date || blank.date).slice(0, 20),
        allowancePct: safeNumber(raw.allowancePct, blank.allowancePct, 0),
        ratingPct: safeNumber(raw.ratingPct, blank.ratingPct, 1),
        piecesPerPair: Math.max(1, Math.round(safeNumber(raw.piecesPerPair, blank.piecesPerPair, 1))),
        reportedTotalMachines: raw.reportedTotalMachines,
        machineSummary: raw.machineSummary,
        operations: ops,
        timeStudy: {
          targetOpId: rawTs.targetOpId && opIds.has(String(rawTs.targetOpId)) ? String(rawTs.targetOpId) : ops[0]?.id || 'custom',
          customOperationName: String(rawTs.customOperationName || '').slice(0, 60),
          laps: Array.isArray(rawTs.laps) ? rawTs.laps : []
        }
      };
    }

    if (moduleKey === 'harmonic') {
      const processes = Array.isArray(raw.processes)
        ? raw.processes.map((p, i) => ({
            id: String(p.id || `hm-${i + 1}`),
            no: String(p.no || i + 1),
            name: String(p.name || `Process ${i + 1}`).slice(0, 80),
            observations: Array.isArray(p.observations)
              ? p.observations.map((v) => safeNumber(v, 0, 0.01)).filter((v) => v > 0)
              : [10],
            operators: Math.max(1, Math.round(safeNumber(p.operators, 1, 1)))
          }))
        : [];
      const procIds = new Set(processes.map((p) => p.id));
      const rawTs = raw.timeStudy && typeof raw.timeStudy === 'object' ? raw.timeStudy : {};
      return {
        modelName: String(raw.modelName || blank.modelName).slice(0, 80),
        controlLimitPct: safeNumber(raw.controlLimitPct, blank.controlLimitPct, 1),
        processes,
        timeStudy: {
          targetProcessId: rawTs.targetProcessId && procIds.has(String(rawTs.targetProcessId)) ? String(rawTs.targetProcessId) : processes[0]?.id || 'new',
          laps: Array.isArray(rawTs.laps) ? rawTs.laps : []
        }
      };
    }

    if (moduleKey === 'layout') {
      const phases = Array.isArray(raw.phases) && raw.phases.length > 0
        ? raw.phases.map((p, idx) => ({
            id: String(p.id || String(idx + 1).padStart(2, '0')),
            name: String(p.name || `Phase ${idx + 1}`).slice(0, 80),
            shortName: String(p.shortName || p.name || `Phase ${idx + 1}`).slice(0, 40),
            ...PHASE_PALETTE[idx % PHASE_PALETTE.length],
            ...(p.color ? { color: p.color, bgTint: p.bgTint, borderTint: p.borderTint, textColor: p.textColor } : {})
          }))
        : cloneDeep(DEFAULT_PHASES);

      const stations = Array.isArray(raw.stations)
        ? raw.stations
            .filter((s) => s && s.id)
            .map((s, idx) => ({
              id: String(s.id),
              no: s.no ?? idx + 1,
              phase: String(s.phase || phases[0].id),
              name: String(s.name || `Station ${idx + 1}`).slice(0, 80),
              observedCt: safeNumber(s.observedCt, 10, 0.1),
              manpower: Math.max(1, Math.round(safeNumber(s.manpower, 1, 1))),
              rating: safeNumber(s.rating, 100, 10),
              allowance: safeNumber(s.allowance, 0, 0),
              offLine: Boolean(s.offLine),
              x: Number.isFinite(Number(s.x)) ? Number(s.x) : 40 + (idx % 6) * 276,
              y: Number.isFinite(Number(s.y)) ? Number(s.y) : 48 + Math.floor(idx / 6) * 192
            }))
        : [];
      const stIds = new Set(stations.map((s) => s.id));
      const seen = new Set();
      const connections = [];
      for (const edge of Array.isArray(raw.connections) ? raw.connections : []) {
        if (!edge || !edge.fromStationId || !edge.toStationId) continue;
        const fromId = String(edge.fromStationId);
        const toId = String(edge.toStationId);
        if (fromId === toId || !stIds.has(fromId) || !stIds.has(toId)) continue;
        const key = `${fromId}->${toId}`;
        if (seen.has(key)) continue;
        seen.add(key);
        connections.push({ id: String(edge.id || `edge-${connections.length + 1}`), fromStationId: fromId, toStationId: toId });
      }
      return {
        lineName: String(raw.lineName || blank.lineName).slice(0, 80),
        targetPitchSec: safeNumber(raw.targetPitchSec, blank.targetPitchSec, 1),
        shiftHours: safeNumber(raw.shiftHours, blank.shiftHours, 1),
        supportTeam: {
          qc: Math.max(0, Math.round(safeNumber(raw.supportTeam?.qc, 0, 0))),
          feeder: Math.max(0, Math.round(safeNumber(raw.supportTeam?.feeder, 0, 0))),
          reliever: Math.max(0, Math.round(safeNumber(raw.supportTeam?.reliever, 0, 0)))
        },
        phases,
        stations,
        connections,
        selectedStationId: raw.selectedStationId && stIds.has(String(raw.selectedStationId)) ? String(raw.selectedStationId) : stations[0]?.id || null
      };
    }

    if (moduleKey === 'downtime') {
      const events = Array.isArray(raw.events)
        ? raw.events.map((ev, idx) => ({
            id: String(ev.id || `dt-${idx + 1}`),
            date: String(ev.date || raw.date || blank.date).slice(0, 20),
            timeRange: String(ev.timeRange || '09:00–09:15').slice(0, 40),
            durationMinutes: safeNumber(ev.durationMinutes, 0, 0),
            machinesStopped: Math.max(0, Math.round(safeNumber(ev.machinesStopped, 0, 0))),
            machineDetail: String(ev.machineDetail || 'None').slice(0, 60),
            idleOperators: Math.max(0, Math.round(safeNumber(ev.idleOperators, 0, 0))),
            reason: String(ev.reason || 'Other').slice(0, 140),
            responsibleDept: String(ev.responsibleDept || 'Maintenance').slice(0, 60)
          }))
        : [];
      return {
        modelName: String(raw.modelName || blank.modelName).slice(0, 80),
        date: String(raw.date || blank.date).slice(0, 20),
        targetEfficiencyPct: safeNumber(raw.targetEfficiencyPct, blank.targetEfficiencyPct, 1),
        smvSource: ['bulletin', 'st100_ref', 'custom'].includes(raw.smvSource) ? raw.smvSource : 'bulletin',
        customPairSmv: safeNumber(raw.customPairSmv, blank.customPairSmv, 0.01),
        events
      };
    }

    if (moduleKey === 'vsm') {
      return {
        modelName: String(raw.modelName || blank.modelName).slice(0, 80),
        valueAddedSec: safeNumber(raw.valueAddedSec, 0, 0),
        nonValueAddedSec: safeNumber(raw.nonValueAddedSec, 0, 0),
        controlInspectionSec: safeNumber(raw.controlInspectionSec, 0, 0),
        transportationSec: safeNumber(raw.transportationSec, 0, 0)
      };
    }

    return blank;
  }

  function normalizeUserState(raw) {
    const blank = createBlankUserState();
    if (!raw || typeof raw !== 'object') {
      return {
        ...blank,
        activeRecordIds: {},
        savedArchive: [],
        updatedAt: new Date().toISOString(),
        moduleUpdatedAt: {}
      };
    }

    const validModules = ['home', 'bulletin', 'harmonic', 'layout', 'downtime', 'vsm', 'history'];
    const activeModule = validModules.includes(raw.activeModule) ? raw.activeModule : 'home';
    const savedArchive = Array.isArray(raw.savedArchive)
      ? raw.savedArchive
          .filter((rec) => rec && rec.id && MODULE_META[rec.module])
          .map((rec) => ({
            id: String(rec.id),
            cloudId: rec.cloudId || null,
            module: rec.module,
            title: String(rec.title || 'Saved Session').slice(0, 90),
            subtitle: String(rec.subtitle || '').slice(0, 140),
            date: String(rec.date || new Date().toISOString().slice(0, 10)),
            isReference: false,
            visible: true,
            archivedAt: String(rec.archivedAt || new Date().toISOString()),
            data: normalizeModuleData(rec.module, rec.data)
          }))
      : [];

    return {
      version: 5,
      activeModule,
      viewingHistoryId: raw.viewingHistoryId ? String(raw.viewingHistoryId) : null,
      updatedAt: String(raw.updatedAt || new Date().toISOString()),
      moduleUpdatedAt: raw.moduleUpdatedAt && typeof raw.moduleUpdatedAt === 'object' ? raw.moduleUpdatedAt : {},
      activeRecordIds: raw.activeRecordIds && typeof raw.activeRecordIds === 'object' ? raw.activeRecordIds : {},
      workspaces: {
        bulletin: normalizeModuleData('bulletin', raw.workspaces?.bulletin),
        harmonic: normalizeModuleData('harmonic', raw.workspaces?.harmonic),
        layout: normalizeModuleData('layout', raw.workspaces?.layout),
        downtime: normalizeModuleData('downtime', raw.workspaces?.downtime),
        vsm: normalizeModuleData('vsm', raw.workspaces?.vsm)
      },
      savedArchive
    };
  }

  function loadGlobalHistoryRecords() {
    const defaultRefs = createReferenceHistoryRecords().map((r) => ({ ...r, visible: true }));
    let stored = null;

    try {
      const raw = global.localStorage.getItem(HISTORY_STORAGE_KEY);
      if (raw) stored = JSON.parse(raw);
    } catch (_err) {
      stored = null;
    }

    if (!Array.isArray(stored) || stored.length === 0) {
      try {
        global.localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(defaultRefs));
      } catch (_err) {}
      return defaultRefs;
    }

    const normalized = stored
      .filter((rec) => rec && rec.id && MODULE_META[rec.module])
      .map((rec) => ({
        id: String(rec.id),
        module: rec.module,
        title: String(rec.title || 'Template').slice(0, 90),
        subtitle: String(rec.subtitle || '').slice(0, 140),
        date: String(rec.date || new Date().toISOString().slice(0, 10)),
        isReference: Boolean(rec.isReference !== false),
        visible: rec.visible !== false,
        archivedAt: String(rec.archivedAt || new Date().toISOString()),
        data: normalizeModuleData(rec.module, rec.data)
      }));

    return normalized.length > 0 ? normalized : defaultRefs;
  }

  function persistGlobalHistory(records) {
    globalHistoryRecords = records;
    try {
      global.localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(records));
    } catch (_err) {}
  }

  function initForUser(userId) {
    activeUserId = userId;
    if (!userId) {
      userState = normalizeUserState(null);
      return;
    }
    try {
      const raw = global.localStorage.getItem(Auth.getUserDataKey(userId));
      userState = raw ? normalizeUserState(JSON.parse(raw)) : normalizeUserState(null);
      if (!raw) persistUser();
    } catch (_err) {
      userState = normalizeUserState(null);
    }
  }

  function persistUser() {
    if (!activeUserId) return;
    try {
      global.localStorage.setItem(Auth.getUserDataKey(activeUserId), JSON.stringify(userState));
    } catch (_err) {}
  }

  function getCombinedHistoryForUser() {
    const visibleGlobals = globalHistoryRecords.filter((r) => r.visible !== false);
    const userSaved = Array.isArray(userState.savedArchive) ? userState.savedArchive : [];
    return [...visibleGlobals, ...userSaved];
  }

  function notify(skipCloudDebounce = false) {
    persistUser();
    listeners.forEach((cb) => cb(getViewContext()));
    if (!skipCloudDebounce) {
      scheduleCloudSync(userState.activeModule);
    }
  }

  function subscribe(cb) {
    listeners.add(cb);
    return () => listeners.delete(cb);
  }

  function getViewContext() {
    const combinedHistory = getCombinedHistoryForUser();
    const viewingRecord = userState.viewingHistoryId
      ? combinedHistory.find((r) => r.id === userState.viewingHistoryId) || null
      : null;

    const effectiveModule = viewingRecord ? viewingRecord.module : userState.activeModule;
    const isReadOnly = Boolean(viewingRecord && userState.activeModule !== 'history');

    const getModuleData = (modKey) => {
      if (isReadOnly && viewingRecord && viewingRecord.module === modKey) {
        return viewingRecord.data;
      }
      return userState.workspaces[modKey];
    };

    const bulletinData = getModuleData('bulletin');
    const analytics = {
      bulletin: computeSingleModuleAnalytics('bulletin', bulletinData),
      harmonic: computeSingleModuleAnalytics('harmonic', getModuleData('harmonic')),
      layout: computeSingleModuleAnalytics('layout', getModuleData('layout')),
      downtime: computeSingleModuleAnalytics('downtime', getModuleData('downtime'), bulletinData),
      vsm: computeSingleModuleAnalytics('vsm', getModuleData('vsm'))
    };

    return {
      activeUserId,
      syncStatus,
      userState,
      historyRecords: combinedHistory,
      viewingRecord,
      effectiveModule,
      isReadOnly,
      getModuleData,
      analytics
    };
  }

  // ==================== SUPABASE CLOUD SYNC ====================

  function scheduleCloudSync(moduleKey) {
    const supa = getSupa();
    if (!supa.isConfigured || !supa.client || !activeUserId || !TO_DB_MODULE[moduleKey]) return;
    if (userState.viewingHistoryId) return;

    if (syncTimer) clearTimeout(syncTimer);
    syncTimer = setTimeout(() => {
      saveActiveRecordToCloud(moduleKey, { silent: true });
    }, 1200);
  }

  async function syncFromCloud(userId) {
    const supa = getSupa();
    if (!supa.isConfigured || !supa.client || !userId) {
      syncStatus = 'local';
      notify(true);
      return;
    }

    syncStatus = 'syncing';
    notify(true);

    try {
      const [recRes, tmplRes] = await Promise.all([
        supa.client
          .from('cyclepulse_records')
          .select('*')
          .eq('user_id', userId)
          .order('updated_at', { ascending: false }),
        supa.client
          .from('history_templates')
          .select('*')
          .eq('is_visible', true)
          .order('created_at', { ascending: true })
      ]);

      if (!recRes.error && Array.isArray(recRes.data)) {
        const archivedList = [];
        const activeSeen = new Set();

        for (const row of recRes.data) {
          const modKey = FROM_DB_MODULE[row.module_type];
          if (!modKey) continue;
          const normalized = normalizeModuleData(modKey, row.data_json);

          if (row.is_archived) {
            archivedList.push({
              id: String(row.id),
              cloudId: String(row.id),
              module: modKey,
              title: row.title || MODULE_META[modKey].label,
              subtitle: buildArchiveSubtitle(modKey, normalized),
              date: normalized.date || String(row.created_at || '').slice(0, 10),
              isReference: false,
              visible: true,
              archivedAt: row.created_at || new Date().toISOString(),
              data: normalized
            });
          } else if (!activeSeen.has(modKey)) {
            activeSeen.add(modKey);
            userState.workspaces[modKey] = normalized;
            userState.activeRecordIds[modKey] = String(row.id);
            userState.moduleUpdatedAt[modKey] = row.updated_at || row.created_at;
          }
        }

        userState.savedArchive = archivedList;
      }

      if (!tmplRes.error && Array.isArray(tmplRes.data) && tmplRes.data.length > 0) {
        const cloudTemplates = tmplRes.data
          .map((row) => {
            const modKey = FROM_DB_MODULE[row.module_type];
            if (!modKey) return null;
            const normalized = normalizeModuleData(modKey, row.data_json);
            return {
              id: String(row.id),
              module: modKey,
              title: row.title || MODULE_META[modKey].label,
              subtitle: buildArchiveSubtitle(modKey, normalized),
              date: normalized.date || String(row.created_at || '').slice(0, 10),
              isReference: true,
              visible: row.is_visible !== false,
              archivedAt: row.created_at || new Date().toISOString(),
              data: normalized
            };
          })
          .filter(Boolean);
        persistGlobalHistory(cloudTemplates);
      }

      syncStatus = 'synced';
    } catch (_err) {
      syncStatus = 'offline';
    }

    notify(true);
  }

  async function saveActiveRecordToCloud(moduleKey, { silent = false } = {}) {
    const supa = getSupa();
    if (!supa.isConfigured || !supa.client || !activeUserId || !TO_DB_MODULE[moduleKey]) {
      persistUser();
      return { ok: true, mode: 'local' };
    }

    const data = cloneDeep(userState.workspaces[moduleKey]);
    const title =
      moduleKey === 'layout' ? data.lineName : data.modelName || MODULE_META[moduleKey].label;
    const dbMod = TO_DB_MODULE[moduleKey];
    const existingId = userState.activeRecordIds?.[moduleKey];

    syncStatus = 'syncing';
    if (!silent) notify(true);

    try {
      if (existingId) {
        const { error } = await supa.client
          .from('cyclepulse_records')
          .update({
            title,
            data_json: data,
            updated_at: new Date().toISOString()
          })
          .eq('id', existingId)
          .eq('user_id', activeUserId);

        if (!error) {
          syncStatus = 'synced';
          notify(true);
          return { ok: true, id: existingId };
        }
      }

      const { data: inserted, error: insErr } = await supa.client
        .from('cyclepulse_records')
        .insert({
          user_id: activeUserId,
          module_type: dbMod,
          title,
          data_json: data,
          is_archived: false
        })
        .select('id')
        .single();

      if (insErr) throw insErr;
      userState.activeRecordIds[moduleKey] = inserted.id;
      syncStatus = 'synced';
      notify(true);
      return { ok: true, id: inserted.id };
    } catch (err) {
      syncStatus = 'offline';
      notify(true);
      return { ok: false, error: err?.message || 'Offline cached locally.' };
    }
  }

  // ==================== USER ACTIONS ====================

  function setActiveModule(moduleKey) {
    if (!MODULE_META[moduleKey] && moduleKey !== 'history' && moduleKey !== 'home') return;
    userState.activeModule = moduleKey;
    if (moduleKey === 'history' || moduleKey === 'home') {
      userState.viewingHistoryId = null;
    } else if (userState.viewingHistoryId) {
      const rec = getCombinedHistoryForUser().find((r) => r.id === userState.viewingHistoryId);
      if (!rec || rec.module !== moduleKey) {
        userState.viewingHistoryId = null;
      }
    }
    notify(true);
  }

  function updateWorkspace(moduleKey, mutatorFn) {
    const viewing = userState.viewingHistoryId
      ? getCombinedHistoryForUser().find((r) => r.id === userState.viewingHistoryId)
      : null;
    if (viewing && viewing.module === moduleKey) return;

    mutatorFn(userState.workspaces[moduleKey]);
    const now = new Date().toISOString();
    userState.updatedAt = now;
    userState.moduleUpdatedAt[moduleKey] = now;
    notify(false);
  }

  function updateLayoutSelectedStation(stationId) {
    const viewing = userState.viewingHistoryId
      ? getCombinedHistoryForUser().find((r) => r.id === userState.viewingHistoryId)
      : null;
    if (viewing && viewing.module === 'layout') {
      viewing.data.selectedStationId = stationId;
      notify(true);
      return;
    }
    userState.workspaces.layout.selectedStationId = stationId;
    notify(true);
  }

  function viewHistoryRecord(historyId) {
    const rec = getCombinedHistoryForUser().find((r) => r.id === historyId);
    if (!rec) return;
    userState.viewingHistoryId = rec.id;
    userState.activeModule = rec.module;
    notify(true);
  }

  function exitHistoryView() {
    userState.viewingHistoryId = null;
    notify(true);
  }

  function duplicateHistoryToActive(historyId) {
    const rec = getCombinedHistoryForUser().find((r) => r.id === historyId);
    if (!rec) return null;
    const cloned = normalizeModuleData(rec.module, cloneDeep(rec.data));
    if (rec.module === 'layout') {
      cloned.lineName = `${cloned.lineName} (Working Copy)`;
    } else if (cloned.modelName) {
      cloned.modelName = `${cloned.modelName} (Working Copy)`;
    }
    userState.workspaces[rec.module] = cloned;
    userState.viewingHistoryId = null;
    userState.activeModule = rec.module;
    const now = new Date().toISOString();
    userState.updatedAt = now;
    userState.moduleUpdatedAt[rec.module] = now;
    notify(false);
    return rec;
  }

  function createNewRecord(moduleKey, title) {
    if (!MODULE_META[moduleKey] || moduleKey === 'home') return;
    userState.workspaces[moduleKey] = createBlankModuleData(moduleKey, title?.trim() || '');
    delete userState.activeRecordIds[moduleKey];
    userState.viewingHistoryId = null;
    userState.activeModule = moduleKey;
    const now = new Date().toISOString();
    userState.updatedAt = now;
    userState.moduleUpdatedAt[moduleKey] = now;
    notify(false);
  }

  function buildArchiveSubtitle(moduleKey, data) {
    const a = computeSingleModuleAnalytics(moduleKey, data, userState.workspaces.bulletin);
    if (moduleKey === 'bulletin') {
      return `${data.sectionName} · ${a.totalOperations} Ops · ${a.totalManpower} MP · Pair SMV ${a.totalPairSmv.toFixed(4)} min`;
    }
    if (moduleKey === 'harmonic') {
      return `Harmonic Balancing · ${a.processes.length} Processes · ${a.totalOperators} Ops · BPT ${a.bpt.toFixed(2)}s`;
    }
    if (moduleKey === 'layout') {
      return `${a.phases.length}-Phase Layout · ${a.totalStations} Stations · ${a.totalManpower} MP`;
    }
    if (moduleKey === 'downtime') {
      return `Downtime Log · ${a.events.length} Events · ${a.totalManMinutesLost} Man-Min · ${a.totalPairLossTarget.toFixed(2)} Pair Loss`;
    }
    return `VSM · ${a.totalLeadTimeSec.toFixed(1)}s Lead Time · ${a.orgEfficiencyPct.toFixed(2)}% Efficiency`;
  }

  async function saveCurrentToHistoryAsync(customTitle) {
    const mod = userState.activeModule;
    if (!MODULE_META[mod] || mod === 'home') return null;
    const data = cloneDeep(userState.workspaces[mod]);
    const defaultTitle = mod === 'layout' ? data.lineName : data.modelName || MODULE_META[mod].label;
    const title = (customTitle && customTitle.trim()) || defaultTitle;
    const date = data.date || new Date().toISOString().slice(0, 10);
    const now = new Date().toISOString();

    let id = generateId('hist');
    const supa = getSupa();
    if (supa.isConfigured && supa.client && activeUserId && TO_DB_MODULE[mod]) {
      try {
        const { data: inserted, error } = await supa.client
          .from('cyclepulse_records')
          .insert({
            user_id: activeUserId,
            module_type: TO_DB_MODULE[mod],
            title,
            data_json: data,
            is_archived: true
          })
          .select('id, created_at')
          .single();
        if (!error && inserted?.id) {
          id = String(inserted.id);
        }
      } catch (_err) {}
    }

    const record = {
      id,
      module: mod,
      title,
      subtitle: buildArchiveSubtitle(mod, data),
      date,
      isReference: false,
      visible: true,
      archivedAt: now,
      data
    };

    userState.savedArchive = [record, ...(userState.savedArchive || [])];
    userState.updatedAt = now;
    notify(true);
    return record;
  }

  function saveCurrentToHistory(customTitle) {
    return saveCurrentToHistoryAsync(customTitle);
  }

  async function deleteUserHistoryRecordAsync(historyId) {
    const before = (userState.savedArchive || []).length;
    userState.savedArchive = (userState.savedArchive || []).filter((r) => r.id !== historyId);
    if (userState.savedArchive.length === before) return false;
    if (userState.viewingHistoryId === historyId) {
      userState.viewingHistoryId = null;
    }

    const supa = getSupa();
    if (supa.isConfigured && supa.client && activeUserId) {
      try {
        await supa.client
          .from('cyclepulse_records')
          .delete()
          .eq('id', historyId)
          .eq('user_id', activeUserId);
      } catch (_err) {}
    }

    notify(true);
    return true;
  }

  function deleteUserHistoryRecord(historyId) {
    return deleteUserHistoryRecordAsync(historyId);
  }

  function importUserWorkspaces(parsed) {
    if (!parsed || typeof parsed !== 'object') throw new Error('Invalid JSON');
    if (parsed.workspaces) {
      userState = normalizeUserState(parsed);
    } else if (parsed.module && parsed.data && MODULE_META[parsed.module]) {
      userState.workspaces[parsed.module] = normalizeModuleData(parsed.module, parsed.data);
      userState.activeModule = parsed.module;
      userState.viewingHistoryId = null;
    } else {
      throw new Error('Unrecognized CyclePulse JSON structure');
    }
    notify(false);
  }

  async function resetUserWorkspacesAsync() {
    const keepArchive = userState.savedArchive || [];
    const idsToDelete = Object.values(userState.activeRecordIds || {}).filter(Boolean);
    userState = normalizeUserState(null);
    userState.savedArchive = keepArchive;

    const supa = getSupa();
    if (supa.isConfigured && supa.client && activeUserId && idsToDelete.length > 0) {
      try {
        await supa.client
          .from('cyclepulse_records')
          .delete()
          .in('id', idsToDelete)
          .eq('user_id', activeUserId);
      } catch (_err) {}
    }

    notify(true);
  }

  function resetUserWorkspaces() {
    return resetUserWorkspacesAsync();
  }

  function generateId(prefix) {
    return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  }

  const existingSession = Auth?.getActiveSession();
  if (existingSession) {
    initForUser(existingSession.userId);
  }

  global.CyclePulse = global.CyclePulse || {};
  global.CyclePulse.Store = {
    TO_DB_MODULE,
    FROM_DB_MODULE,
    initForUser,
    syncFromCloud,
    saveActiveRecordToCloud,
    loadGlobalHistoryRecords,
    persistGlobalHistory,
    normalizeUserState,
    normalizeModuleData,
    subscribe,
    getViewContext,
    setActiveModule,
    updateWorkspace,
    updateLayoutSelectedStation,
    viewHistoryRecord,
    exitHistoryView,
    duplicateHistoryToActive,
    createNewRecord,
    saveCurrentToHistory,
    saveCurrentToHistoryAsync,
    deleteUserHistoryRecord,
    deleteUserHistoryRecordAsync,
    importUserWorkspaces,
    resetUserWorkspaces,
    resetUserWorkspacesAsync,
    generateId
  };
})(window);
