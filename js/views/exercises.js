// Biblioteca de exercícios, tela do exercício (animação + histórico + mídia) e edição.
import { h, clear, fmtNum, fmtDur, fmtDate, fmtTime, norm, groupBy, isTimed, unitShort, unitLong, uid } from '../util.js';
import { currentBest } from '../records.js';
import * as store from '../store.js';
import { app } from '../app.js';
import {
  btn, icon, iconBtn, pageHead, chips, field, textInput, textArea, selectInput, stepper, openSheet, confirmDialog, menuSheet, toast, empty, segmented,
} from '../ui.js';
import { exerciseVisual, exThumb, destroyTree, artFor } from '../visual.js';
import { GROUPS, EQUIPMENT, KINDS, LEVELS, LEVEL_NAMES } from '../data/taxonomy.js';
import { effortLabel } from '../data/seed.js';
import { createFinder, exerciseMeta, starButton } from './finder.js';
import { artKeys, artLabel } from '../figure/arts.js';
import { thumbSvg } from '../figure/scene.js';
import { exerciseEntries } from '../stats.js';
import { timeChart } from '../charts.js';
import { libraryTabs, loadText, setsRepsText, restText, planFromItem, setLineText, setExtras } from './common.js';
import { suggestionCard, evaluateFor } from './suggestion.js';
import { editScreen } from '../edit.js';

// ================= Biblioteca =================
export function libraryView() {
  const root = h('div');
  root.appendChild(pageHead('Treinos', { sub: 'Planos e biblioteca de exercícios' }));
  root.appendChild(h('div', { style: { marginBottom: '14px' } }, libraryTabs('exercicios')));
  let showArchived = false;
  const goNew = (q) => app.navigate(`/exercicio/novo${q ? `?nome=${encodeURIComponent(q)}` : ''}`);
  const finder = createFinder({
    key: 'lib', page: true, grouped: true, getList: () => store.listExercises({ archived: showArchived }), onCreate: goNew,
    renderRow: (e, { star }) => h('a', { class: 'li', href: `#/exercicio/${e.id}` },
      exThumb(e), h('div', { class: 'grow' }, h('div', { class: 't' }, e.name), exerciseMeta(e, { media: true })),
      e.archived ? h('span', { class: 'badge warn' }, 'Arquivado') : null, star(), h('span', { class: 'end', html: icon('right', 18) })),
  });
  root.appendChild(finder.node);
  const archivedCount = store.listExercises({ archived: true }).filter((e) => e.archived).length;
  if (archivedCount) root.appendChild(h('button', { class: 'link', style: { marginTop: '14px' }, onClick: (ev) => { showArchived = !showArchived; ev.currentTarget.textContent = `${showArchived ? 'Ocultar' : 'Mostrar'} arquivados (${archivedCount})`; finder.redraw(); } }, `Mostrar arquivados (${archivedCount})`));
  root.appendChild(btn('Novo exercício', { ic: 'plus', cls: 'fab', onClick: () => goNew('') }));
  return root;
}

