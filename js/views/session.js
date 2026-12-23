// MODO TREINO — interface de tela cheia, otimizada para uma mão, alto contraste e poucos toques.
import { h, clear, fmtClock, fmtDur, fmtNum, unlockAudio, beep, vibrate, keepAwake, isTimed, unitShort, unitLong } from '../util.js';
import * as store from '../store.js';
import { app } from '../app.js';
import { Session, createDraft, PHASE } from '../session.js';
import { icon, openSheet, confirmDialog, menuSheet, toast, stepper, scale, textArea, details } from '../ui.js';
import { exerciseVisual, exThumb, destroyTree } from '../visual.js';
import { EFFORT, RIR, FEEL } from '../data/seed.js';
import { sessionTotals } from '../stats.js';
import { loadText, repUnitText, restText, lastTime, lastTimeNode, fmtSet, liveRecord, recordLine, recordsOf } from './common.js';
import { suggestionCard, evaluateFor, recordOutcomes } from './suggestion.js';
import { pendingSuggestions, entryLoad } from '../progression.js';
import { alternatives } from '../alternatives.js';
import { groupBounds, inGroup } from '../biset.js';
import { pickExercises } from './workouts.js';
import { exerciseMeta } from './finder.js';

let S = null;          // Session ativa
let ui = null;         // estado da UI (refs dinâmicas, timers)

export async function hasDraft() {
  const d = await store.getDraft();
  return !!(d && d.cursor && d.cursor.phase !== PHASE.SUMMARY);
}
export async function discardDraft() { await store.clearDraft(); }

export async function startSession(workoutId) {
  const w = store.getWorkout(workoutId);
  if (!w || !w.items.length) { toast('Este treino não tem exercícios.'); return; }
  const existing = await store.getDraft();
  if (existing) {
    const keep = await confirmDialog({
      title: 'Há um treino em andamento', message: `“${existing.workoutName}” ainda não foi finalizado. Deseja continuar nele ou descartá-lo e começar este?`,
      confirmText: 'Continuar o anterior', cancelText: 'Descartar e começar novo',
    });
    if (keep) return resumeSession();
    await store.clearDraft();
  }
  unlockAudio();
  const session = new Session(createDraft(w));
  session.begin();                                    // o 1º exercício já começa; por repetição, a série também (settle)
  if (settings().autoStartSet) session.startSet();
  mount(session);
}

export async function resumeSession() {
  const d = await store.getDraft();
  if (!d) return;
  unlockAudio();
  mount(new Session(d));
}

// ------------------------------------------------------------------ montagem
function mount(session) {
  S = session;
  const root = document.getElementById('session-root');
  root.classList.add('on');
  document.body.classList.add('noscroll');
  app.sessionActive = true; document.body.classList.add('in-session');
  ui = { root, live: {}, visuals: [], timer: null, over: false, expandResult: false };
  root.addEventListener('pointerdown', unlockAudio, { passive: true });
  if (store.state.settings.wakeLock) keepAwake(true);
  ui.timer = setInterval(tick, 250);
  ui.onVis = () => { if (document.visibilityState === 'visible') { tick(); if (store.state.settings.wakeLock) keepAwake(true); } };
  document.addEventListener('visibilitychange', ui.onVis);
  render();
}

function unmount() {
  if (!ui) return;
  clearInterval(ui.timer);
  document.removeEventListener('visibilitychange', ui.onVis);
  destroyVisuals();
  const root = ui.root;
  clear(root); root.classList.remove('on');
  document.body.classList.remove('noscroll');
  keepAwake(false);
  app.sessionActive = false; document.body.classList.remove('in-session');
  ui = null; S = null;
}

function destroyVisuals() { ui.visuals.forEach((v) => destroyTree(v)); ui.visuals = []; }

function exFor(sx) {
  return store.getExercise(sx.exerciseId) || { id: sx.exerciseId, name: sx.name, group: sx.group, equipment: sx.equipment, art: sx.art, secondary: sx.secondary, repUnit: sx.repUnit, bodyweight: sx.bodyweight, instructions: [], defaults: {} };
}
const settings = () => store.state.settings;

// Só o que é POR TEMPO (alongamento, prancha, cardio) espera um toque em "Iniciar": a contagem começa ali.
// Por repetição não há o que cronometrar, então chegar ao exercício ou à série já é começar.
function settle() {
  const sx = S.cur;
  if (S.phase === PHASE.INTRO && sx.status !== 'done' && sx.status !== 'skipped') {
    S.begin();
    if (settings().autoStartSet) S.startSet();
  }
  if (S.phase === PHASE.READY && !isTimed(sx.repUnit)) S.startSet();
}
// Fim do descanso: segue sozinho, menos se ela estiver com uma janela aberta ou ajustando o resultado da série.
const busy = () => !!ui.pending || !!document.querySelector('#sheet-root .backdrop.open');
function leaveRest() { applyPending(); S.proceedFromRest({ autoStart: settings().autoStartSet }); render(); }

// ------------------------------------------------------------------ tick (cronômetros)
function tick() {
  if (!S || !ui) return;
  const L = ui.live, ph = S.phase;
  if (L.clock) L.clock.textContent = fmtClock(S.elapsedSec());
  if (ph === PHASE.RUNNING && L.timer && S.d.cursor.setStartedAt) {
    const el = (Date.now() - S.d.cursor.setStartedAt) / 1000, sx = S.cur;
    if (isTimed(sx.repUnit)) { // alongamento/prancha/cardio: contagem regressiva até a meta
      const rem = sx.target.reps * unitFactor(sx.repUnit) - el;
      L.timer.textContent = rem > 0 ? fmtClock(Math.ceil(rem)) : `+${fmtClock(Math.ceil(-rem))}`;
      L.timer.classList.toggle('over', rem <= 0);
      if (rem <= 0 && !ui.setAlerted) { ui.setAlerted = true; alertSimple(); }
    } else L.timer.textContent = fmtClock(el);
  }
  if (ph === PHASE.REST && S.d.cursor.rest && S.d.cursor.rest.endsAt) {
    const rem = S.restRemainingSec();
    const r = S.d.cursor.rest;
    if (L.timer) L.timer.textContent = rem > 0 ? fmtClock(Math.ceil(rem)) : `+${fmtClock(Math.ceil(-rem))}`;
    if (L.timer) L.timer.classList.toggle('over', rem <= 0);
    if (L.fill) L.fill.style.width = `${100 * Math.max(0, Math.min(1, rem / Math.max(1, r.plannedSec)))}%`;
    if (L.label) L.label.textContent = rem > 0 ? 'DESCANSO' : 'PRONTA PARA A PRÓXIMA';
    const over = rem <= 0;
    if (over !== ui.over) { ui.over = over; renderBottom(); }
    const due = S.restDue();
    if (due) S.markRestAlerted();
    const go = over && !r.instant && r.next !== 'finish' && !busy();
    if (go) leaveRest();
    if (due) alertSimple(); // depois de trocar de tela, para o aviso aparecer na tela nova
  }
  if (ph === PHASE.REST && L.restElapsed && S.d.cursor.rest && !S.d.cursor.rest.endsAt) L.restElapsed.textContent = '';
}

