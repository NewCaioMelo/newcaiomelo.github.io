// Motor de playlist: funções puras, sem rede e sem tela.
export const MIN = 60_000;
export const MARGEM = 4 * MIN; // a playlist pode passar até 4 min do alvo

// Cada clima vira buscas no Spotify. Vale só para as músicas novas.
export const CLIMAS = {
  praia: { nome: 'Praia', buscas: ['genre:mpb', 'genre:reggae', 'genre:"bossa nova"', 'genre:samba'] },
  natureza: { nome: 'Natureza', buscas: ['genre:folk', 'genre:"indie folk"', 'genre:mpb', 'genre:acoustic'] },
  festa: { nome: 'Festa', buscas: ['genre:dance', 'genre:pop', 'genre:funk', 'genre:house'] },
  foco: { nome: 'Foco', buscas: ['genre:indie', 'genre:"lo-fi"', 'genre:jazz', 'genre:soul'] },
  cidade: { nome: 'Cidade', buscas: ['genre:pop', 'genre:indie', 'genre:soul', 'genre:mpb'] },
  neutro: { nome: 'Variado', buscas: ['genre:pop', 'genre:rock', 'genre:mpb', 'genre:soul'] },
  animar: { nome: 'Animar', buscas: ['genre:dance', 'genre:rock', 'genre:funk', 'genre:pop'] },
  relaxar: { nome: 'Relaxar', buscas: ['genre:acoustic', 'genre:"bossa nova"', 'genre:ambient', 'genre:jazz'] },
  cantar: { nome: 'Cantar junto', buscas: ['genre:sertanejo', 'genre:pagode', 'genre:rock year:1980-2005', 'genre:pop year:1990-2010'] },
};

const NEUTROS = new Set(['hospital', 'clinic', 'doctors', 'dentist', 'nursing_home', 'social_facility', 'healthcare',
  'place_of_worship', 'funeral_hall', 'crematorium', 'grave_yard', 'cemetery', 'courthouse', 'police', 'prison']);
const PRAIAS = new Set(['beach', 'beach_resort', 'bay', 'marina']);
const NATUREZA = new Set(['national_park', 'nature_reserve', 'peak', 'waterfall', 'camp_site', 'wood', 'forest', 'park', 'viewpoint', 'protected_area']);
const FESTAS = new Set(['nightclub', 'bar', 'pub', 'stadium', 'music_venue', 'events_venue', 'theme_park', 'arts_centre']);
const FOCOS = new Set(['office', 'university', 'college', 'school', 'library', 'coworking_space', 'industrial', 'commercial']);

/** Clima a partir do tipo de lugar do OpenStreetMap. Lugares sensíveis ficam neutros. */
export function climaDoLugar({ category = '', type = '' } = {}) {
  const tem = (s) => s.has(type) || s.has(category);
  if (tem(NEUTROS)) return 'neutro';
  if (tem(PRAIAS)) return 'praia';
  if (tem(FESTAS)) return 'festa';
  if (tem(NATUREZA)) return 'natureza';
  if (tem(FOCOS)) return 'foco';
  if (category === 'boundary' || category === 'place') return 'cidade';
  return 'neutro';
}

/** Divide a viagem em saída, estrada e chegada. `passos` = [{duration (s), distance (m)}]. */
export function dividirRota(passos, duracaoMs) {
  const total = passos.reduce((s, p) => s + p.duration, 0);
  if (duracaoMs < 20 * MIN || !total) return [{ nome: 'Trajeto', ms: duracaoMs }];
  const rapido = (p) => p.distance >= 3000 && p.distance / p.duration >= 18; // cerca de 65 km/h
  const a = passos.findIndex(rapido);
  if (a < 0) return [{ nome: 'Trajeto', ms: duracaoMs }];
  const b = passos.findLastIndex(rapido);
  const soma = (l) => l.reduce((s, p) => s + p.duration, 0) / total * duracaoMs;
  return [
    { nome: 'Saída', ms: soma(passos.slice(0, a)) },
    { nome: 'Estrada', ms: soma(passos.slice(a, b + 1)) },
    { nome: 'Chegada', ms: soma(passos.slice(b + 1)) },
  ].filter((t) => t.ms >= 4 * MIN || t.nome === 'Estrada');
}

export function embaralhar(lista, rng = Math.random) {
  const l = [...lista];
  for (let i = l.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [l[i], l[j]] = [l[j], l[i]];
  }
  return l;
}

const chave = (m) => `${m.titulo.toLowerCase().replace(/\s*[-(].*$/, '')}|${m.artista.toLowerCase()}`;

