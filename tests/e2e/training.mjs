// E2E do modo treino: bi-set, troca de exercício, aquecimento e descanso sem cortes em telas pequenas.
import { makeEnv, reporter } from './harness.mjs';
import { mkdirSync } from 'node:fs';
const OUT = process.argv[2] || 'tests/e2e/out/training';
mkdirSync(OUT, { recursive: true });
const env = await makeEnv({ port: 8147 });
const R = reporter();
const { session } = env.fake.createUser({ email: 'bia@teste.com', password: 'senha-forte-1', name: 'Bia' });
const dev = await env.device({ session, name: 'treino' });
const p = dev.page, BASE = env.BASE;
const ev = (fn, a) => p.evaluate(fn, a);
const wait = (ms) => p.waitForTimeout(ms);
const shot = (n) => p.screenshot({ path: `${OUT}/${n}.png` });
const tap = (name) => p.locator('.s-bottom').getByRole('button', { name, exact: true }).click();
const top = () => p.locator('.sheet').last();
const inSheet = (name) => top().getByRole('button', { name, exact: true }).click();
const noSheets = () => p.waitForFunction(() => !document.querySelector('.sheet'), null, { timeout: 4000 });
const title = () => p.locator('.s-title').first().innerText();
const draft = () => ev(async () => (await import('/js/store.js')).getDraft());
const plan = () => ev(async () => (await import('/js/store.js')).state.workouts.find((w) => w.name === 'Teste'));
// nada passa da largura da tela
const fits = () => ev(() => [...document.querySelectorAll('.sess button, .sess .s-body > *')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.left < -1 || r.right > innerWidth + 1); }).map((e) => e.innerText.slice(0, 30)));

