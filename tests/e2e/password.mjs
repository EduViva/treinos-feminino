// E2E da senha: link do e-mail de recuperação, código, link inválido e "Trocar senha" no Perfil.
import { makeEnv, reporter } from './harness.mjs';
import { mkdirSync } from 'node:fs';
const OUT = process.argv[2] || 'tests/e2e/out/password';
mkdirSync(OUT, { recursive: true });
const env = await makeEnv({ port: 8149 });
const R = reporter();
const { user, session } = env.fake.createUser({ email: 'lia@teste.com', password: 'senha-antiga-1', name: 'Lia' });
const link = env.BASE + `?code=link-${user.id}`;
const pass = () => env.fake.users.get(user.id).password;
const text = (p) => p.evaluate(() => document.body.innerText);
const newPassShown = (p) => p.getByRole('heading', { name: 'Escolha uma nova senha' }).waitFor({ timeout: 8000 }).then(() => true, () => false);
const btn = (p, name) => p.getByRole('button', { name, exact: true });
async function ask(p) {
  await p.waitForSelector('.auth');
  await btn(p, 'Esqueci minha senha').click();
  await p.getByLabel('E-mail').fill('lia@teste.com'); await btn(p, 'Enviar e-mail').click();
  await p.getByRole('heading', { name: 'Veja seu e-mail' }).waitFor();
}
try {
  R.step('A. Pelo link do e-mail');
  const a = await env.device({ name: 'A' }), p = a.page;
  await a.goto(); await ask(p);
  R.ok(/Toque no link/.test(await text(p)) && !(await p.getByLabel('Código de recuperação').isVisible()), 'a tela manda tocar no link; o código é só alternativa');
  await p.screenshot({ path: `${OUT}/1-veja-email.png` });
  await p.goto(link);
  R.ok(await newPassShown(p), 'o link abre a tela de nova senha');
  await p.waitForTimeout(1200);
  R.ok(await btn(p, 'Salvar nova senha').isVisible() && !(await p.locator('#tabbar a').count()), 'não entra na conta sozinho');
  await p.screenshot({ path: `${OUT}/2-nova-senha.png` });
  await p.reload();
  R.ok(await newPassShown(p), 'recarregar não pula a etapa');
  await p.getByLabel('Nova senha', { exact: true }).fill('curta'); await btn(p, 'Salvar nova senha').click();
  R.ok(/pelo menos 8/.test(await text(p)) && pass() === 'senha-antiga-1', 'senha curta é recusada');
  await p.getByLabel('Nova senha', { exact: true }).fill('senha-nova-22'); await btn(p, 'Salvar nova senha').click();
  await p.waitForSelector('#tabbar a, .hero', { timeout: 12000 }); await p.waitForFunction(() => !document.querySelector('.auth'));
  R.ok(pass() === 'senha-nova-22', 'senha trocada e só então entra');
  await p.reload(); await p.waitForTimeout(1200);
  R.ok(!/Escolha uma nova senha/.test(await text(p)), 'depois disso abre normalmente');

  R.step('B. Já conectada e com treino em andamento');
  const b = await env.device({ session, name: 'B' }), q = b.page;
  await b.goto(); await q.waitForSelector('.hero');
  await q.evaluate(async () => { const s = await import('/js/store.js'); await s.saveProfile({ name: 'Lia', age: 30 }); await s.loadSeedWorkouts(); (await import('/js/app.js')).app.startSession(s.state.workouts[0].id); localStorage.setItem('treinos-recovery', `asked:${Date.now()}`); });
  await q.waitForSelector('.sess'); await q.waitForTimeout(400);
  await q.goto(link);
  R.ok(await newPassShown(q) && !(await q.locator('.sess').count()), 'o link pede a nova senha em vez de abrir o treino');
  await btn(q, 'Entrar sem trocar a senha').click(); await q.waitForSelector('.sess', { timeout: 12000 });
  R.ok(pass() === 'senha-nova-22', 'dá para seguir sem trocar, e o treino continua de onde parou');

  R.step('C. Código, link inválido e Perfil');
  const c = await env.device({ name: 'C' }), r = c.page;
  await r.goto(env.BASE + '?code=link-invalido'); await r.waitForSelector('.auth');
  R.ok(/Esse link não funcionou/.test(await text(r)), 'link vencido ou de outro navegador explica o que fazer');
  await r.screenshot({ path: `${OUT}/3-link-invalido.png` });
  await c.goto(); await ask(r);
  await r.getByText('O e-mail veio com um código?').click();
  await r.getByLabel('Código de recuperação').fill('654321'); await r.getByLabel('Nova senha', { exact: true }).fill('senha-codigo-3'); await btn(r, 'Salvar nova senha').click();
  await r.waitForFunction(() => !document.querySelector('.auth'), null, { timeout: 12000 });
  R.ok(pass() === 'senha-codigo-3', 'com código também troca');
  await c.goto('#/perfil');
  await r.evaluate(async () => { const s = await import('/js/store.js'); if (!s.state.profile) await s.saveProfile({ name: 'Lia', age: 30 }); location.hash = '#/perfil'; });
  await btn(r, 'Trocar senha').click(); await r.getByLabel('Nova senha', { exact: true }).fill('senha-perfil-4');
  await r.waitForTimeout(250); await r.screenshot({ path: `${OUT}/4-perfil.png` });
  await r.locator('.sheet').getByRole('button', { name: 'Salvar', exact: true }).click(); await r.getByText('Senha trocada').waitFor();
  R.ok(pass() === 'senha-perfil-4', 'Perfil → Trocar senha funciona sem e-mail');

  R.step('Mensagens quando o envio falha');
  const m = await env.device({ name: 'M' }), t = m.page;
  await m.goto(); await t.waitForSelector('.auth'); await btn(t, 'Esqueci minha senha').click(); await t.getByLabel('E-mail').fill('lia@teste.com');
  for (const [status, re] of [[504, /servidor demorou ou falhou/], [500, /não conseguiu enviar o e-mail/]]) {
    env.fake.state.mailFail = status; await btn(t, 'Enviar e-mail').click();
    R.ok(await t.getByText(re).waitFor({ timeout: 5000 }).then(() => true, () => false), `erro ${status}: não culpa a internet`);
  }
  env.fake.state.mailFail = 0;

  R.step('D. Google');
  const d = await env.device({ name: 'D' }), g = d.page, G = 'Continuar com o Google';
  await d.goto(); await g.waitForSelector('.auth'); await g.waitForTimeout(500);
  R.ok(await btn(g, G).count() === 0, 'com o Google desligado no Supabase, o botão não aparece');
  env.fake.state.google = 'cancelar'; await g.reload();
  await g.evaluate(() => localStorage.setItem('treinos-recovery', `asked:${Date.now()}`));
  await btn(g, G).waitFor(); await g.waitForTimeout(200); await g.screenshot({ path: `${OUT}/5-google.png` });
  await btn(g, G).click(); await g.getByText('não foi concluído').waitFor();
  R.ok(true, 'desistir no Google volta para o login com aviso');
  env.fake.state.google = 'lia@teste.com'; await btn(g, G).click();
  await g.waitForFunction(() => document.querySelector('#tabbar a'), null, { timeout: 12000 });
  R.ok(!/Escolha uma nova senha/.test(await text(g)), 'entra direto, sem pedir senha nova, mesmo com recuperação pedida antes');
  R.ok(await g.evaluate(async () => (await import('/js/store.js')).state.userId) === user.id, 'é a mesma conta do e-mail e senha');
} catch (e) { R.ok(false, `exceção: ${e.message}`); }
const good = R.done(env.errors);
await env.close();
process.exit(good ? 0 : 1);
