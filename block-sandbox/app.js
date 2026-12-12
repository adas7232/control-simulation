(function (global) {
  'use strict';

  var ControlLab = global.ControlLab;
  var BLOCKS = ControlLab.BLOCKS;
  var PRESETS = ControlLab.PRESETS;

  var TRACE_COLORS = ['#2563eb', '#dc2626', '#059669', '#d97706'];

  var PALETTE_GROUPS = [
    { title: 'Sources', types: ['const', 'step'] },
    { title: 'Math & Control', types: ['sum', 'gain', 'sat', 'integrator', 'pi'] },
    { title: 'Plant & Bus', types: ['lag', 'swing', 'bus2'] },
    { title: 'Outputs', types: ['scope'] }
  ];

  var state = {
    presetId: 'L1_solution',
    model: null,
    selectedBlockId: null,
    selectedWireId: null,
    pendingWireSource: null, // { blockId, portId }
    dragWire: null,          // { fromBlock, fromPort, x1, y1, x2, y2 }
    draggingBlock: null,     // { blockId, startMouseX, startMouseY, origX, origY }
    zoom: 1,
    lastResult: null,
    ghostResult: null,
    hoverTime: null,
    nextIdNum: 1
  };

  var els = {};

  function $(id) {
    return document.getElementById(id);
  }

  function cloneDeep(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function uid(prefix) {
    state.nextIdNum += 1;
    return prefix + '_' + Date.now().toString(36).slice(-4) + '_' + state.nextIdNum;
  }

  function formatNum(v) {
    var n = Number(v);
    if (!Number.isFinite(n)) return 'NaN';
    if (Math.abs(n) >= 10000 || (Math.abs(n) > 0 && Math.abs(n) < 0.001)) {
      return n.toExponential(2);
    }
    return String(Number(n.toFixed(3)));
  }

  function blockCategoryClass(type) {
    if (type === 'bus2') return 'bus';
    return BLOCKS[type] ? BLOCKS[type].category : 'control';
  }

  function summarizeBlock(block) {
    var p = block.params || {};
    switch (block.type) {
      case 'const': return 'val = ' + formatNum(p.val);
      case 'step': return formatNum(p.init) + ' -> ' + formatNum(p.stepVal) + ' @ ' + formatNum(p.tStep) + 's';
      case 'sum': return 'signs: ' + (p.signs || '+-');
      case 'gain': return 'K = ' + formatNum(p.K);
      case 'sat': return '[' + formatNum(p.min) + ', ' + formatNum(p.max) + ']';
      case 'integrator': return 'K=' + formatNum(p.K) + ' x0=' + formatNum(p.x0);
      case 'lag': return 'K=' + formatNum(p.K) + ' tau=' + formatNum(p.tau) + 's';
      case 'pi': return 'Kp=' + formatNum(p.Kp) + ' Ki=' + formatNum(p.Ki);
      case 'swing': return 'H=' + formatNum(p.H) + 's D=' + formatNum(p.D);
      case 'bus2': return 'X=' + formatNum(p.X1) + '/' + formatNum(p.X2) + ' pu';
      case 'scope': return p.title || 'Scope';
      default: return '';
    }
  }

  function initDomRefs() {
    els.presetSelect = $('presetSelect');
    els.btnResetPreset = $('btnResetPreset');
    els.simT = $('simT');
    els.simDt = $('simDt');
    els.btnRun = $('btnRun');
    els.chkGhost = $('chkGhost');
    els.btnZoomOut = $('btnZoomOut');
    els.btnZoomIn = $('btnZoomIn');
    els.btnFitView = $('btnFitView');
    els.zoomLabel = $('zoomLabel');
    els.btnExport = $('btnExport');
    els.btnImport = $('btnImport');
    els.fileImport = $('fileImport');

    els.challengeBadge = $('challengeBadge');
    els.challengeGoal = $('challengeGoal');
    els.challengePredict = $('challengePredict');
    els.challengeHints = $('challengeHints');
    els.btnToggleHints = $('btnToggleHints');
    els.paletteContainer = $('paletteContainer');

    els.statusBanner = $('statusBanner');
    els.canvasViewport = $('canvasViewport');
    els.canvasStage = $('canvasStage');
    els.wireSvg = $('wireSvg');
    els.wireLayer = $('wireLayer');
    els.tempWire = $('tempWire');
    els.blockLayer = $('blockLayer');
    els.wireHint = $('wireHint');

    els.inspectorBody = $('inspectorBody');
    els.splaneCanvas = $('splaneCanvas');
    els.polesTableWrap = $('polesTableWrap');
    els.equationsList = $('equationsList');

    els.scopeSummary = $('scopeSummary');
    els.cursorReadout = $('cursorReadout');
    els.scopeGrid = $('scopeGrid');
  }

  function populatePresets() {
    var groups = Object.create(null);
    PRESETS.forEach(function (p) {
      if (!groups[p.level]) groups[p.level] = [];
      groups[p.level].push(p);
    });
    els.presetSelect.innerHTML = '';
    Object.keys(groups).forEach(function (lvl) {
      var og = document.createElement('optgroup');
      og.label = lvl;
      groups[lvl].forEach(function (p) {
        var opt = document.createElement('option');
        opt.value = p.id;
        opt.textContent = p.name;
        og.appendChild(opt);
      });
      els.presetSelect.appendChild(og);
    });
    els.presetSelect.value = state.presetId;
  }

  function populatePalette() {
    els.paletteContainer.innerHTML = '';
    PALETTE_GROUPS.forEach(function (grp) {
      var title = document.createElement('div');
      title.className = 'palette-group-title';
      title.textContent = grp.title;
      els.paletteContainer.appendChild(title);

      var grid = document.createElement('div');
      grid.className = 'palette-grid';
      grp.types.forEach(function (type) {
        var def = BLOCKS[type];
        var btn = document.createElement('button');
        btn.className = 'palette-btn';
        btn.dataset.cat = blockCategoryClass(type);
        btn.title = 'Add ' + def.name + ' to canvas';
        btn.innerHTML =
          '<span class="palette-name">' + def.name + '</span>' +
          '<span class="palette-sub">' + (def.numStates ? def.numStates + ' ODE state' + (def.numStates > 1 ? 's' : '') : 'Algebraic') + '</span>';
        btn.addEventListener('click', function () {
          addBlockToCenter(type);
        });
        grid.appendChild(btn);
      });
      els.paletteContainer.appendChild(grid);
    });
  }

  function loadPreset(presetId) {
    var preset = PRESETS.find(function (p) { return p.id === presetId; }) || PRESETS[0];
    state.presetId = preset.id;
    els.presetSelect.value = preset.id;
    state.model = {
      sim: cloneDeep(preset.sim || { T: 10, dt: 0.005 }),
      blocks: cloneDeep(preset.blocks || []),
      wires: cloneDeep(preset.wires || [])
    };
    state.selectedBlockId = null;
    state.selectedWireId = null;
    state.pendingWireSource = null;
    state.lastResult = null;
    state.ghostResult = null;
    state.hoverTime = null;

    els.simT.value = state.model.sim.T;
    els.simDt.value = state.model.sim.dt;

    // Update challenge card
    els.challengeBadge.textContent = preset.level;
    els.challengeGoal.textContent = preset.goal || '';
    els.challengePredict.textContent = preset.predict || '';
    els.challengeHints.innerHTML = '';
    (preset.hints || []).forEach(function (h) {
      var li = document.createElement('li');
      li.textContent = h;
      els.challengeHints.appendChild(li);
    });
    els.challengeHints.classList.add('hidden');
    els.btnToggleHints.textContent = 'Show Hints';

    hideStatus();
    renderAll();
    fitDiagramView();
    if (state.model.blocks.length > 0) {
      runSimulation();
    } else {
      updateAnalysisTab();
      renderScopes();
    }
  }

  function addBlockToCenter(type) {
    var def = BLOCKS[type];
    if (!def) return;
    var vp = els.canvasViewport;
    var cx = (vp.scrollLeft + vp.clientWidth * 0.4) / state.zoom;
    var cy = (vp.scrollTop + vp.clientHeight * 0.35) / state.zoom;
    var count = state.model.blocks.filter(function (b) { return b.type === type; }).length + 1;
    var blk = {
      id: uid(type),
      type: type,
      label: def.name.split(' ')[0] + count,
      x: Math.max(20, Math.round(cx / 10) * 10),
      y: Math.max(20, Math.round(cy / 10) * 10),
      params: cloneDeep(def.defaultParams)
    };
    state.model.blocks.push(blk);
    state.selectedBlockId = blk.id;
    state.selectedWireId = null;
    renderAll();
    updateAnalysisTab();
  }

  function showStatus(msg, isOk) {
    els.statusBanner.textContent = msg;
    els.statusBanner.classList.remove('hidden', 'ok');
    if (isOk) els.statusBanner.classList.add('ok');
  }

  function hideStatus() {
    els.statusBanner.classList.add('hidden');
  }

  function getConnectedPortsSet() {
    var set = Object.create(null);
    state.model.wires.forEach(function (w) {
      set[w.fromBlock + '::out::' + w.fromPort] = true;
      set[w.toBlock + '::in::' + w.toPort] = true;
    });
    return set;
  }

  function renderBlocks() {
    els.blockLayer.innerHTML = '';
    var connected = getConnectedPortsSet();

    state.model.blocks.forEach(function (blk) {
      var def = BLOCKS[blk.type];
      if (!def) return;
      var node = document.createElement('div');
      node.className = 'block-node' + (state.selectedBlockId === blk.id ? ' selected' : '');
      node.dataset.blockId = blk.id;
      node.style.left = blk.x + 'px';
      node.style.top = blk.y + 'px';

      var header = document.createElement('div');
      header.className = 'block-header cat-' + blockCategoryClass(blk.type);
      header.innerHTML = '<span>' + escapeHtml(blk.label || blk.id) + '</span><span class="block-type-tag">' + escapeHtml(def.name) + '</span>';

      header.addEventListener('mousedown', function (e) {
        if (e.button !== 0) return;
        e.stopPropagation();
        selectBlock(blk.id);
        var pt = clientToStage(e.clientX, e.clientY);
        state.draggingBlock = {
          blockId: blk.id,
          startX: pt.x,
          startY: pt.y,
          origX: blk.x,
          origY: blk.y
        };
      });

      node.addEventListener('mousedown', function (e) {
        e.stopPropagation();
        selectBlock(blk.id);
      });

      var body = document.createElement('div');
      body.className = 'block-body';

      var inCol = document.createElement('div');
      inCol.className = 'ports-col ports-in';
      ControlLab.getBlockInputPorts(blk).forEach(function (port) {
        var row = document.createElement('div');
        row.className = 'port-row';
        var dot = document.createElement('span');
        dot.className = 'port-dot in-dot' + (connected[blk.id + '::in::' + port.id] ? ' connected' : '');
        dot.dataset.blockId = blk.id;
        dot.dataset.portId = port.id;
        dot.dataset.dir = 'in';
        dot.title = 'Input: ' + port.label;

        dot.addEventListener('mouseup', function (e) {
          e.stopPropagation();
          if (state.dragWire) {
            finishWire(state.dragWire.fromBlock, state.dragWire.fromPort, blk.id, port.id);
            cancelDragWire();
          }
        });

        dot.addEventListener('click', function (e) {
          e.stopPropagation();
          if (state.pendingWireSource) {
            finishWire(state.pendingWireSource.blockId, state.pendingWireSource.portId, blk.id, port.id);
            state.pendingWireSource = null;
            updateWireHint();
            renderBlocks();
          }
        });

        var lbl = document.createElement('span');
        lbl.className = 'port-label';
        lbl.textContent = port.label;
        row.appendChild(dot);
        row.appendChild(lbl);
        inCol.appendChild(row);
      });

      var outCol = document.createElement('div');
      outCol.className = 'ports-col ports-out';
      ControlLab.getBlockOutputPorts(blk).forEach(function (port) {
        var row = document.createElement('div');
        row.className = 'port-row';
        var lbl = document.createElement('span');
        lbl.className = 'port-label';
        lbl.textContent = port.label;

        var dot = document.createElement('span');
        var isPending = state.pendingWireSource && state.pendingWireSource.blockId === blk.id && state.pendingWireSource.portId === port.id;
        dot.className = 'port-dot out-dot' +
          (connected[blk.id + '::out::' + port.id] ? ' connected' : '') +
          (isPending ? ' pending-source' : '');
        dot.dataset.blockId = blk.id;
        dot.dataset.portId = port.id;
        dot.dataset.dir = 'out';
        dot.title = 'Output: ' + port.label + ' (drag or click to wire)';

        dot.addEventListener('mousedown', function (e) {
          if (e.button !== 0) return;
          e.stopPropagation();
          var pos = getPortPosition(blk.id, port.id, 'out');
          state.dragWire = {
            fromBlock: blk.id,
            fromPort: port.id,
            x1: pos.x,
            y1: pos.y,
            x2: pos.x,
            y2: pos.y,
            moved: false
          };
        });

        dot.addEventListener('click', function (e) {
          e.stopPropagation();
          if (state.pendingWireSource && state.pendingWireSource.blockId === blk.id && state.pendingWireSource.portId === port.id) {
            state.pendingWireSource = null;
          } else {
            state.pendingWireSource = { blockId: blk.id, portId: port.id };
          }
          updateWireHint();
          renderBlocks();
        });

        row.appendChild(lbl);
        row.appendChild(dot);
        outCol.appendChild(row);
      });

      body.appendChild(inCol);
      body.appendChild(outCol);

      var summary = document.createElement('div');
      summary.className = 'block-summary';
      summary.textContent = summarizeBlock(blk);

      node.appendChild(header);
      node.appendChild(body);
      node.appendChild(summary);
      els.blockLayer.appendChild(node);
    });
  }

  function getPortPosition(blockId, portId, dir) {
    var dot = els.blockLayer.querySelector(
      '.port-dot[data-block-id="' + CSS.escape(blockId) + '"][data-port-id="' + CSS.escape(portId) + '"][data-dir="' + dir + '"]'
    );
    if (!dot) return { x: 0, y: 0 };
    var dotRect = dot.getBoundingClientRect();
    var stageRect = els.canvasStage.getBoundingClientRect();
    return {
      x: (dotRect.left + dotRect.width * 0.5 - stageRect.left) / state.zoom,
      y: (dotRect.top + dotRect.height * 0.5 - stageRect.top) / state.zoom
    };
  }

  function makeWirePath(x1, y1, x2, y2) {
    var dx = Math.abs(x2 - x1);
    var offset = Math.max(40, Math.min(180, dx * 0.48));
    if (x2 < x1 + 20) {
      // Feedback loop: curve gently below or above if needed, keeping smooth bezier
      offset = Math.max(70, Math.min(180, dx * 0.35 + 60));
    }
    return 'M ' + x1 + ' ' + y1 + ' C ' + (x1 + offset) + ' ' + y1 + ', ' + (x2 - offset) + ' ' + y2 + ', ' + x2 + ' ' + y2;
  }

  function renderWires() {
    els.wireLayer.innerHTML = '';
    var finals = state.lastResult && state.lastResult.ok ? state.lastResult.finalOutputs : null;

    state.model.wires.forEach(function (w) {
      var p1 = getPortPosition(w.fromBlock, w.fromPort, 'out');
      var p2 = getPortPosition(w.toBlock, w.toPort, 'in');
      var d = makeWirePath(p1.x, p1.y, p2.x, p2.y);

      var g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      g.setAttribute('class', 'wire-group' + (state.selectedWireId === w.id ? ' selected' : ''));

      var hit = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      hit.setAttribute('class', 'wire-hit');
      hit.setAttribute('d', d);
      hit.addEventListener('click', function (e) {
        e.stopPropagation();
        selectWire(w.id);
      });

      var path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('class', 'wire-path');
      path.setAttribute('d', d);
      path.setAttribute('marker-end', state.selectedWireId === w.id ? 'url(#arrowSelected)' : 'url(#arrowDefault)');

      g.appendChild(hit);
      g.appendChild(path);

      if (finals && finals[w.fromBlock] && finals[w.fromBlock][w.fromPort] !== undefined) {
        var val = finals[w.fromBlock][w.fromPort];
        var txt = document.createElementNS('http://www.w3.org/2000/svg', 'text');
        txt.setAttribute('class', 'wire-val-pill');
        txt.setAttribute('x', ((p1.x + p2.x) * 0.5).toFixed(1));
        txt.setAttribute('y', ((p1.y + p2.y) * 0.5 - 5).toFixed(1));
        txt.setAttribute('text-anchor', 'middle');
        txt.textContent = formatNum(val);
        g.appendChild(txt);
      }

      els.wireLayer.appendChild(g);
    });
  }

  function renderAll() {
    renderBlocks();
    renderWires();
    renderInspector();
  }

  function finishWire(fromBlock, fromPort, toBlock, toPort) {
    if (fromBlock === toBlock && !BLOCKS[fromBlock]) return;
    // Remove any existing wire targeting the same input port
    state.model.wires = state.model.wires.filter(function (w) {
      return !(w.toBlock === toBlock && w.toPort === toPort);
    });
    var newWire = {
      id: uid('w'),
      fromBlock: fromBlock,
      fromPort: fromPort,
      toBlock: toBlock,
      toPort: toPort
    };
    state.model.wires.push(newWire);
    state.selectedWireId = newWire.id;
    state.selectedBlockId = null;
    renderAll();
    updateAnalysisTab();
  }

  function cancelDragWire() {
    state.dragWire = null;
    els.tempWire.classList.add('hidden');
  }

  function updateWireHint() {
    if (state.pendingWireSource) {
      var b = state.model.blocks.find(function (x) { return x.id === state.pendingWireSource.blockId; });
      els.wireHint.textContent = 'Wiring from ' + (b ? b.label : '') + '.' + state.pendingWireSource.portId + ' — click any input port (Esc to cancel)';
    } else {
      els.wireHint.textContent = '';
    }
  }

  function selectBlock(blockId) {
    state.selectedBlockId = blockId;
    state.selectedWireId = null;
    document.querySelectorAll('.tab-btn').forEach(function (b) {
      b.classList.toggle('active', b.dataset.tab === 'inspector');
    });
    document.querySelectorAll('.tab-content').forEach(function (c) {
      c.classList.toggle('active', c.id === 'tabInspector');
    });
    renderInspector();
    // Lightweight selection class update without destroying DOM during drag
    var nodes = els.blockLayer.querySelectorAll('.block-node');
    nodes.forEach(function (n) {
      n.classList.toggle('selected', n.dataset.blockId === blockId);
    });
    renderWires();
  }

  function selectWire(wireId) {
    state.selectedWireId = wireId;
    state.selectedBlockId = null;
    renderAll();
  }

  function deleteSelected() {
    if (state.selectedBlockId) {
      var bid = state.selectedBlockId;
      state.model.blocks = state.model.blocks.filter(function (b) { return b.id !== bid; });
      state.model.wires = state.model.wires.filter(function (w) { return w.fromBlock !== bid && w.toBlock !== bid; });
      state.selectedBlockId = null;
      renderAll();
      updateAnalysisTab();
    } else if (state.selectedWireId) {
      var wid = state.selectedWireId;
      state.model.wires = state.model.wires.filter(function (w) { return w.id !== wid; });
      state.selectedWireId = null;
      renderAll();
      updateAnalysisTab();
    }
  }

  function renderInspector() {
    var body = els.inspectorBody;
    body.innerHTML = '';

    if (state.selectedWireId) {
      var wire = state.model.wires.find(function (w) { return w.id === state.selectedWireId; });
      if (wire) {
        var bFrom = state.model.blocks.find(function (b) { return b.id === wire.fromBlock; });
        var bTo = state.model.blocks.find(function (b) { return b.id === wire.toBlock; });
        var info = document.createElement('div');
        info.innerHTML =
          '<div class="insp-field"><div class="insp-label">Selected Wire</div>' +
          '<div><code>' + escapeHtml((bFrom ? bFrom.label : wire.fromBlock) + '.' + wire.fromPort) + '</code> &rarr; <code>' +
          escapeHtml((bTo ? bTo.label : wire.toBlock) + '.' + wire.toPort) + '</code></div></div>';
        body.appendChild(info);

        var delBtn = document.createElement('button');
        delBtn.className = 'btn btn-danger';
        delBtn.textContent = 'Delete Wire';
        delBtn.addEventListener('click', deleteSelected);
        body.appendChild(delBtn);
        return;
      }
    }

    if (!state.selectedBlockId) {
      body.innerHTML =
        '<div class="inspector-empty">' +
        '<p><b>Click a block or wire</b> to edit its parameters.</p>' +
        '<p><b>Workflow tip:</b> Predict what will happen first, adjust one gain or time constant at a time, and keep <b>Ghost Compare</b> checked so you can compare the new trace against your previous run.</p>' +
        '<p><b>Shortcuts:</b><br>&bull; <code>Ctrl+Enter</code> — Run simulation<br>&bull; <code>Del / Backspace</code> — Delete selected block or wire<br>&bull; <code>Esc</code> — Cancel pending wire</p>' +
        '</div>';
      return;
    }

    var blk = state.model.blocks.find(function (b) { return b.id === state.selectedBlockId; });
    if (!blk) return;
    var def = BLOCKS[blk.type];

    // Label editor
    var lblField = document.createElement('div');
    lblField.className = 'insp-field';
    lblField.innerHTML = '<div class="insp-label"><span>Block Label</span><span class="panel-hint">' + escapeHtml(def.name) + '</span></div>';
    var lblInput = document.createElement('input');
    lblInput.className = 'insp-input';
    lblInput.value = blk.label || '';
    lblInput.addEventListener('input', function () {
      blk.label = lblInput.value;
      var headerSpan = els.blockLayer.querySelector('.block-node[data-block-id="' + CSS.escape(blk.id) + '"] .block-header span');
      if (headerSpan) headerSpan.textContent = blk.label;
      updateAnalysisTab();
    });
    lblField.appendChild(lblInput);
    body.appendChild(lblField);

    // Parameter editors
    (def.paramSchema || []).forEach(function (schema) {
      var field = document.createElement('div');
      field.className = 'insp-field';

      if (schema.type === 'checkbox') {
        var row = document.createElement('label');
        row.className = 'insp-check-row';
        var chk = document.createElement('input');
        chk.type = 'checkbox';
        chk.checked = blk.params[schema.key] !== false;
        chk.addEventListener('change', function () {
          blk.params[schema.key] = chk.checked;
          refreshBlockNodeAndAnalysis(blk);
        });
        row.appendChild(chk);
        row.appendChild(document.createTextNode(schema.label));
        field.appendChild(row);
      } else {
        var lab = document.createElement('div');
        lab.className = 'insp-label';
        lab.textContent = schema.label;
        field.appendChild(lab);

        if (schema.type === 'select') {
          var sel = document.createElement('select');
          sel.className = 'insp-select';
          schema.options.forEach(function (optVal) {
            var o = document.createElement('option');
            o.value = optVal;
            o.textContent = optVal;
            sel.appendChild(o);
          });
          sel.value = blk.params[schema.key] || schema.options[0];
          sel.addEventListener('change', function () {
            blk.params[schema.key] = sel.value;
            // Remove dangling in3 wire if signs shrunk to 2 chars
            if (blk.type === 'sum' && sel.value.length < 3) {
              state.model.wires = state.model.wires.filter(function (w) {
                return !(w.toBlock === blk.id && w.toPort === 'in3');
              });
            }
            renderAll();
            updateAnalysisTab();
          });
          field.appendChild(sel);
        } else {
          var inp = document.createElement('input');
          inp.className = 'insp-input';
          inp.type = schema.type === 'number' ? 'number' : 'text';
          if (schema.step) inp.step = schema.step;
          if (schema.min !== undefined) inp.min = schema.min;
          inp.value = blk.params[schema.key] !== undefined ? blk.params[schema.key] : '';
          inp.addEventListener('input', function () {
            if (schema.type === 'number') {
              var n = Number(inp.value);
              if (Number.isFinite(n)) blk.params[schema.key] = n;
            } else {
              blk.params[schema.key] = inp.value;
            }
            refreshBlockNodeAndAnalysis(blk);
          });
          field.appendChild(inp);
        }
      }

      if (schema.tip) {
        var tip = document.createElement('div');
        tip.className = 'insp-tip';
        tip.textContent = schema.tip;
        field.appendChild(tip);
      }
      body.appendChild(field);
    });

    var delWrap = document.createElement('div');
    delWrap.style.marginTop = '14px';
    var delBtn = document.createElement('button');
    delBtn.className = 'btn btn-danger';
    delBtn.textContent = 'Delete Block';
    delBtn.addEventListener('click', deleteSelected);
    delWrap.appendChild(delBtn);
    body.appendChild(delWrap);
  }

  function refreshBlockNodeAndAnalysis(blk) {
    var sumEl = els.blockLayer.querySelector('.block-node[data-block-id="' + CSS.escape(blk.id) + '"] .block-summary');
    if (sumEl) sumEl.textContent = summarizeBlock(blk);
    updateAnalysisTab();
  }

  function runSimulation() {
    var T = Math.max(Number(els.simT.value) || 10, 0.05);
    var dt = Math.max(Number(els.simDt.value) || 0.005, 0.0001);
    state.model.sim = { T: T, dt: dt };

    if (els.chkGhost.checked && state.lastResult && state.lastResult.ok && !state.lastResult.diverged) {
      state.ghostResult = state.lastResult;
    } else if (!els.chkGhost.checked) {
      state.ghostResult = null;
    }

    var res = ControlLab.simulate(state.model, { T: T, dt: dt });
    state.lastResult = res;

    if (!res.ok) {
      showStatus(res.error, false);
      els.scopeSummary.textContent = 'Compile Error — see banner above';
      updateAnalysisTab();
      renderScopes();
      return;
    }

    if (res.diverged) {
      showStatus('Simulation diverged / unstable (values exceeded 1e9) around t = ' + res.tEnd.toFixed(3) + ' s.', false);
    } else {
      showStatus('Simulated ' + res.compiled.totalStates + ' ODE state(s) to t = ' + res.tEnd.toFixed(2) + ' s cleanly.', true);
    }

    els.scopeSummary.textContent =
      res.compiled.totalStates + ' ODE states | ' +
      res.scopes.length + ' scope(s) | T = ' + res.tEnd.toFixed(2) + ' s';

    renderWires();
    updateAnalysisTab();
    renderScopes();
  }

  function updateAnalysisTab() {
    var compiled = ControlLab.compileGraph(state.model);
    els.equationsList.innerHTML = '';

    if (!compiled.ok) {
      var errDiv = document.createElement('div');
      errDiv.className = 'eq-line';
      errDiv.style.borderLeftColor = '#dc2626';
      errDiv.textContent = compiled.error;
      els.equationsList.appendChild(errDiv);
      drawSPlane([]);
      els.polesTableWrap.innerHTML = '';
      return;
    }

    if (compiled.equations.length === 0) {
      var emptyDiv = document.createElement('div');
      emptyDiv.className = 'eq-line';
      emptyDiv.textContent = 'No blocks on canvas yet.';
      els.equationsList.appendChild(emptyDiv);
    } else {
      compiled.equations.forEach(function (eq) {
        var d = document.createElement('div');
        d.className = 'eq-line cat-' + eq.category;
        d.textContent = eq.text;
        els.equationsList.appendChild(d);
      });
    }

    var poles = (state.lastResult && state.lastResult.ok) ? state.lastResult.poles : [];
    drawSPlane(poles);
    renderPolesTable(poles);
  }

  function drawSPlane(poles) {
    var canvas = els.splaneCanvas;
    var ctx = canvas.getContext('2d');
    var W = canvas.width;
    var H = canvas.height;
    ctx.clearRect(0, 0, W, H);

    var maxRe = 2;
    var minRe = -6;
    var maxIm = 4;
    poles.forEach(function (p) {
      if (p.re > maxRe - 0.5) maxRe = p.re + 1;
      if (p.re < minRe + 0.5) minRe = p.re - 1;
      if (Math.abs(p.im) > maxIm - 0.5) maxIm = Math.abs(p.im) + 1.5;
    });
    var spanRe = Math.max(maxRe - minRe, 2);
    var spanIm = Math.max(2 * maxIm, 2);

    function toX(re) { return 28 + ((re - minRe) / spanRe) * (W - 44); }
    function toY(im) { return 14 + ((maxIm - im) / spanIm) * (H - 34); }

    var xZero = toX(0);
    var yZero = toY(0);

    // LHP / RHP tint
    ctx.fillStyle = 'rgba(16, 185, 129, 0.08)';
    ctx.fillRect(28, 14, Math.max(0, xZero - 28), H - 34);
    ctx.fillStyle = 'rgba(239, 68, 68, 0.08)';
    ctx.fillRect(xZero, 14, Math.max(0, W - 16 - xZero), H - 34);

    // Border
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1;
    ctx.strokeRect(28, 14, W - 44, H - 34);

    // Axes
    ctx.strokeStyle = '#64748b';
    ctx.beginPath();
    ctx.moveTo(xZero, 14);
    ctx.lineTo(xZero, H - 20);
    ctx.moveTo(28, yZero);
    ctx.lineTo(W - 16, yZero);
    ctx.stroke();

    ctx.fillStyle = '#64748b';
    ctx.font = '10px Consolas, monospace';
    ctx.fillText('Re(s)', W - 46, yZero - 4);
    ctx.fillText('Im(s)', xZero + 4, 24);
    ctx.fillText(minRe.toFixed(1), 28, H - 6);
    ctx.fillText('0', xZero - 3, H - 6);
    ctx.fillText(maxRe.toFixed(1), W - 36, H - 6);

    if (!poles || poles.length === 0) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
      ctx.fillRect(38, H / 2 + 12, W - 76, 22);
      ctx.fillStyle = '#475569';
      ctx.font = '11px Segoe UI, sans-serif';
      ctx.fillText('Run simulation to linearize & plot poles', 46, H / 2 + 27);
      return;
    }

    poles.forEach(function (p) {
      var px = toX(p.re);
      var py = toY(p.im);
      var isMarg = Math.abs(p.re) < 1e-3 && Math.abs(p.im) < 1e-3;
      ctx.strokeStyle = isMarg ? '#d97706' : (p.re > 1e-4 ? '#dc2626' : '#059669');
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(px - 4, py - 4);
      ctx.lineTo(px + 4, py + 4);
      ctx.moveTo(px - 4, py + 4);
      ctx.lineTo(px + 4, py - 4);
      ctx.stroke();
    });
  }

  function renderPolesTable(poles) {
    if (!poles || poles.length === 0) {
      els.polesTableWrap.innerHTML = '';
      return;
    }
    var html = '<table class="poles-table"><thead><tr><th>Pole (s)</th><th>zeta</th><th>wn</th><th>Mode</th></tr></thead><tbody>';
    poles.forEach(function (p) {
      var isMarg = Math.abs(p.re) < 1e-3 && Math.abs(p.im) < 1e-3;
      var cls = isMarg ? 'pole-marg' : (p.re > 1e-4 ? 'pole-rhp' : 'pole-lhp');
      var mode = isMarg ? 'Angle/Int' : (p.re > 1e-4 ? 'UNSTABLE' : 'Stable');
      var imStr = Math.abs(p.im) >= 1e-3 ? ((p.im >= 0 ? ' + ' : ' - ') + Math.abs(p.im).toFixed(2) + 'j') : '';
      html +=
        '<tr><td class="' + cls + '">' + p.re.toFixed(3) + imStr + '</td>' +
        '<td>' + (isMarg ? '-' : p.zeta.toFixed(3)) + '</td>' +
        '<td>' + (isMarg ? '-' : p.wn.toFixed(2)) + '</td>' +
        '<td class="' + cls + '">' + mode + '</td></tr>';
    });
    html += '</tbody></table>';
    els.polesTableWrap.innerHTML = html;
  }

  function renderScopes() {
    els.scopeGrid.innerHTML = '';
    var res = state.lastResult;
    if (!res || !res.ok) {
      els.scopeGrid.innerHTML = '<div class="scope-empty">Add a Scope block and press Run (Ctrl+Enter) to view waveforms.</div>';
      return;
    }
    if (res.scopes.length === 0) {
      els.scopeGrid.innerHTML = '<div class="scope-empty">No Scope blocks wired on the canvas.</div>';
      return;
    }

    res.scopes.forEach(function (sc, idx) {
      var card = document.createElement('div');
      card.className = 'scope-card';

      var head = document.createElement('div');
      head.className = 'scope-card-head';
      var titleEl = document.createElement('span');
      titleEl.textContent = sc.title + (sc.unit ? ' (' + sc.unit + ')' : '');

      var legend = document.createElement('div');
      legend.className = 'scope-legend';
      sc.channels.forEach(function (ch, cIdx) {
        var item = document.createElement('span');
        item.className = 'legend-item';
        var color = TRACE_COLORS[cIdx % TRACE_COLORS.length];
        var lastV = ch.data.length ? ch.data[ch.data.length - 1] : 0;
        item.innerHTML =
          '<span class="legend-swatch" style="background:' + color + '"></span>' +
          '<span>' + escapeHtml(ch.name) + ': <b>' + formatNum(lastV) + '</b></span>';
        legend.appendChild(item);
      });

      head.appendChild(titleEl);
      head.appendChild(legend);

      var wrap = document.createElement('div');
      wrap.className = 'scope-canvas-wrap';
      var canvas = document.createElement('canvas');
      canvas.className = 'scope-canvas';
      canvas.dataset.scopeIdx = String(idx);
      wrap.appendChild(canvas);

      canvas.addEventListener('mousemove', function (e) {
        var rect = canvas.getBoundingClientRect();
        var padL = 52, padR = 12;
        var frac = ControlLab.clamp((e.clientX - rect.left - padL) / Math.max(1, rect.width - padL - padR), 0, 1);
        state.hoverTime = frac * res.tEnd;
        drawAllScopeCanvases();
        updateCursorReadout();
      });
      canvas.addEventListener('mouseleave', function () {
        state.hoverTime = null;
        drawAllScopeCanvases();
        els.cursorReadout.textContent = '';
      });

      card.appendChild(head);
      card.appendChild(wrap);
      els.scopeGrid.appendChild(card);
    });

    requestAnimationFrame(drawAllScopeCanvases);
  }

  function updateCursorReadout() {
    var res = state.lastResult;
    if (!res || !res.ok || state.hoverTime === null) {
      els.cursorReadout.textContent = '';
      return;
    }
    var idx = res.times.findIndex(function (t) { return t >= state.hoverTime; });
    if (idx < 0) idx = res.times.length - 1;
    var parts = ['t=' + res.times[idx].toFixed(3) + 's'];
    res.scopes.forEach(function (sc) {
      sc.channels.forEach(function (ch) {
        parts.push(ch.name + '=' + formatNum(ch.data[idx]));
      });
    });
    els.cursorReadout.textContent = parts.slice(0, 7).join(' | ');
  }

  function drawAllScopeCanvases() {
    var res = state.lastResult;
    if (!res || !res.ok) return;
    var ghost = (els.chkGhost.checked && state.ghostResult && state.ghostResult.ok) ? state.ghostResult : null;

    var canvases = els.scopeGrid.querySelectorAll('.scope-canvas');
    canvases.forEach(function (canvas) {
      var idx = Number(canvas.dataset.scopeIdx);
      var sc = res.scopes[idx];
      if (!sc) return;
      var ghostSc = ghost && ghost.scopes.find(function (g) { return g.blockId === sc.blockId; });
      drawSingleScope(canvas, res.times, sc, ghost ? ghost.times : null, ghostSc);
    });
  }

  function drawSingleScope(canvas, times, sc, ghostTimes, ghostSc) {
    var dpr = global.devicePixelRatio || 1;
    var rect = canvas.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) return;
    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);
    var ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);

    var W = rect.width;
    var H = rect.height;
    var padL = 52, padR = 12, padT = 10, padB = 22;
    var pw = Math.max(10, W - padL - padR);
    var ph = Math.max(10, H - padT - padB);

    ctx.clearRect(0, 0, W, H);

    if (sc.channels.length === 0 || times.length < 2) {
      ctx.fillStyle = '#64748b';
      ctx.font = '12px Segoe UI, sans-serif';
      ctx.fillText('No channels wired to this Scope', padL + 10, H / 2);
      return;
    }

    var yMin = Infinity, yMax = -Infinity;
    sc.channels.forEach(function (ch) {
      ch.data.forEach(function (v) {
        if (Number.isFinite(v)) {
          if (v < yMin) yMin = v;
          if (v > yMax) yMax = v;
        }
      });
    });
    if (ghostSc) {
      ghostSc.channels.forEach(function (ch) {
        ch.data.forEach(function (v) {
          if (Number.isFinite(v)) {
            if (v < yMin) yMin = v;
            if (v > yMax) yMax = v;
          }
        });
      });
    }
    if (!Number.isFinite(yMin)) { yMin = -1; yMax = 1; }
    var minSpan = Math.max(Math.abs(yMin) * 0.002, 1e-3);
    if (yMax - yMin < minSpan) {
      var mid = 0.5 * (yMin + yMax);
      yMin = mid - 0.5 * minSpan;
      yMax = mid + 0.5 * minSpan;
    } else {
      var margin = (yMax - yMin) * 0.08;
      yMin -= margin;
      yMax += margin;
    }

    var tMax = times[times.length - 1] || 1;
    function tx(t) { return padL + (t / tMax) * pw; }
    function ty(v) { return padT + ((yMax - v) / (yMax - yMin)) * ph; }

    // Grid
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1;
    ctx.fillStyle = '#64748b';
    ctx.font = '10px Consolas, monospace';
    for (var gy = 0; gy <= 4; gy++) {
      var fracY = gy / 4;
      var py = padT + fracY * ph;
      var yVal = yMax - fracY * (yMax - yMin);
      ctx.beginPath();
      ctx.moveTo(padL, py);
      ctx.lineTo(padL + pw, py);
      ctx.stroke();
      ctx.textAlign = 'right';
      ctx.fillText(formatNum(yVal), padL - 5, py + 3);
    }
    for (var gx = 0; gx <= 5; gx++) {
      var fracX = gx / 5;
      var px = padL + fracX * pw;
      ctx.beginPath();
      ctx.moveTo(px, padT);
      ctx.lineTo(px, padT + ph);
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.fillText((fracX * tMax).toFixed(1) + 's', px, H - 6);
    }

    ctx.strokeStyle = '#cbd5e1';
    ctx.strokeRect(padL, padT, pw, ph);

    // Ghost traces
    if (ghostSc && ghostTimes && ghostTimes.length > 1) {
      ghostSc.channels.forEach(function (ch, cIdx) {
        ctx.save();
        ctx.strokeStyle = TRACE_COLORS[cIdx % TRACE_COLORS.length];
        ctx.globalAlpha = 0.38;
        ctx.setLineDash([4, 4]);
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        for (var i = 0; i < ghostTimes.length; i++) {
          var v = ch.data[i];
          if (!Number.isFinite(v)) continue;
          var x = tx(ghostTimes[i]);
          var y = ty(v);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.restore();
      });
    }

    // Active traces
    sc.channels.forEach(function (ch, cIdx) {
      ctx.strokeStyle = TRACE_COLORS[cIdx % TRACE_COLORS.length];
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      for (var i = 0; i < times.length; i++) {
        var v = ch.data[i];
        if (!Number.isFinite(v)) continue;
        var x = tx(times[i]);
        var y = ty(v);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    });

    // Hover crosshair
    if (state.hoverTime !== null) {
      var hx = tx(state.hoverTime);
      ctx.save();
      ctx.strokeStyle = '#475569';
      ctx.setLineDash([3, 3]);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(hx, padT);
      ctx.lineTo(hx, padT + ph);
      ctx.stroke();
      ctx.restore();
    }
  }

  function clientToStage(clientX, clientY) {
    var rect = els.canvasStage.getBoundingClientRect();
    return {
      x: (clientX - rect.left) / state.zoom,
      y: (clientY - rect.top) / state.zoom
    };
  }

  function setZoom(z) {
    state.zoom = ControlLab.clamp(z, 0.4, 1.8);
    els.canvasStage.style.transform = 'scale(' + state.zoom + ')';
    els.zoomLabel.textContent = Math.round(state.zoom * 100) + '%';
  }

  function fitDiagramView() {
    var blocks = state.model.blocks;
    if (!blocks || blocks.length === 0) {
      setZoom(1);
      els.canvasViewport.scrollLeft = 0;
      els.canvasViewport.scrollTop = 0;
      return;
    }
    var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    blocks.forEach(function (b) {
      if (b.x < minX) minX = b.x;
      if (b.y < minY) minY = b.y;
      if (b.x + 170 > maxX) maxX = b.x + 170;
      if (b.y + 130 > maxY) maxY = b.y + 130;
    });
    var vpW = Math.max(200, els.canvasViewport.clientWidth - 40);
    var vpH = Math.max(200, els.canvasViewport.clientHeight - 40);
    var z = Math.min(1.05, vpW / Math.max(1, maxX - minX + 40), vpH / Math.max(1, maxY - minY + 40));
    setZoom(z);
    els.canvasViewport.scrollLeft = Math.max(0, (minX - 20) * state.zoom);
    els.canvasViewport.scrollTop = Math.max(0, (minY - 20) * state.zoom);
  }

  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function bindGlobalEvents() {
    els.presetSelect.addEventListener('change', function () {
      loadPreset(els.presetSelect.value);
    });
    els.btnResetPreset.addEventListener('click', function () {
      loadPreset(state.presetId);
    });
    els.btnRun.addEventListener('click', runSimulation);
    els.chkGhost.addEventListener('change', drawAllScopeCanvases);
    els.btnZoomIn.addEventListener('click', function () { setZoom(state.zoom + 0.1); });
    els.btnZoomOut.addEventListener('click', function () { setZoom(state.zoom - 0.1); });
    els.btnFitView.addEventListener('click', fitDiagramView);

    els.btnToggleHints.addEventListener('click', function () {
      var hidden = els.challengeHints.classList.toggle('hidden');
      els.btnToggleHints.textContent = hidden ? 'Show Hints' : 'Hide Hints';
    });

    // Right sidebar tabs
    document.querySelectorAll('.tab-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        document.querySelectorAll('.tab-btn').forEach(function (b) { b.classList.remove('active'); });
        document.querySelectorAll('.tab-content').forEach(function (c) { c.classList.remove('active'); });
        btn.classList.add('active');
        if (btn.dataset.tab === 'inspector') {
          $('tabInspector').classList.add('active');
        } else {
          $('tabAnalysis').classList.add('active');
          updateAnalysisTab();
        }
      });
    });

    // Canvas interactions
    els.canvasViewport.addEventListener('mousedown', function () {
      state.selectedBlockId = null;
      state.selectedWireId = null;
      if (state.pendingWireSource) {
        state.pendingWireSource = null;
        updateWireHint();
      }
      renderAll();
    });

    global.addEventListener('mousemove', function (e) {
      if (state.draggingBlock) {
        var db = state.draggingBlock;
        var pt = clientToStage(e.clientX, e.clientY);
        var blk = state.model.blocks.find(function (b) { return b.id === db.blockId; });
        if (blk) {
          blk.x = Math.max(10, Math.round((db.origX + pt.x - db.startX) / 10) * 10);
          blk.y = Math.max(10, Math.round((db.origY + pt.y - db.startY) / 10) * 10);
          var node = els.blockLayer.querySelector('.block-node[data-block-id="' + CSS.escape(blk.id) + '"]');
          if (node) {
            node.style.left = blk.x + 'px';
            node.style.top = blk.y + 'px';
          }
          renderWires();
        }
      } else if (state.dragWire) {
        var wPt = clientToStage(e.clientX, e.clientY);
        if (Math.hypot(wPt.x - state.dragWire.x1, wPt.y - state.dragWire.y1) > 6) {
          state.dragWire.moved = true;
          els.tempWire.classList.remove('hidden');
          els.tempWire.setAttribute('d', makeWirePath(state.dragWire.x1, state.dragWire.y1, wPt.x, wPt.y));
        }
      }
    });

    global.addEventListener('mouseup', function () {
      state.draggingBlock = null;
      if (state.dragWire) {
        cancelDragWire();
      }
    });

    global.addEventListener('keydown', function (e) {
      var tag = document.activeElement ? document.activeElement.tagName : '';
      var isInput = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        runSimulation();
        return;
      }
      if (e.key === 'Escape') {
        state.pendingWireSource = null;
        cancelDragWire();
        updateWireHint();
        renderBlocks();
        return;
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && !isInput) {
        e.preventDefault();
        deleteSelected();
      }
    });

    global.addEventListener('resize', function () {
      requestAnimationFrame(drawAllScopeCanvases);
    });

    // Export / Import JSON
    els.btnExport.addEventListener('click', function () {
      var payload = JSON.stringify(state.model, null, 2);
      var blob = new Blob([payload], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = 'controllab_model.json';
      a.click();
      URL.revokeObjectURL(url);
    });

    els.btnImport.addEventListener('click', function () {
      els.fileImport.click();
    });

    els.fileImport.addEventListener('change', function () {
      var file = els.fileImport.files[0];
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function () {
        try {
          var parsed = JSON.parse(reader.result);
          if (!Array.isArray(parsed.blocks) || !Array.isArray(parsed.wires)) {
            throw new Error('Invalid model JSON');
          }
          state.model = parsed;
          if (parsed.sim) {
            els.simT.value = parsed.sim.T || 10;
            els.simDt.value = parsed.sim.dt || 0.005;
          }
          state.selectedBlockId = null;
          state.selectedWireId = null;
          state.ghostResult = null;
          renderAll();
          fitDiagramView();
          runSimulation();
        } catch (err) {
          showStatus('Import failed: ' + err.message, false);
        }
      };
      reader.readAsText(file);
      els.fileImport.value = '';
    });
  }

  document.addEventListener('DOMContentLoaded', function () {
    initDomRefs();
    populatePresets();
    populatePalette();
    bindGlobalEvents();
    loadPreset('L1_solution');
  });
})(window);
