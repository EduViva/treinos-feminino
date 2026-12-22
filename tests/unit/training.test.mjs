// Bi-set, troca de exercício e aquecimento (motor da sessão, sem navegador).
import test from 'node:test';
import assert from 'node:assert/strict';
import { Session, createDraft, setClock, PHASE } from '../../js/session.js';
import { sessionTotals, exerciseEntries } from '../../js/stats.js';
import { toggleLink, swapWithNext, removeAt } from '../../js/biset.js';
import { alternatives } from '../../js/alternatives.js';
import { workoutToRows, workoutFromRows, sessionToRows, sessionFromRows } from '../../js/sync/mappers.js';

let now = 1_700_000_000_000;
setClock(() => (now += 1000));
const item = (id, sets, extra = {}) => ({ id: `it-${id}`, exerciseId: `ex-${id}`, sets, reps: 10, load: 20, rest: 60, ...extra });
const make = (...items) => { const s = new Session(createDraft({ id: 'w1', name: 'X', items })); s.begin(); return s; };
const NEXT = { id: 'ex-novo', name: 'Novo', group: 'Peitoral', repUnit: 'reps', defaults: { reps: 12 } };

// Executa o treino inteiro e devolve a ordem das séries: "0" = emendou, "0r" = descansou depois.
function play(s, max = 40) {
  const log = [];
  while (s.phase !== PHASE.FINISH && max--) {
    if (s.phase === PHASE.INTRO) s.startExercise();
    if (s.phase === PHASE.READY) s.startSet();
    const ei = s.d.cursor.ei, flows = s.flowsToPartner;
    s.finishSet();
    const r = s.d.cursor.rest;
    assert.equal(!!r.instant, flows, 'o botão da série prevê se haverá descanso');
    log.push(`${ei}${r.endsAt ? 'r' : ''}`);
    s.proceedFromRest();
  }
  return log.join(' ');
}

test('bi-set alterna os exercícios e só descansa no fim da volta', () => {
  assert.equal(play(make(item(1, 3, { biset: true }), item(2, 3), item(3, 1))), '0 1r 0 1r 0 1r 2');
});
test('bi-set com número de séries diferente termina o que sobrou, com descanso', () => {
  assert.equal(play(make(item(1, 3, { biset: true }), item(2, 1), item(3, 1))), '0 1r 0r 0r 2');
  assert.equal(play(make(item(1, 1, { biset: true }), item(2, 3))), '0 1r 1r 1');
});
test('sequência de três e treino sem bi-set', () => {
  assert.equal(play(make(item(1, 2, { biset: true }), item(2, 2, { biset: true }), item(3, 2))), '0 1 2r 0 1 2');
  assert.equal(play(make(item(1, 2), item(2, 2))), '0r 0r 1r 1');
});
test('pular um exercício do bi-set segue no parceiro, agora com descanso normal', () => {
  const s = make(item(1, 2, { biset: true }), item(2, 2), item(3, 1));
  s.startSet(); s.finishSet(); s.proceedFromRest();
  assert.equal(s.d.cursor.ei, 1);
  s.skipExercise();
  assert.equal(s.d.cursor.ei, 0);
  assert.equal(play(s), '0r 2');
});
test('a ligação no último item é ignorada', () => {
  assert.equal(make(item(1, 1), item(2, 1, { biset: true })).d.exercises[1].biset, undefined);
});

test('trocar antes da 1ª série substitui; o plano segue nas séries e no descanso', async () => {
  const s = make(item(1, 4), item(2, 1));
  await s.swapExercise(NEXT, 'today', { load: 15 });
  assert.equal(s.d.exercises.length, 2);
  const x = s.cur;
  assert.deepEqual([x.exerciseId, x.swappedFrom, x.target.sets, x.target.load, x.target.rest, s.phase], ['ex-novo', 'Exercício', 4, 15, 60, PHASE.READY]);
});
test('trocar no meio preserva as séries feitas no original e deixa só as que faltam', async () => {
  const s = make(item(1, 4), item(2, 1));
  s.startSet(); s.finishSet(); s.proceedFromRest();
  await s.swapExercise(NEXT, 'today');
  assert.deepEqual(s.d.exercises.map((e) => [e.exerciseId, e.status, e.sets.length, e.target.sets]), [['ex-1', 'done', 1, 4], ['ex-novo', 'active', 0, 3], ['ex-2', 'pending', 0, 1]]);
  assert.equal(play(s), '1r 1r 1r 2');
});
test('trocar no meio de um bi-set mantém o bi-set', async () => {
  const s = make(item(1, 2, { biset: true }), item(2, 2));
  s.startSet(); s.finishSet(); s.proceedFromRest(); s.startSet(); s.finishSet(); s.proceedFromRest();
  assert.equal(s.d.cursor.ei, 0);
  await s.swapExercise(NEXT, 'today');
  assert.equal(play(s), '1 2');
});

