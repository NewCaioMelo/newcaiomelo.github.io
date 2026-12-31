// Conector de música: login PKCE, músicas candidatas e criação da playlist no Spotify.
import { CLIENT_ID } from './config.js';

const ESCOPOS = 'user-top-read user-library-read playlist-modify-private';
const TOKEN = 'mm.token';
const PENDENTE = 'mm.pendente';
const ID = 'mm.clientId';
const ler = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const gravar = (k, v) => localStorage.setItem(k, JSON.stringify(v));

export const redirecionamento = () => location.origin + location.pathname.replace(/index\.html$/, '');
export const idFixo = Boolean(CLIENT_ID);
export const clientId = () => CLIENT_ID || ler(ID) || '';
export function salvarClientId(id) {
  if (!/^[0-9a-f]{32}$/i.test(id)) throw new Error('O Client ID tem 32 letras e números. Copie de novo no painel do Spotify.');
  if (id !== clientId()) localStorage.removeItem(TOKEN);
  gravar(ID, id);
}
export const conectado = () => Boolean(ler(TOKEN));
export function desconectar() {
  localStorage.removeItem(TOKEN);
  localStorage.removeItem(PENDENTE);
  favoritasGuardadas = null;
}

const b64 = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');

/** Leva ao login do Spotify. `rascunho` volta em `concluirLogin`. */
export async function entrar(rascunho) {
  const verifier = b64(crypto.getRandomValues(new Uint8Array(48)));
  const state = b64(crypto.getRandomValues(new Uint8Array(16)));
  const desafio = b64(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
  gravar(PENDENTE, { verifier, state, rascunho, ate: Date.now() + 15 * 60_000 });
  location.assign(`https://accounts.spotify.com/authorize?${new URLSearchParams({
    client_id: clientId(), response_type: 'code', redirect_uri: redirecionamento(), state,
    scope: ESCOPOS, code_challenge_method: 'S256', code_challenge: desafio,
  })}`);
}

async function trocar(corpo) {
  const r = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST', body: new URLSearchParams({ client_id: clientId(), ...corpo }),
  });
  if (!r.ok) {
    if (r.status < 500) localStorage.removeItem(TOKEN);
    throw new Error('O Spotify não confirmou o login. Conecte de novo.');
  }
  const t = await r.json();
  gravar(TOKEN, { acesso: t.access_token, renova: t.refresh_token ?? corpo.refresh_token, ate: Date.now() + (t.expires_in - 60) * 1000 });
}

/** Trata a volta do login. Devolve { rascunho, erro } ou null se não há volta. */
export async function concluirLogin() {
  const q = new URLSearchParams(location.search);
  if (!q.has('code') && !q.has('error')) return null;
  const p = ler(PENDENTE);
  localStorage.removeItem(PENDENTE);
  history.replaceState(null, '', redirecionamento());
  if (!p || p.state !== q.get('state') || p.ate < Date.now()) return { erro: 'O login expirou. Conecte de novo.' };
  if (q.has('error')) return { rascunho: p.rascunho, erro: 'O login no Spotify foi cancelado.' };
  try {
    await trocar({ grant_type: 'authorization_code', code: q.get('code'), redirect_uri: redirecionamento(), code_verifier: p.verifier });
    return { rascunho: p.rascunho };
  } catch (e) {
    return { rascunho: p.rascunho, erro: e.message };
  }
}

let renovando = null;
async function acesso() {
  const t = ler(TOKEN);
  if (!t) throw new Error('Conecte o Spotify para continuar.');
  if (t.ate > Date.now()) return t.acesso;
  renovando ??= trocar({ grant_type: 'refresh_token', refresh_token: t.renova }).finally(() => { renovando = null; });
  await renovando;
  return ler(TOKEN).acesso;
}

async function api(caminho, corpo) {
  const token = await acesso();
  let r;
  try {
    r = await fetch(`https://api.spotify.com/v1${caminho}`, {
      method: corpo ? 'POST' : 'GET',
      headers: { Authorization: `Bearer ${token}`, ...(corpo && { 'Content-Type': 'application/json' }) },
      body: corpo && JSON.stringify(corpo),
    });
  } catch {
    throw new Error('Não consegui falar com o Spotify. Confira sua internet e tente de novo.');
  }
  if (r.ok) return r.json();
  if (r.status === 401) {
    localStorage.removeItem(TOKEN);
    throw new Error('O acesso ao Spotify venceu. Conecte de novo.');
  }
  if (r.status === 403) throw new Error('O Spotify recusou o acesso. O dono do app precisa ter Premium e incluir sua conta em User Management.');
  if (r.status === 429) throw new Error('O limite de pedidos ao Spotify foi atingido. Tente de novo mais tarde.');
  throw new Error(`O Spotify respondeu com erro (${r.status}). Tente de novo.`);
}

const musica = (t) => ({
  uri: t.uri, titulo: t.name, artista: t.artists[0]?.name ?? '', artistas: t.artists.map((a) => a.name).join(', '),
  ms: t.duration_ms, explicita: t.explicit, link: t.external_urls?.spotify ?? '',
});
const validas = (l) => l.filter((t) => t && t.type === 'track' && !t.is_local && t.is_playable !== false).map(musica);

let favoritasGuardadas = null;
export async function favoritas() {
  if (favoritasGuardadas) return favoritasGuardadas;
  const [a, b, c, s1, s2] = await Promise.all([
    ...['short_term', 'medium_term', 'long_term'].map((p) => api(`/me/top/tracks?limit=50&time_range=${p}`)),
    api('/me/tracks?limit=50'), api('/me/tracks?limit=50&offset=50'),
  ]);
  favoritasGuardadas = validas([...a.items, ...b.items, ...c.items, ...s1.items.map((i) => i.track ?? i.item), ...s2.items.map((i) => i.track ?? i.item)]);
  return favoritasGuardadas;
}

/** Busca cerca de `quantas` músicas. O Spotify devolve no máximo 10 por busca. */
export async function novas(buscas, quantas) {
  const n = Math.min(24, Math.max(buscas.length, Math.ceil(quantas / 10)));
  const inicio = buscas.map(() => Math.floor(Math.random() * 8));
  const pedidos = Array.from({ length: n }, (_, i) => {
    const b = i % buscas.length;
    return new URLSearchParams({ q: buscas[b], type: 'track', limit: '10', offset: String(10 * (inicio[b] + Math.floor(i / buscas.length))) });
  });
  const achadas = [];
  while (pedidos.length) {
    const lote = await Promise.all(pedidos.splice(0, 4).map((q) => api(`/search?${q}`)));
    achadas.push(...lote.flatMap((r) => validas(r.tracks?.items ?? [])));
  }
  return achadas;
}

/** Cria a playlist privada e adiciona as músicas, em ordem. `feito` permite continuar após uma falha. */
export async function criarPlaylist(nome, descricao, uris, feito = {}) {
  if (!feito.id) {
    const p = await api('/me/playlists', { name: nome, description: descricao, public: false });
    feito.id = p.id;
    feito.link = p.external_urls.spotify;
    feito.enviadas = 0;
  }
  while (feito.enviadas < uris.length) {
    const lote = uris.slice(feito.enviadas, feito.enviadas + 100);
    await api(`/playlists/${feito.id}/items`, { uris: lote });
    feito.enviadas += lote.length;
  }
  return feito;
}
