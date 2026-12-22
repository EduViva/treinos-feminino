// Recordes pessoais e meta semanal.
import test from 'node:test';
import assert from 'node:assert/strict';
import { setRecord, recordTimeline, currentBest, recordText } from '../../js/records.js';
import { goalStreak } from '../../js/stats.js';

const S = (load, reps) => ({ load, reps });
const D = 86400000;
const sess = (id, at, ...xs) => ({ id, startedAt: at, exercises: xs.map(([exerciseId, sets, o]) => ({ exerciseId, name: exerciseId, status: 'done', repUnit: 'reps', sets, ...o })) });

test('primeira vez não é recorde; carga maior é; igualar não é', () => {
  assert.equal(setRecord([], S(50, 10)), null);
  assert.deepEqual(setRecord([S(20, 12)], S(22, 8)), { type: 'load', value: 22, prev: 20, load: 22, reps: 8 });
  assert.equal(setRecord([S(20, 12)], S(20, 12)), null);
  assert.equal(setRecord([S(20, 12)], S(25, 0)), null, 'nenhuma repetição feita não conta');
});
test('mais repetições: só com carga já usada e sem ter feito igual ou mais com carga maior', () => {
  assert.equal(setRecord([S(20, 10)], S(20, 12)).type, 'reps');
  assert.equal(setRecord([S(20, 10), S(25, 12)], S(20, 12)), null, 'já fez 12 com 25 kg');
  assert.equal(setRecord([S(20, 10)], S(15, 20)), null, 'carga nova mais leve não é recorde');
  assert.equal(setRecord([S(0, 10)], S(0, 15)).prev, 10, 'peso corporal');
  assert.equal(setRecord([S(0, 10)], S(5, 10)), null, 'começar a usar carga não tem comparação');
});
test('por tempo: maior tempo', () => {
  assert.equal(recordText(setRecord([S(0, 30)], S(0, 45), 'seg')), '45 s · antes 30 s');
});
test('linha do tempo: um por exercício por treino, a maior carga vence, e não depende da ordem', () => {
  const a = sess('a', D, ['x', [S(20, 10)]], ['y', [S(10, 10)]]);
  const b = sess('b', 8 * D, ['x', [S(22, 10), S(25, 6), S(20, 15)]], ['y', [S(10, 10)]]);
  const c = sess('c', 15 * D, ['x', [S(25, 6)]], ['y', [S(10, 12)]]);
  const r = recordTimeline([c, a, b]);
  assert.deepEqual(r.map((x) => [x.sessionId, x.exerciseId, x.type, x.value, x.prev]), [['b', 'x', 'load', 25, 20], ['c', 'y', 'reps', 12, 10]]);
  assert.equal(recordTimeline([a, b, c], (x) => x.exerciseId !== 'x').length, 1, 'filtro de exercícios');
  assert.deepEqual([currentBest([a, b, c], 'x').load, currentBest([a, b, c], 'x').reps, currentBest([a, b, c], 'x').at], [25, 6, 8 * D]);
  assert.equal(currentBest([a], 'z'), null);
});
test('meta semanal: semanas seguidas; a atual incompleta não quebra; treino vazio não conta', () => {
  const ref = new Date(2026, 11, 23, 12); // quarta
  const day = (n) => new Date(2026, 11, 23 - n, 9).getTime();
  const full = (n) => sess(`s${n}`, day(n), ['x', [S(10, 10)]]);
  const two = [full(8), full(9), full(15), full(16)]; // as duas semanas anteriores
  assert.equal(goalStreak(two, 2, ref), 2);
  assert.equal(goalStreak([...two, full(0)], 2, ref), 2);
  assert.equal(goalStreak([...two, full(0), full(1)], 2, ref), 3);
  assert.equal(goalStreak([...two, full(0), sess('v', day(1), ['x', []])], 2, ref), 2);
  assert.equal(goalStreak([], 3, ref), 0);
});
