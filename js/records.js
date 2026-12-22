// Recordes pessoais. Funções puras, só com o que foi registrado.
//   load = maior carga já usada · reps = mais repetições com aquela carga · time = maior tempo (exercícios por tempo)
// A primeira vez num exercício nunca é recorde: não há com o que comparar.
import { isTimed, fmtNum, unitShort } from './util.js';

const max = (a) => a.reduce((m, v) => Math.max(m, v), 0);
const same = (a, b) => Math.abs(a - b) < 0.01;

export function setRecord(prior, set, repUnit = 'reps') {
  const reps = set.reps || 0, load = set.load || 0;
  if (!prior.length || !reps) return null;
  if (isTimed(repUnit)) {
    const prev = max(prior.filter((p) => (p.load || 0) >= load - 0.01).map((p) => p.reps || 0));
    return prev && reps > prev ? { type: 'time', value: reps, prev, load, repUnit } : null;
  }
  const top = max(prior.map((p) => p.load || 0));
  if (load > top + 0.01) return top > 0 ? { type: 'load', value: load, prev: top, load, reps } : null;
  if (!prior.some((p) => same(p.load || 0, load))) return null;
  const prev = max(prior.filter((p) => (p.load || 0) >= load - 0.01).map((p) => p.reps || 0));
  return reps > prev ? { type: 'reps', value: reps, prev, load } : null;
}

// Séries de um exercício feitas antes de um instante.
export function priorSets(sessions, exerciseId, before = Infinity) {
  return sessions.filter((s) => s.startedAt < before)
    .flatMap((s) => s.exercises.filter((x) => x.exerciseId === exerciseId && x.status !== 'skipped').flatMap((x) => x.sets || []));
}

const better = (a, b) => { // o que mais importa numa sessão: carga; depois a maior carga com mais repetições
  if (!b) return true;
  if ((a.type === 'load') !== (b.type === 'load')) return a.type === 'load';
  return a.load > b.load + 0.01 || (same(a.load, b.load) && (a.value > b.value || (a.reps || 0) > (b.reps || 0)));
};

// Todos os recordes batidos, em ordem de data: no máximo um por exercício em cada treino.
export function recordTimeline(sessions, counts = () => true) {
  const hist = new Map(), out = [];
  for (const s of [...sessions].sort((a, b) => a.startedAt - b.startedAt)) {
    const today = new Map();
    for (const x of s.exercises) {
      if (!x.exerciseId || x.status === 'skipped' || !x.sets?.length || !counts(x)) continue;
      const t = today.get(x.exerciseId) || { x, sets: [], best: null };
      for (const set of x.sets) {
        const r = setRecord(hist.get(x.exerciseId) || [], set, x.repUnit);
        if (r && better(r, t.best)) t.best = r;
      }
      t.sets.push(...x.sets); today.set(x.exerciseId, t);
    }
    for (const [id, t] of today) {
      if (t.best) out.push({ ...t.best, exerciseId: id, name: t.x.name, sessionId: s.id, at: s.startedAt });
      hist.set(id, [...(hist.get(id) || []), ...t.sets]);
    }
  }
  return out;
}

// Marcas atuais de um exercício: maior carga (e as repetições nela) ou, sem carga, mais repetições / maior tempo.
export function currentBest(sessions, exerciseId, repUnit = 'reps') {
  let best = null;
  for (const s of [...sessions].sort((a, b) => a.startedAt - b.startedAt)) {
    for (const x of s.exercises) {
      if (x.exerciseId !== exerciseId || x.status === 'skipped') continue;
      for (const st of x.sets || []) {
        const load = st.load || 0, reps = st.reps || 0;
        if (reps && (!best || load > best.load + 0.01 || (same(load, best.load) && reps > best.reps))) best = { load, reps, at: s.startedAt, repUnit };
      }
    }
  }
  return best;
}

export function recordText(r) {
  if (r.type === 'load') return `${fmtNum(r.value, 1)} kg · antes ${fmtNum(r.prev, 1)} kg`;
  if (r.type === 'time') return `${r.value} ${unitShort(r.repUnit)} · antes ${r.prev} ${unitShort(r.repUnit)}`;
  return `${r.value} repetições${r.load ? ` com ${fmtNum(r.load, 1)} kg` : ''} · antes ${r.prev}`;
}
export const recordLabel = (r) => ({ load: 'Maior carga', reps: 'Mais repetições', time: 'Maior tempo' }[r.type]);
