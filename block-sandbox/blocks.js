(function (global) {
  'use strict';

  var ControlLab = (global.ControlLab = global.ControlLab || {});

  function clamp(v, lo, hi) {
    if (v < lo) return lo;
    if (v > hi) return hi;
    return v;
  }

  function num(v, fallback) {
    var n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  }

  function fmt(v) {
    var n = Number(v);
    if (!Number.isFinite(n)) return '0';
    if (Math.abs(n) >= 1000 || (Math.abs(n) > 0 && Math.abs(n) < 0.01)) {
      return n.toPrecision(4);
    }
    return String(Number(n.toFixed(4)));
  }

  function getSumInputPorts(params) {
    var signs = String((params && params.signs) || '+-');
    var ports = [
      { id: 'in1', label: signs.charAt(0) || '+' },
      { id: 'in2', label: signs.charAt(1) || '-' }
    ];
    if (signs.length >= 3) {
      ports.push({ id: 'in3', label: signs.charAt(2) });
    }
    return ports;
  }

  var BLOCKS = {
    const: {
      type: 'const',
      name: 'Constant',
      category: 'source',
      feedthrough: true,
      numStates: 0,
      inputs: [],
      outputs: [{ id: 'out', label: 'out' }],
      defaultParams: { val: 1 },
      paramSchema: [
        { key: 'val', label: 'Value', type: 'number', step: 'any', tip: 'Constant output signal value' }
      ],
      initState: function () { return []; },
      evaluateOutputs: function (block, t, x, u) {
        return { out: num(block.params.val, 1) };
      },
      evaluateDerivatives: function () { return []; },
      describeEquations: function (block) {
        return [block.label + '.out = ' + fmt(num(block.params.val, 1))];
      }
    },

    step: {
      type: 'step',
      name: 'Step',
      category: 'source',
      feedthrough: true,
      numStates: 0,
      inputs: [],
      outputs: [{ id: 'out', label: 'out' }],
      defaultParams: { init: 0, stepVal: 1, tStep: 1 },
      paramSchema: [
        { key: 'init', label: 'Initial Value', type: 'number', step: 'any', tip: 'Output before tStep' },
        { key: 'stepVal', label: 'Step Value', type: 'number', step: 'any', tip: 'Output at t >= tStep' },
        { key: 'tStep', label: 'Step Time (s)', type: 'number', step: 'any', tip: 'Time when step occurs (s)' }
      ],
      initState: function () { return []; },
      evaluateOutputs: function (block, t) {
        var init = num(block.params.init, 0);
        var stepVal = num(block.params.stepVal, 1);
        var tStep = num(block.params.tStep, 1);
        return { out: t < tStep ? init : stepVal };
      },
      evaluateDerivatives: function () { return []; },
      describeEquations: function (block) {
        var p = block.params;
        return [
          block.label + '.out = (t < ' + fmt(num(p.tStep, 1)) + ') ? ' +
          fmt(num(p.init, 0)) + ' : ' + fmt(num(p.stepVal, 1))
        ];
      }
    },

    sum: {
      type: 'sum',
      name: 'Sum',
      category: 'control',
      feedthrough: true,
      numStates: 0,
      getInputs: function (block) {
        return getSumInputPorts(block && block.params);
      },
      inputs: [
        { id: 'in1', label: '+' },
        { id: 'in2', label: '-' }
      ],
      outputs: [{ id: 'out', label: 'out' }],
      defaultParams: { signs: '+-' },
      paramSchema: [
        {
          key: 'signs',
          label: 'Signs',
          type: 'select',
          options: ['+-', '++', '+--', '++-', '+-+'],
          tip: 'Sign pattern for inputs (2 or 3 ports)'
        }
      ],
      initState: function () { return []; },
      evaluateOutputs: function (block, t, x, u) {
        var signs = String((block.params && block.params.signs) || '+-');
        var total = 0;
        for (var i = 0; i < signs.length; i++) {
          var s = signs.charAt(i) === '-' ? -1 : 1;
          var val = num(u['in' + (i + 1)], 0);
          total += s * val;
        }
        return { out: total };
      },
      evaluateDerivatives: function () { return []; },
      describeEquations: function (block, inputNames) {
        var signs = String((block.params && block.params.signs) || '+-');
        var parts = [];
        for (var i = 0; i < signs.length; i++) {
          var ch = signs.charAt(i) === '-' ? '-' : '+';
          var sig = (inputNames && inputNames['in' + (i + 1)]) || '0';
          if (i === 0 && ch === '+') {
            parts.push(sig);
          } else {
            parts.push((i === 0 ? '-' : ' ' + ch + ' ') + sig);
          }
        }
        return [block.label + '.out = ' + parts.join('')];
      }
    },

    gain: {
      type: 'gain',
      name: 'Gain',
      category: 'control',
      feedthrough: true,
      numStates: 0,
      inputs: [{ id: 'in', label: 'in' }],
      outputs: [{ id: 'out', label: 'out' }],
      defaultParams: { K: 1 },
      paramSchema: [
        { key: 'K', label: 'Gain K', type: 'number', step: 'any', tip: 'Scalar multiplier K * in' }
      ],
      initState: function () { return []; },
      evaluateOutputs: function (block, t, x, u) {
        return { out: num(block.params.K, 1) * num(u.in, 0) };
      },
      evaluateDerivatives: function () { return []; },
      describeEquations: function (block, inputNames) {
        var src = (inputNames && inputNames.in) || '0';
        return [block.label + '.out = ' + fmt(num(block.params.K, 1)) + ' * (' + src + ')'];
      }
    },

    sat: {
      type: 'sat',
      name: 'Saturation',
      category: 'control',
      feedthrough: true,
      numStates: 0,
      inputs: [{ id: 'in', label: 'in' }],
      outputs: [{ id: 'out', label: 'out' }],
      defaultParams: { min: 0, max: 100 },
      paramSchema: [
        { key: 'min', label: 'Lower Limit', type: 'number', step: 'any', tip: 'Minimum clamped output' },
        { key: 'max', label: 'Upper Limit', type: 'number', step: 'any', tip: 'Maximum clamped output' }
      ],
      initState: function () { return []; },
      evaluateOutputs: function (block, t, x, u) {
        var lo = num(block.params.min, 0);
        var hi = num(block.params.max, 100);
        if (lo > hi) { var tmp = lo; lo = hi; hi = tmp; }
        return { out: clamp(num(u.in, 0), lo, hi) };
      },
      evaluateDerivatives: function () { return []; },
      describeEquations: function (block, inputNames) {
        var src = (inputNames && inputNames.in) || '0';
        return [
          block.label + '.out = clamp(' + src + ', ' +
          fmt(num(block.params.min, 0)) + ', ' + fmt(num(block.params.max, 100)) + ')'
        ];
      }
    },

    integrator: {
      type: 'integrator',
      name: 'Integrator 1/s',
      category: 'control',
      feedthrough: false,
      numStates: 1,
      stateNames: ['x'],
      inputs: [{ id: 'in', label: 'in' }],
      outputs: [{ id: 'out', label: 'out' }],
      defaultParams: { K: 1, x0: 0 },
      paramSchema: [
        { key: 'K', label: 'Gain K', type: 'number', step: 'any', tip: 'Integration gain: dx/dt = K * in' },
        { key: 'x0', label: 'Initial x0', type: 'number', step: 'any', tip: 'Initial state at t = 0' }
      ],
      initState: function (block) {
        return [num(block.params.x0, 0)];
      },
      evaluateOutputs: function (block, t, x) {
        return { out: x[0] };
      },
      evaluateDerivatives: function (block, t, x, u) {
        return [num(block.params.K, 1) * num(u.in, 0)];
      },
      describeEquations: function (block, inputNames) {
        var src = (inputNames && inputNames.in) || '0';
        return [
          'd(' + block.label + '.x)/dt = ' + fmt(num(block.params.K, 1)) + ' * (' + src + ')',
          block.label + '.out = ' + block.label + '.x'
        ];
      }
    },

    lag: {
      type: 'lag',
      name: '1st-Order Lag',
      category: 'plant',
      feedthrough: false,
      numStates: 1,
      stateNames: ['x'],
      inputs: [{ id: 'in', label: 'in' }],
      outputs: [{ id: 'out', label: 'out' }],
      defaultParams: { K: 1, tau: 0.5, x0: 0 },
      paramSchema: [
        { key: 'K', label: 'DC Gain K', type: 'number', step: 'any', tip: 'Steady-state gain K / (tau*s + 1)' },
        { key: 'tau', label: 'Time Const tau (s)', type: 'number', step: 'any', min: 0.0001, tip: 'Time constant in seconds (>= 1e-4)' },
        { key: 'x0', label: 'Initial x0', type: 'number', step: 'any', tip: 'Initial state at t = 0' }
      ],
      initState: function (block) {
        return [num(block.params.x0, 0)];
      },
      evaluateOutputs: function (block, t, x) {
        return { out: x[0] };
      },
      evaluateDerivatives: function (block, t, x, u) {
        var K = num(block.params.K, 1);
        var tau = Math.max(num(block.params.tau, 0.5), 1e-4);
        return [(K * num(u.in, 0) - x[0]) / tau];
      },
      describeEquations: function (block, inputNames) {
        var src = (inputNames && inputNames.in) || '0';
        var K = num(block.params.K, 1);
        var tau = Math.max(num(block.params.tau, 0.5), 1e-4);
        return [
          'd(' + block.label + '.x)/dt = (' + fmt(K) + ' * (' + src + ') - ' + block.label + '.x) / ' + fmt(tau)
        ];
      }
    },

    pi: {
      type: 'pi',
      name: 'PI Controller',
      category: 'control',
      feedthrough: true,
      numStates: 1,
      stateNames: ['xi'],
      inputs: [{ id: 'e', label: 'e' }],
      outputs: [{ id: 'u', label: 'u' }],
      defaultParams: { Kp: 10, Ki: 5, uMin: -1e6, uMax: 1e6, x0: 0, antiWindup: true },
      paramSchema: [
        { key: 'Kp', label: 'Proportional Kp', type: 'number', step: 'any', tip: 'Proportional gain on error e' },
        { key: 'Ki', label: 'Integral Ki', type: 'number', step: 'any', tip: 'Integral gain (1/s) on error e' },
        { key: 'uMin', label: 'uMin', type: 'number', step: 'any', tip: 'Lower output saturation limit' },
        { key: 'uMax', label: 'uMax', type: 'number', step: 'any', tip: 'Upper output saturation limit' },
        { key: 'x0', label: 'Initial Integrator x0', type: 'number', step: 'any', tip: 'Initial integrator state xi(0)' },
        { key: 'antiWindup', label: 'Anti-Windup', type: 'checkbox', tip: 'Freeze integrator when output saturates in same direction as error' }
      ],
      initState: function (block) {
        return [num(block.params.x0, 0)];
      },
      evaluateOutputs: function (block, t, x, u) {
        var Kp = num(block.params.Kp, 10);
        var uMin = num(block.params.uMin, -1e6);
        var uMax = num(block.params.uMax, 1e6);
        if (uMin > uMax) { var tmp = uMin; uMin = uMax; uMax = tmp; }
        var e = num(u.e, 0);
        var uRaw = Kp * e + x[0];
        return { u: clamp(uRaw, uMin, uMax) };
      },
      evaluateDerivatives: function (block, t, x, u) {
        var Kp = num(block.params.Kp, 10);
        var Ki = num(block.params.Ki, 5);
        var uMin = num(block.params.uMin, -1e6);
        var uMax = num(block.params.uMax, 1e6);
        if (uMin > uMax) { var tmp = uMin; uMin = uMax; uMax = tmp; }
        var antiWindup = block.params.antiWindup !== false;
        var e = num(u.e, 0);
        var uRaw = Kp * e + x[0];
        if (antiWindup && ((uRaw > uMax && e > 0) || (uRaw < uMin && e < 0))) {
          return [0];
        }
        return [Ki * e];
      },
      describeEquations: function (block, inputNames) {
        var src = (inputNames && inputNames.e) || '0';
        var p = block.params;
        return [
          block.label + '.u = clamp(' + fmt(num(p.Kp, 10)) + ' * (' + src + ') + ' + block.label + '.xi, ' +
          fmt(num(p.uMin, -1e6)) + ', ' + fmt(num(p.uMax, 1e6)) + ')',
          'd(' + block.label + '.xi)/dt = ' + fmt(num(p.Ki, 5)) + ' * (' + src + ')' +
          (p.antiWindup !== false ? '  [anti-windup]' : '')
        ];
      }
    },

    swing: {
      type: 'swing',
      name: 'Swing / Inertia',
      category: 'plant',
      feedthrough: false,
      numStates: 2,
      stateNames: ['dw', 'delta'],
      inputs: [
        { id: 'Pm', label: 'Pm (kW)' },
        { id: 'Pe', label: 'Pe (kW)' }
      ],
      outputs: [
        { id: 'f', label: 'f (Hz)' },
        { id: 'delta', label: 'delta (rad)' }
      ],
      defaultParams: { H: 2.5, D: 1.5, Prated: 500, fNom: 60, f0: 60, delta0: 0 },
      paramSchema: [
        { key: 'H', label: 'Inertia H (s)', type: 'number', step: 'any', min: 0.05, tip: 'Inertia constant H in seconds' },
        { key: 'D', label: 'Damping D (pu)', type: 'number', step: 'any', tip: 'Mechanical/load damping coefficient in pu' },
        { key: 'Prated', label: 'Rated Power (kW)', type: 'number', step: 'any', min: 1, tip: 'Machine power base in kW' },
        { key: 'fNom', label: 'Nominal Freq (Hz)', type: 'number', step: 'any', min: 1, tip: 'Nominal frequency (60 Hz)' },
        { key: 'f0', label: 'Initial Freq f0 (Hz)', type: 'number', step: 'any', tip: 'Initial frequency at t = 0' },
        { key: 'delta0', label: 'Initial Angle delta0', type: 'number', step: 'any', tip: 'Initial rotor angle in rad at t = 0' }
      ],
      initState: function (block) {
        var fNom = Math.max(num(block.params.fNom, 60), 1);
        var f0 = num(block.params.f0, fNom);
        var delta0 = num(block.params.delta0, 0);
        return [(f0 - fNom) / fNom, delta0];
      },
      evaluateOutputs: function (block, t, x) {
        var fNom = Math.max(num(block.params.fNom, 60), 1);
        return {
          f: fNom * (1 + x[0]),
          delta: x[1]
        };
      },
      evaluateDerivatives: function (block, t, x, u) {
        var H = Math.max(num(block.params.H, 2.5), 1e-3);
        var D = num(block.params.D, 1.5);
        var Prated = Math.max(num(block.params.Prated, 500), 1e-3);
        var fNom = Math.max(num(block.params.fNom, 60), 1);
        var Pm = num(u.Pm, 0);
        var Pe = num(u.Pe, 0);
        var dw = x[0];
        return [
          ((Pm - Pe) / Prated - D * dw) / (2 * H),
          2 * Math.PI * fNom * dw
        ];
      },
      describeEquations: function (block, inputNames) {
        var pm = (inputNames && inputNames.Pm) || '0';
        var pe = (inputNames && inputNames.Pe) || '0';
        var H = Math.max(num(block.params.H, 2.5), 1e-3);
        var D = num(block.params.D, 1.5);
        var Prated = Math.max(num(block.params.Prated, 500), 1e-3);
        var fNom = Math.max(num(block.params.fNom, 60), 1);
        return [
          'd(' + block.label + '.dw)/dt = ((' + pm + ' - ' + pe + ')/' + fmt(Prated) + ' - ' + fmt(D) + '*' + block.label + '.dw) / (2*' + fmt(H) + ')',
          'd(' + block.label + '.delta)/dt = 2*pi*' + fmt(fNom) + '*' + block.label + '.dw'
        ];
      }
    },

    bus2: {
      type: 'bus2',
      name: '2-Gen AC Bus',
      category: 'plant',
      feedthrough: true,
      numStates: 0,
      inputs: [
        { id: 'd1', label: 'd1 (rad)' },
        { id: 'f1', label: 'f1 (Hz)' },
        { id: 'E1', label: 'E1 (V)' },
        { id: 'd2', label: 'd2 (rad)' },
        { id: 'f2', label: 'f2 (Hz)' },
        { id: 'E2', label: 'E2 (V)' },
        { id: 'Pload', label: 'Pload (kW)' },
        { id: 'Qload', label: 'Qload (kVAR)' }
      ],
      outputs: [
        { id: 'P1', label: 'P1 (kW)' },
        { id: 'P2', label: 'P2 (kW)' },
        { id: 'Q1', label: 'Q1 (kVAR)' },
        { id: 'Q2', label: 'Q2 (kVAR)' },
        { id: 'Vbus', label: 'Vbus (V)' },
        { id: 'fbus', label: 'fbus (Hz)' },
        { id: 'Qcirc', label: 'Qcirc (kVAR)' }
      ],
      defaultParams: {
        X1: 0.25,
        X2: 0.25,
        Dsync: 25,
        Sbase: 500,
        Vnom: 480,
        fNom: 60,
        PloadDef: 400,
        QloadDef: 0
      },
      paramSchema: [
        { key: 'X1', label: 'Gen 1 Reactance X1 (pu)', type: 'number', step: 'any', min: 0.01, tip: 'Gen 1 synchronous/transient reactance in pu' },
        { key: 'X2', label: 'Gen 2 Reactance X2 (pu)', type: 'number', step: 'any', min: 0.01, tip: 'Gen 2 synchronous/transient reactance in pu' },
        { key: 'Dsync', label: 'Sync Damping Dsync (pu)', type: 'number', step: 'any', min: 0, tip: 'Damper-winding synchronizing power coefficient' },
        { key: 'Sbase', label: 'Base MVA/kVA (Sbase)', type: 'number', step: 'any', min: 1, tip: 'System apparent power base in kVA' },
        { key: 'Vnom', label: 'Nominal Voltage (V)', type: 'number', step: 'any', min: 1, tip: 'Nominal bus voltage in Volts' },
        { key: 'fNom', label: 'Nominal Freq (Hz)', type: 'number', step: 'any', min: 1, tip: 'Nominal system frequency in Hz' },
        { key: 'PloadDef', label: 'Default Pload (kW)', type: 'number', step: 'any', tip: 'Used when Pload port is unwired' },
        { key: 'QloadDef', label: 'Default Qload (kVAR)', type: 'number', step: 'any', tip: 'Used when Qload port is unwired' }
      ],
      initState: function () { return []; },
      evaluateOutputs: function (block, t, x, u) {
        var p = block.params;
        var X1 = Math.max(num(p.X1, 0.25), 1e-4);
        var X2 = Math.max(num(p.X2, 0.25), 1e-4);
        var Dsync = Math.max(num(p.Dsync, 25), 0);
        var Sbase = Math.max(num(p.Sbase, 500), 1e-3);
        var Vnom = Math.max(num(p.Vnom, 480), 1e-3);
        var fNom = Math.max(num(p.fNom, 60), 1e-3);
        var PloadDef = num(p.PloadDef, 400);
        var QloadDef = num(p.QloadDef, 0);

        var d1 = u.d1 !== undefined ? num(u.d1, 0) : 0;
        var d2 = u.d2 !== undefined ? num(u.d2, 0) : 0;
        var f1 = u.f1 !== undefined ? num(u.f1, fNom) : fNom;
        var f2 = u.f2 !== undefined ? num(u.f2, fNom) : fNom;
        var E1 = u.E1 !== undefined ? num(u.E1, Vnom) : Vnom;
        var E2 = u.E2 !== undefined ? num(u.E2, Vnom) : Vnom;
        var Pload = u.Pload !== undefined ? num(u.Pload, PloadDef) : PloadDef;
        var Qload = u.Qload !== undefined ? num(u.Qload, QloadDef) : QloadDef;

        var e1 = E1 / Vnom;
        var e2 = E2 / Vnom;
        var pL = Pload / Sbase;
        var qL = Qload / Sbase;

        var E1re = e1 * Math.cos(d1);
        var E1im = e1 * Math.sin(d1);
        var E2re = e2 * Math.cos(d2);
        var E2im = e2 * Math.sin(d2);

        var invX1 = 1 / X1;
        var invX2 = 1 / X2;
        var Nre = E1re * invX1 + E2re * invX2;
        var Nim = E1im * invX1 + E2im * invX2;

        var V2 = 1.0;
        var Vbre = 1.0;
        var Vbim = 0.0;

        for (var k = 0; k < 5; k++) {
          var V2eff = Math.max(V2, 0.36);
          var GL = pL / V2eff;
          var BL = qL / V2eff;
          var DenRe = invX1 + invX2 + BL;
          var DenIm = GL;
          var denMag2 = DenRe * DenRe + DenIm * DenIm;
          if (denMag2 < 1e-12) denMag2 = 1e-12;
          Vbre = (Nre * DenRe + Nim * DenIm) / denMag2;
          Vbim = (Nim * DenRe - Nre * DenIm) / denMag2;
          V2 = Vbre * Vbre + Vbim * Vbim;
        }

        // I1 = (E1c - Vb) / (j * X1) = ((E1im - Vbim) - j*(E1re - Vbre)) / X1
        var I1re = (E1im - Vbim) * invX1;
        var I1im = -(E1re - Vbre) * invX1;
        var I2re = (E2im - Vbim) * invX2;
        var I2im = -(E2re - Vbre) * invX2;

        // S = Vb * conj(I) = (Vbre*Ire + Vbim*Iim) + j*(Vbim*Ire - Vbre*Iim)
        var P1pu = Vbre * I1re + Vbim * I1im;
        var Q1pu = Vbim * I1re - Vbre * I1im;
        var P2pu = Vbre * I2re + Vbim * I2im;
        var Q2pu = Vbim * I2re - Vbre * I2im;

        var Pdamp = Dsync * ((f1 - f2) / fNom);

        var P1 = (P1pu + Pdamp) * Sbase;
        var P2 = (P2pu - Pdamp) * Sbase;
        var Q1 = Q1pu * Sbase;
        var Q2 = Q2pu * Sbase;
        var Vbus = Math.sqrt(Math.max(V2, 0)) * Vnom;
        var fbus = (f1 * invX1 + f2 * invX2) / (invX1 + invX2);
        var Qcirc = (Q1 - Q2) / 2;

        return {
          P1: P1,
          P2: P2,
          Q1: Q1,
          Q2: Q2,
          Vbus: Vbus,
          fbus: fbus,
          Qcirc: Qcirc
        };
      },
      evaluateDerivatives: function () { return []; },
      describeEquations: function (block) {
        var p = block.params;
        return [
          block.label + ': Phasor KCL across X1=' + fmt(num(p.X1, 0.25)) + ' pu, X2=' + fmt(num(p.X2, 0.25)) + ' pu, Sbase=' + fmt(num(p.Sbase, 500)) + ' kVA',
          '  P1,P2 = Re(Vb*I*) +/- Dsync*(f1-f2)/fNom;  Qcirc = (Q1 - Q2)/2'
        ];
      }
    },

    scope: {
      type: 'scope',
      name: 'Scope',
      category: 'sink',
      feedthrough: true,
      numStates: 0,
      inputs: [
        { id: 'in1', label: 'ch1' },
        { id: 'in2', label: 'ch2' },
        { id: 'in3', label: 'ch3' },
        { id: 'in4', label: 'ch4' }
      ],
      outputs: [],
      defaultParams: {
        title: 'Scope',
        unit: '',
        ch1: 'ch1',
        ch2: 'ch2',
        ch3: 'ch3',
        ch4: 'ch4'
      },
      paramSchema: [
        { key: 'title', label: 'Subplot Title', type: 'text', tip: 'Heading displayed on this Scope plot' },
        { key: 'unit', label: 'Y-Axis Unit', type: 'text', tip: 'Unit label (e.g., Hz, kW, V, kVAR)' },
        { key: 'ch1', label: 'Channel 1 Name', type: 'text', tip: 'Legend label for in1' },
        { key: 'ch2', label: 'Channel 2 Name', type: 'text', tip: 'Legend label for in2' },
        { key: 'ch3', label: 'Channel 3 Name', type: 'text', tip: 'Legend label for in3' },
        { key: 'ch4', label: 'Channel 4 Name', type: 'text', tip: 'Legend label for in4' }
      ],
      initState: function () { return []; },
      evaluateOutputs: function () { return {}; },
      evaluateDerivatives: function () { return []; },
      describeEquations: function (block) {
        return [block.label + ' ("' + (block.params.title || 'Scope') + '") records wired channels'];
      }
    }
  };

  function getBlockInputPorts(block) {
    var def = BLOCKS[block.type];
    if (!def) return [];
    if (typeof def.getInputs === 'function') {
      return def.getInputs(block);
    }
    return def.inputs || [];
  }

  function getBlockOutputPorts(block) {
    var def = BLOCKS[block.type];
    if (!def) return [];
    return def.outputs || [];
  }

  ControlLab.BLOCKS = BLOCKS;
  ControlLab.getBlockInputPorts = getBlockInputPorts;
  ControlLab.getBlockOutputPorts = getBlockOutputPorts;
  ControlLab.clamp = clamp;
})(typeof globalThis !== 'undefined' ? globalThis : window);
