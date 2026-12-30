/**
 * CyclePulse Industrial Engineering (IE) Calculation Engine
 * Pure functions covering all 5 modules (handles both empty user drafts & full datasets cleanly).
 */
(function (global) {
  'use strict';

  const { STATUS_META, DEFAULT_PHASES, PHASE_PALETTE } = global.CyclePulse.Constants;

  function safeNumber(value, fallback, min = 0) {
    const parsed = Number(value);
    if (!Number.isFinite(parsed) || parsed < min) return fallback;
    return parsed;
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatStopwatch(totalSeconds) {
    const safe = Math.max(0, Number(totalSeconds) || 0);
    const mins = Math.floor(safe / 60);
    const secs = Math.floor(safe % 60);
    const centis = Math.floor((safe * 100) % 100);
    return (
      String(mins).padStart(2, '0') +
      ':' +
      String(secs).padStart(2, '0') +
      '.' +
      String(centis).padStart(2, '0')
    );
  }

  /**
   * Computes duration in minutes between HH:MM start and end times.
   */
  function computeDurationMinutesFromTimes(startTime, endTime) {
    if (!startTime || !endTime) return 0;
    const [sh, sm] = String(startTime).split(':').map(Number);
    const [eh, em] = String(endTime).split(':').map(Number);
    if (![sh, sm, eh, em].every(Number.isFinite)) return 0;
    let diff = eh * 60 + em - (sh * 60 + sm);
    if (diff < 0) diff += 24 * 60;
    return diff;
  }

  /**
   * MODULE 1: SMV & Operation Bulletin Analytics
   */
  function computeBulletinAnalytics(bulletin) {
    const ratingPct = safeNumber(bulletin.ratingPct, 80, 1);
    const allowancePct = safeNumber(bulletin.allowancePct, 12, 0);
    const piecesPerPair = safeNumber(bulletin.piecesPerPair, 2, 1);
    const ops = Array.isArray(bulletin.operations) ? bulletin.operations : [];

    const totalCtOnePiece = ops.reduce((sum, op) => sum + safeNumber(op.avgCt, 0, 0), 0);
    const totalManpower = ops.reduce((sum, op) => sum + Math.max(0, Math.round(safeNumber(op.manpower, 0, 0))), 0);

    const basicTimeTotal = totalCtOnePiece * (ratingPct / 100);
    const stdTimeOnePiece = basicTimeTotal * (1 + allowancePct / 100);
    const totalPairSmv = (stdTimeOnePiece * piecesPerPair) / 60;

    const target100PairsHr = totalPairSmv > 0 ? (totalManpower * 60) / totalPairSmv : 0;
    const target80PairsHr = target100PairsHr * 0.8;
    const targetPitchSec = target100PairsHr > 0 ? 3600 / target100PairsHr : 0;

    const machineBuckets = {
      'Single Needle': 0,
      'Double Needle': 0,
      'Zigzag': 0,
      'Hammering': 0,
      'Autocut': 0,
      'Others': 0
    };

    const enrichedOps = ops.map((op) => {
      const avgCt = safeNumber(op.avgCt, 0, 0);
      const manpower = Math.max(0, Math.round(safeNumber(op.manpower, 0, 0)));
      const basicTimeSec = avgCt * (ratingPct / 100);
      const pairSmv = (basicTimeSec * (1 + allowancePct / 100) * piecesPerPair) / 60;
      const effectiveCt = manpower > 0 ? avgCt / manpower : avgCt;

      const mLower = String(op.machineType || '').toLowerCase();
      if (mLower.includes('autocut')) machineBuckets['Autocut'] += 1;
      else if (mLower.includes('double needle')) machineBuckets['Double Needle'] += 1;
      else if (mLower.includes('single')) machineBuckets['Single Needle'] += 1;
      else if (mLower.includes('zigzag')) machineBuckets['Zigzag'] += 1;
      else if (mLower.includes('hammer')) machineBuckets['Hammering'] += 1;
      else if (manpower > 0 && !mLower.includes('manual') && !mLower.includes('qc') && !mLower.includes('rod')) {
        machineBuckets['Others'] += 1;
      }

      let statusKey = 'OPTIMAL';
      if (targetPitchSec > 0 && avgCt > targetPitchSec) {
        statusKey = 'BOTTLENECK';
      } else if (avgCt === 0 || (targetPitchSec > 0 && avgCt < targetPitchSec * 0.5)) {
        statusKey = 'IDLE';
      }

      return {
        ...op,
        avgCt,
        manpower,
        basicTimeSec,
        pairSmv,
        effectiveCt,
        status: STATUS_META[statusKey]
      };
    });

    const bottlenecks = enrichedOps.filter((op) => op.status.key === 'BOTTLENECK');
    const slowestOp = enrichedOps.reduce(
      (max, op) => (!max || op.avgCt > max.avgCt ? op : max),
      null
    );

    const countedMachines = Object.values(machineBuckets).reduce((s, v) => s + v, 0);

    return {
      totalOperations: enrichedOps.length,
      totalManpower,
      totalMachines: bulletin.reportedTotalMachines ?? countedMachines,
      machineSummary: bulletin.machineSummary || machineBuckets,
      ratingPct,
      allowancePct,
      piecesPerPair,
      totalCtOnePiece,
      totalPairSmv,
      target100PairsHr,
      target80PairsHr,
      targetPitchSec,
      operations: enrichedOps,
      bottlenecks,
      slowestOp
    };
  }

  function computeTimeStudyStats(laps, ratingPct, allowancePct, piecesPerPair = 2) {
    const validLaps = Array.isArray(laps) ? laps : [];
    const count = validLaps.length;
    if (count === 0) {
      return { count: 0, avgObservedSec: 0, basicTimeSec: 0, pairSmvMin: 0 };
    }
    const durations = validLaps.map((l) => safeNumber(l.durationSec, 0, 0));
    const avgObservedSec = durations.reduce((a, b) => a + b, 0) / count;
    const basicTimeSec = avgObservedSec * (safeNumber(ratingPct, 80, 1) / 100);
    const pairSmvMin = (basicTimeSec * (1 + safeNumber(allowancePct, 12, 0) / 100) * piecesPerPair) / 60;
    return { count, avgObservedSec, basicTimeSec, pairSmvMin };
  }

  /**
   * MODULE 2: Harmonic Average Line Balancing Analytics
   */
  function computeHarmonicAnalytics(harmonic) {
    const controlLimitPct = safeNumber(harmonic.controlLimitPct, 15, 1);
    const rawProcesses = Array.isArray(harmonic.processes) ? harmonic.processes : [];

    const processesBase = rawProcesses.map((proc) => {
      const obs = (Array.isArray(proc.observations) ? proc.observations : [])
        .map((v) => safeNumber(v, 0, 0.01))
        .filter((v) => v > 0);
      const operators = Math.max(1, Math.round(safeNumber(proc.operators, 1, 1)));
      const n = obs.length;
      const avgCt = n > 0 ? obs.reduce((s, v) => s + v, 0) / n : 0;
      const harmonicSumInv = obs.reduce((s, v) => s + 1 / v, 0);
      const harmonicAvg = n > 0 && harmonicSumInv > 0 ? n / harmonicSumInv : 0;
      const graphTime = harmonicAvg / operators;

      return {
        ...proc,
        observations: obs,
        operators,
        avgCt,
        harmonicAvg,
        graphTime
      };
    });

    const totalHarmonicAvg = processesBase.reduce((s, p) => s + p.harmonicAvg, 0);
    const totalOperators = processesBase.reduce((s, p) => s + p.operators, 0);
    const bpt = totalOperators > 0 ? totalHarmonicAvg / totalOperators : 0;
    const ucl = bpt * (1 + controlLimitPct / 100);
    const lcl = bpt * (1 - controlLimitPct / 100);

    const maxGraphTime = processesBase.length > 0
      ? Math.max(...processesBase.map((p) => p.graphTime))
      : 0;

    const lbr =
      totalOperators > 0 && maxGraphTime > 0
        ? (totalHarmonicAvg / (totalOperators * maxGraphTime)) * 100
        : 0;

    const processes = processesBase.map((p) => {
      const isBottleneck = maxGraphTime > 0 && Math.abs(p.graphTime - maxGraphTime) < 0.0001;
      let statusKey = 'IDLE';
      if (isBottleneck) {
        statusKey = 'BOTTLENECK';
      } else if (bpt > 0 && p.graphTime >= lcl && p.graphTime <= ucl) {
        statusKey = 'OPTIMAL';
      }

      return {
        ...p,
        isBottleneck,
        aboveUcl: bpt > 0 && p.graphTime > ucl,
        belowLcl: bpt > 0 && p.graphTime < lcl,
        status: STATUS_META[statusKey]
      };
    });

    const bottleneckProcess = processes.find((p) => p.isBottleneck) || null;

    return {
      modelName: harmonic.modelName || 'Line Balancing Sheet',
      controlLimitPct,
      totalHarmonicAvg,
      totalOperators,
      bpt,
      ucl,
      lcl,
      maxGraphTime,
      lbr,
      processes,
      bottleneckProcess
    };
  }

  /**
   * MODULE 3: Factory Layout & Assembly Line Balancing Analytics
   */
  function computeLayoutAnalytics(layout) {
    const targetPitchSec = safeNumber(layout.targetPitchSec, 20, 1);
    const shiftHours = safeNumber(layout.shiftHours, 8, 1);
    const support = layout.supportTeam || { qc: 0, feeder: 0, reliever: 0 };
    const supportTotal =
      safeNumber(support.qc, 0, 0) +
      safeNumber(support.feeder, 0, 0) +
      safeNumber(support.reliever, 0, 0);

    const phases = Array.isArray(layout.phases) && layout.phases.length > 0
      ? layout.phases
      : DEFAULT_PHASES;
    const phaseMap = new Map(phases.map((p, i) => [p.id, { ...PHASE_PALETTE[i % PHASE_PALETTE.length], ...p }]));

    const rawStations = Array.isArray(layout.stations) ? layout.stations : [];

    const maxEffectiveCt = rawStations.length > 0
      ? Math.max(
          ...rawStations.map((st) => {
            const ct = safeNumber(st.observedCt, 0, 0) * (safeNumber(st.rating, 100, 1) / 100);
            const mp = Math.max(1, Math.round(safeNumber(st.manpower, 1, 1)));
            return ct / mp;
          })
        )
      : 0;

    const stations = rawStations.map((st) => {
      const observedCt = safeNumber(st.observedCt, 0, 0.1);
      const manpower = Math.max(1, Math.round(safeNumber(st.manpower, 1, 1)));
      const rating = safeNumber(st.rating, 100, 1);
      const allowance = safeNumber(st.allowance, 0, 0);

      const normalizedCt = observedCt * (rating / 100);
      const effectiveCt = normalizedCt / manpower;
      const smv = (normalizedCt * (1 + allowance / 100)) / 60;
      const pitchRatio = normalizedCt / targetPitchSec;
      const effectiveRatio = effectiveCt / targetPitchSec;

      let statusKey = 'IDLE';
      if (!st.offLine && (normalizedCt > targetPitchSec || effectiveCt > targetPitchSec)) {
        statusKey = 'BOTTLENECK';
      } else if (pitchRatio >= 0.8 || effectiveRatio >= 0.8) {
        statusKey = 'OPTIMAL';
      }

      const phaseInfo = phaseMap.get(st.phase) || phases[0] || DEFAULT_PHASES[0];

      return {
        ...st,
        observedCt,
        manpower,
        rating,
        allowance,
        normalizedCt,
        effectiveCt,
        smv,
        pitchPct: pitchRatio * 100,
        effectivePct: effectiveRatio * 100,
        phaseInfo,
        status: STATUS_META[statusKey]
      };
    });

    const directManpower = stations.reduce((s, st) => s + st.manpower, 0);
    const totalManpower = directManpower + supportTotal;
    const totalCycleTime = stations.reduce((s, st) => s + st.normalizedCt, 0);
    const sumEffectiveCt = stations.reduce((s, st) => s + st.effectiveCt, 0);
    const totalSmv = stations.reduce((s, st) => s + st.smv, 0);

    const capacity100Hr = 3600 / targetPitchSec;
    const target80Hr = capacity100Hr * 0.8;
    const target80Shift = target80Hr * shiftHours;

    const lineEfficiency =
      stations.length > 0 && maxEffectiveCt > 0
        ? (sumEffectiveCt / (stations.length * maxEffectiveCt)) * 100
        : 0;

    const manpowerEfficiency =
      directManpower > 0 && maxEffectiveCt > 0
        ? (totalCycleTime / (directManpower * maxEffectiveCt)) * 100
        : 0;

    const phaseBreakdown = phases.map((ph, idx) => {
      const list = stations.filter((s) => s.phase === ph.id);
      const styled = { ...PHASE_PALETTE[idx % PHASE_PALETTE.length], ...ph };
      return {
        ...styled,
        stationCount: list.length,
        manpower: list.reduce((sum, s) => sum + s.manpower, 0),
        totalCt: list.reduce((sum, s) => sum + s.normalizedCt, 0)
      };
    });

    const bottleneckStations = stations.filter((st) => st.status.key === 'BOTTLENECK');
    const slowestEffectiveStation = stations
      .filter((st) => !st.offLine)
      .reduce((max, st) => (!max || st.effectiveCt > max.effectiveCt ? st : max), null);

    return {
      lineName: layout.lineName || 'Factory Line',
      targetPitchSec,
      shiftHours,
      capacity100Hr,
      target80Hr,
      target80Shift,
      directManpower,
      supportTeam: support,
      supportTotal,
      totalManpower,
      totalStations: stations.length,
      totalCycleTime,
      totalSmv,
      maxEffectiveCt,
      lineEfficiency,
      manpowerEfficiency,
      phases,
      phaseBreakdown,
      stations,
      bottleneckStations,
      slowestEffectiveStation
    };
  }

  /**
   * MODULE 4: Downtime & Pair Loss Analytics
   */
  function computeDowntimeAnalytics(downtime, activeBulletinAnalytics, referenceSt100Smv = 14.4555) {
    const targetEfficiencyPct = safeNumber(downtime.targetEfficiencyPct, 80, 1);
    const effRatio = targetEfficiencyPct / 100;

    let pairSmv = safeNumber(downtime.customPairSmv, 14.4555, 0.01);
    if (downtime.smvSource === 'bulletin' && activeBulletinAnalytics?.totalPairSmv > 0) {
      pairSmv = activeBulletinAnalytics.totalPairSmv;
    } else if (downtime.smvSource === 'st100_ref') {
      pairSmv = referenceSt100Smv;
    }

    const rawEvents = Array.isArray(downtime.events) ? downtime.events : [];
    const events = rawEvents.map((ev) => {
      const durationMinutes = safeNumber(ev.durationMinutes, 0, 0);
      const idleOperators = Math.max(0, Math.round(safeNumber(ev.idleOperators, 0, 0)));
      const machinesStopped = Math.max(0, Math.round(safeNumber(ev.machinesStopped, 0, 0)));
      const manMinutesLost = durationMinutes * idleOperators;
      const pairLoss100 = pairSmv > 0 ? manMinutesLost / pairSmv : 0;
      const pairLossTarget = pairLoss100 * effRatio;

      return {
        ...ev,
        date: ev.date || downtime.date || '',
        durationMinutes,
        idleOperators,
        machinesStopped,
        manMinutesLost,
        pairLoss100,
        pairLossTarget
      };
    });

    const totalManMinutesLost = events.reduce((sum, ev) => sum + ev.manMinutesLost, 0);
    const totalPairLoss100 = events.reduce(
      (sum, ev) => sum + Math.round(ev.pairLoss100 * 100) / 100,
      0
    );
    const totalPairLossTarget = events.reduce(
      (sum, ev) => sum + Math.round(ev.pairLossTarget * 100) / 100,
      0
    );

    return {
      modelName: downtime.modelName || 'Shift Downtime Log',
      date: downtime.date || '',
      pairSmv,
      smvSource: downtime.smvSource || 'bulletin',
      targetEfficiencyPct,
      events,
      totalManMinutesLost,
      totalPairLoss100,
      totalPairLossTarget
    };
  }

  /**
   * MODULE 5: Current State VSM Analytics
   */
  function computeVsmAnalytics(vsm) {
    const valueAddedSec = safeNumber(vsm.valueAddedSec, 0, 0);
    const nonValueAddedSec = safeNumber(vsm.nonValueAddedSec, 0, 0);
    const controlInspectionSec = safeNumber(vsm.controlInspectionSec, 0, 0);
    const transportationSec = safeNumber(vsm.transportationSec, 0, 0);

    const totalLeadTimeSec =
      valueAddedSec + nonValueAddedSec + controlInspectionSec + transportationSec;

    const pct = (val) => (totalLeadTimeSec > 0 ? (val / totalLeadTimeSec) * 100 : 0);

    const categories = [
      {
        key: 'va',
        symbol: '○',
        label: 'Value Added',
        seconds: valueAddedSec,
        percentage: pct(valueAddedSec),
        color: '#10B981',
        bgTint: '#D1FAE5',
        textColor: '#065F46'
      },
      {
        key: 'nva',
        symbol: '⊗',
        label: 'Non-Value Added',
        seconds: nonValueAddedSec,
        percentage: pct(nonValueAddedSec),
        color: '#EF4444',
        bgTint: '#FEE2E2',
        textColor: '#991B1B'
      },
      {
        key: 'control',
        symbol: '□',
        label: 'Control / Inspection',
        seconds: controlInspectionSec,
        percentage: pct(controlInspectionSec),
        color: '#F59E0B',
        bgTint: '#FEF3C7',
        textColor: '#92400E'
      },
      {
        key: 'transport',
        symbol: '⇒',
        label: 'Transportation',
        seconds: transportationSec,
        percentage: pct(transportationSec),
        color: '#2563EB',
        bgTint: '#DBEAFE',
        textColor: '#1E40AF'
      }
    ];

    const orgEfficiencyPct = pct(valueAddedSec);

    return {
      modelName: vsm.modelName || 'VSM Analysis',
      totalLeadTimeSec,
      orgEfficiencyPct,
      approxEfficiencyPct: Math.round(orgEfficiencyPct),
      categories
    };
  }

  function computeSingleModuleAnalytics(moduleKey, moduleData, activeBulletinData) {
    switch (moduleKey) {
      case 'bulletin':
        return computeBulletinAnalytics(moduleData);
      case 'harmonic':
        return computeHarmonicAnalytics(moduleData);
      case 'layout':
        return computeLayoutAnalytics(moduleData);
      case 'downtime': {
        const bulAnalytics = activeBulletinData ? computeBulletinAnalytics(activeBulletinData) : null;
        return computeDowntimeAnalytics(moduleData, bulAnalytics);
      }
      case 'vsm':
        return computeVsmAnalytics(moduleData);
      default:
        return {};
    }
  }

  global.CyclePulse = global.CyclePulse || {};
  global.CyclePulse.IEMath = {
    safeNumber,
    escapeHtml,
    formatStopwatch,
    computeDurationMinutesFromTimes,
    computeBulletinAnalytics,
    computeTimeStudyStats,
    computeHarmonicAnalytics,
    computeLayoutAnalytics,
    computeDowntimeAnalytics,
    computeVsmAnalytics,
    computeSingleModuleAnalytics
  };
})(window);
