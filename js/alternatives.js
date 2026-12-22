// "O aparelho está ocupado": exercícios parecidos para trocar durante o treino. Função pura.
// Só entra quem trabalha o MESMO grupo principal e é do mesmo tipo; o resto é ordem de relevância.
import { norm } from './util.js';

const firstWord = (e) => norm(e.name).split(/\s+/)[0];

export function alternatives(ex, list, { exclude = [], doneIds = new Set(), limit = 6 } = {}) {
  const skip = new Set([ex.id, ...exclude]);
  const sec = new Set(ex.secondary || []);
  return list
    .filter((e) => !skip.has(e.id) && !e.archived && !e.inactive && e.group === ex.group && (e.kind || 'forca') === (ex.kind || 'forca'))
    .map((e) => {
      let score = 0;
      if (firstWord(e) === firstWord(ex)) score += 3;                  // mesmo movimento (supino, remada, rosca…)
      for (const s of e.secondary || []) if (sec.has(s)) score += 1;
      if (e.equipment !== ex.equipment) score += 1.5;                  // outro aparelho: o dela está ocupado
      if (doneIds.has(e.id)) score += 2;                               // já conhece
      if (e.favorite) score += 2;
      if (e.art) score += 0.5;
      if (e.level && e.level === ex.level) score += 0.5;
      return { e, score };
    })
    .sort((a, b) => b.score - a.score || a.e.name.localeCompare(b.e.name, 'pt-BR'))
    .slice(0, limit).map((x) => x.e);
}