const unitFactor = (u) => (u === 'min' ? 60 : 1);
function alertSimple() {
  const el = ui.root.querySelector('.sess');
  if (el) { el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); }
  if (settings().sound) beep(3);
  if (settings().vibration) vibrate([220, 110, 220, 110, 420]);
}

// ------------------------------------------------------------------ render geral
function render() {
  if (!S || !ui) return;
  settle();
  destroyVisuals();
  const { root } = ui;
  ui.live = {}; ui.over = S.phase === PHASE.REST && S.d.cursor.rest && S.d.cursor.rest.endsAt ? S.restRemainingSec() <= 0 : false;
  const ph = S.phase;
  if (ph !== PHASE.REST) { ui.pending = null; ui.expandResult = false; } // rascunho do resultado só existe no descanso
  const view = ph === PHASE.OVERVIEW ? vOverview() : ph === PHASE.INTRO ? vIntro() : ph === PHASE.READY ? vReady() : ph === PHASE.RUNNING ? vRunning() : ph === PHASE.REST ? vRest() : ph === PHASE.FINISH ? vFinish() : vSummary();
  ui.view = view;
  const frame = h('div', { class: 'sess', role: 'application', 'aria-label': 'Modo treino' },
    ph === PHASE.SUMMARY ? null : topBar(),
    ph === PHASE.SUMMARY ? null : progressBar(),
    ui.body = h('div', { class: 's-body' }, view.body),
    ui.bottom = h('div', { class: 's-bottom' }, view.bottom));
  clear(root); root.appendChild(frame);
  tick();
  const sc = ui.body; sc.scrollTop = 0;
}
function renderBottom() { if (!ui || !ui.view) return; const b = ui.view.bottomFn ? ui.view.bottomFn() : ui.view.bottom; clear(ui.bottom); b.forEach((n) => ui.bottom.appendChild(n)); }

