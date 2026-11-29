window.__minibiaCopilotBundle = window.__minibiaCopilotBundle || {};

window.__minibiaCopilotBundle.installAutoAttackModule = function installAutoAttackModule(bot) {
  const key = 'minibiaCopilot.attack.config';
  const saved = bot.storage.get(key, {}) || {};
  const config = { tickMs: 500, targetCooldownMs: 1200, targetHotbarSlot: 3,
    runeHotbarSlot: null, runeCooldownMs: 1200, maxTargetDistance: 5,
    meleeMode: true, safeDistance: 4, kitingEnabled: false, priorityTargets: [],
    ...saved, enabled: false };
  const state = { running: false, timerId: null, execute: false, lastAttempt: null,
    lastTargetHotkeyAt: 0, combatStartedAt: 0, engagedTargetId: null, lastError: null };
  const norm = v => String(v ?? '').trim().toLowerCase();
  const normalizeHotbarSlot = v => Number.isInteger(Number(v)) && Number(v) >= 1 && Number(v) <= 12 ? Number(v) : null;
  const delay = (v, fallback, min) => Math.max(min, Number.isFinite(Number(v)) ? Number(v) : fallback);
  function cleanNames(names) {
    return Array.isArray(names) ? names.map(x => String(x ?? '').trim()).filter((x,i,a) => x && a.findIndex(y => norm(y) === norm(x)) === i) : [];
  }
  config.priorityTargets = cleanNames(config.priorityTargets);
  function persist() { bot.storage.set(key, {...config}); }
  function getPriorityTargets() { return [...config.priorityTargets]; }
  function updateConfig(next = {}) {
    const copy = {...next};
    delete copy.executeDomClicks; delete copy.enabled;
    if ('priorityTargets' in copy) copy.priorityTargets = cleanNames(copy.priorityTargets);
    if ('runeHotbarSlot' in copy) copy.runeHotbarSlot = normalizeHotbarSlot(copy.runeHotbarSlot);
    if ('targetHotbarSlot' in copy) copy.targetHotbarSlot = normalizeHotbarSlot(copy.targetHotbarSlot) ?? config.targetHotbarSlot;
    Object.assign(config, copy); persist(); return {...config};
  }
  function addPriorityTarget(name) { updateConfig({priorityTargets:[...getPriorityTargets(),name]}); return getPriorityTargets(); }
  function removePriorityTarget(name) { updateConfig({priorityTargets:getPriorityTargets().filter(x=>norm(x)!==norm(name))}); return getPriorityTargets(); }
  function movePriorityTarget(name, direction) {
    const a = getPriorityTargets(), i = a.findIndex(x=>norm(x)===norm(name)), j=i+Math.sign(Number(direction));
    if(i>=0 && j>=0 && j<a.length) { [a[i],a[j]]=[a[j],a[i]]; updateConfig({priorityTargets:a}); }
    return getPriorityTargets();
  }
  function read() {
    const rows = bot.xray?.getActiveBattleTargets?.();
    return Array.isArray(rows) ? rows : [];
  }
  function findRow(id) {
    const matches = [...document.querySelectorAll('#battle-window .battle-window-target-wrapper[id]')]
      .filter(el => el.id === String(id) && el.isConnected && el.style.display === 'flex');
    return matches.length === 1 ? matches[0] : null;
  }
  function isCandidate(t) {
    if (!t?.active || !/^\d+$/.test(String(t.id)) || !getPriorityTargets().some(n=>norm(n)===norm(t.name))) return false;
    if (t.type === 0 || t.type === 'player' || t.kind === 'player' || String(t.detail || '').trim()) return false;
    if (!(Number.isFinite(t.health) && Number.isFinite(t.maxHealth) && t.health>0 && t.maxHealth>=t.health)) return false;
    const row = findRow(t.id);
    if (!row || norm(row.querySelector('.battle-window-target-title')?.textContent)!==norm(t.name)) return false;
    const mana = row.querySelector('.battle-window-target-stats-bar.mana');
    // Never infer that a missing/hidden mana bar proves a monster's type.
    // Reject any row with displayed mana, and only consider explicitly listed names.
    if (mana && mana.closest('.battle-window-bar-wrapper')?.style.display !== 'none') return false;
    return true;
  }
  function candidates(rows = read()) {
    const names = getPriorityTargets().map(norm);
    return rows.filter(isCandidate).sort((a,b)=> names.indexOf(norm(a.name))-names.indexOf(norm(b.name)) ||
      a.health/a.maxHealth-b.health/b.maxHealth || String(a.id).localeCompare(String(b.id)));
  }
  function getNearbyMonsters() { return candidates(); }
  function getCurrentTarget() { const s=read().filter(x=>x.selected); return s.length===1?s[0]:null; }
  function syncCombatState(current = getCurrentTarget()) {
    const active = state.running && config.enabled && !!current && isCandidate(current);
    if (!active) { state.combatStartedAt=0; state.engagedTargetId=null; return false; }
    if (state.engagedTargetId!==current.id) { state.engagedTargetId=current.id; state.combatStartedAt=Date.now(); }
    return true;
  }
  function canAttack(now=Date.now()) {
    const rows=read();
    return state.running && config.enabled && state.execute && !state.lastAttempt?.pending &&
      !rows.some(x=>x.selected) && candidates(rows).length>0 &&
      now-state.lastTargetHotkeyAt>=delay(config.targetCooldownMs,1200,500);
  }
  function triggerAttack(now=Date.now()) {
    if(!canAttack(now)) return false;
    const rows=read(); if(rows.some(x=>x.selected)) return false;
    const target=candidates(rows)[0]; if(!target) return false;
    const row=findRow(target.id); if(!row || !isCandidate(target)) return false;
    state.lastTargetHotkeyAt=now;
    state.lastAttempt={id:target.id, name:target.name, at:now, pending:true, confirmed:false};
    // Only the ordinary DOM click; no protected objects, packets, or synthetic trusted events.
    try { row.click(); } catch(e) { state.lastError=String(e); state.lastAttempt.pending=false; state.execute=false; return false; }
    return true;
  }
  function tryAttack() {
    if(!state.running || !config.enabled) return false;
    const rows=read(), selected=rows.filter(x=>x.selected);
    syncCombatState(selected.length===1?selected[0]:null);
    if(state.lastAttempt?.pending) {
      if(selected.length===1 && selected[0].id===state.lastAttempt.id) {
        state.lastAttempt.pending=false; state.lastAttempt.confirmed=true;
      } else if(selected.length || Date.now()-state.lastAttempt.at>=2500) {
        state.lastAttempt.pending=false; state.execute=false;
        state.lastError='DOM click not confirmed; execution disabled for this session';
      }
      return false;
    }
    if(selected.length) return false;
    return triggerAttack();
  }
  function tick() {
    if(!state.running) return;
    try { tryAttack(); } catch(e) { state.lastError=String(e); state.execute=false; bot.log?.('auto attack DOM:',state.lastError); }
    finally { if(state.running) state.timerId=window.setTimeout(tick,delay(config.tickMs,500,250)); }
  }
  function start(overrides={}) {
    updateConfig(overrides);
    if (overrides.executeDomClicks===true) { state.execute=true; state.lastAttempt=null; state.lastError=null; }
    if(state.running) return false;
    config.enabled=true; state.running=true; persist(); tick(); return true;
  }
  function stop(options={}) {
    state.running=false; state.execute=false; state.lastAttempt=null; state.combatStartedAt=0; state.engagedTargetId=null;
    if(state.timerId!==null) window.clearTimeout(state.timerId); state.timerId=null;
    if(options.persistEnabled!==false){config.enabled=false;persist();} return true;
  }
  function status() {
    const rows=read(), selected=rows.filter(x=>x.selected), current=selected.length===1?selected[0]:null;
    const combatActive=syncCombatState(current), nearby=candidates(rows);
    return { running:state.running, config:{...config}, source:'battle-list-dom', executionEnabled:state.execute,
      previewTarget:selected.length?null:nearby[0]||null, currentTarget:current, nearbyMonsters:nearby,
      targetCount:combatActive?1:0, combatActive, combatStartedAt:state.combatStartedAt,
      combatDurationMs:state.combatStartedAt?Math.max(0,Date.now()-state.combatStartedAt):0,
      engagedTargetId:state.engagedTargetId,lastTargetHotkeyAt:state.lastTargetHotkeyAt,lastRuneHotkeyAt:0,lastChaseAt:0,
      lastAttempt:state.lastAttempt?{...state.lastAttempt}:null,lastError:state.lastError,
      limitations:['No coordinates, follow, kiting or rune use','Monster identity not independently verified','DOM click requires live client confirmation'] };
  }
  const unsupported=()=>false;
  bot.attack={start,stop,status,updateConfig,tryAttack,canAttack,triggerAttack,
    canUseRune:unsupported,triggerRune:unsupported,getNearbyMonsters,getCurrentTarget,
    getCurrentFollowTarget:()=>null,isCombatActive:()=>syncCombatState(),syncMeleeChase:unsupported,
    normalizeHotbarSlot,getPriorityTargets,addPriorityTarget,removePriorityTarget,movePriorityTarget,clearSkipList:()=>{},config};
  bot.addCleanup?.(()=>stop({persistEnabled:false}));
};
