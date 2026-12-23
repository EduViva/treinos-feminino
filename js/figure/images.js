// Imagens ilustradas dos exercícios do catálogo (icons/exercicios).
// <slug>.webp = quadros de 640×480 lado a lado, da posição inicial à final; <slug>-mini.webp = miniatura.
import { ARTS, PHASES } from './scene.js';

// slug do exercício no catálogo → quantidade de quadros
const FRAMES = {
  'abdominal-curto-solo': 5,
  'abdominal-infra-solo': 7,
  'abertura-de-bracos-toracica': 6,
  'afundo-peso-corporal': 7,
  'afundo-smith': 7,
  'afundo-step-pe-da-frente': 7,
  'agachamento-goblet': 7,
  'agachamento-hack': 5,
  'agachamento-livre': 5,
  'agachamento-profundo-mobilidade': 6,
  'agachamento-smith': 6,
  'agachamento-sumo-step': 7,
  'alongamento-biceps-ombros': 6,
  'alongamento-dorsais': 6,
  'alongamento-gluteo-figura-4': 1,
  'alongamento-gluteo-joelho-peito': 6,
  'alongamento-peitoral-batente': 5,
  'alongamento-posterior-inclinacao-tronco': 6,
  'alongamento-posterior-perna-step': 6,
  'alongamento-quadriceps-em-pe': 3,
  'alongamento-triceps': 3,
  'balanco-de-perna': 6,
  'cadeira-abdutora': 7,
  'cadeira-adutora': 7,
  'cadeira-extensora': 6,
  'cadeira-flexora': 7,
  'circulos-de-ombro': 7,
  'desenvolvimento-halteres-sentado': 5,
  'desenvolvimento-maquina': 5,
  'elevacao-frontal-barra': 9,
  'elevacao-lateral-halteres': 6,
  'elevacao-panturrilha-em-pe': 5,
  'elevacao-pelvica-barra': 6,
  'esteira': 6,
  'extensao-quadril-polia': 8,
  'face-pull-corda': 6,
  'flexora-deitada': 7,
  'flexora-em-pe-unilateral': 7,
  'gato-camelo': 7,
  'gluteo-quatro-apoios': 6,
  'leg-press-45': 7,
  'leg-press-horizontal': 6,
  'ponte-quadril-mobilidade': 5,
  'prancha-abdominal': 1,
  'puxada-alta-polia': 8,
  'puxada-fechada-supinada': 7,
  'remada-alta-polia': 6,
  'remada-sentada-polia': 6,
  'rosca-direta-barra-w': 7,
  'rosca-direta-halteres': 6,
  'rotacao-externa-ombro-mobilidade': 5,
  'serrote-na-maquina': 6,
  'simulador-de-escada': 5,
  'stiff-halteres': 6,
  'supino-inclinado-articulado': 5,
  'supino-reto-barra': 5,
  'supino-reto-maquina': 6,
  'triceps-corda-polia': 6,
  'triceps-frances-unilateral-halter': 7,
  'triceps-polia-barra-reta': 6,
  'voador-invertido': 7,
  'voador-peitoral': 6,
};
// ciclo contínuo (caminhada/subida): os quadros se repetem em vez de ir e voltar
const CYCLIC = new Set(['esteira', 'simulador-de-escada']);

export const hasImage = (slug) => !!slug && Object.hasOwn(FRAMES, slug);

const frameSvg = (slug, i, label) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 480" preserveAspectRatio="xMidYMid meet" style="background:#fff" role="img" aria-label="${label}">` +
  `<svg width="640" height="480" viewBox="0 0 640 480"><image href="./icons/exercicios/${slug}.webp" x="${-640 * i}" y="0" width="${640 * FRAMES[slug]}" height="480"/></svg></svg>`;

export const imageThumb = (slug) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 224 168" preserveAspectRatio="xMidYMid meet" style="background:#fff" aria-hidden="true"><image href="./icons/exercicios/${slug}-mini.webp" width="224" height="168"/></svg>`;

// Mesma interface de mountPlayer (scene.js).
export function mountImagePlayer(host, slug, key, opts = {}) {
  const n = FRAMES[slug], cyclic = CYCLIC.has(slug);
  host.innerHTML = `<div class="fig-stage"><div class="fig-svg">${frameSvg(slug, 0, `Animação: ${ARTS[key].label}`)}</div></div>`;
  const image = host.querySelector('image');
  const HOLD = 0.75, D = Math.max(0.6, 0.16 * (n - 1)), STEP = 0.16;
  const cycle = 2 * (D + HOLD);
  let speed = 1, playing = true, raf = 0, last = 0, clock = 0, frame = 0, phase = -1, dead = false;

  function draw() {
    const c = clock % cycle;
    const ph = c < HOLD ? 0 : c < HOLD + D ? 1 : c < 2 * HOLD + D ? 2 : 3;
    const t = [0, (c - HOLD) / D, 1, 1 - (c - 2 * HOLD - D) / D][ph];
    const i = cyclic ? Math.floor(clock / STEP) % n : Math.round(t * (n - 1));
    if (i !== frame) { frame = i; image.setAttribute('x', -640 * i); }
    // no ciclo contínuo e na postura parada, o texto troca mais devagar para dar tempo de ler
    const shown = cyclic || n === 1 ? Math.floor(clock / 3) % 4 : ph;
    if (shown !== phase) { phase = shown; opts.onPhase && opts.onPhase(PHASES[shown], shown); }
  }
  function loop(ts) {
    if (dead) return;
    if (!host.isConnected) { dead = true; return; }
    const dt = last ? Math.min(0.1, (ts - last) / 1000) : 0;
    last = ts;
    if (playing) { clock += dt * speed; draw(); }
    raf = requestAnimationFrame(loop);
  }
  draw();
  raf = requestAnimationFrame(loop);
  return {
    toggle() { playing = !playing; return playing; },
    isPlaying: () => playing,
    setSpeed(s) { speed = s; },
    destroy() { dead = true; cancelAnimationFrame(raf); },
  };
}

// Sequência de quadros (alternativa à animação), igual a framesHtml (scene.js).
export function imageFramesHtml(slug, key) {
  const n = FRAMES[slug];
  const steps = n === 1 ? [[0, 'Posição']] : [[0, 'Início'], [0.28, 'Começo do movimento'], [0.62, 'Meio'], [1, 'Final']];
  return `<div class="fig-frames"${n === 1 ? ' style="grid-template-columns:1fr"' : ''}>${steps.map(([t, label], i) =>
    `<figure><div class="fig-svg">${frameSvg(slug, Math.round(t * (n - 1)), `${ARTS[key].label}: ${label}`)}</div><figcaption><b>${i + 1}</b> ${label}</figcaption></figure>`).join('')}</div>`;
}