function topBar() {
  const c = S.d.cursor;
  const total = S.d.exercises.length;
  let where = '';
  if (S.phase === PHASE.OVERVIEW) where = 'Seu treino';
  else if (S.phase === PHASE.FINISH) where = 'Fim do treino';
  else where = `Exercício ${c.ei + 1} de ${total}`;
  const clockEl = h('div', { class: 'clock num', 'aria-label': 'Tempo total de treino' }, fmtClock(S.elapsedSec()));
  ui.live.clock = clockEl;
  return h('div', { class: 's-top' },
    h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Menu do treino', html: icon('left', 24), onClick: menu }),
    h('div', { class: 'mid' }, clockEl, h('div', { class: 'where' }, where)),
    h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Lista de exercícios', html: icon('list', 24), onClick: () => { applyPending(); S.openOverview(); render(); } }));
}
function progressBar() {
  return h('div', { class: 's-prog', 'aria-hidden': 'true' }, S.d.exercises.map((e, i) => h('i', { class: e.status === 'done' || e.status === 'skipped' ? 'done' : i === S.d.cursor.ei ? 'cur' : '' })));
}

function menu() {
  menuSheet('Treino', [
    { icon: 'list', label: 'Ver todos os exercícios', onClick: () => { applyPending(); S.openOverview(); render(); } },
    { icon: 'check', label: 'Finalizar treino agora', onClick: finishEarly },
    { icon: 'left', label: 'Sair daqui (continuar depois)', onClick: () => { applyPending(); unmount(); app.rerender(); } },
    { icon: 'trash', label: 'Descartar este treino', danger: true, onClick: discard },
  ]);
}
async function discard() {
  if (!(await confirmDialog({ title: 'Descartar treino?', message: 'Tudo o que foi registrado neste treino será perdido.', confirmText: 'Descartar', danger: true, className: 'dark' }))) return;
  await store.clearDraft(); unmount(); app.rerender();
}
async function finishEarly() {
  const pending = S.d.exercises.filter((e) => e.status === 'pending').length;
  const msg = pending ? `${pending} exercício(s) não feitos serão marcados como pulados.` : 'Os resultados registrados serão salvos no histórico.';
  if (!(await confirmDialog({ title: 'Finalizar treino agora?', message: msg, confirmText: 'Finalizar' }))) return;
  doFinish();
}

// ------------------------------------------------------------------ blocos reutilizáveis
function visual(sx, { big = false, fill = false, phaseText = false } = {}) {
  const v = exerciseVisual(exFor(sx), { compact: true, controls: big, phaseText, startOn: undefined });
  v.classList.add(fill ? 'sv-fill' : big ? 'sv-big' : 'sv-small');
  ui.visuals.push(v);
  return v;
}
const bigBtn = (label, cls, onClick, ic) => h('button', { type: 'button', class: `bigbtn ${cls || ''}`, onClick }, ic ? h('span', { html: icon(ic, 26) }) : null, h('span', null, label));

function setCells(sx, { editable = true } = {}) {
  const t = sx.target, p = sx.planned;
  const ex = exFor(sx);
  const cell = (val, lab, changed, onClick) => h(editable ? 'button' : 'div', { type: 'button', class: `cell ${changed ? 'edited' : ''}`, onClick, 'aria-label': `${lab}: ${val}. Toque para ajustar` }, h('b', null, val), h('span', null, lab));
  const open = () => adjustSheet();
  return h('div', { class: 's-set' },
    cell(t.load ? fmtNum(t.load, 1) : sx.bodyweight ? 'Corpo' : '—', t.load ? 'kg' : sx.bodyweight ? 'peso' : 'definir carga', t.load !== p.load, open),
    cell(repUnitText(ex, t.reps), isTimed(sx.repUnit) ? unitLong(sx.repUnit) : 'repetições', t.reps !== p.reps, open),
    cell(restText(t.rest), 'descanso', t.rest !== p.rest, open));
}
function infoPills(sx) {
  const ex = exFor(sx);
  return h('div', { class: 's-info' },
    h('span', { class: 'pill', html: `${icon('dumbbell', 16)}<span>${ex.equipment || '—'}</span>` }),
    h('span', { class: 'pill' }, ex.group || ''),
    sx.target.sets !== sx.planned.sets ? h('span', { class: 'pill' }, `${sx.target.sets} séries hoje`) : null);
}

// Sugestão de progressão ainda sem decisão para este exercício (ou null).
function pendingSuggestion(sx) {
  const res = sx.suggestionHandled ? null : evaluateFor(sx.exerciseId);
  return res && res.status === 'suggest' && !res.decided ? res : null;
}
// "Bi-set com X" (ou tri-set) para o exercício de índice i; null se ele não faz parte de um.
function bisetNode(i) {
  const xs = S.d.exercises;
  if (!inGroup(xs, i)) return null;
  const [a, b] = groupBounds(xs, i);
  const others = xs.slice(a, b + 1).filter((_, k) => a + k !== i).map((x) => x.name);
  return h('div', { class: 's-biset' }, h('span', { html: icon('link', 16) }), h('span', null, `${b - a > 1 ? 'Sequência' : 'Bi-set'} com ${others.join(' e ')}`));
}

// ------------------------------------------------------------------ Aquecimento (à parte: não conta em volume nem na progressão)
const canWarmup = (sx, ex) => !isTimed(sx.repUnit) && (ex.kind || 'forca') === 'forca';
function warmupBlock(sx, ex) {
  if (!canWarmup(sx, ex)) return null;
  const list = sx.warmups || [];
  if (!list.length && sx.sets.length) return null;
  return h('div', { class: 's-warm' },
    list.length ? h('span', { class: 'lb' }, 'Aquecimento') : null,
    list.map((x, i) => h('button', { type: 'button', class: 'pill', 'aria-label': `Remover aquecimento ${fmtSet(ex, x)}`, onClick: async () => {
      if (!(await confirmDialog({ title: 'Remover este aquecimento?', message: fmtSet(ex, x), confirmText: 'Remover', className: 'dark' }))) return;
      S.removeWarmup(i); render();
    } }, fmtSet(ex, x))),
    sx.sets.length ? null : h('button', { type: 'button', class: 'pill add', onClick: () => warmupSheet(sx, ex) }, h('span', { html: icon('plus', 16) }), list.length ? 'Outra' : 'Série de aquecimento'));
}
function warmupSheet(sx, ex) {
  const prev = sx.warmups?.[sx.warmups.length - 1];
  const step = ex.defaults?.loadStep && ex.defaults.loadStep <= 2.5 ? ex.defaults.loadStep : 1;
  const sLoad = stepper({ value: prev ? prev.load : Math.round(sx.target.load / 2 / step) * step, min: 0, max: 999, step, unit: 'kg', big: true, label: 'Carga do aquecimento' });
  const sReps = stepper({ value: prev ? prev.reps : sx.target.reps, min: 1, max: 300, decimals: 0, big: true, label: 'Repetições do aquecimento' });
  const s = openSheet({
    title: 'Série de aquecimento', className: 'compact dark',
    body: [h('p', { class: 'muted', style: { marginBottom: '12px' } }, 'Fica registrada à parte: não entra no volume, no histórico de cargas nem nas sugestões de progressão.'),
      h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Carga'), sLoad), h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Repetições'), sReps)],
    footer: [btn2('Cancelar', 'secondary', () => s.close()), btn2('Registrar', 'primary', () => { S.addWarmup({ load: sLoad.get(), reps: sReps.get() }); s.close(); render(); })],
  });
}

// ------------------------------------------------------------------ Trocar exercício (aparelho ocupado…)
function swapSheet() {
  const sx = S.cur, ex = exFor(sx);
  const inSession = S.d.exercises.map((x) => x.exerciseId);
  const doneIds = new Set(store.state.sessions.flatMap((r) => r.exercises.filter((x) => x.sets?.length).map((x) => x.exerciseId)));
  const alts = alternatives(ex, store.listExercises(), { exclude: inSession, doneIds });
  const row = (e) => h('button', { type: 'button', class: 'li', onClick: () => { s.close(); confirmSwap(sx, e); } },
    exThumb(e), h('div', { class: 'grow' }, h('div', { class: 't' }, e.name), exerciseMeta(e)));
  const s = openSheet({
    title: 'Trocar exercício', className: 'tall dark swap',
    body: [
      S.d.exercises.some((x, i) => i !== S.d.cursor.ei && S._open(i)) ? h('button', { type: 'button', class: 'btn secondary block later', onClick: () => { s.close(); S.openOverview(); render(); } }, 'Aparelho ocupado? Fazer outro do treino e voltar depois') : null,
      h('p', { class: 'muted', style: { marginBottom: '12px' } }, `No lugar de ${sx.name}.`, alts.length ? ` Opções de ${String(ex.group || '').toLowerCase()}:` : ''),
      alts.length ? h('div', { class: 'list' }, alts.map(row)) : null,
    ],
    footer: [btn2('Buscar outro', 'secondary', async () => {
      s.close();
      const [id] = await pickExercises({ multi: false, title: 'Trocar por…', exclude: inSession, create: false });
      const e = id && store.getExercise(id);
      if (e) confirmSwap(sx, e);
    })],
  });
}
function confirmSwap(sx, next) {
  const last = lastTime(next.id), load = last ? entryLoad(last) : next.defaults?.load || 0;
  const go = async (scope) => {
    s.close();
    await S.swapExercise(next, scope, { load });
    toast(scope === 'default' ? 'Troca salva no treino.' : 'Troca feita somente para hoje.');
    render();
  };
  const s = openSheet({
    title: `Trocar por ${next.name}?`, className: 'compact dark',
    body: [
      h('div', { style: { display: 'flex', gap: '12px', alignItems: 'center' } }, exThumb(next),
        h('p', { class: 'muted' }, load ? `Carga da última vez: ${fmtNum(load, 1)} kg.` : next.bodyweight ? 'Peso corporal.' : 'Sem carga registrada ainda: defina antes de começar.')),
      sx.sets.length ? h('p', { class: 'muted', style: { marginTop: '10px' } }, `${sx.sets.length === 1 ? 'A série já feita continua registrada' : `As ${sx.sets.length} séries já feitas continuam registradas`} em ${sx.name}.`) : null,
    ],
    footer: h('div', { style: { display: 'grid', gap: '10px', width: '100%' } },
      btn2('Usar somente hoje', 'primary', () => go('today')),
      S.canSetDefault ? btn2('Tornar novo padrão', 'secondary', () => go('default')) : null,
      btn2('Cancelar', 'ghost', () => s.close())),
  });
}
const howTo = (ex) => (ex.instructions?.length ? details('Como fazer', h('ol', { class: 'steps' }, ex.instructions.map((s2) => h('li', null, s2)))) : null);