// ================= Tela do exercício =================
export function exerciseView([id], query) {
  const ex = store.getExercise(id);
  if (!ex) return h('div', null, pageHead('Exercício', { back: () => app.navigate('/exercicios') }), empty({ title: 'Exercício não encontrado' }));
  const item = query.w ? store.getWorkout(query.w)?.items.find((i) => i.id === query.i) : null;
  const plan = planFromItem(ex, item);
  const root = h('div');
  root.appendChild(pageHead(ex.name, {
    back: () => (history.length > 1 ? history.back() : app.navigate('/exercicios')),
    sub: [ex.group, ex.equipment, LEVEL_NAMES[ex.level]].filter(Boolean).join(' · '),
    right: h('div', { class: 'row', style: { gap: 0 } }, starButton(ex, () => app.rerender()),
      iconBtn('more', 'Mais ações', () => menuSheet(ex.name, ex.builtin ? [
        { icon: 'edit', label: 'Ajustar meus padrões e observações', onClick: () => app.navigate(`/exercicio/${ex.id}/editar`) },
        { icon: 'copy', label: 'Criar minha versão deste exercício', onClick: () => duplicate(ex) },
        { icon: 'trash', label: 'Arquivar (some das minhas listas)', danger: true, onClick: () => removeEx(ex) },
      ] : [
        { icon: 'edit', label: 'Editar exercício', onClick: () => app.navigate(`/exercicio/${ex.id}/editar`) },
        { icon: 'copy', label: 'Duplicar exercício', onClick: () => duplicate(ex) },
        { icon: 'trash', label: store.exerciseHasHistory(ex.id) ? 'Arquivar (histórico é mantido)' : 'Excluir exercício', danger: true, onClick: () => removeEx(ex) },
      ]))),
  }));

  // animação / mídia
  root.appendChild(exerciseVisual(ex));

  // músculos
  const art = artFor(ex);
  const mrow = h('div', { class: 'muscle-row' });
  const prim = new Set([ex.group, ...(art?.muscles?.primary ? [] : [])]);
  mrow.appendChild(h('span', { class: 'mchip' }, ex.group));
  for (const s of ex.secondary || []) if (s !== ex.group) mrow.appendChild(h('span', { class: 'mchip sec' }, s));
  root.appendChild(mrow);
  if (ex.aliases?.length) root.appendChild(h('p', { class: 'aka' }, h('b', null, 'Também conhecido como: '), ex.aliases.join(' · ')));

  // planejado
  root.appendChild(h('div', { class: 'card', style: { marginTop: '14px' } },
    h('div', { class: 'card-title' }, item ? 'Planejado neste treino' : 'Padrão do exercício'),
    h('div', { class: 'row' }, h('span', { class: 'ico', html: icon('dumbbell', 20) }), h('span', null, h('b', null, 'Aparelho: '), ex.equipment || '—')),
    h('div', { class: 'plan-grid' },
      h('div', { class: 'cell' }, h('b', null, loadText(ex, plan.load)), h('span', null, 'Carga')),
      h('div', { class: 'cell' }, h('b', null, setsRepsText(ex, plan)), h('span', null, isTimed(ex.repUnit) ? 'Séries × tempo' : 'Séries × reps')),
      h('div', { class: 'cell' }, h('b', null, restText(plan.rest)), h('span', null, 'Descanso'))),
    ex.instructions?.length ? h('ol', { class: 'steps' }, ex.instructions.map((s) => h('li', null, s))) : null,
    ex.tips?.length ? h('div', { class: 'tips' }, h('b', null, 'Dicas de execução'), ex.tips.length === 1 ? h('span', null, ex.tips[0]) : h('ul', { style: { margin: 0, paddingLeft: '18px' } }, ex.tips.map((t) => h('li', null, t)))) : null,
    ex.notes ? h('p', { class: 'muted', style: { marginTop: '10px' } }, h('b', null, 'Observações: '), ex.notes) : null));

  // progressão
  const sugHost = h('div', { style: { marginTop: '14px' } });
  const drawSug = () => { clear(sugHost); sugHost.appendChild(suggestionCard(evaluateFor(ex.id), { workoutId: query.w, onDecided: () => app.rerender() })); };
  drawSug();
  root.appendChild(h('div', { class: 'section' }, h('h2', null, 'Progressão'), sugHost));

  // histórico
  root.appendChild(h('div', { class: 'section' }, h('h2', null, 'Histórico'), historyBlock(ex)));

  // mídia
  root.appendChild(h('div', { class: 'section' }, h('h2', null, 'Minha mídia'), mediaManager(ex)));
  return root;
}