function unicas(lista, vistos, evitarExplicitas) {
  return lista.filter((m) => {
    if (!(m.ms > 0) || (evitarExplicitas && m.explicita)) return false;
    const k = chave(m);
    if (vistos.has(k)) return false;
    vistos.add(k);
    return true;
  });
}

/**
 * Escolhe músicas cuja soma fica entre o alvo e o alvo + 4 min.
 * `parteNova` = fração de músicas novas (0 = só favoritas, 1 = só novas).
 * Devolve { musicas, total, coube }.
 */
export function escolher({ favoritas = [], novas = [], alvo, parteNova = 0.5, evitarExplicitas = false, rng = Math.random }) {
  // Só favoritas ou só novas: a outra fonte entra apenas se faltar música.
  if (favoritas.length && novas.length && (parteNova === 0 || parteNova === 1)) {
    const uma = parteNova ? { novas } : { favoritas };
    const r = escolher({ ...uma, alvo, parteNova, evitarExplicitas, rng });
    if (r.coube) return r;
  }
  const vistos = new Set();
  const fav = embaralhar(unicas(favoritas, vistos, evitarExplicitas), rng).map((m) => ({ ...m, nova: false }));
  const nov = embaralhar(unicas(novas, vistos, evitarExplicitas), rng).map((m) => ({ ...m, nova: true }));

  // Fila única que respeita a proporção; quando uma fonte acaba, a outra completa.
  const fila = [];
  let nNovas = 0;
  while (fav.length || nov.length) {
    const querNova = nNovas < parteNova * (fila.length + 1);
    const m = (querNova && nov.length) || !fav.length ? nov.shift() : fav.shift();
    if (m.nova) nNovas++;
    fila.push(m);
  }

  const porArtista = new Map();
  const maxArtista = Math.max(2, Math.ceil(alvo / (30 * MIN)));
  const escolhidas = [];
  const sobra = [];
  let total = 0;
  const pegar = (m) => {
    escolhidas.push(m);
    total += m.ms;
    porArtista.set(m.artista, (porArtista.get(m.artista) ?? 0) + 1);
  };
  for (const m of fila) {
    if (total + m.ms <= alvo && (porArtista.get(m.artista) ?? 0) < maxArtista) pegar(m);
    else sobra.push(m);
  }
  // Se o limite por artista deixou a playlist curta, ele cede.
  for (let i = 0; i < sobra.length;) {
    if (total + sobra[i].ms <= alvo) pegar(sobra.splice(i, 1)[0]);
    else i++;
  }

  const serve = (t) => t >= alvo && t <= alvo + MARGEM;
  if (!serve(total)) {
    let melhor = null;
    const testar = (t, acao) => {
      if (serve(t) && (!melhor || t < melhor.t)) melhor = { t, acao };
    };
    sobra.forEach((n) => testar(total + n.ms, () => escolhidas.push(n)));
    if (!melhor) {
      escolhidas.forEach((v, i) => sobra.forEach((n) =>
        testar(total - v.ms + n.ms, () => { escolhidas[i] = n; })));
    }
    if (melhor) {
      melhor.acao();
      total = melhor.t;
    }
  }
  return { musicas: escolhidas, total, coube: serve(total) };
}

/** Coloca as músicas novas, que seguem o clima, mais perto do destino e reparte pelos trechos. */
export function distribuir(musicas, trechos, rng = Math.random) {
  const ordem = musicas
    .map((m) => ({ m, peso: rng() + (m.nova ? 0.5 : 0) }))
    .sort((a, b) => a.peso - b.peso)
    .map((x) => x.m);
  const total = ordem.reduce((s, m) => s + m.ms, 0);
  const tempo = trechos.reduce((s, t) => s + t.ms, 0);
  const partes = trechos.map((t) => ({ nome: t.nome, ms: t.ms, musicas: [] }));
  let i = 0;
  let fim = partes[0].ms;
  let agora = 0;
  for (const m of ordem) {
    const meio = (agora + m.ms / 2) / total * tempo;
    while (i < partes.length - 1 && meio > fim) fim += partes[++i].ms;
    partes[i].musicas.push(m);
    agora += m.ms;
  }
  return partes.filter((p) => p.musicas.length);
}

export function textoTempo(ms) {
  const min = Math.round(ms / MIN);
  const h = Math.floor(min / 60);
  return h ? `${h} h${min % 60 ? ` ${min % 60} min` : ''}` : `${min} min`;
}