// ------------------------------------------------------------------ INTRO (exercício já concluído ou pulado, aberto pela lista)
function vIntro() {
  const sx = S.cur, ex = exFor(sx);
  const body = [
    h('div', null, h('div', { class: 's-title' }, sx.name),
      h('div', { class: 's-sub' }, `${sx.target.sets} séries × ${repUnitText(ex, sx.target.reps)}${isTimed(sx.repUnit) ? '' : ' repetições'}`)),
    bisetNode(S.d.cursor.ei),
    visual(sx, { big: true, phaseText: true }),
    setCells(sx),
    infoPills(sx),
    sx.notes ? h('div', { class: 's-last' }, h('b', null, 'Observação: '), sx.notes) : null,
    lastTimeNode(sx.exerciseId, ex),
    howTo(ex),
  ];
  const bottom = [bigBtn(sx.status === 'skipped' ? 'Fazer este exercício' : 'Série extra', 'primary', () => { S.reopen(); if (settings().autoStartSet) S.startSet(); render(); }, 'plus'),
    bigBtn('Voltar à lista', 'sec', () => { S.openOverview(); render(); })];
  return { body, bottom };
}

// ------------------------------------------------------------------ READY (antes de cada série por tempo)
// Corpo comum: antes da série (por tempo) e durante a série (por repetição, que não passa pelo READY).
// Tela enxuta: nome, imagem grande, três valores que se tocam para mudar e UM botão principal. O resto fica no (i) e em "Mais".
const nameRow = (sx, ex) => h('div', { class: 's-name' }, h('div', { class: 's-title' }, sx.name),
  h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Como fazer', html: icon('info', 22), onClick: () => infoSheet(sx, ex) }));
function bigCells(sx, ex, { editable = true } = {}) {
  const t = sx.target, p = sx.planned, timed = isTimed(sx.repUnit);
  const cell = (lab, val, changed) => h(editable ? 'button' : 'div', editable ? { type: 'button', class: `cell ${changed ? 'edited' : ''}`, onClick: () => adjustSheet(), 'aria-label': `${lab}: ${Array.isArray(val) ? val.join('') : val}. Toque para alterar` } : { class: 'cell' },
    h('span', null, lab), h('b', String(val).length > 4 && !Array.isArray(val) ? { class: 'long' } : null, Array.isArray(val) ? [val[0], h('small', null, val[1])] : val));
  return h('div', { class: 's-set lab-top' },
    cell('Série', [`${Math.min(sx.sets.length + 1, t.sets)}`, `/${t.sets}`], t.sets !== p.sets),
    cell(timed ? 'Tempo' : 'Repetições', repUnitText(ex, t.reps), t.reps !== p.reps),
    cell('Carga', t.load ? [fmtNum(t.load, 1), ' kg'] : sx.bodyweight ? 'Corpo' : '—', t.load !== p.load));
}
function setBody() {
  const sx = S.cur, ex = exFor(sx);
  const prev = sx.sets[sx.sets.length - 1];
  const keep = prev && Math.abs((prev.load || 0) - sx.target.load) > 0.01 ? prev : null;
  const sug = !prev && sx.introSkipped ? pendingSuggestion(sx) : null; // sugestão só na 1ª série
  const last = lastTime(sx.exerciseId);
  const line = prev ? `Série ${prev.n}: ${fmtSet(ex, prev)}` : last ? `Última vez: ${last.sets.map((x) => fmtSet(ex, x)).join(' · ')}` : 'Toque em um valor para mudar';
  const pill = (txt, ic, onClick) => h('button', { type: 'button', class: 's-tip', onClick }, h('span', { html: icon(ic, 18) }), h('span', null, txt));
  return [
    nameRow(sx, ex),
    sx.swappedFrom ? h('div', { class: 's-sub' }, `No lugar de ${sx.swappedFrom}`) : null,
    bisetNode(S.d.cursor.ei),
    visual(sx, { fill: true }),
    bigCells(sx, ex),
    h('p', { class: 's-hint' }, line),
    sug ? pill(`Sugestão: testar ${fmtNum(sug.suggestedLoad, 1)} kg`, 'sparkle', () => suggestionSheet(sx, sug)) : null,
    keep ? pill(`Usar ${fmtNum(keep.load, 1)} kg como na série anterior`, 'check', async () => { await S.adjustTarget({ load: keep.load }, 'today'); render(); }) : null,
    sx.warmups?.length ? warmupBlock(sx, ex) : null,
    !prev && sx.notes ? h('div', { class: 's-last' }, h('b', null, 'Observação: '), sx.notes) : null,
  ];
}
function infoSheet(sx, ex) {
  openSheet({ title: sx.name, className: 'tall dark', body: [
    infoPills(sx),
    ex.instructions?.length ? h('ol', { class: 'steps', style: { marginTop: '14px' } }, ex.instructions.map((x) => h('li', null, x))) : null,
    ex.tips?.length ? h('p', { class: 'muted', style: { margin: '12px 0' } }, h('b', null, 'Dica: '), ex.tips.join(' ')) : null,
    sx.notes ? h('p', { style: { margin: '12px 0' } }, h('b', null, 'Observação: '), sx.notes) : null,
    lastTimeNode(sx.exerciseId, ex),
  ] });
}
function suggestionSheet(sx, res) {
  const s = openSheet({ title: 'Sugestão de progressão', className: 'tall dark', body: suggestionCard(res, {
    workoutId: S.d.workoutId, compact: false,
    onDecided: async (rec) => { s.close(); if (rec.decision !== 'ignored') await S.adjustTarget({ load: rec.newLoad }, 'suggestion'); sx.suggestionHandled = true; S._save(); render(); },
  }) });
}
const setActions = () => h('div', { class: 'btnrow' }, bigBtn('Trocar', 'sec', swapSheet, 'swap'), bigBtn('Mais', 'sec', moreSheet, 'more'));
function moreSheet() {
  const sx = S.cur, ex = exFor(sx);
  menuSheet(sx.name, [
    { icon: 'edit', label: 'Ajustar séries, carga e descanso', onClick: adjustSheet },
    canWarmup(sx, ex) && !sx.sets.length ? { icon: 'flame', label: 'Série de aquecimento', onClick: () => warmupSheet(sx, ex) } : null,
    { icon: 'info', label: 'Como fazer', onClick: () => infoSheet(sx, ex) },
    { icon: 'skip', label: sx.sets.length ? 'Encerrar este exercício' : 'Pular este exercício', onClick: endEx },
  ]);
}
function vReady() {
  return { body: setBody(), bottom: [bigBtn('Iniciar', 'primary', () => { S.startSet(); render(); }, 'play'), setActions()] };
}
async function endEx() {
  const sx = S.cur;
  const msg = sx.sets.length ? `Você fez ${sx.sets.length} de ${sx.target.sets} séries. Encerrar este exercício e seguir?` : 'Ele ficará marcado como pulado.';
  if (!(await confirmDialog({ title: sx.sets.length ? 'Encerrar exercício?' : 'Pular exercício?', message: msg, confirmText: sx.sets.length ? 'Encerrar' : 'Pular' }))) return;
  S.skipExercise(); render();
}

// ------------------------------------------------------------------ RUNNING
// Por TEMPO (prancha, alongamento, cardio): contagem regressiva + "Terminei".
// Por REPETIÇÃO: sem cronômetro (o tempo da série continua sendo registrado) e o botão é "Descansar",
// que encerra a série e inicia o descanso. Na última série do treino não há descanso: continua "Terminei".
function vRunning() {
  ui.setAlerted = false;
  const sx = S.cur, ex = exFor(sx);
  const timed = isTimed(sx.repUnit);
  const timer = timed ? h('div', { class: 'timer-big num', 'aria-live': 'off' }, '00:00') : null;
  if (timer) ui.live.timer = timer;
  const body = !timed ? setBody() : [
    nameRow(sx, ex),
    bisetNode(S.d.cursor.ei),
    visual(sx, { fill: true }),
    h('div', { class: 'timer-wrap' }, h('div', { class: 'timer-label', style: { color: 'var(--s-go)' } }, 'TEMPO RESTANTE'), timer),
    h('p', { class: 's-hint' }, `Série ${S.nextSetIndex + 1} de ${sx.target.sets} · ${repUnitText(ex, sx.target.reps)}${sx.target.load ? ` · ${fmtNum(sx.target.load, 1)} kg` : ''}`),
  ];
  const rests = !timed && !S.finishesWorkout && !S.flowsToPartner; // no bi-set o descanso só vem no fim da volta
  const bottom = [
    bigBtn(rests ? 'Descansar' : 'Terminei', 'go', () => {
      // exercício cronometrado: registra o tempo REAL feito (não o planejado)
      const el = (Date.now() - (S.d.cursor.setStartedAt || Date.now())) / 1000;
      S.finishSet(timed ? { reps: Math.max(1, Math.round(el / unitFactor(sx.repUnit))) } : undefined);
      ui.expandResult = false; render();
    }, rests ? 'timer' : 'check'),
    !timed ? setActions() : bigBtn('Cancelar início', 'sec', () => { S.d.cursor.phase = PHASE.READY; S.d.cursor.setStartedAt = null; S._save(); render(); }),
  ];
  return { body, bottom };
}

// ------------------------------------------------------------------ REST (descanso + registrar resultado)
function vRest() {
  const c = S.d.cursor, r = c.rest;
  const sx = S.d.exercises[r.ei], ex = exFor(sx);
  const set = sx.sets[r.setIdx];
  const isFinish = r.next === 'finish';
  const body = [];

  if (r.instant) {
    body.push(h('div', null, h('div', { class: 's-title' }, 'Sem descanso'), h('div', { class: 's-sub' }, 'Siga direto para o próximo do bi-set.')));
    body.push(nextNode(S.d.exercises[r.nextEi]));
  } else if (!isFinish && ui.expandResult) {
    const timer = h('div', { class: 'timer-big num', style: { fontSize: 'min(44px, 11.2vw)' }, 'aria-live': 'off' }, fmtClock(r.plannedSec));
    const label = h('div', { class: 'timer-label' }, 'DESCANSO');
    ui.live.timer = timer; ui.live.label = label;
    body.push(h('div', { class: 'timer-sticky' }, h('div', { class: 'grow' }, label, timer), h('div', { class: 'btnrow', style: { flex: 'none', width: '176px' } }, bigBtn('+15s', 'sec', () => { S.addRest(15); render(); }), bigBtn('Editar', 'sec', editRest))));
  } else if (!isFinish) {
    // Mesma tela do exercício, já mostrando o que vem a seguir; a contagem fica no botão principal (restButton).
    const i = r.next === 'exercise' ? S.nextPendingIndex(r.ei) : r.next === 'partner' ? r.nextEi : r.ei;
    const nx = S.d.exercises[i] || sx, same = nx === sx, nex = exFor(nx), rec = liveRecord(sx, r.setIdx);
    body.push(same ? null : h('div', { class: 's-next' }, 'A seguir'), nameRow(nx, nex), bisetNode(i), visual(nx, { fill: true }), bigCells(nx, nex, { editable: same }),
      h('button', { type: 'button', class: 's-did', 'aria-label': `Ajustar o que você fez na série ${set.n}: ${fmtSet(ex, set)}`, onClick: () => { ui.expandResult = true; ui.pending = fresh(set); render(); } },
        h('span', null, same ? `Série ${set.n} feita: ` : `${sx.name}: `, h('b', null, fmtSet(ex, set))), h('span', { class: 'link' }, 'Ajustar')),
      rec ? recordLine(rec) : null);
    return restView(r, body);
  } else {
    body.push(h('div', null, h('div', { class: 's-title' }, 'Última série registrada'), h('div', { class: 's-sub' }, 'Confira o resultado e finalize o treino.')));
  }
  const rec = liveRecord(sx, r.setIdx);
  if (rec) body.push(recordLine(rec));
  body.push(resultCard(sx, ex, set, isFinish));

  // próxima etapa
  if (r.next === 'set') {
    body.push(h('div', { class: 's-last' }, h('b', null, 'Próxima: '), `Série ${sx.sets.length + 1} de ${sx.target.sets} · ${fmtSet(ex, { load: sx.target.load, reps: sx.target.reps })}`));
  } else if (r.next === 'partner' && !r.instant) {
    body.push(nextNode(S.d.exercises[r.nextEi]));
  } else if (r.next === 'exercise') {
    const i = S.nextPendingIndex(r.ei);
    const nx = i >= 0 ? S.d.exercises[i] : null;
    if (nx) body.push(h('div', { class: 's-last', style: { display: 'flex', alignItems: 'center', gap: '12px' } }, exThumb(exFor(nx)), h('div', null, h('b', null, 'Próximo exercício'), h('br'), nx.name)));
  }

  return restView(r, body);
}
function restView(r, body) {
  const bottomFn = () => {
    const rem = r.endsAt ? S.restRemainingSec() : 0;
    if (r.next === 'finish') return [bigBtn('Finalizar treino', 'go', () => doFinish(), 'check')];
    if (r.instant) return [bigBtn(S.d.exercises[r.nextEi].sets.length && isTimed(S.d.exercises[r.nextEi].repUnit) ? 'Iniciar' : 'Ir para o próximo', 'primary', leaveRest, 'play')];
    if (rem <= 0) return [bigBtn(r.next === 'exercise' ? 'Próximo exercício' : 'Próxima série', 'go', leaveRest, 'play')];
    if (ui.expandResult) return [bigBtn('Pular descanso', 'rest', leaveRest, 'skip')];
    const more = (sec) => bigBtn(`+${sec}s`, 'sec', () => { S.addRest(sec); renderBottom(); tick(); });
    return [restButton(r), h('div', { class: 'btnrow' }, more(15), more(30), bigBtn('Editar', 'sec', editRest))];
  };
  return { body, bottom: bottomFn(), bottomFn };
}
// O botão "Descansar" vira a contagem do descanso, no mesmo lugar. Tocar nele pula; os primeiros instantes são
// ignorados para um toque duplo em "Descansar" não pular sem querer.
function restButton(r) {
  const timer = h('span', { class: 'timer-big num', 'aria-live': 'off' }, fmtClock(r.plannedSec)), fill = h('i', { 'aria-hidden': 'true' });
  ui.live.timer = timer; ui.live.fill = fill;
  return h('button', { type: 'button', class: 'bigbtn restbtn', 'aria-label': 'Pular descanso', onClick: () => { if (Date.now() - r.startedAt > 700) leaveRest(); } },
    fill, h('span', { class: 'rb-lab' }, 'Descanso'), timer, h('span', { class: 'rb-skip' }, 'Pular'));
}

function nextNode(nx) {
  const ex = exFor(nx);
  return h('div', { class: 's-last', style: { display: 'flex', alignItems: 'center', gap: '12px' } }, exThumb(ex),
    h('div', null, h('b', null, nx.name), h('br'), `Série ${nx.sets.length + 1} de ${nx.target.sets} · ${fmtSet(ex, { load: nx.target.load, reps: nx.target.reps })}`));
}

// Resultado da série (reps, carga, esforço, RIR). A edição fica num rascunho (ui.pending) até "Salvar";
// "Descartar" abandona. Ao seguir em frente (próxima série, finalizar…) o rascunho aberto é aplicado, para não perder o que foi digitado.
const fresh = (set) => ({ reps: set.reps, load: set.load, effort: set.effort ?? null, rir: set.rir ?? null });
function applyPending() {
  if (!ui || !ui.pending) return;
  const p = ui.pending; ui.pending = null; ui.expandResult = false;
  const r = S.d.cursor.rest;
  const sx = r ? S.d.exercises[r.ei] : null, set = sx && sx.sets[r.setIdx];
  if (!set) return;
  const patch = {};
  for (const k of ['reps', 'load', 'effort', 'rir']) if ((p[k] ?? null) !== (set[k] ?? null)) patch[k] = p[k];
  if (Object.keys(patch).length) S.editLastSet(patch);
}
function resultCard(sx, ex, set, expanded) {
  const open = expanded || ui.expandResult;
  if (open && !ui.pending) ui.pending = fresh(set);
  const card = h('div', { class: 's-edit' });
  const summary = () => fmtSet(ex, set);
  const head = h('div', { class: 'row sb' }, h('div', null, h('h4', { style: { margin: 0 } }, `Série ${set.n} · o que você fez`), h('b', { style: { fontSize: '20px' } }, summary())),
    open ? null : h('button', { type: 'button', class: 'btn sm secondary', onClick: () => { ui.expandResult = true; ui.pending = fresh(set); render(); } }, 'Ajustar'));
  card.appendChild(head);
  if (open) {
    const P = ui.pending;
    const sReps = stepper({ value: P.reps, min: 0, max: 300, decimals: 0, big: true, label: 'Repetições', onChange: (v) => { P.reps = v; } });
    const sLoad = stepper({ value: P.load, min: 0, max: 999, step: ex.defaults?.loadStep && ex.defaults.loadStep <= 2.5 ? ex.defaults.loadStep : 1, unit: 'kg', big: true, label: 'Carga', onChange: (v) => { P.load = v; } });
    card.appendChild(h('div', { style: { display: 'grid', gap: '10px', marginTop: '12px' } },
      h('div', null, h('div', { class: 's-sub', style: { margin: '0 0 6px' } }, isTimed(sx.repUnit) ? (unitLong(sx.repUnit)[0].toUpperCase() + unitLong(sx.repUnit).slice(1) + ' realizados') : 'Repetições realizadas'), sReps),
      h('div', null, h('div', { class: 's-sub', style: { margin: '0 0 6px' } }, 'Carga usada'), sLoad)));
    card.appendChild(h('div', { style: { marginTop: '14px' } },
      h('div', { class: 's-sub', style: { margin: '0 0 6px' } }, 'Como foi? (opcional)'),
      scale({ options: EFFORT, value: P.effort, cls: 'effort', onChange: (v) => { P.effort = v; } }),
      h('div', { class: 's-sub', style: { margin: '12px 0 6px' } }, 'Quantas repetições você acha que conseguiria fazer além das realizadas? (opcional)'),
      scale({ options: RIR, value: P.rir, cls: 'nums', onChange: (v) => { P.rir = v; } })));
    card.appendChild(h('div', { class: 'row', style: { marginTop: '14px' } },
      h('button', { type: 'button', class: 'btn secondary grow', onClick: () => { ui.pending = null; ui.expandResult = false; render(); } }, 'Descartar'),
      h('button', { type: 'button', class: 'btn primary grow', onClick: () => { applyPending(); render(); } }, 'Salvar')));
  }
  return card;
}

function editRest() {
  const r = S.d.cursor.rest; if (!r) return;
  const st = stepper({ value: r.plannedSec, min: 5, max: 900, step: 15, decimals: 0, unit: 's', big: true, label: 'Descanso' });
  const s = openSheet({
    title: 'Editar descanso', className: 'compact dark', body: [h('p', { class: 'muted', style: { marginBottom: '12px' } }, 'Tempo total deste descanso (o tempo realmente descansado também é registrado).'), st],
    footer: [btn2('Descartar', 'secondary', () => s.close()), btn2('Aplicar', 'primary', () => { S.setRest(st.get()); s.close(); render(); })],
  });
}
const btn2 = (label, kind, onClick) => h('button', { type: 'button', class: `btn ${kind} lg`, onClick }, label);

// ------------------------------------------------------------------ Ajustar (somente hoje × novo padrão)
function adjustSheet() {
  const sx = S.cur, ex = exFor(sx);
  const t = sx.target;
  const sLoad = stepper({ value: t.load, min: 0, max: 999, step: ex.defaults?.loadStep && ex.defaults.loadStep <= 2.5 ? ex.defaults.loadStep : 1, unit: 'kg', label: 'Carga' });
  const sReps = stepper({ value: t.reps, min: 1, max: 300, decimals: 0, label: 'Repetições' });
  const sSets = stepper({ value: t.sets, min: Math.max(1, sx.sets.length || 1), max: 20, decimals: 0, label: 'Séries' });
  const sRest = stepper({ value: t.rest, min: 0, max: 900, step: 15, decimals: 0, unit: 's', label: 'Descanso' });
  const form = () => JSON.stringify([sLoad.get(), sReps.get(), sSets.get(), sRest.get()]);
  const initial = form();
  const apply = async (scope) => {
    const patch = { load: sLoad.get(), reps: sReps.get(), sets: sSets.get(), rest: sRest.get() };
    const changed = Object.keys(patch).some((k) => patch[k] !== t[k]);
    s.close();
    if (!changed) return;
    await S.adjustTarget(patch, scope);
    toast(scope === 'default' ? 'Novo padrão salvo no treino.' : 'Ajustado somente para hoje.');
    render();
  };
  const s = openSheet({
    title: `Ajustar — ${sx.name}`, className: 'tall dark', guard: () => form() !== initial,
    body: [
      h('div', { class: 'two', style: { marginBottom: '6px' } }, h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Carga'), sLoad), h('div', { class: 'field' }, h('span', { class: 'field-label' }, isTimed(sx.repUnit) ? (unitLong(sx.repUnit)[0].toUpperCase() + unitLong(sx.repUnit).slice(1)) : 'Repetições'), sReps)),
      h('div', { class: 'two' }, h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Séries'), sSets), h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Descanso'), sRest)),
      h('p', { class: 'muted', style: { fontSize: '13px' } }, `Planejado: ${t.load === sx.planned.load ? '' : ''}${sx.planned.sets}× ${repUnitText(ex, sx.planned.reps)} · ${loadText(ex, sx.planned.load)} · ${restText(sx.planned.rest)}. O que for realizado hoje fica registrado separadamente do plano.`),
    ],
    footer: h('div', { style: { display: 'grid', gap: '10px', width: '100%' } },
      h('button', { type: 'button', class: 'btn primary lg', onClick: () => apply('today') }, 'Usar somente hoje'),
      S.canSetDefault ? h('button', { type: 'button', class: 'btn secondary lg', onClick: () => apply('default') }, 'Tornar novo padrão') : null,
      h('button', { type: 'button', class: 'btn ghost lg', onClick: () => s.close() }, 'Descartar'),
      h('p', { class: 'muted', style: { fontSize: '12.5px', textAlign: 'center' } }, '“Somente hoje” não altera o treino planejado. “Novo padrão” também atualiza o plano para os próximos treinos.')),
  });
}