// Cria uma versão PESSOAL (o exercício original — do catálogo ou de outra pessoa — nunca é alterado).
async function duplicate(ex) {
  const copy = {
    ...store.clone(ex), id: uid(), slug: null, name: ex.builtin ? `${ex.name} (minha versão)` : `${ex.name} (cópia)`,
    builtin: false, origin: 'custom', ownerId: store.state.userId, visibility: 'private', parentId: ex.builtin ? ex.id : (ex.parentId || null),
    favorite: false, archived: false, inactive: false, createdAt: undefined, updatedAt: undefined,
  };
  const saved = await store.saveExercise(copy);
  toast(ex.builtin ? 'Sua versão foi criada. Ajuste o que quiser.' : 'Exercício duplicado.');
  app.navigate(`/exercicio/${saved.id}/editar`);
}
async function removeEx(ex) {
  const hist = store.exerciseHasHistory(ex.id);
  const inWk = store.state.workouts.filter((w) => w.items.some((i) => i.exerciseId === ex.id));
  const ok = await confirmDialog({
    title: ex.builtin || hist ? 'Arquivar exercício?' : 'Excluir exercício?',
    message: (ex.builtin ? 'Este exercício é do catálogo e continua existindo para todos. Ele só deixa de aparecer nas suas listas (você pode mostrá-lo de novo em “Mostrar arquivados”).' : hist ? 'Este exercício tem histórico. Ele será arquivado: some das listas novas, mas todo o histórico continua intacto.' : 'Esta ação não pode ser desfeita.') +
      (inWk.length ? `\n\nEle também está em: ${inWk.map((w) => w.name).join(', ')}. Os treinos mantêm o item até você editá-los.` : ''),
    confirmText: ex.builtin || hist ? 'Arquivar' : 'Excluir', danger: true,
  });
  if (!ok) return;
  const r = await store.removeExercise(ex.id);
  toast(r === 'archived' ? 'Exercício arquivado.' : 'Exercício excluído.');
  app.navigate('/exercicios');
}

