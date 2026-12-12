(function (global) {
  'use strict';

  var ControlLab = (global.ControlLab = global.ControlLab || {});

  function compileGraph(model) {
    var BLOCKS = ControlLab.BLOCKS;
    var blocks = (model && model.blocks) || [];
    var wires = (model && model.wires) || [];

    var blockMap = Object.create(null);
    for (var i = 0; i < blocks.length; i++) {
      var b = blocks[i];
      if (!BLOCKS[b.type]) {
        return { ok: false, error: 'Unknown block type "' + b.type + '" on ' + (b.label || b.id) };
      }
      blockMap[b.id] = b;
    }

    // Build incoming wire lookup: targetKey = blockId + '::' + portId -> wire
    var incomingByBlock = Object.create(null);
    for (i = 0; i < blocks.length; i++) {
      incomingByBlock[blocks[i].id] = Object.create(null);
    }

    var validWires = [];
    for (i = 0; i < wires.length; i++) {
      var w = wires[i];
      if (!blockMap[w.fromBlock] || !blockMap[w.toBlock]) continue;
      if (incomingByBlock[w.toBlock][w.toPort]) {
        return {
          ok: false,
          error: 'Multiple wires connected to input ' + blockMap[w.toBlock].label + '.' + w.toPort
        };
      }
      incomingByBlock[w.toBlock][w.toPort] = w;
      validWires.push(w);
    }

    // Partition blocks into stateful non-feedthrough (outputs depend only on state x)
    // and direct-feedthrough blocks (outputs may depend on current inputs).
    var nonFeedthroughIds = [];
    var feedthroughIds = [];
    var stateOffsets = Object.create(null);
    var totalStates = 0;
    var stateMeta = [];

    for (i = 0; i < blocks.length; i++) {
      var blk = blocks[i];
      var def = BLOCKS[blk.type];
      stateOffsets[blk.id] = totalStates;
      for (var s = 0; s < def.numStates; s++) {
        var sName = (def.stateNames && def.stateNames[s]) || ('x' + s);
        stateMeta.push({
          index: totalStates + s,
          blockId: blk.id,
          label: blk.label || blk.id,
          stateName: sName,
          fullName: (blk.label || blk.id) + '.' + sName
        });
      }
      totalStates += def.numStates;
      if (def.feedthrough) {
        feedthroughIds.push(blk.id);
      } else {
        nonFeedthroughIds.push(blk.id);
      }
    }

    // Kahn topological sort on direct-feedthrough blocks only.
    // Edges from non-feedthrough blocks break cycles because their outputs depend only on x(t).
    var inDegree = Object.create(null);
    var adj = Object.create(null);
    var ftSet = Object.create(null);
    for (i = 0; i < feedthroughIds.length; i++) {
      var fid = feedthroughIds[i];
      ftSet[fid] = true;
      inDegree[fid] = 0;
      adj[fid] = [];
    }

    for (i = 0; i < validWires.length; i++) {
      var wire = validWires[i];
      if (ftSet[wire.fromBlock] && ftSet[wire.toBlock]) {
        adj[wire.fromBlock].push(wire.toBlock);
        inDegree[wire.toBlock]++;
      }
    }

    var queue = [];
    for (i = 0; i < feedthroughIds.length; i++) {
      if (inDegree[feedthroughIds[i]] === 0) {
        queue.push(feedthroughIds[i]);
      }
    }

    var feedthroughOrder = [];
    while (queue.length > 0) {
      var curr = queue.shift();
      feedthroughOrder.push(curr);
      var neighbors = adj[curr];
      for (var n = 0; n < neighbors.length; n++) {
        var nb = neighbors[n];
        inDegree[nb]--;
        if (inDegree[nb] === 0) {
          queue.push(nb);
        }
      }
    }

    if (feedthroughOrder.length < feedthroughIds.length) {
      var cycleNames = [];
      for (i = 0; i < feedthroughIds.length; i++) {
        if (inDegree[feedthroughIds[i]] > 0) {
          cycleNames.push(blockMap[feedthroughIds[i]].label || feedthroughIds[i]);
        }
      }
      return {
        ok: false,
        error: 'Algebraic loop detected among direct-feedthrough blocks: ' + cycleNames.join(' -> ') +
          '. Insert a stateful block (Integrator, 1st-Order Lag, or Swing) in the feedback path.'
      };
    }

    // Build readable ODE strings for each block
    var equations = [];
    for (i = 0; i < blocks.length; i++) {
      var bObj = blocks[i];
      var bDef = BLOCKS[bObj.type];
      var inMap = incomingByBlock[bObj.id];
      var inputNames = Object.create(null);
      var inPorts = ControlLab.getBlockInputPorts(bObj);
      for (var p = 0; p < inPorts.length; p++) {
        var pid = inPorts[p].id;
        var wIn = inMap[pid];
        if (wIn) {
          inputNames[pid] = (blockMap[wIn.fromBlock].label || wIn.fromBlock) + '.' + wIn.fromPort;
        }
      }
      if (typeof bDef.describeEquations === 'function') {
        var lines = bDef.describeEquations(bObj, inputNames);
        for (var l = 0; l < lines.length; l++) {
          equations.push({ blockId: bObj.id, category: bDef.category, text: lines[l] });
        }
      }
    }

    return {
      ok: true,
      blocks: blocks,
      blockMap: blockMap,
      wires: validWires,
      incomingByBlock: incomingByBlock,
      nonFeedthroughIds: nonFeedthroughIds,
      feedthroughOrder: feedthroughOrder,
      stateOffsets: stateOffsets,
      totalStates: totalStates,
      stateMeta: stateMeta,
      equations: equations
    };
  }

  function buildInitialState(compiled) {
    var BLOCKS = ControlLab.BLOCKS;
    var x0 = new Float64Array(compiled.totalStates);
    for (var i = 0; i < compiled.blocks.length; i++) {
      var b = compiled.blocks[i];
      var def = BLOCKS[b.type];
      if (def.numStates > 0) {
        var initArr = def.initState(b);
        var off = compiled.stateOffsets[b.id];
        for (var k = 0; k < def.numStates; k++) {
          x0[off + k] = initArr[k];
        }
      }
    }
    return x0;
  }

  function gatherInputs(blockId, compiled, outputsByBlock) {
    var u = Object.create(null);
    var inMap = compiled.incomingByBlock[blockId];
    for (var portId in inMap) {
      var w = inMap[portId];
      var srcOut = outputsByBlock[w.fromBlock];
      u[portId] = srcOut ? srcOut[w.fromPort] : 0;
    }
    return u;
  }

  function evaluateSystem(compiled, t, x) {
    var BLOCKS = ControlLab.BLOCKS;
    var outputsByBlock = Object.create(null);
    var dxdt = new Float64Array(compiled.totalStates);

    // 1. Evaluate outputs of all non-feedthrough stateful blocks (depend only on x)
    for (var i = 0; i < compiled.nonFeedthroughIds.length; i++) {
      var nid = compiled.nonFeedthroughIds[i];
      var nb = compiled.blockMap[nid];
      var ndef = BLOCKS[nb.type];
      var off = compiled.stateOffsets[nid];
      var xSlice = x.subarray(off, off + ndef.numStates);
      outputsByBlock[nid] = ndef.evaluateOutputs(nb, t, xSlice, {});
    }

    // 2. Evaluate feedthrough blocks in topological order
    for (i = 0; i < compiled.feedthroughOrder.length; i++) {
      var fid = compiled.feedthroughOrder[i];
      var fb = compiled.blockMap[fid];
      var fdef = BLOCKS[fb.type];
      var fOff = compiled.stateOffsets[fid];
      var fxSlice = fdef.numStates > 0 ? x.subarray(fOff, fOff + fdef.numStates) : [];
      var fu = gatherInputs(fid, compiled, outputsByBlock);
      outputsByBlock[fid] = fdef.evaluateOutputs(fb, t, fxSlice, fu);
      if (fdef.numStates > 0) {
        var fd = fdef.evaluateDerivatives(fb, t, fxSlice, fu);
        for (var k = 0; k < fdef.numStates; k++) {
          dxdt[fOff + k] = fd[k];
        }
      }
    }

    // 3. Evaluate derivatives of non-feedthrough stateful blocks
    for (i = 0; i < compiled.nonFeedthroughIds.length; i++) {
      var id = compiled.nonFeedthroughIds[i];
      var blk = compiled.blockMap[id];
      var def = BLOCKS[blk.type];
      if (def.numStates > 0) {
        var sOff = compiled.stateOffsets[id];
        var sSlice = x.subarray(sOff, sOff + def.numStates);
        var u = gatherInputs(id, compiled, outputsByBlock);
        var derivs = def.evaluateDerivatives(blk, t, sSlice, u);
        for (var m = 0; m < def.numStates; m++) {
          dxdt[sOff + m] = derivs[m];
        }
      }
    }

    return { dxdt: dxdt, outputsByBlock: outputsByBlock };
  }

  function computeJacobian(compiled, t, x) {
    var n = compiled.totalStates;
    var A = [];
    for (var i = 0; i < n; i++) {
      A.push(new Float64Array(n));
    }
    if (n === 0) return A;

    var xPert = new Float64Array(x);
    for (var j = 0; j < n; j++) {
      var scale = Math.max(Math.abs(x[j]), 1.0);
      var h = 1e-6 * scale;
      xPert[j] = x[j] + h;
      var fPlus = evaluateSystem(compiled, t, xPert).dxdt;
      xPert[j] = x[j] - h;
      var fMinus = evaluateSystem(compiled, t, xPert).dxdt;
      xPert[j] = x[j];
      var inv2h = 1 / (2 * h);
      for (var r = 0; r < n; r++) {
        A[r][j] = (fPlus[r] - fMinus[r]) * inv2h;
      }
    }
    return A;
  }

  // Real eigenvalues of an n x n matrix via Hessenberg reduction + double-shift Francis QR
  function solve2x2(a, b, c, d) {
    var tr = a + d;
    var det = a * d - b * c;
    var disc = tr * tr - 4 * det;
    if (disc >= 0) {
      var sq = Math.sqrt(disc);
      return [
        { re: 0.5 * (tr + sq), im: 0 },
        { re: 0.5 * (tr - sq), im: 0 }
      ];
    }
    var im = 0.5 * Math.sqrt(-disc);
    return [
      { re: 0.5 * tr, im: im },
      { re: 0.5 * tr, im: -im }
    ];
  }

  function toHessenberg(H, n) {
    for (var k = 0; k < n - 2; k++) {
      var scale = 0;
      for (var i = k + 1; i < n; i++) {
        scale += Math.abs(H[i][k]);
      }
      if (scale === 0) continue;

      var v = new Float64Array(n - k - 1);
      var norm2 = 0;
      for (i = k + 1; i < n; i++) {
        var val = H[i][k] / scale;
        v[i - k - 1] = val;
        norm2 += val * val;
      }
      var alpha = Math.sqrt(norm2);
      if (v[0] >= 0) alpha = -alpha;
      v[0] -= alpha;

      var vNorm2 = 0;
      for (i = 0; i < v.length; i++) vNorm2 += v[i] * v[i];
      if (vNorm2 < 1e-30) continue;
      var beta = 2 / vNorm2;

      // Apply H = (I - beta v v^T) H from left on rows k+1..n-1, cols k..n-1
      for (var j = k; j < n; j++) {
        var dot = 0;
        for (i = k + 1; i < n; i++) dot += v[i - k - 1] * H[i][j];
        var fac = beta * dot;
        for (i = k + 1; i < n; i++) H[i][j] -= fac * v[i - k - 1];
      }
      // Apply H = H (I - beta v v^T) from right on rows 0..n-1, cols k+1..n-1
      for (i = 0; i < n; i++) {
        var dotR = 0;
        for (j = k + 1; j < n; j++) dotR += H[i][j] * v[j - k - 1];
        var facR = beta * dotR;
        for (j = k + 1; j < n; j++) H[i][j] -= facR * v[j - k - 1];
      }
    }
  }

  function computeEigenvalues(A) {
    var n = A.length;
    if (n === 0) return [];
    if (n === 1) return [{ re: A[0][0], im: 0 }];
    if (n === 2) return solve2x2(A[0][0], A[0][1], A[1][0], A[1][1]);

    // Deep copy and balance gently via Frobenius norm scaling
    var H = [];
    for (var i = 0; i < n; i++) {
      H.push(Float64Array.from(A[i]));
    }

    // Simple balancing to improve accuracy across mixed Hz / rad / kW scales
    var D = new Float64Array(n);
    for (i = 0; i < n; i++) D[i] = 1;
    var converged = false;
    var iterBal = 0;
    while (!converged && iterBal < 20) {
      converged = true;
      iterBal++;
      for (i = 0; i < n; i++) {
        var r = 0, c = 0;
        for (var j = 0; j < n; j++) {
          if (i !== j) {
            c += Math.abs(H[j][i]);
            r += Math.abs(H[i][j]);
          }
        }
        if (c > 0 && r > 0) {
          var g = r / 2;
          var f = 1;
          var s = c + r;
          while (c < g) { f *= 2; c *= 4; }
          g = r * 2;
          while (c > g) { f /= 2; c /= 4; }
          if ((c + r) / f < 0.95 * s) {
            converged = false;
            g = 1 / f;
            D[i] *= f;
            for (j = 0; j < n; j++) H[i][j] *= g;
            for (j = 0; j < n; j++) H[j][i] *= f;
          }
        }
      }
    }

    toHessenberg(H, n);

    // Double-shift Francis QR iteration (Golub & Van Loan / EISPACK hqr)
    var norm = 0;
    for (i = 0; i < n; i++) {
      for (j = Math.max(0, i - 1); j < n; j++) {
        norm += Math.abs(H[i][j]);
      }
    }
    var eps = 2.220446049250313e-16;
    var eigs = [];
    var nn = n - 1;
    var tShift = 0;

    while (nn >= 0) {
      var iter = 0;
      var l;
      do {
        // Look for small subdiagonal element
        for (l = nn; l > 0; l--) {
          var sVal = Math.abs(H[l - 1][l - 1]) + Math.abs(H[l][l]);
          if (sVal === 0) sVal = norm;
          if (Math.abs(H[l][l - 1]) <= eps * sVal) {
            H[l][l - 1] = 0;
            break;
          }
        }

        if (l === nn) {
          eigs.push({ re: H[nn][nn] + tShift, im: 0 });
          nn--;
          break;
        } else if (l === nn - 1) {
          var pair = solve2x2(H[nn - 1][nn - 1], H[nn - 1][nn], H[nn][nn - 1], H[nn][nn]);
          eigs.push({ re: pair[0].re + tShift, im: pair[0].im });
          eigs.push({ re: pair[1].re + tShift, im: pair[1].im });
          nn -= 2;
          break;
        }

        if (iter === 30) {
          // Exceptional shift to break symmetry
          tShift += H[nn][nn];
          for (i = 0; i <= nn; i++) H[i][i] -= H[nn][nn];
          var sEx = Math.abs(H[nn][nn - 1]) + Math.abs(H[nn - 1][nn - 2]);
          var xEx = 0.75 * sEx;
          var yEx = xEx;
          var wEx = -0.4375 * sEx * sEx;
          performFrancisStep(H, l, nn, xEx, yEx, wEx);
          iter++;
          continue;
        }

        if (iter >= 80) {
          // Fallback: extract diagonal/2x2 if stubborn
          eigs.push({ re: H[nn][nn] + tShift, im: 0 });
          nn--;
          break;
        }

        var x0 = H[nn][nn];
        var y0 = H[nn - 1][nn - 1];
        var w0 = H[nn][nn - 1] * H[nn - 1][nn];
        if (iter === 10 || iter === 20) {
          tShift += x0;
          for (i = 0; i <= nn; i++) H[i][i] -= x0;
          var s10 = Math.abs(H[nn][nn - 1]) + Math.abs(H[nn - 1][nn - 2]);
          x0 = 0.75 * s10;
          y0 = x0;
          w0 = -0.4375 * s10 * s10;
        }
        performFrancisStep(H, l, nn, x0, y0, w0);
        iter++;
      } while (nn >= l);
    }

    return eigs;
  }

  function performFrancisStep(H, l, nn, x, y, w) {
    var m, k, i, j;
    var p = 0, q = 0, r = 0, s = 0;
    var eps = 2.220446049250313e-16;
    var nTotal = H.length;

    for (m = nn - 2; m >= l; m--) {
      var z = H[m][m];
      r = x - z;
      s = y - z;
      p = (r * s - w) / H[m + 1][m] + H[m][m + 1];
      q = H[m + 1][m + 1] - z - r - s;
      r = H[m + 2][m + 1];
      s = Math.abs(p) + Math.abs(q) + Math.abs(r);
      p /= s;
      q /= s;
      r /= s;
      if (m === l) break;
      var lhs = Math.abs(H[m][m - 1]) * (Math.abs(q) + Math.abs(r));
      var rhs = Math.abs(p) * (Math.abs(H[m - 1][m - 1]) + Math.abs(z) + Math.abs(H[m + 1][m + 1]));
      if (lhs <= eps * rhs) break;
    }

    for (i = m + 2; i <= nn; i++) {
      H[i][i - 2] = 0;
      if (i !== m + 2) H[i][i - 3] = 0;
    }

    for (k = m; k <= nn - 1; k++) {
      var notLast = k !== nn - 1;
      if (k !== m) {
        p = H[k][k - 1];
        q = H[k + 1][k - 1];
        r = notLast ? H[k + 2][k - 1] : 0;
        x = Math.abs(p) + Math.abs(q) + Math.abs(r);
        if (x === 0) continue;
        p /= x;
        q /= x;
        r /= x;
      }
      var sgn = p >= 0 ? 1 : -1;
      s = sgn * Math.sqrt(p * p + q * q + r * r);
      if (s !== 0) {
        if (k !== m) {
          H[k][k - 1] = -s * x;
        } else if (l !== m) {
          H[k][k - 1] = -H[k][k - 1];
        }
        p += s;
        x = p / s;
        y = q / s;
        var zVal = r / s;
        q /= p;
        r /= p;

        // Row modification
        for (j = k; j < nTotal; j++) {
          p = H[k][j] + q * H[k + 1][j];
          if (notLast) {
            p += r * H[k + 2][j];
            H[k + 2][j] -= p * zVal;
          }
          H[k + 1][j] -= p * y;
          H[k][j] -= p * x;
        }

        // Column modification
        var rowEnd = Math.min(nn, k + 3);
        for (i = 0; i <= rowEnd; i++) {
          p = x * H[i][k] + y * H[i][k + 1];
          if (notLast) {
            p += zVal * H[i][k + 2];
            H[i][k + 2] -= p * r;
          }
          H[i][k + 1] -= p * q;
          H[i][k] -= p;
        }
      }
    }
  }

  function analyzePoles(eigs) {
    var poles = eigs.map(function (e) {
      var re = Math.abs(e.re) < 1e-12 ? 0 : e.re;
      var im = Math.abs(e.im) < 1e-9 ? 0 : e.im;
      var wn = Math.hypot(re, im);
      var zeta = wn > 1e-9 ? -re / wn : 0;
      return { re: re, im: im, wn: wn, zeta: zeta };
    });
    poles.sort(function (a, b) {
      if (Math.abs(b.re - a.re) > 1e-6) return b.re - a.re;
      return b.im - a.im;
    });
    return poles;
  }

  function simulate(model, options) {
    var compiled = compileGraph(model);
    if (!compiled.ok) return compiled;

    var opts = options || {};
    var simCfg = model.sim || {};
    var T = Math.max(Number(opts.T !== undefined ? opts.T : simCfg.T) || 10, 0.05);
    var dt = Math.max(Number(opts.dt !== undefined ? opts.dt : simCfg.dt) || 0.005, 1e-4);
    var steps = Math.min(Math.round(T / dt), 200000);
    var maxSamples = 1200;
    var sampleStride = Math.max(1, Math.floor(steps / maxSamples));

    var x = buildInitialState(compiled);
    var n = compiled.totalStates;

    var scopes = [];
    var scopeMap = Object.create(null);
    for (var i = 0; i < compiled.blocks.length; i++) {
      var b = compiled.blocks[i];
      if (b.type === 'scope') {
        var inMap = compiled.incomingByBlock[b.id];
        var channels = [];
        for (var ch = 1; ch <= 4; ch++) {
          var pid = 'in' + ch;
          if (inMap[pid]) {
            channels.push({
              portId: pid,
              name: (b.params && b.params['ch' + ch]) || pid,
              data: []
            });
          }
        }
        var scObj = {
          blockId: b.id,
          label: b.label || b.id,
          title: (b.params && b.params.title) || b.label || 'Scope',
          unit: (b.params && b.params.unit) || '',
          channels: channels
        };
        scopes.push(scObj);
        scopeMap[b.id] = scObj;
      }
    }

    var times = [];
    var t = 0;
    var lastOutputs = null;
    var diverged = false;

    var k1, k2, k3, k4;
    var xTmp = new Float64Array(n);

    for (var step = 0; step <= steps; step++) {
      t = step * dt;
      var ev0 = evaluateSystem(compiled, t, x);
      lastOutputs = ev0.outputsByBlock;

      if (step % sampleStride === 0 || step === steps) {
        times.push(t);
        for (i = 0; i < scopes.length; i++) {
          var sc = scopes[i];
          var inWires = compiled.incomingByBlock[sc.blockId];
          for (var c = 0; c < sc.channels.length; c++) {
            var chInfo = sc.channels[c];
            var w = inWires[chInfo.portId];
            var v = w && lastOutputs[w.fromBlock] ? lastOutputs[w.fromBlock][w.fromPort] : 0;
            chInfo.data.push(v);
          }
        }
      }

      // Check for NaN / blowup
      for (i = 0; i < n; i++) {
        if (!Number.isFinite(x[i]) || Math.abs(x[i]) > 1e9) {
          diverged = true;
          break;
        }
      }
      if (diverged || step === steps) break;

      k1 = ev0.dxdt;
      for (i = 0; i < n; i++) xTmp[i] = x[i] + 0.5 * dt * k1[i];
      k2 = evaluateSystem(compiled, t + 0.5 * dt, xTmp).dxdt;

      for (i = 0; i < n; i++) xTmp[i] = x[i] + 0.5 * dt * k2[i];
      k3 = evaluateSystem(compiled, t + 0.5 * dt, xTmp).dxdt;

      for (i = 0; i < n; i++) xTmp[i] = x[i] + dt * k3[i];
      k4 = evaluateSystem(compiled, t + dt, xTmp).dxdt;

      for (i = 0; i < n; i++) {
        x[i] += (dt / 6) * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]);
      }
    }

    var poles = [];
    if (!diverged && n > 0) {
      try {
        var A = computeJacobian(compiled, t, x);
        var rawEigs = computeEigenvalues(A);
        poles = analyzePoles(rawEigs);
      } catch (err) {
        poles = [];
      }
    }

    return {
      ok: true,
      diverged: diverged,
      tEnd: t,
      times: times,
      scopes: scopes,
      finalState: Array.from(x),
      finalOutputs: lastOutputs,
      compiled: compiled,
      poles: poles
    };
  }

  ControlLab.compileGraph = compileGraph;
  ControlLab.simulate = simulate;
  ControlLab.computeJacobian = computeJacobian;
  ControlLab.computeEigenvalues = computeEigenvalues;
})(typeof globalThis !== 'undefined' ? globalThis : window);
