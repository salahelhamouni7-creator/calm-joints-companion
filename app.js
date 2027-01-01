(() => {
  const DB_NAME = 'calm_joints_db', STORE = 'app_state', LS_KEY = 'calm_joints_state_v1';
  const TRIGGERS = ['Refined Sugar', 'Dairy', 'Gluten', 'Nightshades', 'Poor Sleep', 'High Stress', 'Weather Change', 'Overexertion'];
  const JOINTS = [
    { id: 'l_shoulder', name: 'Left Shoulder', x: 75, y: 88 }, { id: 'r_shoulder', name: 'Right Shoulder', x: 165, y: 88 },
    { id: 'l_elbow', name: 'Left Elbow', x: 75, y: 136 }, { id: 'r_elbow', name: 'Right Elbow', x: 165, y: 136 },
    { id: 'l_wrist', name: 'Left Wrist', x: 75, y: 174 }, { id: 'r_wrist', name: 'Right Wrist', x: 165, y: 174 },
    { id: 'l_hand', name: 'Left Hand / Fingers', x: 64, y: 196 }, { id: 'r_hand', name: 'Right Hand / Fingers', x: 176, y: 196 },
    { id: 'l_knee', name: 'Left Knee', x: 105, y: 278 }, { id: 'r_knee', name: 'Right Knee', x: 135, y: 278 },
    { id: 'l_ankle', name: 'Left Ankle / Foot', x: 105, y: 356 }, { id: 'r_ankle', name: 'Right Ankle / Foot', x: 135, y: 356 }
  ];
  const SEV = [
    { label: 'Calm', color: '#2E7D5B' }, { label: 'Mild', color: '#D99B26' },
    { label: 'Moderate', color: '#D96B27' }, { label: 'Active Flare', color: '#C53030' }
  ];
  const DEF_PROTO = [
    { food: 'Nightshades', h24: 0, h48: 0, h72: 0 }, { food: 'Dairy', h24: 0, h48: 0, h72: 0 },
    { food: 'Gluten', h24: 0, h48: 0, h72: 0 }, { food: 'Sugar', h24: 0, h48: 0, h72: 0 },
    { food: 'Alcohol / Caffeine', h24: 0, h48: 0, h72: 0 }
  ];

  const $ = (id) => document.getElementById(id);
  const todayISO = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
  const defState = () => ({ schemaVersion: 1, welcomed: false, logs: {}, protocol: JSON.parse(JSON.stringify(DEF_PROTO)), labs: [] });
  let state = defState(), selectedDate = todayISO(), chartRange = 7, deferredInstall = null;

  function openDB() {
    return new Promise((res, rej) => {
      if (!('indexedDB' in window)) return rej('no-idb');
      const r = indexedDB.open(DB_NAME, 1);
      r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE); };
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
  }
  async function loadState() {
    try {
      const db = await openDB();
      const s = await new Promise((res, rej) => {
        const g = db.transaction(STORE, 'readonly').objectStore(STORE).get('root');
        g.onsuccess = () => res(g.result); g.onerror = () => rej(g.error);
      });
      if (s && s.schemaVersion === 1) return s;
    } catch (e) {}
    try { const raw = localStorage.getItem(LS_KEY); if (raw) return JSON.parse(raw); } catch (e) {}
    return defState();
  }
  async function persist() {
    try { localStorage.setItem(LS_KEY, JSON.stringify(state)); } catch (e) {}
    try {
      const db = await openDB();
      await new Promise((res, rej) => {
        const tx = db.transaction(STORE, 'readwrite');
        tx.objectStore(STORE).put(state, 'root');
        tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error);
      });
    } catch (e) {}
  }
  function toast(msg) {
    const el = $('toast'); el.textContent = msg; el.classList.add('show');
    clearTimeout(toast._t); toast._t = setTimeout(() => el.classList.remove('show'), 2500);
  }
  function askConfirm(title, msg, onYes) {
    $('confirm-title').textContent = title; $('confirm-msg').textContent = msg;
    const m = $('confirm-modal'); m.classList.add('open');
    const close = () => m.classList.remove('open');
    $('confirm-cancel').onclick = close;
    $('confirm-ok').onclick = () => { close(); onYes(); };
  }

  function switchTab(tab) {
    document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
    $('screen-' + tab).classList.add('active');
    document.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
    if (tab === 'joints') renderJoints();
    if (tab === 'insights') renderInsights();
    if (tab === 'protocol') renderProtocolAndLabs();
  }
  document.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => switchTab(b.dataset.tab)));

  const ensureEntry = (d) => state.logs[d] || { date: d, pain: 3, stiffness: 30, fatigue: 4, sleep: 7, triggers: [], notes: '', joints: {} };
  function updateBadges() {
    $('val-pain').textContent = $('log-pain').value + ' / 10';
    $('val-stiff').textContent = $('log-stiff').value + ' min';
    $('val-fatigue').textContent = $('log-fatigue').value + ' / 10';
    $('val-sleep').textContent = Number($('log-sleep').value).toFixed(1) + ' h';
  }
  ['log-pain', 'log-stiff', 'log-fatigue', 'log-sleep'].forEach(id => $(id).addEventListener('input', updateBadges));
  $('log-date').addEventListener('change', (ev) => { if (ev.target.value) { selectedDate = ev.target.value; renderToday(); } });

  function renderToday() {
    const e = ensureEntry(selectedDate);
    $('log-date').value = selectedDate; $('log-pain').value = e.pain; $('log-stiff').value = e.stiffness;
    $('log-fatigue').value = e.fatigue; $('log-sleep').value = e.sleep; $('log-notes').value = e.notes || '';
    updateBadges();
    const box = $('trigger-chips'); box.innerHTML = '';
    TRIGGERS.forEach(t => {
      const btn = document.createElement('button'); btn.type = 'button';
      btn.className = 'chip' + (e.triggers.includes(t) ? ' active' : '');
      btn.textContent = t; btn.onclick = () => btn.classList.toggle('active');
      box.appendChild(btn);
    });
    renderHistory();
  }

  $('save-log-btn').onclick = async () => {
    const prev = ensureEntry(selectedDate);
    const triggers = Array.from(document.querySelectorAll('#trigger-chips .chip.active')).map(c => c.textContent);
    state.logs[selectedDate] = {
      date: selectedDate, pain: +$('log-pain').value, stiffness: +$('log-stiff').value,
      fatigue: +$('log-fatigue').value, sleep: +$('log-sleep').value,
      triggers, notes: $('log-notes').value.trim(), joints: prev.joints || {}
    };
    await persist(); renderHistory(); toast('Saved check-in for ' + selectedDate);
  };

  function renderHistory() {
    const box = $('history-list');
    const list = Object.values(state.logs).sort((a, b) => b.date.localeCompare(a.date));
    if (!list.length) { box.innerHTML = '<p style="color:var(--muted);font-size:14px;margin:0;">No entries yet. Save today or tap "Load 7-Day Demo".</p>'; return; }
    box.innerHTML = '';
    list.forEach(e => {
      const row = document.createElement('div'); row.className = 'hist-item';
      row.innerHTML = `<div style="flex:1;"><strong>${e.date}</strong><div style="font-size:13px;color:var(--muted);">Pain ${e.pain}/10 • Stiff ${e.stiffness}m • Fatigue ${e.fatigue}/10 • Sleep ${e.sleep}h</div>${e.triggers.length ? `<div style="font-size:12px;color:var(--terra);">${e.triggers.join(', ')}</div>` : ''}</div><div class="row"><button class="btn btn-soft btn-sm">Edit</button><button class="btn btn-danger btn-sm">✕</button></div>`;
      row.querySelector('.btn-soft').onclick = () => { selectedDate = e.date; renderToday(); window.scrollTo({ top: 0, behavior: 'smooth' }); };
      row.querySelector('.btn-danger').onclick = () => askConfirm('Delete Entry?', `Remove ${e.date}?`, async () => { delete state.logs[e.date]; await persist(); renderToday(); toast('Entry deleted'); });
      box.appendChild(row);
    });
  }

  $('demo-btn').onclick = async () => {
    const demo = [
      { o: 6, pain: 3, stiffness: 25, fatigue: 3, sleep: 7.5, triggers: ['Refined Sugar'], notes: 'Evening dessert', joints: { r_wrist: 1 } },
      { o: 5, pain: 7, stiffness: 90, fatigue: 7, sleep: 6.0, triggers: ['Poor Sleep'], notes: 'Warm compress helped', joints: { r_wrist: 2, r_hand: 3, l_hand: 2 } },
      { o: 4, pain: 5, stiffness: 55, fatigue: 5, sleep: 7.0, triggers: ['High Stress', 'Refined Sugar'], notes: 'Busy workday', joints: { r_wrist: 2, l_knee: 1 } },
      { o: 3, pain: 8, stiffness: 110, fatigue: 8, sleep: 5.5, triggers: ['Weather Change'], notes: 'Rain front flare', joints: { r_hand: 3, l_hand: 3, r_knee: 2 } },
      { o: 2, pain: 4, stiffness: 40, fatigue: 4, sleep: 8.0, triggers: [], notes: 'Turmeric soup + breathing', joints: { r_hand: 1, l_knee: 1 } },
      { o: 1, pain: 3, stiffness: 25, fatigue: 3, sleep: 8.0, triggers: ['Dairy'], notes: 'Tested yogurt', joints: { r_wrist: 1 } },
      { o: 0, pain: 5, stiffness: 50, fatigue: 5, sleep: 7.0, triggers: [], notes: 'Mild morning ache', joints: { r_wrist: 2, l_wrist: 1 } }
    ];
    const now = Date.now();
    demo.forEach(d => {
      const dt = new Date(now - d.o * 86400000);
      const iso = new Date(dt - dt.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
      state.logs[iso] = { date: iso, pain: d.pain, stiffness: d.stiffness, fatigue: d.fatigue, sleep: d.sleep, triggers: d.triggers, notes: d.notes, joints: d.joints };
    });
    if (!state.labs.length) state.labs = [
      { date: '2026-09-15', crp: 11.4, esr: 36, rf: 48, ccp: 52, hb: 12.1, vitd: 24 },
      { date: todayISO(), crp: 5.2, esr: 21, rf: 42, ccp: 49, hb: 12.9, vitd: 38 }
    ];
    await persist(); renderToday(); toast('7-day demo loaded');
  };

  function renderJoints() {
    $('joint-date-lbl').textContent = selectedDate;
    const entry = ensureEntry(selectedDate), layer = $('svg-joints-layer'), drawer = $('joint-drawer');
    layer.innerHTML = ''; drawer.innerHTML = '';
    const cycle = async (id) => {
      if (!state.logs[selectedDate]) state.logs[selectedDate] = ensureEntry(selectedDate);
      state.logs[selectedDate].joints[id] = ((state.logs[selectedDate].joints[id] || 0) + 1) % 4;
      await persist(); renderJoints();
    };
    JOINTS.forEach(j => {
      const lvl = (entry.joints && entry.joints[j.id]) || 0, sev = SEV[lvl];
      const c = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      c.setAttribute('cx', j.x); c.setAttribute('cy', j.y); c.setAttribute('r', lvl ? 12 : 10);
      c.setAttribute('fill', sev.color); c.setAttribute('stroke', '#fff'); c.setAttribute('stroke-width', '3');
      c.setAttribute('class', 'joint-dot'); c.onclick = () => cycle(j.id); layer.appendChild(c);
      const row = document.createElement('button'); row.type = 'button'; row.className = 'j-row';
      row.innerHTML = `<span style="font-weight:600;color:var(--text);">${j.name}</span><span class="pill" style="background:${sev.color}">${lvl} • ${sev.label}</span>`;
      row.onclick = () => cycle(j.id); drawer.appendChild(row);
    });
  }
  $('reset-joints-btn').onclick = async () => {
    if (!state.logs[selectedDate]) state.logs[selectedDate] = ensureEntry(selectedDate);
    state.logs[selectedDate].joints = {}; await persist(); renderJoints(); toast('Joints reset to Calm');
  };

  function renderInsights() {
    const entries = Object.values(state.logs).sort((a, b) => a.date.localeCompare(b.date));
    const n = entries.length;
    const avgStiff = n ? Math.round(entries.reduce((s, e) => s + e.stiffness, 0) / n) : 0;
    const avgPain = n ? (entries.reduce((s, e) => s + e.pain, 0) / n).toFixed(1) : '0.0';
    const flares = entries.filter(e => e.pain >= 7).length;
    $('kpi-grid').innerHTML = `
      <div class="kpi"><small>Days Logged</small><strong>${n}</strong></div>
      <div class="kpi"><small>Avg Stiffness</small><strong>${avgStiff} min</strong></div>
      <div class="kpi"><small>Avg Pain</small><strong>${avgPain} / 10</strong></div>
      <div class="kpi"><small>High-Flare (≥7)</small><strong style="color:${flares ? 'var(--flare)' : 'var(--teal)'}">${flares}</strong></div>
    `;
    const slice = entries.slice(-chartRange), box = $('trend-chart');
    if (!slice.length) { box.innerHTML = '<p style="color:var(--muted);font-size:14px;">Log at least 1 day to see trends.</p>'; }
    else {
      const W = Math.max(300, slice.length * 46), H = 180, p = 26;
      const sx = slice.length > 1 ? (W - p * 2) / (slice.length - 1) : 0;
      const pPts = slice.map((e, i) => `${p + i * sx},${H - p - (e.pain / 10) * (H - p * 2)}`).join(' ');
      const sPts = slice.map((e, i) => `${p + i * sx},${H - p - (Math.min(e.stiffness, 180) / 180) * (H - p * 2)}`).join(' ');
      const lbls = slice.map((e, i) => `<text x="${p + i * sx}" y="${H - 6}" text-anchor="middle" font-size="10" fill="#52606D">${e.date.slice(5)}</text>`).join('');
      box.innerHTML = `<div style="font-size:12px;margin-bottom:6px;display:flex;gap:12px;"><span style="color:var(--terra);font-weight:700;">● Pain (0–10)</span><span style="color:var(--teal);font-weight:700;">● Stiffness (0–180m)</span></div><svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;max-height:200px;background:var(--sage);border-radius:12px;"><polyline fill="none" stroke="#1F4E5F" stroke-width="2.5" points="${sPts}"/><polyline fill="none" stroke="#C47D3E" stroke-width="3" points="${pPts}"/>${lbls}</svg>`;
    }
    const lag = {};
    for (let i = 0; i < entries.length - 1; i++) {
      const diff = Math.round((new Date(entries[i + 1].date) - new Date(entries[i].date)) / 86400000);
      if (diff >= 1 && diff <= 2) (entries[i].triggers || []).forEach(tr => {
        if (!lag[tr]) lag[tr] = { s: 0, c: 0 };
        lag[tr].s += entries[i + 1].pain; lag[tr].c++;
      });
    }
    const ranked = Object.entries(lag).map(([k, v]) => ({ k, avg: v.s / v.c, c: v.c })).sort((a, b) => b.avg - a.avg);
    $('trigger-ranking').innerHTML = ranked.length ? ranked.map(r => `<div style="margin-bottom:10px;"><div class="row" style="justify-content:space-between;font-size:14px;"><strong>${r.k}</strong><span style="color:var(--terra);font-weight:700;">Next-Day Pain: ${r.avg.toFixed(1)}/10 (${r.c}x)</span></div><div class="bar-track"><div class="bar-fill" style="width:${Math.min(100, r.avg * 10)}%"></div></div></div>`).join('') : '<p style="color:var(--muted);font-size:14px;margin:0;">Log 2+ consecutive days with triggers to detect 24–48h delayed flares.</p>';
  }
  $('range-7-btn').onclick = () => { chartRange = 7; $('range-7-btn').className = 'btn btn-primary btn-sm'; $('range-30-btn').className = 'btn btn-soft btn-sm'; renderInsights(); };
  $('range-30-btn').onclick = () => { chartRange = 30; $('range-30-btn').className = 'btn btn-primary btn-sm'; $('range-7-btn').className = 'btn btn-soft btn-sm'; renderInsights(); };

  const verdict = (r) => { const t = +r.h24 + +r.h48 + +r.h72; return t === 0 ? { t: 'Safe', c: 'var(--calm)' } : t <= 2 ? { t: 'Limit', c: 'var(--mild)' } : { t: 'Confirmed Trigger', c: 'var(--flare)' }; };
  function renderProtocolAndLabs() {
    const tb = $('protocol-tbody'); tb.innerHTML = '';
    state.protocol.forEach((r, i) => {
      const v = verdict(r), sel = (k) => `<select class="score-sel" data-i="${i}" data-k="${k}"><option value="0" ${r[k]==0?'selected':''}>0</option><option value="1" ${r[k]==1?'selected':''}>1</option><option value="2" ${r[k]==2?'selected':''}>2</option></select>`;
      const tr = document.createElement('tr');
      tr.innerHTML = `<td><strong>${r.food}</strong></td><td>${sel('h24')}</td><td>${sel('h48')}</td><td>${sel('h72')}</td><td><span class="pill" style="background:${v.c}">${v.t}</span></td>`;
      tb.appendChild(tr);
    });
    tb.querySelectorAll('select').forEach(s => s.onchange = async () => { state.protocol[s.dataset.i][s.dataset.k] = +s.value; await persist(); renderProtocolAndLabs(); });

    $('lab-date').value = $('lab-date').value || todayISO();
    const labs = [...state.labs].sort((a, b) => a.date.localeCompare(b.date));
    if (labs.length >= 2) {
      const b = labs[0], l = labs[labs.length - 1];
      const dk = (k, n) => (b[k] != null && l[k] != null) ? `<div class="kpi"><small>${n} (${b[k]}→${l[k]})</small><strong>${(l[k]-b[k])>0?'+':''}${(l[k]-b[k]).toFixed(1)}</strong></div>` : '';
      $('lab-delta-box').innerHTML = `<div class="grid-4">${dk('crp','CRP')}${dk('esr','ESR')}${dk('rf','RF')}${dk('vitd','Vit D')}</div>`;
    } else $('lab-delta-box').innerHTML = '<p style="font-size:13px;color:var(--muted);margin:0;">Add 2+ lab panels to see Baseline-vs-Latest deltas.</p>';
    $('lab-history-box').innerHTML = labs.length ? `<table><thead><tr><th>Date</th><th>CRP</th><th>ESR</th><th>RF</th><th>CCP</th><th>Hb</th><th>Vit D</th></tr></thead><tbody>${labs.slice().reverse().map(x => `<tr><td>${x.date}</td><td>${x.crp??'—'}</td><td>${x.esr??'—'}</td><td>${x.rf??'—'}</td><td>${x.ccp??'—'}</td><td>${x.hb??'—'}</td><td>${x.vitd??'—'}</td></tr>`).join('')}</tbody></table>` : '';
  }
  $('add-lab-btn').onclick = async () => {
    const n = (id) => { const v = $(id).value; return v === '' ? null : +v; };
    const p = { date: $('lab-date').value || todayISO(), crp: n('lab-crp'), esr: n('lab-esr'), rf: n('lab-rf'), ccp: n('lab-ccp'), hb: n('lab-hb'), vitd: n('lab-vitd') };
    if ([p.crp, p.esr, p.rf, p.ccp, p.hb, p.vitd].every(v => v === null)) return toast('Enter at least one lab value');
    state.labs.push(p); await persist();
    ['lab-crp','lab-esr','lab-rf','lab-ccp','lab-hb','lab-vitd'].forEach(id => $(id).value = '');
    renderProtocolAndLabs(); toast('Lab panel saved');
  };

  let bMode = 'sigh', chime = true, bInt = null, cycles = 0;
  const BMODES = {
    sigh: [{ l: 'Inhale', s: 3, c: 'expand', f: 396 }, { l: 'Top-Off', s: 1, c: 'topoff', f: 440 }, { l: 'Exhale', s: 6, c: 'exhale', f: 330 }],
    '478': [{ l: 'Inhale', s: 4, c: 'expand', f: 396 }, { l: 'Hold', s: 7, c: 'hold', f: 432 }, { l: 'Exhale', s: 8, c: 'exhale', f: 320 }]
  };
  function tone(f) {
    if (!chime) return;
    try {
      const ctx = new (window.AudioContext || window.webkitAudioContext)(), o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = f; g.gain.setValueAtTime(0.08, ctx.currentTime); g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.5);
      o.connect(g); g.connect(ctx.destination); o.start(); o.stop(ctx.currentTime + 0.5);
    } catch (e) {}
  }
  function stopBreath() { clearInterval(bInt); bInt = null; $('breath-orb').className = 'breath-orb'; $('breath-phase').textContent = 'Ready'; $('breath-sec').textContent = '—'; }
  $('mode-sigh').onclick = () => { stopBreath(); bMode = 'sigh'; $('mode-sigh').className = 'btn btn-primary btn-sm'; $('mode-478').className = 'btn btn-soft btn-sm'; };
  $('mode-478').onclick = () => { stopBreath(); bMode = '478'; $('mode-478').className = 'btn btn-primary btn-sm'; $('mode-sigh').className = 'btn btn-soft btn-sm'; };
  $('chime-toggle').onclick = () => { chime = !chime; $('chime-toggle').textContent = chime ? '🔔 Chime: ON' : '🔕 Chime: OFF'; };
  $('breath-stop').onclick = stopBreath;
  $('breath-start').onclick = () => {
    stopBreath(); const steps = BMODES[bMode]; let idx = 0, rem = steps[0].s;
    const go = () => { const st = steps[idx]; $('breath-orb').className = 'breath-orb ' + st.c; $('breath-phase').textContent = st.l; $('breath-sec').textContent = rem + 's'; tone(st.f); };
    go();
    bInt = setInterval(() => {
      if (--rem <= 0) { if (++idx >= steps.length) { idx = 0; $('breath-cycles').textContent = ++cycles; } rem = steps[idx].s; go(); }
      else $('breath-sec').textContent = rem + 's';
    }, 1000);
  };

  $('print-summary-btn').onclick = () => {
    const es = Object.values(state.logs).sort((a, b) => a.date.localeCompare(b.date)), n = es.length;
    const avgP = n ? (es.reduce((s, e) => s + e.pain, 0) / n).toFixed(1) : '0.0';
    const avgS = n ? Math.round(es.reduce((s, e) => s + e.stiffness, 0) / n) : 0;
    const fl = es.filter(e => e.pain >= 7).length, last = es[n - 1];
    const aj = last ? JOINTS.filter(j => (last.joints?.[j.id] || 0) > 0).map(j => `${j.name} (${SEV[last.joints[j.id]].label})`).join(', ') : 'None';
    $('print-report').innerHTML = `<h1>The Calm Joints Companion — 15-Min Rheumatologist Summary</h1><div>Generated ${todayISO()} • by Salah Eddine</div><h2>1. Overview (${n} Days)</h2><p>Avg Pain: ${avgP}/10 | Avg Morning Stiffness: ${avgS}m | High-Flare Days: ${fl}</p><p>Latest Active Joints: ${aj || 'All Calm'}</p><h2>2. 28-Day Scorecard</h2><table><thead><tr><th>Food</th><th>24h</th><th>48h</th><th>72h</th><th>Verdict</th></tr></thead><tbody>${state.protocol.map(p => `<tr><td>${p.food}</td><td>${p.h24}</td><td>${p.h48}</td><td>${p.h72}</td><td>${verdict(p).t}</td></tr>`).join('')}</tbody></table><h2>3. Labs</h2>${state.labs.length ? `<table><thead><tr><th>Date</th><th>CRP</th><th>ESR</th><th>RF</th><th>CCP</th><th>Hb</th><th>Vit D</th></tr></thead><tbody>${state.labs.map(l => `<tr><td>${l.date}</td><td>${l.crp??'—'}</td><td>${l.esr??'—'}</td><td>${l.rf??'—'}</td><td>${l.ccp??'—'}</td><td>${l.hb??'—'}</td><td>${l.vitd??'—'}</td></tr>`).join('')}</tbody></table>` : '<p>No labs yet.</p>'}<p style="margin-top:12px;font-size:10px;">Educational personal-tracking app by Salah Eddine. Not medical advice, diagnosis, or treatment. Always consult your rheumatologist. All data is stored 100% locally on your device.</p>`;
    window.print();
  };

  const openSet = () => $('settings-modal').classList.add('open');
  $('mob-settings-btn').onclick = openSet; $('desk-settings-btn').onclick = openSet;
  $('close-settings').onclick = () => $('settings-modal').classList.remove('open');
  const dl = (name, txt, type) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([txt], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };
  $('export-json-btn').onclick = () => { dl(`calm-joints-backup-${todayISO()}.json`, JSON.stringify(state, null, 2), 'application/json'); toast('JSON exported'); };
  $('export-csv-btn').onclick = () => {
    const rows = [['Date','Pain','Stiffness_Min','Fatigue','Sleep_Hrs','Triggers','Notes']];
    Object.values(state.logs).sort((a,b) => a.date.localeCompare(b.date)).forEach(e => rows.push([e.date, e.pain, e.stiffness, e.fatigue, e.sleep, `"${(e.triggers||[]).join('; ')}"`, `"${(e.notes||'').replace(/"/g,'""')}"`]));
    dl(`calm-joints-logs-${todayISO()}.csv`, rows.map(r => r.join(',')).join('\n'), 'text/csv'); toast('CSV exported');
  };
  $('import-json-btn').onclick = () => $('import-file-input').click();
  $('import-file-input').onchange = (ev) => {
    const f = ev.target.files[0]; if (!f) return;
    const r = new FileReader();
    r.onload = async () => {
      try {
        const p = JSON.parse(r.result);
        if (!p || p.schemaVersion !== 1 || typeof p.logs !== 'object') throw 0;
        state = p; await persist(); renderToday(); $('settings-modal').classList.remove('open'); toast('Backup restored');
      } catch (e) { toast('Invalid JSON backup'); }
    };
    r.readAsText(f);
  };
  $('clear-all-btn').onclick = () => askConfirm('Erase All Data?', 'Permanently delete all local logs and labs?', async () => {
    state = defState(); state.welcomed = true; await persist(); renderToday(); $('settings-modal').classList.remove('open'); toast('All data erased');
  });

  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferredInstall = e; $('install-banner').classList.add('show'); });
  if (/iphone|ipad|ipod/i.test(navigator.userAgent) && !window.matchMedia('(display-mode: standalone)').matches && !navigator.standalone) {
    $('install-sub').textContent = 'On iOS Safari: tap Share then "Add to Home Screen".';
    $('install-action-btn').style.display = 'none'; $('install-banner').classList.add('show');
  }
  $('install-action-btn').onclick = async () => { if (!deferredInstall) return; deferredInstall.prompt(); await deferredInstall.userChoice; deferredInstall = null; $('install-banner').classList.remove('show'); };
  $('install-dismiss-btn').onclick = () => $('install-banner').classList.remove('show');
  if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));

  loadState().then(s => {
    state = s;
    if (!state.welcomed) $('welcome-modal').classList.add('open');
    $('welcome-ok-btn').onclick = async () => { state.welcomed = true; await persist(); $('welcome-modal').classList.remove('open'); };
    renderToday();
  });
})();