// ---- histórico: gráfico + linha do tempo ----
const METRICS = [
  ['load', 'Carga máx.'], ['reps', 'Repetições'], ['volume', 'Volume'], ['dur', 'Duração'], ['rest', 'Descanso'],
];
export function historyBlock(ex) {
  const entries = exerciseEntries(store.state.sessions, ex.id, store.state.wellbeing);
  const root = h('div');
  if (!entries.length) return h('div', { class: 'card' }, h('p', { class: 'muted' }, 'Sem registros ainda. Depois do primeiro treino com este exercício, a linha do tempo e o gráfico aparecem aqui.'));
  const asc = [...entries].reverse();
  let metric = isTimed(ex.repUnit) ? 'reps' : 'load';
  const chartHost = h('div');
  const draw = () => {
    clear(chartHost);
    const defs = {
      load: { name: 'Carga máxima', unit: 'kg', get: (e) => e.maxLoad, fmt: (v) => `${fmtNum(v, 1)} kg` },
      reps: { name: isTimed(ex.repUnit) ? 'Tempo total' : 'Repetições totais', unit: isTimed(ex.repUnit) ? unitShort(ex.repUnit) : '', get: (e) => e.totalReps, fmt: (v) => fmtNum(v, 0) },
      volume: { name: 'Volume', unit: 'kg', get: (e) => e.volume, fmt: (v) => `${fmtNum(v, 0)} kg` },
      dur: { name: 'Duração do exercício', unit: 'min', get: (e) => (e.durationSec || 0) / 60, fmt: (v) => `${fmtNum(v, 1)} min` },
      rest: { name: 'Descanso total', unit: 'min', get: (e) => (e.restTotal || 0) / 60, fmt: (v) => `${fmtNum(v, 1)} min` },
    };
    const d = defs[metric];
    const data = asc.map((e) => ({ t: e.startedAt, v: d.get(e) })).filter((p) => p.v != null);
    chartHost.appendChild(timeChart({
      panels: [{ kind: 'line', name: d.name, color: 'var(--s1)', unit: d.unit, fmt: d.fmt, data }],
      from: data.length > 1 ? data[0].t - 86400000 : data[0].t - 3 * 86400000, to: data[data.length - 1].t + (data.length > 1 ? 86400000 : 3 * 86400000), ariaLabel: `${d.name} por sessão`,
    }));
  };
  const metricChips = chips({ options: METRICS.filter(([k]) => !(isTimed(ex.repUnit) && (k === 'load' || k === 'volume'))), value: metric, cls: 'scroll', onChange: (v) => { metric = v; draw(); } });
  const best = currentBest(store.state.sessions, ex.id, ex.repUnit);
  if (best && !['alongamento', 'mobilidade'].includes(ex.kind)) {
    root.appendChild(h('div', { class: 'card rec-card' }, h('div', { class: 'rec' }, h('span', { class: 'rec-ic', html: icon('trophy', 20) }),
      h('div', { class: 'grow' }, h('b', null, `Seu recorde: ${setLineText(ex, best)}`), h('span', null, fmtDate(best.at, { year: true }))))));
  }
  root.appendChild(h('div', { class: 'card' }, metricChips, chartHost));
  draw();

  let shown = 6;
  const tl = h('div', { class: 'tl', style: { marginTop: '16px' } });
  const more = h('button', { class: 'link', onClick: () => { shown += 10; drawTl(); } }, 'Ver mais sessões');
  function drawTl() {
    clear(tl);
    for (const e of entries.slice(0, shown)) {
      tl.appendChild(h('div', { class: 'tl-item' },
        h('div', { class: 'tl-date' }, fmtDate(e.startedAt, { year: true }), h('span', { class: 'muted', style: { fontWeight: 600 } }, ` · ${e.workoutName || 'Treino'} · ${fmtTime(e.startedAt)}`)),
        h('div', { class: 'tl-sets' }, e.sets.map((s) => h('div', { class: 'setline' }, h('b', null, setLineText(ex, s)), setExtras(s) ? h('span', { class: 'eff' }, setExtras(s)) : null))),
        h('div', { class: 'tl-meta' }, [
          isTimed(e.repUnit) ? null : `Volume ${fmtNum(e.volume, 0)} kg`,
          e.durationSec ? `Duração ${fmtDur(e.durationSec)}` : null,
          e.restTotal ? `Descanso ${fmtDur(e.restTotal)}` : null,
          e.plannedLoad != null && e.sets.some((s) => (s.load || 0) !== (e.plannedLoad || 0)) ? `Planejado: ${loadText(ex, e.plannedLoad)}` : null,
        ].filter(Boolean).join(' · ')),
        e.changes?.length ? h('div', { class: 'tl-meta' }, e.changes.map((c) => `${c.scope === 'today' ? 'Só nesse dia' : 'Novo padrão'}: ${changeText(c)}`).join(' · ')) : null));
    }
    more.style.display = entries.length > shown ? '' : 'none';
  }
  drawTl();
  root.append(tl, more);
  return root;
}
export function changeText(c) {
  const bits = [];
  for (const k of ['load', 'reps', 'sets', 'rest']) {
    if (c.to && c.from && c.to[k] !== c.from[k]) bits.push(`${{ load: 'carga', reps: 'reps', sets: 'séries', rest: 'descanso' }[k]} ${fmtNum(c.from[k], 1)} → ${fmtNum(c.to[k], 1)}${k === 'load' ? ' kg' : k === 'rest' ? ' s' : ''}`);
  }
  return bits.join(', ');
}

