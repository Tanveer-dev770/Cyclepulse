/**
 * CyclePulse Constants, Blank Workspace Factories, & Immutable Reference History Records
 * Storage keys:
 *  - cyclepulse_user_records: Active user-created workspaces & custom data
 *  - cyclepulse_history_records: Archived read-only reference datasets + user-archived sessions
 */
(function (global) {
  'use strict';

  const USER_STORAGE_KEY = 'cyclepulse_user_records';
  const HISTORY_STORAGE_KEY = 'cyclepulse_history_records';

  const MODULE_META = {
    home: {
      key: 'home',
      label: 'Home Overview',
      shortLabel: 'Home',
      subtitle: 'Quick-start hub for your footwear IE tools',
      badgeColor: '#0F172A'
    },
    bulletin: {
      key: 'bulletin',
      label: 'SMV Sheet',
      shortLabel: 'SMV Sheet',
      subtitle: 'Standard Minute Value: time needed per shoe pair',
      badgeColor: '#0F172A'
    },
    harmonic: {
      key: 'harmonic',
      label: 'Line Balance',
      shortLabel: 'Line Balance',
      subtitle: 'Compares worker cycle times to Basic Pitch Time (BPT)',
      badgeColor: '#047857'
    },
    layout: {
      key: 'layout',
      label: 'Factory Layout',
      shortLabel: 'Layout',
      subtitle: 'Floor layout map showing flow arrows & bottleneck stations',
      badgeColor: '#2563EB'
    },
    downtime: {
      key: 'downtime',
      label: 'Downtime Log',
      shortLabel: 'Downtime',
      subtitle: 'Tracks machine stops and estimates lost shoe pairs',
      badgeColor: '#D97706'
    },
    vsm: {
      key: 'vsm',
      label: 'Flow Efficiency (VSM)',
      shortLabel: 'VSM',
      subtitle: 'Value Stream Mapping: active work vs. waiting and waste',
      badgeColor: '#0F766E'
    }
  };

  const DOWNTIME_RESPONSIBLE_DEPTS = [
    'Maintenance',
    'Store / Cutting',
    'Production',
    'Quality',
    'Planning / IE',
    'Electrical / Utility',
    'Other'
  ];

  const PHASE_PALETTE = [
    { color: '#4F46E5', bgTint: '#EEF2FF', borderTint: '#C7D2FE', textColor: '#3730A3' },
    { color: '#2563EB', bgTint: '#EFF6FF', borderTint: '#BFDBFE', textColor: '#1E40AF' },
    { color: '#0D9488', bgTint: '#F0FDFA', borderTint: '#99F6E4', textColor: '#115E59' },
    { color: '#7C3AED', bgTint: '#F5F3FF', borderTint: '#DDD6FE', textColor: '#5B21B6' },
    { color: '#EA580C', bgTint: '#FFF7ED', borderTint: '#FED7AA', textColor: '#9A3412' }
  ];

  const DEFAULT_PHASES = [
    { id: '01', name: 'Phase 01: Upper Preparation & Lasting', shortName: 'Phase 01 · Upper & Lasting', ...PHASE_PALETTE[0] },
    { id: '02', name: 'Phase 02: Sole Preparation & Bonding', shortName: 'Phase 02 · Sole & Bonding', ...PHASE_PALETTE[1] },
    { id: '03', name: 'Phase 03: Chilling, Finishing & QC', shortName: 'Phase 03 · Finishing & QC', ...PHASE_PALETTE[2] }
  ];

  const STATUS_META = {
    OPTIMAL: {
      key: 'OPTIMAL',
      label: 'OPTIMAL',
      cardClass: 'status-optimal',
      badgeBg: '#D1FAE5',
      badgeText: '#065F46',
      accent: '#10B981'
    },
    IDLE: {
      key: 'IDLE',
      label: 'IDLE',
      cardClass: 'status-idle',
      badgeBg: '#FEF3C7',
      badgeText: '#92400E',
      accent: '#F59E0B'
    },
    BOTTLENECK: {
      key: 'BOTTLENECK',
      label: 'BOTTLENECK',
      cardClass: 'status-bottleneck',
      badgeBg: '#FEE2E2',
      badgeText: '#991B1B',
      accent: '#EF4444'
    }
  };

  const REF_BULLETIN_OPERATIONS = [
    { id: 'op-1', no: '1', name: 'Quarter join with vamp', machineType: 'Autocut (Single Needle)', manpower: 1, avgCt: 15.0 },
    { id: 'op-2', no: '2', name: 'Seam area glue and hammering', machineType: 'Hammering Machine', manpower: 1, avgCt: 10.0 },
    { id: 'op-3', no: '3', name: 'Piping, binding upper', machineType: 'Cylinder Arm Machine (Single)', manpower: 1, avgCt: 11.0 },
    { id: 'op-4', no: '4', name: 'Hook join', machineType: 'Post Bed Double Needle', manpower: 1, avgCt: 20.0 },
    { id: 'op-5', no: '5', name: 'Vamp top seam stitch', machineType: 'Post Bed Single Needle', manpower: 1, avgCt: 12.0 },
    { id: 'op-6', no: '6', name: 'Tongue top stitch', machineType: 'Post Bed Single Needle', manpower: 1, avgCt: 9.0 },
    { id: 'op-7', no: '7', name: 'Tongue join (Double stitch lateral)', machineType: 'Post Bed Double Needle', manpower: 2, avgCt: 35.5 },
    { id: 'op-8', no: '8', name: 'Zigzag stitch', machineType: 'Zigzag Machine', manpower: 1, avgCt: 16.0 },
    { id: 'op-9', no: '9', name: 'Toecap (EVA) Ext. stitch', machineType: 'Zigzag Machine', manpower: 1, avgCt: 15.0 },
    { id: 'op-10', no: '10', name: 'Quarter med', machineType: 'High Post Single Needle', manpower: 1, avgCt: 7.0 },
    { id: 'op-11', no: '11', name: 'Box guard (double stitch)', machineType: 'High Post Double Needle', manpower: 1, avgCt: 19.0 },
    { id: 'op-12', no: '12', name: 'Glueing and hammering with seam area', machineType: 'Hammering Machine', manpower: 1, avgCt: 9.0 },
    { id: 'op-13', no: '13', name: 'Heel counter', machineType: 'Zigzag Machine', manpower: 1, avgCt: 11.0 },
    { id: 'op-14', no: '14', name: 'Lateral double stitch', machineType: 'Post Bed Double Needle', manpower: 1, avgCt: 10.0 },
    { id: 'op-15', no: '15', name: 'Toe cap double stitch', machineType: 'Post Bed Double Needle', manpower: 1, avgCt: 14.0 },
    { id: 'op-16', no: '16', name: 'Heel cap double stitch', machineType: 'Post Bed Double Needle', manpower: 1, avgCt: 19.0 },
    { id: 'op-17', no: '17', name: 'Thread cutting', machineType: 'Trimmer', manpower: 1, avgCt: 24.0 },
    { id: 'op-18', no: '18', name: 'Collar lining seam stitch with tongue lining', machineType: 'Autocut (Single Needle)', manpower: 1, avgCt: 18.0 },
    { id: 'op-19', no: '19', name: 'Tongue lining & collar lining med. lat. double seam', machineType: 'Post Bed Double Needle', manpower: 2, avgCt: 23.0 },
    { id: 'op-20', no: '20', name: 'Collar lining with upper', machineType: 'Post Bed Single Needle', manpower: 2, avgCt: 30.0 },
    { id: 'op-21', no: '21', name: 'Tongue foam and folding foam attach', machineType: 'Glue Spray', manpower: 2, avgCt: 27.5 },
    { id: 'op-22', no: '22', name: 'Collar area round and tongue lining', machineType: 'Rod / Manual', manpower: 1, avgCt: 19.0 },
    { id: 'op-23', no: '23', name: 'Tongue top area deco stitch', machineType: 'Post Bed Double Needle', manpower: 1, avgCt: 11.0 },
    { id: 'op-24', no: '24', name: "Glue use on quarter o'ley reinf med. lat.", machineType: 'Manual / Station', manpower: 1, avgCt: 10.0 },
    { id: 'op-25', no: '25', name: 'Upper lock stitch', machineType: 'Post Bed Single Needle', manpower: 1, avgCt: 9.0 },
    { id: 'op-26', no: '26', name: 'Heel cap stitch with counter', machineType: 'Post Bed Single Needle', manpower: 1, avgCt: 30.0 },
    { id: 'op-27', no: '27', name: 'Toe area hammering', machineType: 'Hammering Machine', manpower: 1, avgCt: 14.0 },
    { id: 'op-28', no: '28', name: 'Thread cutting', machineType: 'Manual', manpower: 2, avgCt: 20.0 },
    { id: 'op-29', no: '29', name: 'Top tongue area deco', machineType: 'High Post Single Needle', manpower: 1, avgCt: 7.0 },
    { id: 'op-30', no: '30', name: 'Upper cleaning', machineType: 'Manual / Hand', manpower: 1, avgCt: 9.0 },
    { id: 'op-31', no: '31', name: 'QC Inspection', machineType: 'QC Station', manpower: 0, avgCt: 0.0 }
  ];

  const REF_HARMONIC_PROCESSES = [
    { id: 'hm-1', no: '1', name: 'Vamp Ext. zigzag stitch with vamp', observations: [12.26, 9.62, 13.84, 12.81, 10.61], operators: 2 },
    { id: 'hm-2a', no: '2a', name: 'Quarter webbing setting with vamp (Glue)', observations: [7.52, 7.77, 7.67], operators: 2 },
    { id: 'hm-2b', no: '2b', name: 'Quarter webbing setting with vamp', observations: [26.50, 26.78, 30.05], operators: 1 },
    { id: 'hm-4', no: '4', name: 'Quarter woven setting with vamp', observations: [12.00, 16.00, 13.26, 11.16, 12.09], operators: 6 },
    { id: 'hm-5', no: '5', name: 'Traceability setting with vamp', observations: [34.10, 32.16, 34.20, 33.11], operators: 4 },
    { id: 'hm-6', no: '6', name: 'Logo stitching', observations: [10.00, 11.00, 13.00], operators: 2 },
    { id: 'hm-7', no: '7', name: 'Webbing stitch with 2nd time', observations: [37.28, 23.93, 32.86], operators: 3 },
    { id: 'hm-8', no: '8', name: 'Vamp backside zigzag', observations: [9.52, 8.29, 8.21], operators: 2 },
    { id: 'hm-9', no: '9', name: 'Heelcap reinf. setting', observations: [21.22, 23.20, 20.83, 21.93], operators: 4 },
    { id: 'hm-10', no: '10', name: 'Reinf. setting with vamp', observations: [22.33, 24.83, 23.26, 24.61], operators: 4 }
  ];

  const RAW_LINE04_STATIONS = [
    { no: 1, phase: '01', name: 'Upper Receiving Area', ct: 12, mp: 1 },
    { no: 2, phase: '01', name: 'Toe Gathering', ct: 20, mp: 2 },
    { no: 3, phase: '01', name: 'Backpart Molding', ct: 12, mp: 1 },
    { no: 4, phase: '01', name: 'Insole Join / Strobel', ct: 31, mp: 3 },
    { no: 5, phase: '01', name: 'Lacing Area Pre-Lasting', ct: 17, mp: 2 },
    { no: 6, phase: '01', name: 'Toe Steaming', ct: 7, mp: 1 },
    { no: 7, phase: '01', name: 'Bootie Setting -> Last', ct: 12, mp: 2 },
    { no: 8, phase: '01', name: 'Slip Lasting', ct: 4, mp: 1 },
    { no: 9, phase: '01', name: 'Closing Strap / Lacing Check', ct: 25, mp: 3 },
    { no: 10, phase: '01', name: 'Heel Lasting', ct: 8, mp: 2 },
    { no: 11, phase: '01', name: 'Shoes Travel in Pairs', ct: 11, mp: 2 },
    { no: 12, phase: '01', name: 'Heat Setting', ct: 8, mp: 2 },
    { no: 13, phase: '01', name: 'Measurement Check', ct: 14, mp: 2 },
    { no: 14, phase: '02', name: 'Marking Upper', ct: 11, mp: 2 },
    { no: 15, phase: '02', name: 'Primer 1st Step', ct: 8, mp: 2 },
    { no: 16, phase: '02', name: 'Toe Buffing', ct: 8, mp: 2 },
    { no: 17, phase: '02', name: 'Manual Textile Cleaning P108', ct: 12, mp: 2 },
    { no: 18, phase: '02', name: 'Primer 2nd Step UV-90F', ct: 11, mp: 2 },
    { no: 19, phase: '02', name: 'Hot Melt / IR Reactivation', ct: 5, mp: 2 },
    { no: 20, phase: '02', name: 'Cementing Chem-KV-248', ct: 9, mp: 3 },
    { no: 21, phase: '02', name: 'Sole & Upper Attachment', ct: 35, mp: 4 },
    { no: 22, phase: '02', name: 'Pressing Sole Hydraulic', ct: 20, mp: 3 },
    { no: 23, phase: '02', name: 'Final Pressing', ct: 12, mp: 2 },
    { no: 24, phase: '02', name: 'Repairing Gap Syringe', ct: 20, mp: 1, offLine: true },
    { no: 25, phase: '02', name: 'Final Heat Setting', ct: 5, mp: 1 },
    { no: 26, phase: '03', name: 'Chiller Tunnel', ct: 15, mp: 1 },
    { no: 27, phase: '03', name: 'Delasting', ct: 3, mp: 1 },
    { no: 28, phase: '03', name: 'Shoe Pairing / Checking', ct: 16, mp: 2 },
    { no: 29, phase: '03', name: 'Traceability Stamping', ct: 9, mp: 1 },
    { no: 30, phase: '03', name: 'RFID Insock Insertion', ct: 8, mp: 1 },
    { no: 31, phase: '03', name: 'Shoe Tree Insertion', ct: 9, mp: 1 },
    { no: 32, phase: '03', name: 'Lace Attaching', ct: 30, mp: 2 },
    { no: 33, phase: '03', name: 'Cleaning & Polishing Chem-NP-256', ct: 15, mp: 2 },
    { no: 34, phase: '03', name: 'QC Station 360 Audit', ct: 15, mp: 2 },
    { no: 35, phase: '03', name: 'UV Tunnel', ct: 5, mp: 1 },
    { no: 36, phase: '03', name: 'Adequate Label & Packing', ct: 10, mp: 1 }
  ];

  function layoutStationsByPhases(stations, phases) {
    const colGap = 276;
    const rowGap = 192;
    const phaseGap = 56;
    const cols = 6;
    let currentY = 48;

    const phaseOrder = (phases && phases.length ? phases : DEFAULT_PHASES).map((p) => p.id);
    const positioned = [];

    for (const ph of phaseOrder) {
      const group = stations.filter((s) => s.phase === ph);
      if (group.length === 0) continue;

      group.forEach((st, idx) => {
        const row = Math.floor(idx / cols);
        const col = idx % cols;
        positioned.push({
          ...st,
          x: 40 + col * colGap,
          y: currentY + row * rowGap
        });
      });

      const rowsUsed = Math.ceil(group.length / cols);
      currentY += rowsUsed * rowGap + phaseGap;
    }

    const extra = stations.filter((s) => !phaseOrder.includes(s.phase));
    extra.forEach((st, idx) => {
      const row = Math.floor(idx / cols);
      const col = idx % cols;
      positioned.push({
        ...st,
        x: 40 + col * colGap,
        y: currentY + row * rowGap
      });
    });

    return positioned;
  }

  function createSequentialConnections(stations) {
    const edges = [];
    for (let i = 0; i < stations.length - 1; i++) {
      edges.push({
        id: `edge-${i + 1}`,
        fromStationId: stations[i].id,
        toStationId: stations[i + 1].id
      });
    }
    return edges;
  }

  function todayIso() {
    return new Date().toISOString().slice(0, 10);
  }

  /**
   * Blank Workspace Factories for "Add New Data System" across all 5 modules.
   */
  function createBlankModuleData(moduleKey, customTitle) {
    const today = todayIso();
    switch (moduleKey) {
      case 'bulletin':
        return {
          modelName: customTitle || 'New Footwear Style',
          sectionName: 'Upper Stitching',
          date: today,
          allowancePct: 12,
          ratingPct: 80,
          piecesPerPair: 2,
          operations: [],
          timeStudy: { targetOpId: 'custom', customOperationName: '', laps: [] }
        };
      case 'harmonic':
        return {
          modelName: customTitle || 'New Line Balancing Sheet',
          controlLimitPct: 15,
          processes: [],
          timeStudy: { targetProcessId: 'new', laps: [] }
        };
      case 'layout':
        return {
          lineName: customTitle || 'New Assembly Line',
          targetPitchSec: 20,
          shiftHours: 8,
          supportTeam: { qc: 0, feeder: 0, reliever: 0 },
          phases: [
            { id: '01', name: 'Phase 01: Preparation', shortName: 'Phase 01 · Prep', ...PHASE_PALETTE[0] },
            { id: '02', name: 'Phase 02: Assembly & Bonding', shortName: 'Phase 02 · Assembly', ...PHASE_PALETTE[1] },
            { id: '03', name: 'Phase 03: Finishing & QC', shortName: 'Phase 03 · Finishing', ...PHASE_PALETTE[2] }
          ],
          stations: [],
          connections: [],
          selectedStationId: null
        };
      case 'downtime':
        return {
          modelName: customTitle || 'New Shift Downtime Log',
          date: today,
          targetEfficiencyPct: 80,
          smvSource: 'bulletin', // 'bulletin' | 'st100_ref' | 'custom'
          customPairSmv: 14.4555,
          events: []
        };
      case 'vsm':
        return {
          modelName: customTitle || 'New VSM Analysis',
          valueAddedSec: 0,
          nonValueAddedSec: 0,
          controlInspectionSec: 0,
          transportationSec: 0
        };
      default:
        return {};
    }
  }

  function createBlankUserState() {
    return {
      version: 4,
      activeModule: 'home',
      viewingHistoryId: null, // null = editing user workspace; string = inspecting read-only history
      workspaces: {
        bulletin: createBlankModuleData('bulletin'),
        harmonic: createBlankModuleData('harmonic'),
        layout: createBlankModuleData('layout'),
        downtime: createBlankModuleData('downtime'),
        vsm: createBlankModuleData('vsm')
      }
    };
  }

  /**
   * 5 Immutable Pre-Loaded Reference History Records (Real-World Footwear Datasets)
   */
  function createReferenceHistoryRecords() {
    const line04StationsBase = RAW_LINE04_STATIONS.map((s) => ({
      id: `l04-st-${s.no}`,
      no: s.no,
      phase: s.phase,
      name: s.name,
      observedCt: s.ct,
      manpower: s.mp,
      rating: 100,
      allowance: 0,
      offLine: Boolean(s.offLine),
      x: 40,
      y: 48
    }));
    const line04Stations = layoutStationsByPhases(line04StationsBase, DEFAULT_PHASES);
    const line04Connections = createSequentialConnections(line04Stations);

    return [
      {
        id: 'ref-st100-bulletin',
        module: 'bulletin',
        title: 'ST-100 Boots JS (2026-10-26)',
        subtitle: 'Upper Stitching · 31 Operations · 35 Operators · Pair SMV 14.4555 min',
        date: '2026-10-26',
        isReference: true,
        archivedAt: '2026-10-26T00:00:00Z',
        data: {
          modelName: 'ST-100 Boots JS',
          sectionName: 'Upper Stitching',
          date: '2026-10-26',
          allowancePct: 12,
          ratingPct: 80,
          piecesPerPair: 2,
          reportedTotalMachines: 30,
          machineSummary: {
            'Single Needle': 12,
            'Double Needle': 7,
            'Zigzag': 3,
            'Hammering': 3,
            'Autocut': 2,
            'Others': 3
          },
          operations: REF_BULLETIN_OPERATIONS.map((op) => ({ ...op })),
          timeStudy: { targetOpId: 'op-7', customOperationName: '', laps: [] }
        }
      },
      {
        id: 'ref-sandal-harmonic',
        module: 'harmonic',
        title: 'Sandal NH 900 JR',
        subtitle: 'Harmonic Avg Line Balancing · 10 Processes · 30 Operators · BPT 6.29s',
        date: '2026-10-26',
        isReference: true,
        archivedAt: '2026-10-26T00:00:00Z',
        data: {
          modelName: 'Sandal NH 900 JR',
          controlLimitPct: 15,
          processes: REF_HARMONIC_PROCESSES.map((p) => ({ ...p, observations: [...p.observations] })),
          timeStudy: { targetProcessId: 'hm-2b', laps: [] }
        }
      },
      {
        id: 'ref-line04-layout',
        module: 'layout',
        title: 'Line No. 04',
        subtitle: '3-Phase Assembly Factory Layout · 36 Stations · 73 Manpower (65+8)',
        date: '2026-10-26',
        isReference: true,
        archivedAt: '2026-10-26T00:00:00Z',
        data: {
          lineName: 'Line No. 04',
          targetPitchSec: 20,
          shiftHours: 8,
          supportTeam: { qc: 3, feeder: 3, reliever: 2 },
          phases: DEFAULT_PHASES.map((p) => ({ ...p })),
          stations: line04Stations,
          connections: line04Connections,
          selectedStationId: 'l04-st-32'
        }
      },
      {
        id: 'ref-st100-downtime',
        module: 'downtime',
        title: 'ST-100 Boots JS (2026-12-13)',
        subtitle: 'Downtime & Pair Loss · 3 Events · 1,150 Man-Min · 63.64 Pair Loss (80%)',
        date: '2026-12-13',
        isReference: true,
        archivedAt: '2026-12-13T00:00:00Z',
        data: {
          modelName: 'ST-100 Boots JS',
          date: '2026-12-13',
          targetEfficiencyPct: 80,
          smvSource: 'st100_ref',
          customPairSmv: 14.4555,
          events: [
            {
              id: 'dt-1',
              date: '2026-12-13',
              timeRange: '10:15–10:45',
              durationMinutes: 30,
              machinesStopped: 1,
              machineDetail: 'Post Bed Double Needle',
              idleOperators: 35,
              reason: 'Needle bar & hook timing breakdown',
              responsibleDept: 'Maintenance'
            },
            {
              id: 'dt-2',
              date: '2026-12-13',
              timeRange: '11:30–11:50',
              durationMinutes: 20,
              machinesStopped: 2,
              machineDetail: 'Zigzag M/C',
              idleOperators: 2,
              reason: 'Bobbin case & tension spring failure',
              responsibleDept: 'Maintenance'
            },
            {
              id: 'dt-3',
              date: '2026-12-13',
              timeRange: '14:10–14:25',
              durationMinutes: 15,
              machinesStopped: 0,
              machineDetail: 'None',
              idleOperators: 4,
              reason: 'Waiting for matched size vamp & thread supply',
              responsibleDept: 'Store / Cutting'
            }
          ]
        }
      },
      {
        id: 'ref-st100-vsm',
        module: 'vsm',
        title: 'ST-100 Boots JS',
        subtitle: 'Current State VSM · 321.0s Lead Time · 54.98% Organisation Efficiency',
        date: '2026-12-13',
        isReference: true,
        archivedAt: '2026-12-13T00:00:00Z',
        data: {
          modelName: 'ST-100 Boots JS',
          valueAddedSec: 176.5,
          nonValueAddedSec: 99.5,
          controlInspectionSec: 15.0,
          transportationSec: 30.0
        }
      }
    ];
  }

  global.CyclePulse = global.CyclePulse || {};
  global.CyclePulse.Constants = {
    USER_STORAGE_KEY,
    HISTORY_STORAGE_KEY,
    MODULE_META,
    DOWNTIME_RESPONSIBLE_DEPTS,
    PHASE_PALETTE,
    DEFAULT_PHASES,
    STATUS_META,
    layoutStationsByPhases,
    createBlankModuleData,
    createBlankUserState,
    createReferenceHistoryRecords
  };
})(window);