test('aquecimento não entra em séries, volume nem histórico', () => {
  const s = make(item(1, 1));
  s.addWarmup({ reps: 12, load: 10 }); s.addWarmup({ reps: 8, load: 14 }); s.removeWarmup(1);
  s.startSet(); s.finishSet();
  const rec = s.finishWorkout();
  assert.equal(rec.exercises[0].warmups.length, 1);
  const t = sessionTotals(rec);
  assert.deepEqual([t.sets, t.reps, t.volume], [1, 10, 200]);
  assert.equal(exerciseEntries([rec], 'ex-1')[0].sets.length, 1);
});

test('editor: ligar, mover e remover', () => {
  const L = (s) => s.split('').reduce((a, c) => (c === '*' ? (a[a.length - 1].biset = true) : a.push({ n: c }), a), []);
  const T = (a) => a.map((x) => x.n + (x.biset ? '*' : '')).join('');
  const run = (s, f) => { const a = L(s); f(a); return T(a); };
  assert.equal(run('ABC', (a) => toggleLink(a, 0)), 'A*BC');
  assert.equal(run('ABC', (a) => toggleLink(a, 2)), 'ABC', 'o último não tem com quem ligar');
  assert.equal(run('A*BC', (a) => swapWithNext(a, 0)), 'B*AC', 'inverter dentro do bi-set o mantém');
  assert.equal(run('A*BC', (a) => swapWithNext(a, 1)), 'ACB', 'tirar um do lugar desfaz');
  assert.equal(run('AB*C', (a) => swapWithNext(a, 0)), 'BAC');
  assert.equal(run('A*B*C', (a) => removeAt(a, 1)), 'A*C');
  assert.equal(run('A*BC', (a) => removeAt(a, 1)), 'AC');
  assert.equal(run('A*B', (a) => removeAt(a, 1)), 'A');
});

test('alternativas: mesmo grupo e tipo, movimento parecido primeiro, sem os que já estão no treino', () => {
  const e = (id, name, o = {}) => ({ id, name, group: 'Peitoral', kind: 'forca', equipment: 'Barra', secondary: [], ...o });
  const list = [e('a', 'Supino reto com barra'), e('b', 'Crucifixo', { equipment: 'Halteres' }), e('c', 'Supino com halteres', { equipment: 'Halteres' }),
    e('d', 'Remada', { group: 'Costas' }), e('e', 'Alongamento de peito', { kind: 'alongamento' }), e('f', 'Supino na máquina', { equipment: 'Máquina' }), e('g', 'Supino antigo', { archived: true })];
  assert.deepEqual(alternatives(list[0], list, { exclude: ['f'] }).map((x) => x.id), ['c', 'b']);
});

test('nuvem: bi-set, aquecimento e troca vão e voltam; banco sem a coluna preserva o bi-set local', () => {
  const U = (n) => `00000000-0000-4000-8000-00000000000${n}`;
  const w = { id: U(1), name: 'W', items: [{ ...item(1, 3), id: U(2), exerciseId: U(3), biset: true }, { ...item(2, 3), id: U(4), exerciseId: U(5) }] };
  const { row, items } = workoutToRows(w, U(9));
  assert.deepEqual(workoutFromRows(row, items).items.map((i) => !!i.biset), [true, false]);
  const old = items.map(({ superset_next, ...r }) => r);
  assert.deepEqual(workoutFromRows(row, old, w).items.map((i) => !!i.biset), [true, false]);
  assert.deepEqual(workoutFromRows(row, old).items.map((i) => !!i.biset), [false, false]);
  const s = new Session(createDraft(w)); s.begin(); s.addWarmup({ reps: 5, load: 5 }); s.cur.swappedFrom = 'Y'; s.startSet(); s.finishSet();
  const r = sessionToRows(s.finishWorkout(), U(9));
  const back = sessionFromRows({ ...r.session, session_exercises: r.exercises.map((x) => ({ ...x, session_sets: r.sets.filter((k) => k.exercise_position === x.position) })) });
  assert.equal(back.exercises[0].warmups[0].load, 5);
  assert.equal(back.exercises[0].swappedFrom, 'Y');
  assert.equal(back.exercises[0].biset, true);
});
