import test from 'node:test';
import assert from 'node:assert/strict';
import { MIN, MARGEM, climaDoLugar, dividirRota, escolher, distribuir, textoTempo } from '../motor.js';

function sorteio(s) { return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32); }
function acervo(n, prefixo, rng, artistas = 40) {
  return Array.from({ length: n }, (_, i) => ({
    uri: `${prefixo}${i}`, titulo: `${prefixo} ${i}`, artista: `${prefixo} artista ${i % artistas}`,
    ms: 120_000 + Math.floor(rng() * 210_000), explicita: i % 7 === 0,
  }));
}

test('a soma fica entre o alvo e 4 min acima, de 5 min a 5 h', () => {
  for (let s = 1; s <= 40; s++) {
    for (const min of [5, 12, 30, 72, 180, 300]) {
      const rng = sorteio(s * 97 + min);
      const r = escolher({ favoritas: acervo(120, 'f', rng), novas: acervo(120, 'n', rng), alvo: min * MIN, rng });
      assert.ok(r.coube, `${min} min, semente ${s}`);
      assert.ok(r.total >= min * MIN && r.total <= min * MIN + MARGEM);
      assert.equal(r.total, r.musicas.reduce((t, m) => t + m.ms, 0));
      assert.equal(new Set(r.musicas.map((m) => m.uri)).size, r.musicas.length);
    }
  }
});

test('respeita a proporção de músicas novas e o filtro de explícitas', () => {
  const rng = sorteio(5);
  const base = { favoritas: acervo(150, 'f', rng), novas: acervo(150, 'n', rng), alvo: 120 * MIN, rng };
  assert.ok(escolher({ ...base, parteNova: 0 }).musicas.every((m) => !m.nova));
  assert.ok(escolher({ ...base, parteNova: 1 }).musicas.every((m) => m.nova));
  const meio = escolher({ ...base, parteNova: 0.5, evitarExplicitas: true }).musicas;
  assert.ok(meio.every((m) => !m.explicita));
  const n = meio.filter((m) => m.nova).length / meio.length;
  assert.ok(n > 0.35 && n < 0.65, String(n));
});

test('avisa quando não há música suficiente', () => {
  const r = escolher({ favoritas: acervo(3, 'f', sorteio(1)), alvo: 60 * MIN });
  assert.equal(r.coube, false);
  assert.equal(r.musicas.length, 3);
});

test('versões da mesma música não se repetem', () => {
  const m = (uri, titulo) => ({ uri, titulo, artista: 'A', ms: 3 * MIN });
  const r = escolher({ favoritas: [m('1', 'Sol'), m('2', 'Sol - Ao Vivo'), m('3', 'Sol (Remix)')], alvo: 9 * MIN });
  assert.equal(r.musicas.length, 1);
});

test('lugares sensíveis ficam neutros', () => {
  assert.equal(climaDoLugar({ category: 'amenity', type: 'hospital' }), 'neutro');
  assert.equal(climaDoLugar({ category: 'healthcare', type: 'centre' }), 'neutro');
  assert.equal(climaDoLugar({ category: 'natural', type: 'beach' }), 'praia');
  assert.equal(climaDoLugar({ category: 'boundary', type: 'administrative' }), 'cidade');
  assert.equal(climaDoLugar(undefined), 'neutro');
});

test('divide a rota e distribui todas as músicas', () => {
  const passos = [{ duration: 900, distance: 6000 }, { duration: 1800, distance: 50000 }, { duration: 900, distance: 5000 }];
  const trechos = dividirRota(passos, 80 * MIN);
  assert.deepEqual(trechos.map((t) => [t.nome, t.ms / MIN]), [['Saída', 20], ['Estrada', 40], ['Chegada', 20]]);
  assert.equal(dividirRota(passos, 10 * MIN).length, 1);
  const rng = sorteio(9);
  const { musicas } = escolher({ favoritas: acervo(90, 'f', rng), novas: acervo(90, 'n', rng), alvo: 80 * MIN, rng });
  const partes = distribuir(musicas, trechos, rng);
  assert.equal(partes.flatMap((p) => p.musicas).length, musicas.length);
  assert.equal(partes.length, 3);
});

test('escreve o tempo por extenso', () => {
  assert.deepEqual([textoTempo(72 * MIN), textoTempo(60 * MIN), textoTempo(45 * MIN)], ['1 h 12 min', '1 h', '45 min']);
});
