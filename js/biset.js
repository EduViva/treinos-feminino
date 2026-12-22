// Bi-set (ou tri-set): exercícios feitos em sequência, com um descanso só no fim da volta.
// `biset: true` num item significa "emendado com o PRÓXIMO item da lista". Regras puras, sem DOM.

// Início e fim (inclusive) do grupo emendado em que o item i está. Sozinho → [i, i].
export function groupBounds(items, i) {
  let a = i, b = i;
  while (a > 0 && items[a - 1].biset) a--;
  while (b < items.length - 1 && items[b].biset) b++;
  return [a, b];
}
export const inGroup = (items, i) => { const [a, b] = groupBounds(items, i); return b > a; };

function setLink(it, on) { if (on) it.biset = true; else delete it.biset; }

export function toggleLink(items, i) {
  if (i < 0 || i >= items.length - 1) return;
  setLink(items[i], !items[i].biset);
}
// Troca i com i+1. Dentro do mesmo bi-set a ligação fica no lugar; atravessar a borda de um bi-set o desfaz.
export function swapWithNext(items, i) {
  const a = items[i], b = items[i + 1];
  if (!a || !b) return;
  if (a.biset) { const bl = !!b.biset; setLink(b, true); setLink(a, bl); } else {
    if (i > 0) setLink(items[i - 1], false);
    setLink(b, false);
  }
  items[i] = b; items[i + 1] = a;
}
export function removeAt(items, i) {
  if (i > 0) setLink(items[i - 1], !!(items[i - 1].biset && items[i].biset));
  items.splice(i, 1);
  if (items.length) setLink(items[items.length - 1], false);
}
