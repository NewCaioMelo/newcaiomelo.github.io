// Conector de mapa: lugares pelo Nominatim, rota pelo servidor do FOSSGIS (dados OpenStreetMap, sem trânsito).
const memoria = new Map();
let ultimo = 0;

async function pedir(url) {
  if (memoria.has(url)) return memoria.get(url);
  // Os dois serviços aceitam no máximo 1 pedido por segundo.
  const espera = Math.max(0, ultimo + 1100 - Date.now());
  ultimo = Date.now() + espera;
  if (espera) await new Promise((r) => setTimeout(r, espera));
  let r;
  try {
    r = await fetch(url);
  } catch {
    throw new Error('Não consegui falar com o serviço de mapas. Confira sua internet e tente de novo.');
  }
  if (!r.ok) throw new Error('O serviço de mapas não respondeu. Tente de novo em alguns minutos.');
  const dados = await r.json();
  memoria.set(url, dados);
  return dados;
}

export async function buscarLugar(texto) {
  const q = new URLSearchParams({ q: texto, format: 'jsonv2', limit: '5', 'accept-language': 'pt-BR' });
  const lista = await pedir(`https://nominatim.openstreetmap.org/search?${q}`);
  if (!lista.length) throw new Error(`Não encontrei “${texto}”. Tente incluir a cidade.`);
  return lista.map((l) => ({
    nome: l.name || l.display_name.split(',')[0],
    completo: l.display_name,
    lat: Number(l.lat),
    lon: Number(l.lon),
    category: l.category,
    type: l.type,
  }));
}

export function minhaPosicao() {
  return new Promise((ok, erro) => {
    if (!navigator.geolocation) return erro(new Error('Este navegador não informa a localização. Digite de onde você sai.'));
    navigator.geolocation.getCurrentPosition(
      (p) => ok({ nome: 'Minha localização', lat: p.coords.latitude, lon: p.coords.longitude, atual: true }),
      () => erro(new Error('Não consegui ver sua localização. Digite de onde você sai.')),
      { timeout: 15_000, maximumAge: 300_000 },
    );
  });
}

export async function calcularRota(de, para) {
  const p = (l) => `${l.lon.toFixed(5)},${l.lat.toFixed(5)}`;
  const d = await pedir(`https://routing.openstreetmap.de/routed-car/route/v1/driving/${p(de)};${p(para)}?overview=false&steps=true`);
  const rota = d.routes?.[0];
  if (d.code !== 'Ok' || !rota || rota.duration < 60) throw new Error('Não encontrei uma rota de carro entre esses lugares.');
  return {
    ms: rota.duration * 1000,
    km: rota.distance / 1000,
    passos: rota.legs.flatMap((l) => l.steps.map(({ duration, distance }) => ({ duration, distance }))),
  };
}

export const MAPAS = ['Google Maps', 'Waze', 'Apple Maps'];

export function linkMapa(app, de, para) {
  const d = `${para.lat},${para.lon}`;
  const o = de.atual ? null : `${de.lat},${de.lon}`;
  if (app === 'Waze') return `https://waze.com/ul?${new URLSearchParams({ ll: d, navigate: 'yes' })}`;
  if (app === 'Apple Maps') return `https://maps.apple.com/?${new URLSearchParams({ daddr: d, dirflg: 'd', ...(o && { saddr: o }) })}`;
  return `https://www.google.com/maps/dir/?${new URLSearchParams({ api: '1', destination: d, travelmode: 'driving', dir_action: 'navigate', ...(o && { origin: o }) })}`;
}