// ------------------------------------------------------------------ OVERVIEW
function vOverview() {
  const items = S.d.exercises.map((sx, i) => {
    const mark = sx.status === 'done' ? h('span', { class: 'tick', html: icon('check', 16) }) : sx.status === 'skipped' ? h('span', { class: 'tick skip', html: icon('skip', 14) }) : null;
    return h('button', { type: 'button', class: `it ${i === S.d.cursor.ei ? 'cur' : ''}`, onClick: () => { S.goTo(i); render(); } },
      exThumb(exFor(sx)),
      h('div', { class: 'grow' }, h('b', null, `${i + 1}. ${sx.name}`), h('small', null, `${sx.sets.length}/${sx.target.sets} séries${sx.status === 'skipped' ? ' · pulado' : sx.status === 'done' ? ' · concluído' : ''}${inGroup(S.d.exercises, i) ? ' · bi-set' : ''}`)),
      mark);
  });
  const body = [h('div', null, h('div', { class: 's-title' }, S.d.workoutName), h('div', { class: 's-sub' }, 'Toque em um exercício para ir até ele (útil quando o aparelho está ocupado).')), h('div', { class: 's-list' }, items)];
  const nx = S.openIndex();
  const bottom = [
    nx >= 0 ? bigBtn('Continuar', 'primary', () => { S.goTo(nx); render(); }, 'play') : null,
    bigBtn('Finalizar treino', nx >= 0 ? 'sec' : 'go', finishEarly, 'check'),
  ].filter(Boolean);
  return { body, bottom };
}

