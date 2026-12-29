/* Five distinct playable levels for SHEAVE — Gondola Centrifuge */
(function () {
  const DEG = Math.PI / 180;

  window.LEVELS = [
    {
      id: 1,
      code: 'L1',
      name: 'Calibration Run',
      shortName: 'Calibration',
      banner: 'Spin up and thread all 5 radius gates',
      parTime: 22,
      maxTime3Star: 18,
      hull: 3,
      startRadius: 195,
      startAngle: -90 * DEG,
      startOmega: 0.7,
      minRadius: 68,
      maxRadius: 335,
      tensionLimitG: 6.4,
      heatRate: 0.42,
      coolRate: 0.55,
      motorTorque: 2.35,
      dragCoeff: 0.075,
      winchMaxSpeed: 195,
      theme: {
        deckA: '#dcd5c7',
        deckB: '#cbc2b1',
        accent: '#f4581e',
        ringTint: 'rgba(42, 54, 66, 0.14)',
        skyBg: '#b8b09f'
      },
      objectives: [
        { type: 'gate', radius: 195, angle: 0 * DEG, halfWidth: 32, arcSpan: 34 * DEG, minG: 0.35, label: 'GATE 1' },
        { type: 'gate', radius: 122, angle: 135 * DEG, halfWidth: 30, arcSpan: 38 * DEG, minG: 0.5, label: 'REEL IN' },
        { type: 'gate', radius: 288, angle: -115 * DEG, halfWidth: 32, arcSpan: 34 * DEG, minG: 0.6, label: 'PAY OUT' },
        { type: 'gate', radius: 145, angle: 35 * DEG, halfWidth: 30, arcSpan: 36 * DEG, minG: 0.85, label: 'WHIP' },
        { type: 'gate', radius: 235, angle: 180 * DEG, halfWidth: 32, arcSpan: 36 * DEG, minG: 1.0, label: 'FINISH' }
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
      name: 'Pylon Slalom',
      shortName: 'Pylons',
      banner: 'Weave the cable around 3 concrete pylons',
      parTime: 28,
      maxTime3Star: 22,
      hull: 3,
      startRadius: 230,
      startAngle: -105 * DEG,
      startOmega: 0.5,
      minRadius: 68,
      maxRadius: 335,
      tensionLimitG: 6.2,
      heatRate: 0.5,
      coolRate: 0.52,
      motorTorque: 2.45,
      dragCoeff: 0.08,
      winchMaxSpeed: 205,
      theme: {
        deckA: '#d9d3c8',
        deckB: '#c5beb0',
        accent: '#e85d1a',
        ringTint: 'rgba(54, 62, 70, 0.16)',
        skyBg: '#b2aaa0'
      },
      objectives: [
        { type: 'beacon', radius: 118, angle: 0 * DEG, radiusTol: 32, label: 'B1' },
        { type: 'beacon', radius: 295, angle: 78 * DEG, radiusTol: 34, label: 'B2' },
        { type: 'beacon', radius: 172, angle: 172 * DEG, radiusTol: 32, label: 'B3' },
        { type: 'beacon', radius: 302, angle: -118 * DEG, radiusTol: 34, label: 'B4' },
        { type: 'beacon', radius: 120, angle: -38 * DEG, radiusTol: 32, label: 'B5' },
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
      wind: null,
      dock: null
    },
    {
      id: 3,
      code: 'L3',
      name: 'Resonance Hold',
      shortName: 'Resonance',
      banner: 'Hold target G-load inside each ring · Watch gusts!',
      parTime: 32,
      maxTime3Star: 25,
      hull: 3,
      startRadius: 210,
      startAngle: -90 * DEG,
      startOmega: 0.9,
      minRadius: 68,
      maxRadius: 335,
      tensionLimitG: 6.0,
      heatRate: 0.56,
      coolRate: 0.5,
      motorTorque: 2.55,
      dragCoeff: 0.085,
      winchMaxSpeed: 210,
      theme: {
        deckA: '#d4d8d4',
        deckB: '#bfc5bf',
        accent: '#1ea87a',
        ringTint: 'rgba(32, 62, 58, 0.14)',
        skyBg: '#aeb5b0'
      },
      objectives: [
        { type: 'hold', radius: 265, halfWidth: 34, minG: 1.5, maxG: 2.8, holdDuration: 2.6, label: '1.5–2.8G' },
        { type: 'hold', radius: 185, halfWidth: 32, minG: 2.5, maxG: 4.1, holdDuration: 2.8, label: '2.5–4.1G' },
        { type: 'hold', radius: 120, halfWidth: 30, minG: 3.1, maxG: 4.9, holdDuration: 2.8, label: '3.1–4.9G' }
      ],
      pylons: [
        { radius: 318, angle: 40 * DEG, size: 19 },
        { radius: 318, angle: -140 * DEG, size: 19 }
      ],
      booms: [],
      steamVents: [],
      arcs: [],
      wind: {
        basePeriod: 7.5,
        gustDuration: 2.8,
        strength: 0.85,
        angleBase: 18 * DEG
      },
      dock: null
    },
    {
      id: 4,
      code: 'L4',
      name: 'Counter-Boom',
      shortName: 'Counter',
      banner: 'Duck inside the counter-arm & timed steam vents',
      parTime: 35,
      maxTime3Star: 27,
      hull: 3,
      startRadius: 150,
      startAngle: -90 * DEG,
      startOmega: 0.9,
      minRadius: 68,
      maxRadius: 335,
      tensionLimitG: 5.9,
      heatRate: 0.62,
      coolRate: 0.48,
      motorTorque: 2.6,
      dragCoeff: 0.082,
      winchMaxSpeed: 215,
      theme: {
        deckA: '#dbd3c8',
        deckB: '#c4b8a8',
        accent: '#d97714',
        ringTint: 'rgba(66, 48, 34, 0.14)',
        skyBg: '#b3a594'
      },
      objectives: [
        { type: 'gate', radius: 282, angle: -40 * DEG, halfWidth: 32, arcSpan: 34 * DEG, minG: 0.7, label: 'G1' },
        { type: 'beacon', radius: 112, angle: 95 * DEG, radiusTol: 32, label: 'G2' },
        { type: 'gate', radius: 222, angle: 195 * DEG, halfWidth: 30, arcSpan: 36 * DEG, minG: 0.8, label: 'G3' },
        { type: 'beacon', radius: 300, angle: 28 * DEG, radiusTol: 34, label: 'G4' },
        { type: 'gate', radius: 126, angle: -125 * DEG, halfWidth: 30, arcSpan: 38 * DEG, minG: 1.0, label: 'G5' },
        { type: 'gate', radius: 256, angle: 120 * DEG, halfWidth: 32, arcSpan: 34 * DEG, minG: 1.1, label: 'G6' }
      ],
      pylons: [
        { radius: 185, angle: 55 * DEG, size: 19 }
      ],
      booms: [
        // Sweeping counter-barrier on outer ring band (safe to duck inside r < innerR or outside r > outerR)
        { innerR: 158, outerR: 252, width: 16, angle: 120 * DEG, omega: -0.95 }
      ],
      steamVents: [
        { angle: -15 * DEG, innerR: 145, outerR: 340, halfArc: 13 * DEG, period: 5.2, phase: 0.0, activeDuration: 1.4, telegraph: 1.0 },
        { angle: 165 * DEG, innerR: 145, outerR: 340, halfArc: 13 * DEG, period: 5.2, phase: 2.6, activeDuration: 1.4, telegraph: 1.0 }
      ],
      arcs: [],
      wind: null,
      dock: null
    },
    {
      id: 5,
      code: 'L5',
      name: 'Mach-G Cert',
      shortName: 'Mach-G',
      banner: 'Pass gates, hit 3.8G+, then brake to a safe dock!',
      parTime: 44,
      maxTime3Star: 34,
      hull: 3,
      startRadius: 180,
      startAngle: -90 * DEG,
      startOmega: 0.85,
      minRadius: 68,
      maxRadius: 335,
      tensionLimitG: 6.2,
      heatRate: 0.58,
      coolRate: 0.52,
      motorTorque: 2.75,
      dragCoeff: 0.08,
      winchMaxSpeed: 225,
      theme: {
        deckA: '#d8d4cd',
        deckB: '#bdb8ae',
        accent: '#d93829',
        ringTint: 'rgba(58, 36, 34, 0.16)',
        skyBg: '#aba59d'
      },
      objectives: [
        { type: 'gate', radius: 132, angle: -25 * DEG, halfWidth: 30, arcSpan: 36 * DEG, minG: 1.2, label: 'SYNC 1' },
        { type: 'beacon', radius: 294, angle: 95 * DEG, radiusTol: 34, label: 'SYNC 2' },
        { type: 'hold', radius: 205, halfWidth: 34, minG: 3.6, maxG: 5.4, holdDuration: 2.8, label: '3.6–5.4G' },
        { type: 'gate', radius: 122, angle: 165 * DEG, halfWidth: 30, arcSpan: 38 * DEG, minG: 1.8, label: 'WHIP' },
        { type: 'dock', radius: 245, angle: -90 * DEG, halfWidth: 38, arcSpan: 38 * DEG, maxG: 0.95, holdDuration: 1.15, label: 'DOCK <0.95G' }
      ],
      pylons: [
        { radius: 262, angle: 18 * DEG, size: 18 },
        { radius: 145, angle: -135 * DEG, size: 18 }
      ],
      booms: [
        // Inner and outer sweeping counter-arms leave the middle Mach-G hold & dock lane clean yet thrilling
        { innerR: 88, outerR: 148, width: 14, angle: 90 * DEG, omega: 0.78 },
        { innerR: 268, outerR: 326, width: 15, angle: -85 * DEG, omega: -0.92 }
      ],
      steamVents: [
        { angle: -10 * DEG, innerR: 170, outerR: 340, halfArc: 12 * DEG, period: 5.8, phase: 1.2, activeDuration: 1.25, telegraph: 1.0 }
      ],
      arcs: [
        { radius: 196, angle: 180 * DEG, arcSpan: 24 * DEG, period: 4.4, phase: 0.4, activeDuration: 1.35, telegraph: 0.9 }
      ],
      wind: {
        basePeriod: 8.2,
        gustDuration: 2.6,
        strength: 0.9,
        angleBase: -15 * DEG
      },
      dock: { radius: 245, angle: -90 * DEG, halfWidth: 38, arcSpan: 38 * DEG }
    }
  ];
})();