// ---- mídia própria ----
function mediaManager(ex) {
  const root = h('div', { class: 'card' });
  const urls = [];
  const grid = h('div', { class: 'media-grid' });
  const pick = (opts = {}) => new Promise((resolve) => {
    const inp = h('input', { type: 'file', accept: opts.accept || 'image/*,video/*', ...(opts.capture ? { capture: opts.capture } : {}), ...(opts.multiple ? { multiple: true } : {}), style: { display: 'none' } });
    inp.addEventListener('change', () => { resolve([...inp.files]); inp.remove(); });
    inp.addEventListener('cancel', () => { resolve([]); inp.remove(); });
    document.body.appendChild(inp); inp.click();
  });
  async function add(files) {
    for (const f of files) {
      if (f.type.startsWith('video/') && f.size > 60e6) {
        const ok = await confirmDialog({ title: 'Vídeo grande', message: `O vídeo tem ${(f.size / 1e6).toFixed(0)} MB e ocupa bastante espaço no aparelho. Adicionar mesmo assim?`, confirmText: 'Adicionar' });
        if (!ok) continue;
      }
      try { await store.addMedia(ex.id, f); } catch (e) { toast('Não foi possível salvar: ' + e.message); }
    }
    app.rerender();
  }
  async function draw() {
    clear(grid);
    const list = store.listMedia(ex.id);
    for (const m of list) {
      const tile = h('button', { type: 'button', class: `media-tile ${ex.mediaPrimary === m.id ? 'prim' : ''}`, 'aria-label': `Mídia ${m.name}`, onClick: () => tileMenu(m) });
      grid.appendChild(tile);
      store.getMediaBlob(m.id).then((b) => {
        if (!b) return;
        const url = URL.createObjectURL(b); urls.push(url);
        tile.appendChild(m.kind === 'video' ? h('video', { src: url, muted: true, preload: 'metadata', playsinline: true }) : h('img', { src: url, alt: '' }));
        if (m.kind === 'video') tile.appendChild(h('span', { class: 'vid' }, 'vídeo'));
      });
    }
    if (!list.length) grid.appendChild(h('p', { class: 'muted', style: { gridColumn: '1 / -1' } }, 'Adicione fotos ou vídeos do aparelho/execução. Ficam guardados só na sua conta (ninguém mais vê) e podem ser trocados sem afetar o histórico.'));
  }
  function tileMenu(m) {
    menuSheet('Minha mídia', [
      { icon: m.kind === 'video' ? 'video' : 'image', label: 'Ver em tela cheia', onClick: () => viewMedia(m) },
      { icon: 'check', label: ex.mediaPrimary === m.id ? 'Remover como principal' : 'Mostrar como principal', onClick: async () => { await store.saveExercise({ ...store.getExercise(ex.id), mediaPrimary: ex.mediaPrimary === m.id ? null : m.id }); app.rerender(); } },
      { icon: 'swap', label: 'Substituir arquivo', onClick: async () => { const [f] = await pick({}); if (f) { await store.addMedia(ex.id, f, { replaceId: m.id }); toast('Mídia substituída.'); app.rerender(); } } },
      { icon: 'trash', label: 'Excluir', danger: true, onClick: async () => { if (await confirmDialog({ title: 'Excluir mídia?', message: 'O histórico de treinos não é afetado.', confirmText: 'Excluir', danger: true })) { await store.deleteMedia(ex.id, m.id); app.rerender(); } } },
    ]);
  }
  async function viewMedia(m) {
    const b = await store.getMediaBlob(m.id); if (!b) return;
    const url = URL.createObjectURL(b);
    const el = m.kind === 'video' ? h('video', { src: url, controls: true, autoplay: true, loop: true, playsinline: true, style: { width: '100%', borderRadius: '14px' } }) : h('img', { src: url, alt: m.name, style: { width: '100%', borderRadius: '14px' } });
    openSheet({ title: ex.name, body: el, onClose: () => URL.revokeObjectURL(url) });
  }
  draw();
  root.append(grid, h('div', { class: 'row wrap', style: { marginTop: '12px' } },
    btn('Foto ou vídeo', { kind: 'secondary', ic: 'upload', size: 'sm', onClick: async () => add(await pick({ multiple: true })) }),
    btn('Tirar foto', { kind: 'ghost', ic: 'image', size: 'sm', onClick: async () => add(await pick({ accept: 'image/*', capture: 'environment' })) }),
    btn('Gravar vídeo', { kind: 'ghost', ic: 'video', size: 'sm', onClick: async () => add(await pick({ accept: 'video/*', capture: 'environment' })) })));
  root._destroy = () => urls.forEach((u) => URL.revokeObjectURL(u));
  return root;
}