// ------------------------------------------------------------------ FINISH (todos concluídos)
function vFinish() {
  const t = sessionTotals({ ...S.d, endedAt: Date.now(), durationSec: S.elapsedSec() });
  const body = [
    h('div', null, h('div', { class: 's-title' }, 'Tudo feito!'), h('div', { class: 's-sub' }, 'Todos os exercícios foram concluídos ou pulados.')),
    h('div', { class: 's-sum' },
      sumCell(fmtDur(S.elapsedSec()), 'Duração'), sumCell(t.exercises, 'Exercícios'), sumCell(t.sets, 'Séries'), sumCell(fmtNum(t.volume, 0) + ' kg', 'Volume')),
  ];
  return { body, bottom: [bigBtn('Finalizar treino', 'go', () => doFinish(), 'check'), bigBtn('Voltar à lista', 'sec', () => { S.openOverview(); render(); })] };
}
const sumCell = (v, l) => h('div', { class: 'cell' }, h('b', null, v), h('span', null, l));

// ------------------------------------------------------------------ SUMMARY
async function doFinish() {
  applyPending();
  const rec = S.finishWorkout();
  await store.addSession(rec);
  await recordOutcomes(rec);
  await store.clearDraft();
  ui.saved = rec;
  render();
}

function vSummary() {
  const rec = ui.saved || S.record();
  const t = rec.totals || sessionTotals(rec);
  ui.fd = ui.fd || { feel: rec.feel ?? null, note: rec.note || '' };
  const note = textArea(ui.fd.note, { placeholder: 'Observação livre (opcional)', rows: 3 });
  const changed = () => (ui.fd.feel ?? null) !== (rec.feel ?? null) || (ui.fd.note || '').trim() !== (rec.note || '').trim();
  note.addEventListener('input', () => { ui.fd.note = note.value; renderBottom(); });
  const feelScale = scale({ options: FEEL, value: ui.fd.feel, onChange: (v) => { ui.fd.feel = v; renderBottom(); } });
  const done = rec.exercises.filter((e) => e.sets?.length);
  const doneExIds = done.map((e) => e.exerciseId);
  const sugs = pendingSuggestions(store.state, doneExIds);
  const records = recordsOf(rec.id);
  const body = [
    h('div', { style: { textAlign: 'center', padding: 'calc(18px + var(--safe-t)) 0 0' } },
      h('div', { class: 'tick', style: { width: '56px', height: '56px', margin: '0 auto 10px', background: 'var(--s-go)', color: '#04210F', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center' }, html: icon('check', 30) }),
      h('div', { class: 's-title' }, 'TREINO CONCLUÍDO'), h('div', { class: 's-sub' }, rec.workoutName)),
    h('div', { class: 's-sum' },
      sumCell(fmtDur(rec.durationSec), 'Duração'), sumCell(t.exercises, 'Exercícios'), sumCell(t.sets, 'Séries'), sumCell(fmtNum(t.reps, 0), 'Repetições'),
      sumCell(`${fmtNum(t.volume, 0)} kg`, 'Volume'), sumCell(fmtDur(t.rest), 'Descanso total')),
    records.length ? h('div', { class: 's-edit recs' }, h('h4', null, records.length === 1 ? 'Recorde de hoje' : `${records.length} recordes hoje`), records.map((r) => recordLine(r, { name: r.name }))) : null,
    h('div', { class: 's-edit' }, h('h4', null, 'Como você se sentiu?'), feelScale, h('div', { style: { marginTop: '12px' } }, note)),
    sugs.length ? h('div', null, h('div', { class: 's-sub', style: { margin: '4px 0 8px' } }, 'Insights de progressão'), sugs.slice(0, 3).map((r) => h('div', { style: { marginBottom: '10px' } }, h('div', { class: 's-sub', style: { margin: '0 0 6px', color: '#fff' } }, store.getExercise(r.exerciseId)?.name || ''), suggestionCard(r, { workoutId: rec.workoutId, onDecided: () => render() })))) : null,
  ];
  // o treino já está no histórico; aqui só se grava (ou descarta) a sensação e a observação
  const bottomFn = () => [
    bigBtn('Salvar e fechar', 'primary', async () => {
      const f = feelScale.get();
      await store.updateSession({ ...rec, feel: f ?? null, note: note.value.trim() });
      unmount(); toast('Treino salvo no histórico.'); app.navigate('/');
    }, 'check'),
    changed() ? bigBtn('Descartar alterações', 'sec', () => { unmount(); toast('Alterações descartadas. O treino continua salvo.'); app.navigate('/'); }) : null,
    bigBtn('Ver evolução', 'sec', async () => {
      const f = feelScale.get();
      await store.updateSession({ ...rec, feel: f ?? null, note: note.value.trim() });
      unmount(); app.navigate('/evolucao');
    }),
  ].filter(Boolean);
  return { body, bottom: bottomFn(), bottomFn };
}