try {
  await p.goto(BASE); await p.waitForSelector('.hero');
  env.fake.state.missingColumns = ['superset_next'];   // começa com o banco SEM a migration do bi-set
  await ev(async () => {
    const s = await import('/js/store.js'); await s.saveProfile({ name: 'Bia', age: 30 });
    const by = (n) => s.listExercises().find((e) => e.name === n).id;
    const w = s.blankWorkout(); w.name = 'Teste';
    w.items = [['Supino reto com barra', 2, 20], ['Voador', 2, 15], ['Leg press horizontal', 1, 40]].map(([n, sets, load]) => s.newWorkoutItem(by(n), { sets, reps: 10, load, rest: 60 }));
    await s.saveWorkout(w);
  });

  R.step('A. Montar o bi-set no editor');
  await p.goto(BASE + '#/treinos'); await p.waitForSelector('.wk-card');
  await p.locator('.wk-card').first().getByRole('button', { name: 'Editar', exact: true }).click(); await p.waitForSelector('.ex-row');
  await p.locator('.ex-row .meta').nth(0).click(); await p.waitForSelector('.sheet');
  await top().getByRole('button', { name: /Bi-set com o próximo: Voador/ }).click(); await noSheets();
  await p.getByRole('button', { name: 'Remover Leg press horizontal do treino' }).click(); await inSheet('Cancelar'); await noSheets();
  R.ok(await p.locator('.ex-row').count() === 3, 'a lixeira pergunta antes; cancelar não tira nada');
  await p.getByRole('button', { name: 'Remover Leg press horizontal do treino' }).click(); await inSheet('Remover'); await noSheets();
  R.ok(await p.locator('.ex-row').count() === 2 && (await plan()).items.length === 3, 'a lixeira tira o exercício da tela; o treino só muda ao salvar');
  await p.locator('.editbar').first().getByRole('button', { name: 'Descartar', exact: true }).click(); await inSheet('Descartar').catch(() => {}); await p.waitForSelector('.wk-card'); await noSheets();
  await p.locator('.wk-card').first().getByRole('button', { name: 'Editar', exact: true }).click(); await p.waitForSelector('.ex-row');
  await p.locator('.ex-row .meta').nth(0).click(); await p.waitForSelector('.sheet');
  await top().getByRole('button', { name: /Bi-set com o próximo: Voador/ }).click(); await noSheets();
  R.ok(await p.locator('.biset-link').count() === 1, 'a ligação aparece entre os dois exercícios');
  await shot('1-editor');
  await p.locator('.editbar').first().getByRole('button', { name: 'Salvar', exact: true }).click(); await p.waitForSelector('.wk-card');
  R.ok((await plan()).items[0].biset === true, 'bi-set salvo no treino');
  await wait(1500);
  R.ok((await ev(async () => (await import('/js/sync/engine.js')).status.failed)) === 0 && (await plan()).items[0].biset === true, 'banco sem a coluna nova: sincroniza sem erro e o bi-set continua no aparelho');
  await ev(async () => { const e = await import('/js/sync/engine.js'); await e.syncNow(); await (await import('/js/store.js')).reload(); });
  R.ok((await plan()).items[0].biset === true, 'baixar da nuvem não apaga o bi-set local');
  env.fake.state.missingColumns = [];
  await ev(async () => { const s = await import('/js/store.js'); await s.saveWorkout(s.state.workouts.find((w) => w.name === 'Teste')); });
  await wait(1500);
  R.ok(env.fake.db.workout_exercises.some((r) => r.superset_next === true), 'com a coluna, o bi-set vai para a nuvem');

  R.step('B. Aquecimento');
  await ev(async () => { const s = await import('/js/store.js'); (await import('/js/app.js')).app.startSession(s.state.workouts.find((w) => w.name === 'Teste').id); });
  await p.waitForSelector('.sess');
  R.ok(/Bi-set com Voador/.test(await p.locator('.s-biset').innerText()), 'a tela da série avisa com quem é o bi-set');
  await tap('Mais'); await top().getByRole('button', { name: 'Série de aquecimento' }).click(); await top().getByRole('button', { name: 'Registrar' }).waitFor(); await inSheet('Registrar'); await noSheets();
  R.ok(/10 kg × 10/.test(await p.locator('.s-warm').innerText()), 'aquecimento sugerido com metade da carga (10 kg)');
  R.ok((await draft()).exercises[0].sets.length === 0, 'aquecimento não conta como série');
  R.ok(!(await fits()).length, `nada cortado na tela: ${await fits()}`);
  await shot('2-serie');

  R.step('C. Bi-set durante o treino');
  await wait(150); await shot('3-em-andamento'); await tap('Terminei');
  R.ok((await title()) === 'Sem descanso' && /Voador/.test(await p.locator('.s-body').innerText()), 'depois do 1º exercício: segue direto para o parceiro');
  await shot('4-sem-descanso');
  await tap('Ir para o próximo');
  R.ok((await title()) === 'Voador', 'agora é o Voador');
  await wait(150); await tap('Descansar');
  R.ok(await p.locator('.ring').count() === 1 && /Supino reto com barra/.test(await p.locator('.s-body').innerText()), 'no fim da volta: descanso e volta ao Supino');
  for (const w of [390, 320]) {
    await p.setViewportSize({ width: w, height: 760 });
    if (await p.locator('.timer-sticky').count() === 0) await p.locator('.s-edit').getByRole('button', { name: 'Ajustar' }).click();
    R.ok(!(await fits()).length, `descanso com o resultado aberto cabe em ${w}px: ${await fits()}`);
    R.ok(await ev(() => { const g = document.createRange(); g.selectNodeContents(document.querySelector('.timer-sticky .timer-big')); return g.getBoundingClientRect().right < document.querySelector('.timer-sticky .btnrow').getBoundingClientRect().left; }), `o tempo não encosta nos botões em ${w}px`);
    await shot(`5-descanso-${w}`);
  }
  await p.setViewportSize({ width: 390, height: 844 });
  await tap('Pular descanso');
  R.ok((await title()) === 'Supino reto com barra', 'volta para o Supino, série 2');

  R.step('D. Trocar exercício');
  await tap('Trocar'); await p.waitForSelector('.sheet');
  const opts = await top().locator('.li .t').allInnerTexts();
  R.ok(opts.length >= 3 && /Supino/.test(opts[0]) && !opts.includes('Voador'), `sugere parecidos que não estão no treino: ${opts.join(', ')}`);
  await wait(250); await shot('6-trocar');
  R.ok(await top().getByRole('button', { name: /Aparelho ocupado/ }).count() === 1, 'oferece fazer outro exercício do treino e voltar depois');
  await inSheet('Buscar outro'); await top().getByLabel('Buscar exercício').waitFor();
  R.ok(await top().getByRole('button', { name: /Criar/ }).count() === 0, 'no meio do treino não oferece criar exercício (sairia da tela)');
  await top().getByRole('button', { name: 'Fechar' }).click(); await noSheets();
  await tap('Trocar'); await top().locator('.li').first().click();
  await p.getByRole('button', { name: 'Usar somente hoje' }).waitFor(); await wait(250); await shot('7-confirmar');
  await inSheet('Usar somente hoje'); await noSheets();
  R.ok((await title()) === opts[0] && /No lugar de Supino reto com barra/.test(await p.locator('.s-sub').first().innerText()) && (await p.locator('.s-set .cell b').first().innerText()) === '1/1', 'entra o novo exercício com a série que faltava');
  const d = await draft();
  R.ok(d.exercises.length === 4 && d.exercises[0].sets.length === 1, 'a série já feita continua no Supino');
  R.ok((await plan()).items[0].exerciseId === d.exercises[0].exerciseId, '“somente hoje” não muda o treino');
  await p.locator('.s-set button.cell').first().click(); await p.waitForSelector('.sheet');
  R.ok(await top().getByRole('button', { name: 'Tornar novo padrão' }).count() === 0, 'ajustar o substituto não oferece mudar o padrão do original');
  await inSheet('Descartar'); await noSheets();
  await wait(150); await tap('Terminei'); await tap('Ir para o próximo');
  R.ok((await title()) === 'Voador', 'o bi-set continua com o substituto');
  await wait(150); await tap('Descansar'); await tap('Pular descanso');
  R.ok((await title()) === 'Leg press horizontal', 'terminado o bi-set, segue para o próximo');

  R.step('E. Troca como novo padrão, resumo e histórico');
  await tap('Trocar'); await top().locator('.li').first().click(); await p.getByRole('button', { name: 'Tornar novo padrão' }).click(); await noSheets();
  const now = await title();
  R.ok((await ev(async () => { const s = await import('/js/store.js'); const w = s.state.workouts.find((x) => x.name === 'Teste'); return s.getExercise(w.items[2].exerciseId).name; })) === now, `“novo padrão” trocou no treino (${now})`);
  await wait(150); await tap('Terminei'); await tap('Finalizar treino');
  await p.getByRole('button', { name: 'Salvar e fechar' }).click(); await p.waitForSelector('.hero, .next-card');
  await wait(1200);
  const rec = await ev(async () => (await import('/js/store.js')).state.sessions.at(-1));
  R.ok(rec.totals.sets === 5 && rec.exercises[0].warmups.length === 1, 'histórico: 5 séries, aquecimento guardado à parte');
  const row = env.fake.db.session_exercises.find((r) => r.position === 1);
  R.ok(row?.exercise_snapshot?.swappedFrom === 'Supino reto com barra', 'a troca foi para a nuvem');
  await ev(async (id) => { const s = await import('/js/store.js'); (await import('/js/views/calendar.js')).sessionDetail(s.state.sessions.find((x) => x.id === id)); }, rec.id);
  const det = await top().innerText();
  R.ok(/Feito no lugar de Supino/.test(det) && /Aquecimento: 10 kg × 10/.test(det), 'o detalhe do treino mostra troca e aquecimento');
} catch (e) { await shot('ERRO').catch(() => {}); R.ok(false, `exceção: ${e.message}`); }
const good = R.done(env.errors);
await env.close();
process.exit(good ? 0 : 1);
