// E2E: meta semanal na tela inicial e recordes no treino, no resumo, no exercício e na Evolução.
import { makeEnv, reporter } from './harness.mjs';
import { mkdirSync } from 'node:fs';
const OUT = process.argv[2] || 'tests/e2e/out/records';
mkdirSync(OUT, { recursive: true });
const env = await makeEnv({ port: 8151 });
const R = reporter();
const { session, user } = env.fake.createUser({ email: 'rec@teste.com', password: 'senha-forte-1', name: 'Rê' });
const { page: p } = await env.device({ session, name: 'rec' });
const BASE = env.BASE, text = (s) => p.locator(s).first().innerText();
const shot = (n, o) => p.screenshot({ path: `${OUT}/${n}.png`, ...o });
const tap = (name) => p.locator('.s-bottom').getByRole('button', { name, exact: true }).click();
try {
  await p.goto(BASE); await p.waitForSelector('.hero');
  const ids = await p.evaluate(async () => {
    const s = await import('/js/store.js'); await s.saveProfile({ name: 'Rê', age: 30 });
    const by = (n) => s.listExercises().find((e) => e.name === n).id;
    const w = s.blankWorkout(); w.name = 'Peito'; w.items = [s.newWorkoutItem(by('Voador'), { sets: 2, reps: 10, load: 20, rest: 60 })];
    await s.saveWorkout(w);
    const { uid } = await import('/js/util.js');
    const add = (at) => s.addSession({ id: uid(), workoutId: w.id, workoutName: 'Peito', startedAt: at, endedAt: at + 6e5, durationSec: 600, exercises: [{ itemId: w.items[0].id, exerciseId: w.items[0].exerciseId, name: 'Voador', status: 'done', repUnit: 'reps', planned: {}, target: {}, changes: [], durationSec: 300, sets: [{ n: 1, reps: 10, load: 20 }, { n: 2, reps: 10, load: 20 }] }] });
    const mon = new Date(); mon.setHours(0, 0, 0, 0); mon.setDate(mon.getDate() - ((mon.getDay() + 6) % 7));
    for (const d of [-14, -13, -12, -7, -6, -5]) await add(mon.getTime() + d * 864e5 + 9 * 36e5);
    await add(Date.now() - 6e4);
    return { w: w.id, ex: w.items[0].exerciseId };
  });
  R.step('Meta semanal');
  await p.goto(BASE + '#/'); await p.evaluate(async () => (await import('/js/app.js')).app.rerender()); await p.waitForSelector('.goal');
  let g = await text('.goal');
  R.ok(/1\s+de 3 treinos/.test(g) && /Faltam 2 treinos/.test(g) && /2 semanas seguidas/.test(g), `mostra a meta de 3: ${g.replace(/\n+/g, ' | ')}`);
  await p.locator('.goal').scrollIntoViewIfNeeded(); await shot('1-meta');

  R.step('Recorde durante o treino');
  await p.evaluate(async (w) => (await import('/js/app.js')).app.startSession(w), ids.w); await p.waitForSelector('.sess');
  await tap('Iniciar série'); await p.waitForTimeout(150); await tap('Descansar');
  R.ok(await p.locator('.s-body > .rec').count() === 0, 'repetir a marca anterior não é recorde');
  await p.locator('.s-edit').getByRole('button', { name: 'Ajustar' }).click();
  await p.getByRole('button', { name: 'Aumentar' }).nth(1).click().catch(() => {});
  await p.locator('.s-edit').getByRole('button', { name: 'Salvar' }).click();
  const t = await text('.s-body > .rec').catch(() => '');
  R.ok(/Recorde! Maior carga/.test(t) && /antes 20 kg/.test(t), `corrigir a carga para mais mostra o recorde: ${t.replace(/\n/g, ' ')}`);
  await shot('2-recorde');
  await tap('Pular descanso'); await tap('Iniciar série'); await p.waitForTimeout(150); await tap('Terminei'); await tap('Finalizar treino');
  R.ok(/Voador/.test(await text('.recs')) && await p.locator('.recs .rec').count() === 1, 'o resumo lista o recorde do dia uma vez');
  await shot('3-resumo');
  await tap('Salvar e fechar'); await p.waitForSelector('.goal');
  R.ok(await p.waitForFunction(() => /^2\s+de 3[^]*Falta 1 treino/.test(document.querySelector('.goal')?.innerText || ''), null, { timeout: 4000 }).then(() => true, () => false), 'a meta conta o treino novo');

  R.step('Evolução, exercício e mudar a meta');
  await p.goto(BASE + '#/evolucao'); await p.waitForSelector('.rec-list');
  R.ok(/Voador/.test(await text('.rec-list')), 'Evolução lista os recordes do período');
  await p.locator('.rec-list').scrollIntoViewIfNeeded(); await shot('4-evolucao');
  await p.locator('.rec-list a').first().click(); await p.waitForSelector('.rec-card');
  R.ok(/Seu recorde: 2\d kg × 10/.test(await text('.rec-card')), `a tela do exercício mostra o recorde: ${(await text('.rec-card')).replace(/\n/g, ' ')}`);
  await p.goto(BASE + '#/perfil');
  const f = p.locator('.field', { hasText: 'Meta de treinos por semana' }); await f.scrollIntoViewIfNeeded();
  await f.getByRole('button').first().click(); await p.waitForTimeout(900);
  await p.goto(BASE + '#/'); await p.waitForSelector('.goal');
  g = await text('.goal');
  R.ok(/2\s+de 2 treinos/.test(g) && /Meta da semana batida/.test(g) && /3 semanas seguidas/.test(g), `meta mudada para 2 e cumprida: ${g.replace(/\n+/g, ' | ')}`);
  await shot('5-batida');
  R.ok(env.fake.db.profiles.find((x) => x.id === user.id)?.settings?.weeklyGoal === 2, 'a meta vai para a nuvem');
} catch (e) { await shot('ERRO').catch(() => {}); R.ok(false, `exceção: ${e.message}`); }
const good = R.done(env.errors);
await env.close();
process.exit(good ? 0 : 1);