// ================= Criar / editar =================
// Exercício do CATÁLOGO: nada nele muda — só os padrões e observações PESSOAIS (a usuária pode criar a "sua versão").
// Exercício PRÓPRIO: tudo é editável.
export function exerciseEditView([id], query) {
  const isNew = id === 'novo';
  const base = isNew ? store.blankExercise() : store.clone(store.getExercise(id));
  if (!base) return h('div', null, pageHead('Exercício', { back: () => app.navigate('/exercicios') }), empty({ title: 'Exercício não encontrado' }));
  if (isNew && query?.nome) base.name = query.nome;
  const locked = !!base.builtin;
  const root = h('div');
  root.appendChild(pageHead(isNew ? 'Novo exercício' : locked ? 'Meus padrões' : 'Editar exercício', { back: () => (history.length > 1 ? history.back() : app.navigate('/exercicios')), sub: locked ? base.name : undefined }));

  const name = textInput(base.name, { placeholder: 'Ex.: Leg press 45°', 'aria-label': 'Nome' });
  const group = selectInput(GROUPS, base.group);
  const secondary = chips({ options: GROUPS.filter((g) => !['Outros', 'Cardio', 'Funcional'].includes(g)), value: base.secondary, multi: true });
  const equip = selectInput(EQUIPMENT, base.equipment);
  const kindSel = selectInput(Object.entries(KINDS), base.kind || 'forca');
  const levelSel = selectInput([['', 'Não definido'], ...LEVELS.map((l) => [l.id, l.name])], base.level || '');
  const aliases = textArea((base.aliases || []).join('\n'), { placeholder: 'Outros nomes, um por linha (ajuda na busca)', rows: 2 });
  let art = base.art || '';
  const artSel = selectInput([['', 'Nenhum (usar minha foto/vídeo)'], ...artKeys().map((k) => [k, artLabel(k)])], art);
  const artPrev = h('div', { class: 'thumb lg', style: { width: '100%', height: 'auto', aspectRatio: '4/3', borderRadius: '16px' } });
  const showArt = () => { art = artSel.value; artPrev.innerHTML = art ? thumbSvg(art, 0.62) : ''; artPrev.style.display = art ? '' : 'none'; };
  artSel.addEventListener('change', showArt); showArt();
  const instr = textArea((base.instructions || []).join('\n'), { placeholder: 'Uma instrução por linha', rows: 5 });
  const tips = textArea((base.tips || []).join('\n'), { placeholder: 'Dicas de execução, uma por linha', rows: 2 });
  const d = base.defaults;
  const sSets = stepper({ value: d.sets, min: 1, max: 20, decimals: 0 });
  const sReps = stepper({ value: d.reps, min: 1, max: 300, decimals: 0 });
  const sLoad = stepper({ value: d.load, min: 0, max: 999, step: 1, unit: 'kg' });
  const sRest = stepper({ value: d.rest, min: 0, max: 900, step: 15, decimals: 0, unit: 's' });
  const sStep = stepper({ value: d.loadStep ?? 2, min: 0.5, max: 20, step: 0.5, unit: 'kg' });
  const bw = h('input', { type: 'checkbox', checked: base.bodyweight });
  const unit = selectInput([['reps', 'Repetições'], ['seg', 'Tempo (segundos)'], ['min', 'Tempo (minutos)']], base.repUnit || 'reps');
  const notes = textArea(base.notes || '', { placeholder: 'Ajustes de banco, regulagem do aparelho, cuidados…' });

  const padroes = h('div', { class: 'card' }, h('div', { class: 'card-title' }, locked ? 'Meus padrões neste exercício' : 'Padrões'),
    h('div', { class: 'two' }, field('Séries', sSets), field(isTimed(unit.value) ? `Tempo (${unitShort(unit.value)})` : 'Repetições', sReps)),
    h('div', { class: 'two' }, field('Carga', sLoad), field('Descanso', sRest)),
    locked ? null : field('Medido em', unit),
    locked ? null : h('label', { class: 'switch' }, h('span', null, 'Sem carga externa', h('small', null, 'Peso corporal (agachamento livre, prancha…)')), bw),
    field('Menor ajuste de carga', sStep, 'Usado nas sugestões de progressão (ex.: 2 kg em halteres, 5 kg em máquinas).'));

  if (locked) {
    root.append(
      h('div', { class: 'catalog-note' }, h('span', { class: 'ico', html: icon('info', 20) }),
        h('div', null, h('b', null, 'Exercício do catálogo. '), 'Nome, aparelho e instruções são os mesmos para todos e não mudam. Aqui você ajusta só os seus padrões e observações. Quer mudar mais coisas? ',
          h('button', { type: 'button', class: 'link', onClick: () => duplicate(base) }, 'Criar minha versão'), '.')),
      padroes,
      h('div', { class: 'card' }, field('Minhas observações', notes)));
  } else {
    root.append(
      h('div', { class: 'card' }, field('Nome', name), field('Também chamado de', aliases), field('Grupo muscular principal', group), field('Músculos secundários', secondary),
        field('Aparelho / equipamento', equip), field('Tipo', kindSel), field('Nível', levelSel)),
      h('div', { class: 'card' }, h('div', { class: 'card-title' }, 'Representação visual'),
        field('Modelo de animação', artSel, 'Escolha a animação (modelo feminina) que mais se parece com o seu exercício. Você também pode adicionar fotos e vídeos próprios depois de salvar.'), artPrev),
      padroes,
      h('div', { class: 'card' }, field('Instruções rápidas', instr), field('Dicas de execução', tips), field('Observações', notes)));
  }
  const lines = (ta) => ta.value.split('\n').map((x) => x.trim()).filter(Boolean);
  let savedEx = null;
  // grava (sem navegar): quem navega é o `saved` do editScreen, depois que a tela já considera tudo salvo
  async function save() {
    if (!locked && !name.value.trim()) { toast('Dê um nome ao exercício.'); name.focus(); return false; }
    const defaults = { sets: sSets.get(), reps: sReps.get(), load: sLoad.get(), rest: sRest.get(), loadStep: sStep.get() };
    const rec = locked
      ? { ...base, defaults, notes: notes.value.trim() }
      : {
        ...base, name: name.value.trim(), aliases: lines(aliases), group: group.value, secondary: secondary.get().filter((g) => g !== group.value), equipment: equip.value, kind: kindSel.value,
        level: levelSel.value || null, art: artSel.value || null, instructions: lines(instr), tips: lines(tips), defaults,
        repUnit: unit.value, bodyweight: bw.checked, notes: notes.value.trim(),
      };
    savedEx = await store.saveExercise(rec);
    return true;
  }
  async function afterSave() {
    toast('Exercício salvo.');
    if (query && query.w) {
      if (isNew) {
        const staged = app.stagedWorkout; // treino ainda não salvo, em edição: o exercício entra nele (só vale depois de "Salvar" o treino)
        if (staged && (staged.routeId === query.w || staged.w.id === query.w)) { staged.w.items.push(store.newWorkoutItem(savedEx.id)); toast('Exercício criado e adicionado ao treino.'); }
        else { const w = store.getWorkout(query.w); if (w) { await store.saveWorkout({ ...w, items: [...w.items, store.newWorkoutItem(savedEx.id)] }); toast('Exercício criado e adicionado ao treino.'); } }
      }
      app.navigate(`/treino/${query.w}`);
    } else app.navigate(`/exercicio/${savedEx.id}`);
  }
  const read = () => JSON.stringify([name.value.trim(), aliases.value, group.value, [...secondary.get()].sort(), equip.value, kindSel.value, levelSel.value, artSel.value, instr.value, tips.value,
    sSets.get(), sReps.get(), sLoad.get(), sRest.get(), sStep.get(), bw.checked, unit.value, notes.value]);
  const ed = editScreen({ root, read, save, saved: afterSave, discard: () => (history.length > 1 ? history.back() : app.navigate('/exercicios')) });
  root.appendChild(ed.bar);
  return root;
}
