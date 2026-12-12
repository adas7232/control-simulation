(function (global) {
  'use strict';

  var ControlLab = (global.ControlLab = global.ControlLab || {});

  function b(id, type, label, x, y, params) {
    return { id: id, type: type, label: label, x: x, y: y, params: params || {} };
  }

  function w(id, fromBlock, fromPort, toBlock, toPort) {
    return { id: id, fromBlock: fromBlock, fromPort: fromPort, toBlock: toBlock, toPort: toPort };
  }

  var PRESETS = [
    {
      id: 'empty',
      level: 'Sandbox',
      name: 'Blank Canvas',
      sim: { T: 10, dt: 0.005 },
      goal: 'Build your own plant + controller block diagram from scratch.',
      predict: 'Sketch the differential equations on paper before hitting Run, then check ODEs & s-Plane Poles.',
      hints: [
        'Click any block in the left palette to add it to the canvas.',
        'Drag from an output port (right side) to an input port (left side), or click output then click input.',
        'Every feedback loop must include at least one stateful block (Integrator, 1st-Order Lag, or Swing) to avoid an algebraic loop.'
      ],
      blocks: [],
      wires: []
    },

    // =========================================================================
    // LEVEL 1: 1st-Order Plant
    // =========================================================================
    {
      id: 'L1_challenge',
      level: 'Level 1',
      name: 'L1 Challenge: 1st-Order Engine Lag',
      sim: { T: 5, dt: 0.005 },
      goal: 'Add a "1st-Order Lag" block (K = 1, tau = 0.5 s) between Step and Scope, and wire Step -> Scope.in2 to compare input vs output.',
      predict: '1) Will a 1st-order lag ever overshoot 100? 2) What will y(t) be at t = 1.5 s (one time constant after the step at t = 1 s)? 3) Where is its s-plane pole?',
      hints: [
        'Click "1st-Order Lag" in the palette and place it between Step and Scope.',
        'Wire Step.out -> Lag.in, Lag.out -> Scope.in1, and Step.out -> Scope.in2.',
        'At t = tStep + tau = 1.5 s, y = 100 * (1 - e^-1) = 63.21. Single pole sits at s = -1/tau = -2.0.'
      ],
      blocks: [
        b('u_step', 'step', 'FuelCmd', 80, 140, { init: 0, stepVal: 100, tStep: 1 }),
        b('sc1', 'scope', 'Response', 560, 120, { title: 'Level 1: 1st-Order Step Response', unit: '%', ch1: 'y (plant)', ch2: 'u (step)' })
      ],
      wires: []
    },

    {
      id: 'L1_solution',
      level: 'Level 1',
      name: 'L1 Solution: 1st-Order Lag',
      sim: { T: 5, dt: 0.005 },
      goal: 'Verify 1st-order response y(1.5s) = 63.21, steady state y(5s) = 100, zero overshoot, and single real pole at s = -2.0.',
      predict: 'Try halving tau to 0.25 s: where does the pole move on the s-plane, and how fast does it reach 63.2%?',
      hints: [
        'A 1st-order system dx/dt = (K*u - x)/tau has one real pole at s = -1/tau.',
        'Real poles with Im = 0 never oscillate or overshoot for a step input.'
      ],
      blocks: [
        b('u_step', 'step', 'FuelCmd', 70, 140, { init: 0, stepVal: 100, tStep: 1 }),
        b('eng', 'lag', 'EngineLag', 300, 130, { K: 1, tau: 0.5, x0: 0 }),
        b('sc1', 'scope', 'Response', 550, 120, { title: 'Level 1: 1st-Order Step Response', unit: '%', ch1: 'y (plant)', ch2: 'u (step)' })
      ],
      wires: [
        w('w1', 'u_step', 'out', 'eng', 'in'),
        w('w2', 'eng', 'out', 'sc1', 'in1'),
        w('w3', 'u_step', 'out', 'sc1', 'in2')
      ]
    },

    // =========================================================================
    // LEVEL 2: Standalone Genset + Governor
    // =========================================================================
    {
      id: 'L2_challenge',
      level: 'Level 2',
      name: 'L2 Challenge: Single Genset Governor',
      sim: { T: 10, dt: 0.005 },
      goal: 'Wire a speed governor from f_set (60 Hz) and Swing.f to Engine.in so the generator handles a 200 -> 350 kW load step at t = 2 s.',
      predict: '1) If you use only Proportional gain (P-only), will frequency return to 60.00 Hz after the load jump? 2) What changes when you switch to a PI Controller?',
      hints: [
        'Start by wiring Sum(+-) with in1 = f_set, in2 = Swing.f.',
        'For P-only: Sum -> Gain(Kp=60) -> Sum(++, with bias=200) -> Sat(0..550) -> Engine.in.',
        'For PI: Sum -> PI(Kp=80, Ki=50, uMin=0, uMax=550, x0=200) -> Engine.in.'
      ],
      blocks: [
        b('fset', 'const', 'f_set', 60, 80, { val: 60 }),
        b('eng', 'lag', 'Engine', 540, 100, { K: 1, tau: 0.25, x0: 200 }),
        b('sw', 'swing', 'Swing', 780, 120, { H: 2.5, D: 1.5, Prated: 500, fNom: 60, f0: 60, delta0: 0 }),
        b('pload', 'step', 'LoadStep', 540, 260, { init: 200, stepVal: 350, tStep: 2 }),
        b('scf', 'scope', 'FreqScope', 1030, 60, { title: 'Bus Frequency', unit: 'Hz', ch1: 'f (Hz)', ch2: 'f_set' }),
        b('scp', 'scope', 'PowerScope', 1030, 230, { title: 'Mechanical vs Electrical Power', unit: 'kW', ch1: 'Pm (kW)', ch2: 'Pe (kW)' })
      ],
      wires: [
        w('w_eng_sw', 'eng', 'out', 'sw', 'Pm'),
        w('w_pl_sw', 'pload', 'out', 'sw', 'Pe'),
        w('w_sw_scf', 'sw', 'f', 'scf', 'in1'),
        w('w_fset_scf', 'fset', 'out', 'scf', 'in2'),
        w('w_pm_scp', 'eng', 'out', 'scp', 'in1'),
        w('w_pe_scp', 'pload', 'out', 'scp', 'in2')
      ]
    },

    {
      id: 'L2A_p_only',
      level: 'Level 2',
      name: 'L2A Solution: P-Only Governor (Droop Sag)',
      sim: { T: 10, dt: 0.005 },
      goal: 'Observe why a Proportional-only governor CANNOT hold 60.00 Hz when load increases from 200 to 350 kW.',
      predict: 'With Kp = 60 kW/Hz and bias = 200 kW, how much must frequency sag to supply 350 kW?',
      hints: [
        'Pm = 200 + Kp*(f_set - f). To raise Pm by +150 kW with Kp=60, f must sag by ~2.07 Hz (with D=1.5 pu load damping).',
        'Check s-Plane Poles: the engine + speed loop has two stable LHP poles (plus one marginal rotor-angle mode at 0).'
      ],
      blocks: [
        b('fset', 'const', 'f_set', 40, 90, { val: 60 }),
        b('err', 'sum', 'Err', 200, 90, { signs: '+-' }),
        b('kp', 'gain', 'Kp', 350, 90, { K: 60 }),
        b('bias', 'const', 'Bias200', 350, 210, { val: 200 }),
        b('addb', 'sum', 'AddBias', 510, 100, { signs: '++' }),
        b('sat', 'sat', 'FuelLimit', 660, 100, { min: 0, max: 550 }),
        b('eng', 'lag', 'Engine', 820, 100, { K: 1, tau: 0.25, x0: 200 }),
        b('sw', 'swing', 'Swing', 1020, 120, { H: 2.5, D: 1.5, Prated: 500, fNom: 60, f0: 60, delta0: 0 }),
        b('pload', 'step', 'LoadStep', 820, 260, { init: 200, stepVal: 350, tStep: 2 }),
        b('scf', 'scope', 'FreqScope', 1240, 60, { title: 'Frequency (P-Only Sag)', unit: 'Hz', ch1: 'f (Hz)', ch2: 'f_set' }),
        b('scp', 'scope', 'PowerScope', 1240, 230, { title: 'Power (kW)', unit: 'kW', ch1: 'Pm (kW)', ch2: 'Pe (kW)' })
      ],
      wires: [
        w('w1', 'fset', 'out', 'err', 'in1'),
        w('w2', 'sw', 'f', 'err', 'in2'),
        w('w3', 'err', 'out', 'kp', 'in'),
        w('w4', 'kp', 'out', 'addb', 'in1'),
        w('w5', 'bias', 'out', 'addb', 'in2'),
        w('w6', 'addb', 'out', 'sat', 'in'),
        w('w7', 'sat', 'out', 'eng', 'in'),
        w('w8', 'eng', 'out', 'sw', 'Pm'),
        w('w9', 'pload', 'out', 'sw', 'Pe'),
        w('w10', 'sw', 'f', 'scf', 'in1'),
        w('w11', 'fset', 'out', 'scf', 'in2'),
        w('w12', 'eng', 'out', 'scp', 'in1'),
        w('w13', 'pload', 'out', 'scp', 'in2')
      ]
    },

    {
      id: 'L2B_pi',
      level: 'Level 2',
      name: 'L2B Solution: PI Isochronous Governor',
      sim: { T: 10, dt: 0.005 },
      goal: 'Observe how adding Integral action (Ki) eliminates steady-state frequency error after the load step.',
      predict: 'What happens to overshoot and settling time if you crank Ki from 50 up to 300? Check how the complex poles move toward the imaginary axis.',
      hints: [
        'At steady state, d(xi)/dt = Ki * e = 0 forces e = 0, so f returns to exactly 60.00 Hz.',
        'The integrator adds phase lag, turning the response underdamped (complex conjugate poles).'
      ],
      blocks: [
        b('fset', 'const', 'f_set', 50, 90, { val: 60 }),
        b('err', 'sum', 'Err', 230, 90, { signs: '+-' }),
        b('pi', 'pi', 'GovPI', 410, 80, { Kp: 80, Ki: 50, uMin: 0, uMax: 550, x0: 200, antiWindup: true }),
        b('eng', 'lag', 'Engine', 620, 90, { K: 1, tau: 0.25, x0: 200 }),
        b('sw', 'swing', 'Swing', 840, 110, { H: 2.5, D: 1.5, Prated: 500, fNom: 60, f0: 60, delta0: 0 }),
        b('pload', 'step', 'LoadStep', 620, 260, { init: 200, stepVal: 350, tStep: 2 }),
        b('scf', 'scope', 'FreqScope', 1070, 60, { title: 'Frequency (PI Isochronous)', unit: 'Hz', ch1: 'f (Hz)', ch2: 'f_set' }),
        b('scp', 'scope', 'PowerScope', 1070, 230, { title: 'Power (kW)', unit: 'kW', ch1: 'Pm (kW)', ch2: 'Pe (kW)' })
      ],
      wires: [
        w('w1', 'fset', 'out', 'err', 'in1'),
        w('w2', 'sw', 'f', 'err', 'in2'),
        w('w3', 'err', 'out', 'pi', 'e'),
        w('w4', 'pi', 'u', 'eng', 'in'),
        w('w5', 'eng', 'out', 'sw', 'Pm'),
        w('w6', 'pload', 'out', 'sw', 'Pe'),
        w('w7', 'sw', 'f', 'scf', 'in1'),
        w('w8', 'fset', 'out', 'scf', 'in2'),
        w('w9', 'eng', 'out', 'scp', 'in1'),
        w('w10', 'pload', 'out', 'scp', 'in2')
      ]
    },

    // =========================================================================
    // LEVEL 3: 2 Parallel Gensets (kW / Frequency)
    // =========================================================================
    {
      id: 'L3_challenge',
      level: 'Level 3',
      name: 'L3 Challenge: Parallel Genset kW Sharing',
      sim: { T: 12, dt: 0.005 },
      goal: 'Wire governors for G1 and G2 connected to the shared 2-Gen AC Bus. First test pure PI on both, then add kW droop (Rp = 0.005 Hz/kW) so both share the 400 -> 700 kW step equally.',
      predict: '1) Why do two pure-PI (isochronous) governors fight on a single bus? 2) With f_set = 61.0 Hz and Rp = 0.005 Hz/kW, what is fbus at 700 kW total load?',
      hints: [
        'For Droop: use Sum(+-) with in1 = f_set (61.0), in2 = Sum(++, f_i + Rp*P_i) where Gain Rp = 0.005.',
        'At 700 kW total, P1 = P2 = 350 kW, so f = 61.0 - 0.005*350 = 59.25 Hz.'
      ],
      blocks: [
        b('eng1', 'lag', 'Eng1', 500, 60, { K: 1, tau: 0.25, x0: 200 }),
        b('sw1', 'swing', 'Swing1', 720, 60, { H: 2.5, D: 1.5, Prated: 500, fNom: 60, f0: 60, delta0: 0 }),
        b('eng2', 'lag', 'Eng2', 500, 340, { K: 1, tau: 0.25, x0: 200 }),
        b('sw2', 'swing', 'Swing2', 720, 340, { H: 2.5, D: 1.5, Prated: 500, fNom: 60, f0: 60, delta0: 0 }),
        b('pload', 'step', 'Pload', 720, 210, { init: 400, stepVal: 700, tStep: 3 }),
        b('bus', 'bus2', 'ACBus', 960, 140, { X1: 0.25, X2: 0.25, Dsync: 25, Sbase: 500, Vnom: 480, fNom: 60, PloadDef: 400, QloadDef: 0 }),
        b('scf', 'scope', 'FreqScope', 1220, 60, { title: 'Bus Frequency', unit: 'Hz', ch1: 'fbus', ch2: 'f1', ch3: 'f2' }),
        b('scp', 'scope', 'PowerScope', 1220, 260, { title: 'Real Power Sharing', unit: 'kW', ch1: 'P1', ch2: 'P2', ch3: 'Pload' })
      ],
      wires: [
        w('w1', 'eng1', 'out', 'sw1', 'Pm'),
        w('w2', 'eng2', 'out', 'sw2', 'Pm'),
        w('w3', 'sw1', 'delta', 'bus', 'd1'),
        w('w4', 'sw1', 'f', 'bus', 'f1'),
        w('w5', 'sw2', 'delta', 'bus', 'd2'),
        w('w6', 'sw2', 'f', 'bus', 'f2'),
        w('w7', 'pload', 'out', 'bus', 'Pload'),
        w('w8', 'bus', 'P1', 'sw1', 'Pe'),
        w('w9', 'bus', 'P2', 'sw2', 'Pe'),
        w('w10', 'bus', 'fbus', 'scf', 'in1'),
        w('w11', 'sw1', 'f', 'scf', 'in2'),
        w('w12', 'sw2', 'f', 'scf', 'in3'),
        w('w13', 'bus', 'P1', 'scp', 'in1'),
        w('w14', 'bus', 'P2', 'scp', 'in2'),
        w('w15', 'pload', 'out', 'scp', 'in3')
      ]
    },

    {
      id: 'L3A_isoch_fight',
      level: 'Level 3',
      name: 'L3A Broken Demo: Pure-PI Governors Fighting',
      sim: { T: 25, dt: 0.005 },
      goal: 'See firsthand why two pure-PI (isochronous) governors CANNOT share a bus: a small 0.20 Hz offset drives G2 to hog the entire load while G1 slams to zero fuel / reverse power.',
      predict: 'Before running: with G1 f_set = 60.00 Hz and G2 f_set = 60.20 Hz, which generator hogs the load and what happens to the other one?',
      hints: [
        'G2 integrates positive error while pushing bus frequency above 60.00 Hz.',
        'G1 sees negative error (60.00 - f_bus < 0), winds its integrator down to 0, and absorbs damping/motoring power (P1 < 0).'
      ],
      blocks: [
        b('fs1', 'const', 'f_set1 (60.00)', 40, 60, { val: 60.0 }),
        b('err1', 'sum', 'Err1', 210, 60, { signs: '+-' }),
        b('pi1', 'pi', 'PI_1', 370, 50, { Kp: 80, Ki: 160, uMin: 0, uMax: 550, x0: 200, antiWindup: true }),
        b('eng1', 'lag', 'Eng1', 550, 60, { K: 1, tau: 0.25, x0: 200 }),
        b('sw1', 'swing', 'Swing1', 750, 60, { H: 2.5, D: 1.5, Prated: 500, fNom: 60, f0: 60, delta0: 0 }),

        b('fs2', 'const', 'f_set2 (60.20)', 40, 340, { val: 60.20 }),
        b('err2', 'sum', 'Err2', 210, 340, { signs: '+-' }),
        b('pi2', 'pi', 'PI_2', 370, 330, { Kp: 80, Ki: 160, uMin: 0, uMax: 550, x0: 200, antiWindup: true }),
        b('eng2', 'lag', 'Eng2', 550, 340, { K: 1, tau: 0.25, x0: 200 }),
        b('sw2', 'swing', 'Swing2', 750, 340, { H: 2.5, D: 1.5, Prated: 500, fNom: 60, f0: 60, delta0: 0 }),

        b('pload', 'step', 'Pload', 750, 200, { init: 400, stepVal: 500, tStep: 3 }),
        b('bus', 'bus2', 'ACBus', 990, 140, { X1: 0.25, X2: 0.25, Dsync: 25, Sbase: 500, Vnom: 480, fNom: 60, PloadDef: 400, QloadDef: 0 }),
        b('scf', 'scope', 'FreqScope', 1240, 60, { title: 'Bus Frequency (Fighting)', unit: 'Hz', ch1: 'fbus', ch2: 'f1', ch3: 'f2' }),
        b('scp', 'scope', 'PowerScope', 1240, 260, { title: 'Real Power (G2 Hogs, G1 Reverse Power)', unit: 'kW', ch1: 'P1', ch2: 'P2', ch3: 'Pload' })
      ],
      wires: [
        w('w1', 'fs1', 'out', 'err1', 'in1'),
        w('w2', 'sw1', 'f', 'err1', 'in2'),
        w('w3', 'err1', 'out', 'pi1', 'e'),
        w('w4', 'pi1', 'u', 'eng1', 'in'),
        w('w5', 'eng1', 'out', 'sw1', 'Pm'),

        w('w6', 'fs2', 'out', 'err2', 'in1'),
        w('w7', 'sw2', 'f', 'err2', 'in2'),
        w('w8', 'err2', 'out', 'pi2', 'e'),
        w('w9', 'pi2', 'u', 'eng2', 'in'),
        w('w10', 'eng2', 'out', 'sw2', 'Pm'),

        w('w11', 'sw1', 'delta', 'bus', 'd1'),
        w('w12', 'sw1', 'f', 'bus', 'f1'),
        w('w13', 'sw2', 'delta', 'bus', 'd2'),
        w('w14', 'sw2', 'f', 'bus', 'f2'),
        w('w15', 'pload', 'out', 'bus', 'Pload'),

        w('w16', 'bus', 'P1', 'sw1', 'Pe'),
        w('w17', 'bus', 'P2', 'sw2', 'Pe'),
        w('w18', 'bus', 'fbus', 'scf', 'in1'),
        w('w19', 'sw1', 'f', 'scf', 'in2'),
        w('w20', 'sw2', 'f', 'scf', 'in3'),
        w('w21', 'bus', 'P1', 'scp', 'in1'),
        w('w22', 'bus', 'P2', 'scp', 'in2'),
        w('w23', 'pload', 'out', 'scp', 'in3')
      ]
    },

    {
      id: 'L3B_droop',
      level: 'Level 3',
      name: 'L3B Solution: kW Frequency Droop',
      sim: { T: 12, dt: 0.005 },
      goal: 'Stabilize parallel kW sharing by adding frequency droop feedback (f + Rp*P, with Rp = 0.005 Hz/kW, f_set = 61.00 Hz).',
      predict: 'At 400 kW load, f = 60.00 Hz and P1 = P2 = 200 kW. When Pload steps to 700 kW at t = 3 s, where do P1, P2, and fbus settle?',
      hints: [
        'Each PI forces f + Rp*P = f_set at steady state, so f_bus = 61.00 - 0.005*350 = 59.25 Hz.',
        'Try changing G2 f_set to 61.25 Hz: notice how P2 increases by +50 kW and P1 drops by -50 kW without destabilizing!'
      ],
      blocks: [
        b('fs1', 'const', 'f_set1', 30, 50, { val: 61.0 }),
        b('rp1', 'gain', 'Rp1', 190, 150, { K: 0.005 }),
        b('fb1', 'sum', 'f1+Rp1*P1', 350, 130, { signs: '++' }),
        b('err1', 'sum', 'Err1', 500, 50, { signs: '+-' }),
        b('pi1', 'pi', 'PI_1', 650, 40, { Kp: 80, Ki: 50, uMin: 0, uMax: 550, x0: 200, antiWindup: true }),
        b('eng1', 'lag', 'Eng1', 830, 50, { K: 1, tau: 0.25, x0: 200 }),
        b('sw1', 'swing', 'Swing1', 1020, 50, { H: 2.5, D: 1.5, Prated: 500, fNom: 60, f0: 60, delta0: 0 }),

        b('fs2', 'const', 'f_set2', 30, 360, { val: 61.0 }),
        b('rp2', 'gain', 'Rp2', 190, 460, { K: 0.005 }),
        b('fb2', 'sum', 'f2+Rp2*P2', 350, 440, { signs: '++' }),
        b('err2', 'sum', 'Err2', 500, 360, { signs: '+-' }),
        b('pi2', 'pi', 'PI_2', 650, 350, { Kp: 80, Ki: 50, uMin: 0, uMax: 550, x0: 200, antiWindup: true }),
        b('eng2', 'lag', 'Eng2', 830, 360, { K: 1, tau: 0.25, x0: 200 }),
        b('sw2', 'swing', 'Swing2', 1020, 360, { H: 2.5, D: 1.5, Prated: 500, fNom: 60, f0: 60, delta0: 0 }),

        b('pload', 'step', 'Pload', 1020, 210, { init: 400, stepVal: 700, tStep: 3 }),
        b('bus', 'bus2', 'ACBus', 1240, 140, { X1: 0.25, X2: 0.25, Dsync: 25, Sbase: 500, Vnom: 480, fNom: 60, PloadDef: 400, QloadDef: 0 }),
        b('scf', 'scope', 'FreqScope', 1480, 60, { title: 'Bus Frequency (Droop)', unit: 'Hz', ch1: 'fbus', ch2: 'f1', ch3: 'f2' }),
        b('scp', 'scope', 'PowerScope', 1480, 260, { title: 'Real Power Sharing', unit: 'kW', ch1: 'P1', ch2: 'P2', ch3: 'Pload' })
      ],
      wires: [
        w('w1', 'fs1', 'out', 'err1', 'in1'),
        w('w2', 'sw1', 'f', 'fb1', 'in1'),
        w('w3', 'bus', 'P1', 'rp1', 'in'),
        w('w4', 'rp1', 'out', 'fb1', 'in2'),
        w('w5', 'fb1', 'out', 'err1', 'in2'),
        w('w6', 'err1', 'out', 'pi1', 'e'),
        w('w7', 'pi1', 'u', 'eng1', 'in'),
        w('w8', 'eng1', 'out', 'sw1', 'Pm'),

        w('w9', 'fs2', 'out', 'err2', 'in1'),
        w('w10', 'sw2', 'f', 'fb2', 'in1'),
        w('w11', 'bus', 'P2', 'rp2', 'in'),
        w('w12', 'rp2', 'out', 'fb2', 'in2'),
        w('w13', 'fb2', 'out', 'err2', 'in2'),
        w('w14', 'err2', 'out', 'pi2', 'e'),
        w('w15', 'pi2', 'u', 'eng2', 'in'),
        w('w16', 'eng2', 'out', 'sw2', 'Pm'),

        w('w17', 'sw1', 'delta', 'bus', 'd1'),
        w('w18', 'sw1', 'f', 'bus', 'f1'),
        w('w19', 'sw2', 'delta', 'bus', 'd2'),
        w('w20', 'sw2', 'f', 'bus', 'f2'),
        w('w21', 'pload', 'out', 'bus', 'Pload'),

        w('w22', 'bus', 'P1', 'sw1', 'Pe'),
        w('w23', 'bus', 'P2', 'sw2', 'Pe'),
        w('w24', 'bus', 'fbus', 'scf', 'in1'),
        w('w25', 'sw1', 'f', 'scf', 'in2'),
        w('w26', 'sw2', 'f', 'scf', 'in3'),
        w('w27', 'bus', 'P1', 'scp', 'in1'),
        w('w28', 'bus', 'P2', 'scp', 'in2'),
        w('w29', 'pload', 'out', 'scp', 'in3')
      ]
    },

    // =========================================================================
    // LEVEL 4: Parallel Gensets kW + AVR / kVAR Control
    // =========================================================================
    {
      id: 'L4_challenge',
      level: 'Level 4',
      name: 'L4 Challenge: Add AVR + kVAR Control',
      sim: { T: 12, dt: 0.005 },
      goal: 'kW droop is already wired (Pload = 500 kW). Now wire AVR loops into Exciter1 and Exciter2 (tau = 0.4 s) using reactive droop (Rq = 0.04 V/kVAR) to handle a 100 -> 300 kVAR load step.',
      predict: '1) If V_set1 = 490 V and V_set2 = 480 V with Rq = 0.04 V/kVAR, how much circulating kVAR flows between G1 and G2? 2) Does Qcirc depend on Qload?',
      hints: [
        'For Reactive Droop: feedback = Vbus + Rq*Q_i into Sum(+-) against V_set_i, then PI(Kp=1.5, Ki=4.0, uMin=300, uMax=700, x0=480) -> Exciter.',
        'Qcirc = (V_set1 - V_set2) / (2 * Rq) = 10 / 0.08 = 125 kVAR.'
      ],
      blocks: [
        // kW Governor 1
        b('fs1', 'const', 'f_set1', 30, 30, { val: 61.25 }),
        b('rp1', 'gain', 'Rp1', 180, 110, { K: 0.005 }),
        b('fb1', 'sum', 'f1+Rp1*P1', 330, 95, { signs: '++' }),
        b('err1', 'sum', 'Err_f1', 480, 30, { signs: '+-' }),
        b('pi1', 'pi', 'GovPI1', 630, 20, { Kp: 80, Ki: 50, uMin: 0, uMax: 550, x0: 250, antiWindup: true }),
        b('eng1', 'lag', 'Eng1', 800, 30, { K: 1, tau: 0.25, x0: 250 }),
        b('sw1', 'swing', 'Swing1', 980, 30, { H: 2.5, D: 1.5, Prated: 500, fNom: 60, f0: 60, delta0: 0 }),

        // kW Governor 2
        b('fs2', 'const', 'f_set2', 30, 240, { val: 61.25 }),
        b('rp2', 'gain', 'Rp2', 180, 320, { K: 0.005 }),
        b('fb2', 'sum', 'f2+Rp2*P2', 330, 305, { signs: '++' }),
        b('err2', 'sum', 'Err_f2', 480, 240, { signs: '+-' }),
        b('pi2', 'pi', 'GovPI2', 630, 230, { Kp: 80, Ki: 50, uMin: 0, uMax: 550, x0: 250, antiWindup: true }),
        b('eng2', 'lag', 'Eng2', 800, 240, { K: 1, tau: 0.25, x0: 250 }),
        b('sw2', 'swing', 'Swing2', 980, 240, { H: 2.5, D: 1.5, Prated: 500, fNom: 60, f0: 60, delta0: 0 }),

        // Exciters left open for AVR wiring
        b('exc1', 'lag', 'Exciter1', 800, 440, { K: 1, tau: 0.4, x0: 480 }),
        b('exc2', 'lag', 'Exciter2', 800, 560, { K: 1, tau: 0.4, x0: 480 }),

        // Loads & Bus
        b('pload', 'const', 'Pload500', 980, 420, { val: 500 }),
        b('qload', 'step', 'QloadStep', 980, 520, { init: 100, stepVal: 300, tStep: 4 }),
        b('bus', 'bus2', 'ACBus', 1200, 170, { X1: 0.25, X2: 0.25, Dsync: 25, Sbase: 500, Vnom: 480, fNom: 60, PloadDef: 500, QloadDef: 100 }),

        // Scopes
        b('scf', 'scope', 'FreqScope', 1460, 30, { title: 'Bus Frequency', unit: 'Hz', ch1: 'fbus' }),
        b('scp', 'scope', 'PowerScope', 1460, 200, { title: 'Real Power Sharing', unit: 'kW', ch1: 'P1', ch2: 'P2' }),
        b('scq', 'scope', 'VarScope', 1460, 370, { title: 'Voltage & Reactive Power', unit: 'V / kVAR', ch1: 'Vbus', ch2: 'Q1', ch3: 'Q2', ch4: 'Qcirc' })
      ],
      wires: [
        w('w1', 'fs1', 'out', 'err1', 'in1'),
        w('w2', 'sw1', 'f', 'fb1', 'in1'),
        w('w3', 'bus', 'P1', 'rp1', 'in'),
        w('w4', 'rp1', 'out', 'fb1', 'in2'),
        w('w5', 'fb1', 'out', 'err1', 'in2'),
        w('w6', 'err1', 'out', 'pi1', 'e'),
        w('w7', 'pi1', 'u', 'eng1', 'in'),
        w('w8', 'eng1', 'out', 'sw1', 'Pm'),

        w('w9', 'fs2', 'out', 'err2', 'in1'),
        w('w10', 'sw2', 'f', 'fb2', 'in1'),
        w('w11', 'bus', 'P2', 'rp2', 'in'),
        w('w12', 'rp2', 'out', 'fb2', 'in2'),
        w('w13', 'fb2', 'out', 'err2', 'in2'),
        w('w14', 'err2', 'out', 'pi2', 'e'),
        w('w15', 'pi2', 'u', 'eng2', 'in'),
        w('w16', 'eng2', 'out', 'sw2', 'Pm'),

        w('w17', 'sw1', 'delta', 'bus', 'd1'),
        w('w18', 'sw1', 'f', 'bus', 'f1'),
        w('w19', 'exc1', 'out', 'bus', 'E1'),
        w('w20', 'sw2', 'delta', 'bus', 'd2'),
        w('w21', 'sw2', 'f', 'bus', 'f2'),
        w('w22', 'exc2', 'out', 'bus', 'E2'),
        w('w23', 'pload', 'out', 'bus', 'Pload'),
        w('w24', 'qload', 'out', 'bus', 'Qload'),

        w('w25', 'bus', 'P1', 'sw1', 'Pe'),
        w('w26', 'bus', 'P2', 'sw2', 'Pe'),
        w('w27', 'bus', 'fbus', 'scf', 'in1'),
        w('w28', 'bus', 'P1', 'scp', 'in1'),
        w('w29', 'bus', 'P2', 'scp', 'in2'),
        w('w30', 'bus', 'Vbus', 'scq', 'in1'),
        w('w31', 'bus', 'Q1', 'scq', 'in2'),
        w('w32', 'bus', 'Q2', 'scq', 'in3'),
        w('w33', 'bus', 'Qcirc', 'scq', 'in4')
      ]
    },

    {
      id: 'L4A_avr_droop',
      level: 'Level 4',
      name: 'L4A Solution: AVR Droop + V_set Mismatch',
      sim: { T: 12, dt: 0.005 },
      goal: 'Matches your Generac diagram with coupled AC Bus physics: equal kW (250/250 kW) while V_set1 = 490 V vs V_set2 = 480 V produces 125 kVAR circulating reactive power.',
      predict: 'Watch Q2 before and after Qload steps from 100 to 300 kVAR: at light Qload, G2 absorbs G1 extra kVAR (Q2 < 0); at heavy Qload, both output positive kVAR yet Qcirc = (Q1-Q2)/2 stays 125 kVAR!',
      hints: [
        'Steady-state AVR droop: Vbus = V_set1 - Rq*Q1 = V_set2 - Rq*Q2 => Qcirc = (490 - 480)/(2*0.04) = 125 kVAR.',
        'Notice Vbus sags slightly when Qload increases because reactive droop trades voltage regulation for kVAR sharing.'
      ],
      blocks: [
        // kW Governor 1
        b('fs1', 'const', 'f_set1', 30, 30, { val: 61.25 }),
        b('rp1', 'gain', 'Rp1', 180, 110, { K: 0.005 }),
        b('fb1', 'sum', 'f1+Rp1*P1', 330, 95, { signs: '++' }),
        b('err1', 'sum', 'Err_f1', 480, 30, { signs: '+-' }),
        b('pi1', 'pi', 'GovPI1', 630, 20, { Kp: 80, Ki: 50, uMin: 0, uMax: 550, x0: 250, antiWindup: true }),
        b('eng1', 'lag', 'Eng1', 800, 30, { K: 1, tau: 0.25, x0: 250 }),
        b('sw1', 'swing', 'Swing1', 980, 30, { H: 2.5, D: 1.5, Prated: 500, fNom: 60, f0: 60, delta0: 0 }),

        // kW Governor 2
        b('fs2', 'const', 'f_set2', 30, 230, { val: 61.25 }),
        b('rp2', 'gain', 'Rp2', 180, 310, { K: 0.005 }),
        b('fb2', 'sum', 'f2+Rp2*P2', 330, 295, { signs: '++' }),
        b('err2', 'sum', 'Err_f2', 480, 230, { signs: '+-' }),
        b('pi2', 'pi', 'GovPI2', 630, 220, { Kp: 80, Ki: 50, uMin: 0, uMax: 550, x0: 250, antiWindup: true }),
        b('eng2', 'lag', 'Eng2', 800, 230, { K: 1, tau: 0.25, x0: 250 }),
        b('sw2', 'swing', 'Swing2', 980, 230, { H: 2.5, D: 1.5, Prated: 500, fNom: 60, f0: 60, delta0: 0 }),

        // AVR 1 (V_set = 490 V)
        b('vs1', 'const', 'V_set1 (490)', 30, 440, { val: 490 }),
        b('rq1', 'gain', 'Rq1', 180, 520, { K: 0.04 }),
        b('vfb1', 'sum', 'V+Rq*Q1', 330, 505, { signs: '++' }),
        b('verr1', 'sum', 'Err_V1', 480, 440, { signs: '+-' }),
        b('avr1', 'pi', 'AVR_PI1', 630, 430, { Kp: 2.0, Ki: 8.0, uMin: 300, uMax: 700, x0: 480, antiWindup: true }),
        b('exc1', 'lag', 'Exciter1', 800, 440, { K: 1, tau: 0.4, x0: 480 }),

        // AVR 2 (V_set = 480 V)
        b('vs2', 'const', 'V_set2 (480)', 30, 640, { val: 480 }),
        b('rq2', 'gain', 'Rq2', 180, 720, { K: 0.04 }),
        b('vfb2', 'sum', 'V+Rq*Q2', 330, 705, { signs: '++' }),
        b('verr2', 'sum', 'Err_V2', 480, 640, { signs: '+-' }),
        b('avr2', 'pi', 'AVR_PI2', 630, 630, { Kp: 2.0, Ki: 8.0, uMin: 300, uMax: 700, x0: 480, antiWindup: true }),
        b('exc2', 'lag', 'Exciter2', 800, 640, { K: 1, tau: 0.4, x0: 480 }),

        // Loads & Bus
        b('pload', 'const', 'Pload500', 980, 430, { val: 500 }),
        b('qload', 'step', 'QloadStep', 980, 550, { init: 100, stepVal: 300, tStep: 4 }),
        b('bus', 'bus2', 'ACBus', 1200, 210, { X1: 0.25, X2: 0.25, Dsync: 25, Sbase: 500, Vnom: 480, fNom: 60, PloadDef: 500, QloadDef: 100 }),

        // Scopes
        b('scf', 'scope', 'FreqScope', 1460, 40, { title: 'Bus Frequency', unit: 'Hz', ch1: 'fbus' }),
        b('scp', 'scope', 'PowerScope', 1460, 210, { title: 'Real Power Sharing', unit: 'kW', ch1: 'P1', ch2: 'P2' }),
        b('scq', 'scope', 'VarScope', 1460, 390, { title: 'Voltage & kVAR (Droop Mismatch)', unit: 'V / kVAR', ch1: 'Vbus', ch2: 'Q1', ch3: 'Q2', ch4: 'Qcirc' })
      ],
      wires: [
        // kW loop 1
        w('w1', 'fs1', 'out', 'err1', 'in1'),
        w('w2', 'sw1', 'f', 'fb1', 'in1'),
        w('w3', 'bus', 'P1', 'rp1', 'in'),
        w('w4', 'rp1', 'out', 'fb1', 'in2'),
        w('w5', 'fb1', 'out', 'err1', 'in2'),
        w('w6', 'err1', 'out', 'pi1', 'e'),
        w('w7', 'pi1', 'u', 'eng1', 'in'),
        w('w8', 'eng1', 'out', 'sw1', 'Pm'),
        // kW loop 2
        w('w9', 'fs2', 'out', 'err2', 'in1'),
        w('w10', 'sw2', 'f', 'fb2', 'in1'),
        w('w11', 'bus', 'P2', 'rp2', 'in'),
        w('w12', 'rp2', 'out', 'fb2', 'in2'),
        w('w13', 'fb2', 'out', 'err2', 'in2'),
        w('w14', 'err2', 'out', 'pi2', 'e'),
        w('w15', 'pi2', 'u', 'eng2', 'in'),
        w('w16', 'eng2', 'out', 'sw2', 'Pm'),
        // AVR loop 1
        w('w17', 'vs1', 'out', 'verr1', 'in1'),
        w('w18', 'bus', 'Vbus', 'vfb1', 'in1'),
        w('w19', 'bus', 'Q1', 'rq1', 'in'),
        w('w20', 'rq1', 'out', 'vfb1', 'in2'),
        w('w21', 'vfb1', 'out', 'verr1', 'in2'),
        w('w22', 'verr1', 'out', 'avr1', 'e'),
        w('w23', 'avr1', 'u', 'exc1', 'in'),
        // AVR loop 2
        w('w24', 'vs2', 'out', 'verr2', 'in1'),
        w('w25', 'bus', 'Vbus', 'vfb2', 'in1'),
        w('w26', 'bus', 'Q2', 'rq2', 'in'),
        w('w27', 'rq2', 'out', 'vfb2', 'in2'),
        w('w28', 'vfb2', 'out', 'verr2', 'in2'),
        w('w29', 'verr2', 'out', 'avr2', 'e'),
        w('w30', 'avr2', 'u', 'exc2', 'in'),
        // Bus connections
        w('w31', 'sw1', 'delta', 'bus', 'd1'),
        w('w32', 'sw1', 'f', 'bus', 'f1'),
        w('w33', 'exc1', 'out', 'bus', 'E1'),
        w('w34', 'sw2', 'delta', 'bus', 'd2'),
        w('w35', 'sw2', 'f', 'bus', 'f2'),
        w('w36', 'exc2', 'out', 'bus', 'E2'),
        w('w37', 'pload', 'out', 'bus', 'Pload'),
        w('w38', 'qload', 'out', 'bus', 'Qload'),
        w('w39', 'bus', 'P1', 'sw1', 'Pe'),
        w('w40', 'bus', 'P2', 'sw2', 'Pe'),
        // Scopes
        w('w41', 'bus', 'fbus', 'scf', 'in1'),
        w('w42', 'bus', 'P1', 'scp', 'in1'),
        w('w43', 'bus', 'P2', 'scp', 'in2'),
        w('w44', 'bus', 'Vbus', 'scq', 'in1'),
        w('w45', 'bus', 'Q1', 'scq', 'in2'),
        w('w46', 'bus', 'Q2', 'scq', 'in3'),
        w('w47', 'bus', 'Qcirc', 'scq', 'in4')
      ]
    },

    {
      id: 'L4B_ccc',
      level: 'Level 4',
      name: 'L4B Solution: Cross-Current Compensation (CCC)',
      sim: { T: 12, dt: 0.005 },
      goal: 'Eliminate voltage sag while keeping kVAR balanced using differential Cross-Current Compensation (feedback proportional to Qcirc = (Q1 - Q2)/2 instead of total Q).',
      predict: 'When Qload steps from 100 to 300 kVAR at t = 4 s, what happens to Vbus? Why does CCC keep Vbus flat at 480.0 V?',
      hints: [
        'Each AVR uses Sum(+--): e1 = V_set1 - Vbus - (+0.04)*Qcirc, e2 = V_set2 - Vbus - (-0.04)*Qcirc.',
        'Because total Q does not droop Vbus, Vbus recovers to 480.0 V while Qcirc is driven to 0 (Q1 = Q2).'
      ],
      blocks: [
        // kW Governor 1
        b('fs1', 'const', 'f_set1', 30, 30, { val: 61.25 }),
        b('rp1', 'gain', 'Rp1', 180, 110, { K: 0.005 }),
        b('fb1', 'sum', 'f1+Rp1*P1', 330, 95, { signs: '++' }),
        b('err1', 'sum', 'Err_f1', 480, 30, { signs: '+-' }),
        b('pi1', 'pi', 'GovPI1', 630, 20, { Kp: 80, Ki: 50, uMin: 0, uMax: 550, x0: 250, antiWindup: true }),
        b('eng1', 'lag', 'Eng1', 800, 30, { K: 1, tau: 0.25, x0: 250 }),
        b('sw1', 'swing', 'Swing1', 980, 30, { H: 2.5, D: 1.5, Prated: 500, fNom: 60, f0: 60, delta0: 0 }),

        // kW Governor 2
        b('fs2', 'const', 'f_set2', 30, 230, { val: 61.25 }),
        b('rp2', 'gain', 'Rp2', 180, 310, { K: 0.005 }),
        b('fb2', 'sum', 'f2+Rp2*P2', 330, 295, { signs: '++' }),
        b('err2', 'sum', 'Err_f2', 480, 230, { signs: '+-' }),
        b('pi2', 'pi', 'GovPI2', 630, 220, { Kp: 80, Ki: 50, uMin: 0, uMax: 550, x0: 250, antiWindup: true }),
        b('eng2', 'lag', 'Eng2', 800, 230, { K: 1, tau: 0.25, x0: 250 }),
        b('sw2', 'swing', 'Swing2', 980, 230, { H: 2.5, D: 1.5, Prated: 500, fNom: 60, f0: 60, delta0: 0 }),

        // AVR 1 with CCC (+Rq * Qcirc)
        b('vs1', 'const', 'V_set1 (480)', 30, 440, { val: 480 }),
        b('rq1', 'gain', '+Rq*Qcirc', 220, 520, { K: 0.04 }),
        b('verr1', 'sum', 'Err_V1', 450, 440, { signs: '+--' }),
        b('avr1', 'pi', 'AVR_PI1', 630, 430, { Kp: 2.0, Ki: 8.0, uMin: 300, uMax: 700, x0: 480, antiWindup: true }),
        b('exc1', 'lag', 'Exciter1', 800, 440, { K: 1, tau: 0.4, x0: 480 }),

        // AVR 2 with CCC (-Rq * Qcirc)
        b('vs2', 'const', 'V_set2 (480)', 30, 640, { val: 480 }),
        b('rq2', 'gain', '-Rq*Qcirc', 220, 720, { K: -0.04 }),
        b('verr2', 'sum', 'Err_V2', 450, 640, { signs: '+--' }),
        b('avr2', 'pi', 'AVR_PI2', 630, 630, { Kp: 2.0, Ki: 8.0, uMin: 300, uMax: 700, x0: 480, antiWindup: true }),
        b('exc2', 'lag', 'Exciter2', 800, 640, { K: 1, tau: 0.4, x0: 480 }),

        // Loads & Bus
        b('pload', 'const', 'Pload500', 980, 430, { val: 500 }),
        b('qload', 'step', 'QloadStep', 980, 550, { init: 100, stepVal: 300, tStep: 4 }),
        b('bus', 'bus2', 'ACBus', 1200, 210, { X1: 0.25, X2: 0.25, Dsync: 25, Sbase: 500, Vnom: 480, fNom: 60, PloadDef: 500, QloadDef: 100 }),

        // Scopes
        b('scf', 'scope', 'FreqScope', 1460, 40, { title: 'Bus Frequency', unit: 'Hz', ch1: 'fbus' }),
        b('scp', 'scope', 'PowerScope', 1460, 210, { title: 'Real Power Sharing', unit: 'kW', ch1: 'P1', ch2: 'P2' }),
        b('scq', 'scope', 'VarScope', 1460, 390, { title: 'Voltage & kVAR (Flat 480 V CCC)', unit: 'V / kVAR', ch1: 'Vbus', ch2: 'Q1', ch3: 'Q2', ch4: 'Qcirc' })
      ],
      wires: [
        // kW loop 1
        w('w1', 'fs1', 'out', 'err1', 'in1'),
        w('w2', 'sw1', 'f', 'fb1', 'in1'),
        w('w3', 'bus', 'P1', 'rp1', 'in'),
        w('w4', 'rp1', 'out', 'fb1', 'in2'),
        w('w5', 'fb1', 'out', 'err1', 'in2'),
        w('w6', 'err1', 'out', 'pi1', 'e'),
        w('w7', 'pi1', 'u', 'eng1', 'in'),
        w('w8', 'eng1', 'out', 'sw1', 'Pm'),
        // kW loop 2
        w('w9', 'fs2', 'out', 'err2', 'in1'),
        w('w10', 'sw2', 'f', 'fb2', 'in1'),
        w('w11', 'bus', 'P2', 'rp2', 'in'),
        w('w12', 'rp2', 'out', 'fb2', 'in2'),
        w('w13', 'fb2', 'out', 'err2', 'in2'),
        w('w14', 'err2', 'out', 'pi2', 'e'),
        w('w15', 'pi2', 'u', 'eng2', 'in'),
        w('w16', 'eng2', 'out', 'sw2', 'Pm'),
        // AVR 1 CCC
        w('w17', 'vs1', 'out', 'verr1', 'in1'),
        w('w18', 'bus', 'Vbus', 'verr1', 'in2'),
        w('w19', 'bus', 'Qcirc', 'rq1', 'in'),
        w('w20', 'rq1', 'out', 'verr1', 'in3'),
        w('w21', 'verr1', 'out', 'avr1', 'e'),
        w('w22', 'avr1', 'u', 'exc1', 'in'),
        // AVR 2 CCC
        w('w23', 'vs2', 'out', 'verr2', 'in1'),
        w('w24', 'bus', 'Vbus', 'verr2', 'in2'),
        w('w25', 'bus', 'Qcirc', 'rq2', 'in'),
        w('w26', 'rq2', 'out', 'verr2', 'in3'),
        w('w27', 'verr2', 'out', 'avr2', 'e'),
        w('w28', 'avr2', 'u', 'exc2', 'in'),
        // Bus connections
        w('w29', 'sw1', 'delta', 'bus', 'd1'),
        w('w30', 'sw1', 'f', 'bus', 'f1'),
        w('w31', 'exc1', 'out', 'bus', 'E1'),
        w('w32', 'sw2', 'delta', 'bus', 'd2'),
        w('w33', 'sw2', 'f', 'bus', 'f2'),
        w('w34', 'exc2', 'out', 'bus', 'E2'),
        w('w35', 'pload', 'out', 'bus', 'Pload'),
        w('w36', 'qload', 'out', 'bus', 'Qload'),
        w('w37', 'bus', 'P1', 'sw1', 'Pe'),
        w('w38', 'bus', 'P2', 'sw2', 'Pe'),
        // Scopes
        w('w39', 'bus', 'fbus', 'scf', 'in1'),
        w('w40', 'bus', 'P1', 'scp', 'in1'),
        w('w41', 'bus', 'P2', 'scp', 'in2'),
        w('w42', 'bus', 'Vbus', 'scq', 'in1'),
        w('w43', 'bus', 'Q1', 'scq', 'in2'),
        w('w44', 'bus', 'Q2', 'scq', 'in3'),
        w('w45', 'bus', 'Qcirc', 'scq', 'in4')
      ]
    }
  ];

  ControlLab.PRESETS = PRESETS;
})(typeof globalThis !== 'undefined' ? globalThis : window);
