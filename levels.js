/* Five distinct playable levels for SHEAVE — Gondola Centrifuge */
(function () {
  const DEG = Math.PI / 180;

  window.LEVELS = [
    {
      id: 1,
      code: 'L1',
      name: 'Beginner Meadow',
      shortName: 'Beginner',
      difficulty: 'EASY',
      diffLevel: 1,
      description: 'Single calm centrifuge with simple Quartz & Gold ores, guided hints, and unlimited time.',
      banner: 'Calm training run · Unlimited time · Follow the guide below',
      unlimitedTime: true,
      calmConditions: true,
      simpleOres: true,
      parTime: null,
      maxTime3Star: null,
      hull: 5,
      startRadius: 195,
      startAngle: -90 * DEG,
      startOmega: 0.45,
      minRadius: 72,
      maxRadius: 332,
      tensionLimitG: 9.2,
      heatRate: 0.16,
      coolRate: 0.9,
      motorTorque: 2.1,
      dragCoeff: 0.11,
      winchMaxSpeed: 175,
      theme: {
        deckA: '#e4e0d4',
        deckB: '#d1cdc0',
        accent: '#1ea87a',
        ringTint: 'rgba(38, 72, 68, 0.13)',
        skyBg: '#b8c9d4'
      },
      objectives: [
        {
          type: 'gate',
          radius: 195,
          angle: 0 * DEG,
          halfWidth: 42,
          arcSpan: 48 * DEG,
          minG: 0.15,
          label: 'STEP 1',
          hint: 'Hold D (or SPIN) to swing the gondola through the glowing STEP 1 gate.'
        },
        {
          type: 'gate',
          radius: 122,
          angle: 135 * DEG,
          halfWidth: 40,
          arcSpan: 50 * DEG,
          minG: 0.2,
          label: 'REEL IN',
          hint: 'Hold W (or REEL IN / Scroll Up) to shorten the cable into the inner ring.'
        },
        {
          type: 'gate',
          radius: 278,
          angle: -115 * DEG,
          halfWidth: 42,
          arcSpan: 48 * DEG,
          minG: 0.25,
          label: 'PAY OUT',
          hint: 'Hold S (or PAY OUT / Scroll Down) to extend the cable out to the wide ring.'
        },
        {
          type: 'gate',
          radius: 215,
          angle: 90 * DEG,
          halfWidth: 44,
          arcSpan: 52 * DEG,
          minG: 0.25,
          label: 'FINISH',
          hint: 'Optional: press Q/E to rotate the Density Drum & watch Quartz (Fe/Qz) and Gold (Au) sort into rings. Pass FINISH whenever ready!'
        }
      ],
      pylons: [],
      booms: [],
      steamVents: [],
      arcs: [],
      wind: null,
      dock: null
    },
    {
      id: 2,
      code: 'L2',
      name: 'Gale Ridge',
      shortName: 'Gale Ridge',
      difficulty: 'MEDIUM',
      diffLevel: 2,
      description: 'Stronger crosswinds, swaying cable, faster belts, 8-ore mix & a 90s countdown.',
      banner: '90s countdown · Strong crosswinds, swaying cable & fast ore belts!',
      timeLimit: 90,
      parTime: 52,
      maxTime3Star: 38,
      conveyorSpeedMult: 1.65,
      swayFactor: 1.65,
      extraOres: true,
      maxOres: 56,
      hull: 3,
      startRadius: 225,
      startAngle: -105 * DEG,
      startOmega: 0.65,
      minRadius: 68,
      maxRadius: 335,
      tensionLimitG: 6.4,
      heatRate: 0.48,
      coolRate: 0.52,
      motorTorque: 2.55,
      dragCoeff: 0.08,
      winchMaxSpeed: 210,
      theme: {
        deckA: '#d4dae0',
        deckB: '#bec7d0',
        accent: '#e85d1a',
        ringTint: 'rgba(42, 62, 78, 0.16)',
        skyBg: '#9ab0c2'
      },
      objectives: [
        { type: 'beacon', radius: 120, angle: 0 * DEG, radiusTol: 32, label: 'B1' },
        { type: 'beacon', radius: 295, angle: 78 * DEG, radiusTol: 34, label: 'B2' },
        { type: 'beacon', radius: 174, angle: 172 * DEG, radiusTol: 32, label: 'B3' },
        { type: 'beacon', radius: 300, angle: -118 * DEG, radiusTol: 34, label: 'B4' },
        { type: 'beacon', radius: 122, angle: -38 * DEG, radiusTol: 32, label: 'B5' },
        { type: 'beacon', radius: 252, angle: 125 * DEG, radiusTol: 34, label: 'B6' }
      ],
      pylons: [
        { radius: 205, angle: 28 * DEG, size: 22 },
        { radius: 155, angle: -148 * DEG, size: 24 },
        { radius: 248, angle: -72 * DEG, size: 22 }
      ],
      booms: [],
      steamVents: [],
      arcs: [],
      wind: {
        basePeriod: 5.4,
        gustDuration: 3.1,
        strength: 1.45,
        steady: 0.32,
        angleBase: 14 * DEG
      },
      dock: null
    },
    {
      id: 3,
      code: 'L3',
      name: 'Twin Sync',
      shortName: 'Twin Sync',
      difficulty: 'HARD',
      diffLevel: 3,
      description: 'Two counter-synced centrifuges, separate collector rings & crossover belt waves.',
      banner: 'Two synchronized centrifuges · Dual collector rings & cross-belt waves!',
      dualCentrifuge: true,
      complexConveyors: true,
      extraOres: true,
      maxOres: 64,
      conveyorSpeedMult: 1.45,
      swayFactor: 1.25,
      timeLimit: 110,
      parTime: 62,
      maxTime3Star: 46,
      hull: 3,
      startRadius: 210,
      startAngle: -90 * DEG,
      startOmega: 0.9,
      minRadius: 68,
      maxRadius: 335,
      tensionLimitG: 6.1,
      heatRate: 0.54,
      coolRate: 0.52,
      motorTorque: 2.6,
      dragCoeff: 0.085,
      winchMaxSpeed: 215,
      theme: {
        deckA: '#d4dcd8',
        deckB: '#bdc7c2',
        accent: '#1ea87a',
        ringTint: 'rgba(26, 66, 58, 0.15)',
        skyBg: '#a4b5b0'
      },
      objectives: [
        { type: 'hold', radius: 265, halfWidth: 36, minG: 1.6, maxG: 2.9, holdDuration: 2.5, label: 'SYNC 1.6–2.9G' },
        { type: 'hold', radius: 185, halfWidth: 34, minG: 2.6, maxG: 4.1, holdDuration: 2.6, label: 'DUAL 2.6–4.1G' },
        { type: 'gate', radius: 295, angle: 12 * DEG, halfWidth: 34, arcSpan: 38 * DEG, minG: 1.2, label: 'CROSS' },
        { type: 'hold', radius: 132, halfWidth: 32, minG: 3.3, maxG: 4.9, holdDuration: 2.6, label: 'Au/Pt 3.3–4.9G' }
      ],
      pylons: [
        { radius: 318, angle: 48 * DEG, size: 19 },
        { radius: 318, angle: -135 * DEG, size: 19 }
      ],
      booms: [],
      steamVents: [],
      arcs: [],
      wind: {
        basePeriod: 7.2,
        gustDuration: 2.8,
        strength: 0.92,
        steady: 0.14,
        angleBase: 18 * DEG
      },
      dock: null
    },
    {
      id: 4,
      code: 'L4',
      name: 'Storm Reversal',
      shortName: 'Storm Rev',
      difficulty: 'EXPERT',
      diffLevel: 4,
      description: 'Auto belt reversals every 8s, fierce gusts, unstable cable flutter, 10 ores & 60s timer.',
      banner: '60s countdown · Auto belt reversals, fierce gusts & unstable cable!',
      timeLimit: 60,
      parTime: 42,
      maxTime3Star: 30,
      autoBeltInterval: 8.0,
      conveyorSpeedMult: 1.8,
      swayFactor: 2.05,
      cableInstability: 1.0,
      extraOres: true,
      complexOres: true,
      maxOres: 68,
      hull: 3,
      startRadius: 155,
      startAngle: -90 * DEG,
      startOmega: 0.9,
      minRadius: 68,
      maxRadius: 335,
      tensionLimitG: 6.1,
      heatRate: 0.6,
      coolRate: 0.5,
      motorTorque: 2.7,
      dragCoeff: 0.082,
      winchMaxSpeed: 222,
      theme: {
        deckA: '#d4ccc2',
        deckB: '#b9aea2',
        accent: '#d95b14',
        ringTint: 'rgba(66, 44, 34, 0.16)',
        skyBg: '#8e847c'
      },
      objectives: [
        { type: 'gate', radius: 282, angle: -40 * DEG, halfWidth: 34, arcSpan: 36 * DEG, minG: 0.7, label: 'G1' },
        { type: 'beacon', radius: 112, angle: 95 * DEG, radiusTol: 34, label: 'G2' },
        { type: 'gate', radius: 222, angle: 195 * DEG, halfWidth: 32, arcSpan: 38 * DEG, minG: 0.85, label: 'G3' },
        { type: 'beacon', radius: 298, angle: 28 * DEG, radiusTol: 34, label: 'G4' },
        { type: 'gate', radius: 128, angle: -125 * DEG, halfWidth: 32, arcSpan: 38 * DEG, minG: 1.0, label: 'G5' },
        { type: 'gate', radius: 256, angle: 120 * DEG, halfWidth: 34, arcSpan: 36 * DEG, minG: 1.1, label: 'G6' }
      ],
      pylons: [
        { radius: 185, angle: 55 * DEG, size: 19 }
      ],
      booms: [
        { innerR: 158, outerR: 252, width: 16, angle: 120 * DEG, omega: -0.95 }
      ],
      steamVents: [
        { angle: -15 * DEG, innerR: 145, outerR: 340, halfArc: 13 * DEG, period: 5.2, phase: 0.0, activeDuration: 1.4, telegraph: 1.0 },
        { angle: 165 * DEG, innerR: 145, outerR: 340, halfArc: 13 * DEG, period: 5.2, phase: 2.6, activeDuration: 1.4, telegraph: 1.0 }
      ],
      arcs: [],
      wind: {
        basePeriod: 4.6,
        gustDuration: 2.9,
        strength: 1.95,
        steady: 0.45,
        angleBase: -18 * DEG
      },
      dock: null
    },
    {
      id: 5,
      code: 'L5',
      name: 'Apex Foundry',
      shortName: 'Apex Final',
      difficulty: 'EXTREME',
      diffLevel: 5,
      description: 'Dual-target rigs, split overhead conveyors, rapid reversals, 10 ores & precision dock.',
      banner: '75s finale · Dual-target rigs, split conveyors, fierce winds & rapid reversals!',
      dualCentrifuge: true,
      dualTargetMode: true,
      splitConveyors: true,
      complexConveyors: true,
      extraOres: true,
      complexOres: true,
      maxOres: 72,
      conveyorSpeedMult: 1.95,
      autoBeltInterval: 5.5,
      swayFactor: 2.15,
      cableInstability: 1.15,
      timeLimit: 75,
      parTime: 56,
      maxTime3Star: 42,
      hull: 3,
      startRadius: 180,
      startAngle: -90 * DEG,
      startOmega: 0.9,
      minRadius: 68,
      maxRadius: 335,
      tensionLimitG: 6.3,
      heatRate: 0.58,
      coolRate: 0.52,
      motorTorque: 2.85,
      dragCoeff: 0.08,
      winchMaxSpeed: 230,
      theme: {
        deckA: '#d6d0cb',
        deckB: '#b9b1aa',
        accent: '#d93829',
        ringTint: 'rgba(64, 34, 32, 0.17)',
        skyBg: '#847b78'
      },
      objectives: [
        { type: 'gate', radius: 132, angle: -25 * DEG, halfWidth: 32, arcSpan: 38 * DEG, minG: 1.3, label: 'SYNC 1' },
        { type: 'beacon', radius: 294, angle: 95 * DEG, radiusTol: 34, label: 'SPLIT B2' },
        { type: 'hold', radius: 252, halfWidth: 36, minG: 2.4, maxG: 3.8, holdDuration: 2.4, label: 'DUAL 2.4–3.8G' },
        { type: 'hold', radius: 202, halfWidth: 34, minG: 3.7, maxG: 5.4, holdDuration: 2.8, label: 'APEX 3.7–5.4G' },
        { type: 'gate', radius: 124, angle: 165 * DEG, halfWidth: 32, arcSpan: 40 * DEG, minG: 1.8, label: 'WHIP' },
        { type: 'dock', radius: 245, angle: -90 * DEG, halfWidth: 38, arcSpan: 40 * DEG, maxG: 0.92, holdDuration: 1.25, label: 'DOCK <0.9G' }
      ],
      pylons: [
        { radius: 262, angle: 18 * DEG, size: 18 },
        { radius: 145, angle: -135 * DEG, size: 18 }
      ],
      booms: [
        { innerR: 88, outerR: 148, width: 14, angle: 90 * DEG, omega: 0.82 },
        { innerR: 268, outerR: 326, width: 15, angle: -85 * DEG, omega: -0.96 }
      ],
      steamVents: [
        { angle: -10 * DEG, innerR: 170, outerR: 340, halfArc: 12 * DEG, period: 5.4, phase: 1.2, activeDuration: 1.25, telegraph: 1.0 }
      ],
      arcs: [
        { radius: 196, angle: 180 * DEG, arcSpan: 24 * DEG, period: 4.2, phase: 0.4, activeDuration: 1.35, telegraph: 0.9 }
      ],
      wind: {
        basePeriod: 4.4,
        gustDuration: 2.8,
        strength: 2.25,
        steady: 0.52,
        angleBase: -15 * DEG
      },
      dock: { radius: 245, angle: -90 * DEG, halfWidth: 38, arcSpan: 40 * DEG }
    }
  ];
})();
