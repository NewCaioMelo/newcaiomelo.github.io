import { CLIMAS, MIN, climaDoLugar, dividirRota, escolher, distribuir, textoTempo } from './motor.js';
import { MAPAS, buscarLugar, minhaPosicao, calcularRota, linkMapa } from './mapa.js';
import * as spotify from './spotify.js';

const tela = document.getElementById('tela');
const FONTES = { favoritas: ['Minhas favoritas', 0], misturar: ['Misturar', 0.5], descobrir: ['Descobrir', 1] };
const NOVA_VIAGEM = { tela: 'destino', deTexto: '', paraTexto: '', clima: 'destino', fonte: 'misturar', folga: false, limpa: true };
let v = { ...NOVA_VIAGEM };
let ocupado = false;

const mapaPreferido = () => { const m = localStorage.getItem('mm.mapa'); return MAPAS.includes(m) ? m : MAPAS[0]; };

// Cria elementos sem innerHTML: nomes de lugares e músicas vêm de fora.
function h(nome, attrs = {}, ...filhos) {
  const [tag, ...classes] = nome.split('.');
  const el = document.createElement(tag);
  if (classes.length) el.className = classes.join(' ');
  for (const [k, x] of Object.entries(attrs)) {
    if (k.startsWith('on')) el.addEventListener(k.slice(2), x);
    else if (x === true) el.setAttribute(k, '');
    else if (x !== false && x != null) el.setAttribute(k, x);
  }
  el.append(...filhos.flat().filter((f) => f != null && f !== false));
  return el;
}

function mostrar(nome, erro) {
  if (nome) v.tela = nome;
  const partes = TELAS[v.tela]();
  const aviso = erro && h('p.aviso', { role: 'alert' }, erro);
  tela.replaceChildren(...partes.slice(0, 1), ...(aviso ? [aviso] : []), ...partes.slice(1));
  scrollTo(0, 0);
  const titulo = tela.querySelector('h1');
  titulo.tabIndex = -1;
  titulo.focus({ preventScroll: true });
}

/** Roda uma tarefa com o botão ocupado; erros aparecem na tela atual. */
async function executar(botao, texto, tarefa) {
  if (ocupado) return;
  ocupado = true;
  const antes = botao.textContent;
  botao.disabled = true;
  botao.textContent = texto;
  try {
    await tarefa();
  } catch (e) {
    mostrar(null, e.message);
  } finally {
    ocupado = false;
    botao.disabled = false;
    botao.textContent = antes;
  }
}

const voltar = (para, texto) => h('div.barra', {}, h('button.texto', { type: 'button', onclick: () => !ocupado && mostrar(para) }, `‹ ${texto}`));
const placa = (...f) => h('div.placa', {}, h('div', {}, ...f));

function opcoes(titulo, nome, lista, atual, escolheu) {
  return h('fieldset', {}, h('legend', {}, titulo), h('div.opcoes', {}, lista.map(([valor, texto]) =>
    h('label', {}, h('input', { type: 'radio', name: nome, value: valor, checked: valor === atual, onchange: () => escolheu(valor) }), h('span', {}, texto)))));
}

const creditoMapa = () => h('p.creditos', {}, 'Lugares e rotas: © colaboradores do ',
  h('a', { href: 'https://www.openstreetmap.org/copyright', target: '_blank', rel: 'noopener' }, 'OpenStreetMap'), '. ',
  h('a', { href: 'https://www.openstreetmap.org/fixthemap', target: '_blank', rel: 'noopener' }, 'Corrigir o mapa'));

const TELAS = {
  destino() {
    const botao = h('button.acao', { type: 'submit' }, 'Calcular viagem');
    const calcular = (e) => {
      e.preventDefault();
      if (!v.paraTexto.trim()) return mostrar(null, 'Digite o destino.');
      executar(botao, 'Calculando…', async () => {
        const de = v.deTexto.trim() ? (await buscarLugar(v.deTexto.trim()))[0] : await minhaPosicao();
        const lugares = await buscarLugar(v.paraTexto.trim());
        await definirRota(de, lugares[0], lugares);
        mostrar('viagem');
      });
    };
    return [
      h('div.barra', {}, h('span.marca', {}, 'Music + Map'), h('button.texto', { type: 'button', onclick: () => !ocupado && mostrar('conexoes') }, 'Conexões')),
      h('form', { onsubmit: calcular, class: 'formulario' },
        placa(h('h1', {}, 'Para onde?'),
          h('label', {}, 'Saindo de', h('input', { type: 'text', value: v.deTexto, placeholder: 'Minha localização', autocomplete: 'off', oninput: (e) => { v.deTexto = e.target.value; } })),
          h('label', {}, 'Destino', h('input', { type: 'text', value: v.paraTexto, placeholder: 'Cidade, praia ou endereço', autocomplete: 'off', oninput: (e) => { v.paraTexto = e.target.value; } }))),
        opcoes('Abrir a rota em', 'mapa', MAPAS.map((m) => [m, m]), mapaPreferido(), (m) => localStorage.setItem('mm.mapa', m)),
        h('div.fim', {}, botao)),
      creditoMapa(),
    ];
  },

  viagem() {
    const chegada = h('span', {});
    const tempo = h('output', {});
    const atualizar = () => {
      tempo.textContent = textoTempo(v.ms);
      chegada.textContent = `Saindo agora, chegada às ${new Date(Date.now() + v.ms).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
    };
    const mudar = (min) => () => { v.ms = Math.max(5 * MIN, Math.min(12 * 60 * MIN, (Math.round(v.ms / MIN) + min) * MIN)); atualizar(); };
    atualizar();
    const outros = v.lugares.filter((l) => l !== v.para && l.completo !== v.para.completo);
    const nota = h('p.nota', {}, 'O clima vale para as músicas novas, não para as suas favoritas.');
    nota.hidden = v.fonte !== 'favoritas';
    const botao = h('button.acao', { type: 'button', onclick: () => executar(botao, 'Escolhendo músicas…', montar) },
      spotify.conectado() ? 'Montar playlist' : 'Conectar Spotify e montar');
    return [
      voltar('destino', 'Mudar destino'),
      placa(h('h1', {}, v.para.nome), h('p', {}, v.para.completo),
        h('div.numeros', {}, chegada, h('span', {}, `${Math.round(v.km)} km`))),
      outros.length > 0 && h('details', {}, h('summary', {}, 'Não é este lugar?'), outros.map((l) => {
        const b = h('button.texto', { type: 'button', onclick: () => executar(b, 'Calculando…', async () => { await definirRota(v.de, l, v.lugares); mostrar(); }) }, l.completo);
        return b;
      })),
      h('section', {}, h('h2', {}, 'Tempo de viagem'),
        h('div.ajuste', {},
          h('button.segunda', { type: 'button', 'aria-label': 'Tirar 5 minutos', onclick: mudar(-5) }, '− 5'), tempo,
          h('button.segunda', { type: 'button', 'aria-label': 'Somar 5 minutos', onclick: mudar(5) }, '+ 5')),
        h('p.nota', {}, `Esta estimativa não vê o trânsito. Se o ${mapaPreferido()} mostrar outro tempo, ajuste aqui.`)),
      opcoes('Clima da playlist', 'clima',
        [['destino', 'Combina com o destino'], ['animar', 'Animar'], ['relaxar', 'Relaxar'], ['cantar', 'Cantar junto']], v.clima, (c) => { v.clima = c; }),
      opcoes('De onde vêm as músicas', 'fonte', Object.entries(FONTES).map(([k, [t]]) => [k, t]), v.fonte, (f) => { v.fonte = f; nota.hidden = f !== 'favoritas'; }),
      nota,
      opcoes('Duração', 'folga', [['nao', 'Igual à viagem'], ['sim', '10 min de folga']], v.folga ? 'sim' : 'nao', (f) => { v.folga = f === 'sim'; }),
      h('label.marcar', {}, 'Evitar letras explícitas', h('input', { type: 'checkbox', checked: v.limpa, onchange: (e) => { v.limpa = e.target.checked; } })),
      h('div.fim', {}, botao),
      creditoMapa(),
    ].filter(Boolean);
  },

  playlist() {
    const n = v.partes.reduce((s, p) => s + p.musicas.length, 0);
    const refazer = h('button.segunda', { type: 'button', onclick: () => executar(refazer, 'Refazendo…', montar) }, 'Refazer');
    const salvar = h('button.acao', { type: 'button', onclick: () => executar(salvar, 'Salvando…', salvarPlaylist) }, 'Salvar no Spotify');
    return [
      voltar('viagem', 'Ajustar'),
      h('header', {}, h('h1', {}, v.para.nome), h('p', {}, `${n} músicas, ${textoTempo(v.total)} de som para ${textoTempo(v.ms)} de viagem`)),
      !v.coube && h('p.aviso', {}, 'Não encontrei músicas suficientes para fechar o tempo. Tente “Misturar” ou “Descobrir”.'),
      h('div', {}, v.partes.map((p) => h('section.trecho', {}, h('div.pista', { 'aria-hidden': 'true' }),
        h('div', {}, h('div.numeros', {}, h('h2', {}, p.nome), h('span', {}, textoTempo(p.ms))),
          h('ul.musicas', {}, p.musicas.map((m) => h('li', {},
            h('span', {}, h('a', { href: m.link, target: '_blank', rel: 'noopener' }, m.titulo), h('small', {}, m.artistas)),
            h('time', {}, `${Math.floor(m.ms / MIN)}:${String(Math.floor(m.ms / 1000) % 60).padStart(2, '0')}`)))))))),
      h('div.fim', {}, refazer, salvar),
      h('p.creditos', {}, 'Dados das músicas fornecidos pelo Spotify.'),
    ].filter(Boolean);
  },

  pronto() {
    const app = mapaPreferido();
    const abrir = { target: '_blank', rel: 'noopener' };
    return [
      voltar('playlist', 'Ver playlist'),
      placa(h('h1', {}, 'Pronto para sair'), h('p', {}, `A playlist “${v.nomePlaylist}” está no seu Spotify.`)),
      h('ol.passos', {},
        h('li', {}, h('h2', {}, '1. Dê play na música'), h('p', {}, 'Abre a playlist da viagem no Spotify.'), h('a.acao', { href: v.salva.link, ...abrir }, 'Tocar no Spotify')),
        h('li', {}, h('h2', {}, '2. Inicie a rota'), h('p', {}, `Abre o ${app} com o destino preenchido.`), h('a.acao', { href: linkMapa(app, v.de, v.para), ...abrir }, `Navegar no ${app}`))),
      h('p.nota', {}, 'Faça os dois passos antes de começar a dirigir.'),
      h('div.fim', {}, h('button.texto', { type: 'button', onclick: () => { v = { ...NOVA_VIAGEM }; mostrar(); } }, 'Planejar outra viagem')),
    ];
  },

  conexoes() {
    const campo = h('input', { type: 'text', value: spotify.clientId(), autocomplete: 'off', spellcheck: 'false', id: 'client-id' });
    const conectar = h('button.acao', { type: 'button', onclick: () => executar(conectar, 'Abrindo o Spotify…', async () => {
      if (!spotify.idFixo) spotify.salvarClientId(campo.value.trim());
      await spotify.entrar(rascunho(v.para ? 'viagem' : 'destino'));
    }) }, 'Conectar Spotify');
    return [
      voltar(v.para ? 'viagem' : 'destino', 'Voltar'),
      h('h1', {}, 'Conexões'),
      spotify.conectado()
        ? h('section', {}, h('h2', {}, 'Spotify conectado'),
          h('button.segunda', { type: 'button', onclick: () => { spotify.desconectar(); mostrar(); } }, 'Desconectar e apagar o acesso'))
        : h('section', {}, h('h2', {}, 'Spotify'),
          !spotify.idFixo && [
            h('p', {}, 'O Spotify exige um cadastro gratuito do app, feito uma vez pelo dono, que precisa ter Premium.'),
            h('ol.guia', {},
              h('li', {}, 'Abra o ', h('a', { href: 'https://developer.spotify.com/dashboard', target: '_blank', rel: 'noopener' }, 'painel do Spotify'), ' e crie um app com Web API.'),
              h('li', {}, 'Em Redirect URI, cole este endereço:', h('code', {}, spotify.redirecionamento())),
              h('li', {}, 'Em User Management, inclua até 5 amigos.'),
              h('li', {}, 'Copie o Client ID e cole abaixo. Não cole o Client Secret.')),
            h('label.campo', {}, 'Client ID', campo),
          ],
          conectar),
      h('section', {}, h('h2', {}, 'Privacidade'),
        h('p.nota', {}, 'O acesso ao Spotify e o mapa preferido ficam só neste aparelho. Não há histórico de destinos.'),
        h('p.nota', {}, 'Para calcular a viagem, o endereço digitado vai para o Nominatim, e as coordenadas de saída e destino vão para o servidor de rotas do FOSSGIS. O nome do destino aparece no nome da playlist, que é privada.')),
    ];
  },
};

const rascunho = (volta) => ({ ...v, tela: volta, partes: undefined, salva: undefined });

async function definirRota(de, para, lugares) {
  const rota = await calcularRota(de, para);
  Object.assign(v, { de, para, lugares, ms: Math.max(5 * MIN, Math.round(rota.ms / MIN) * MIN), km: rota.km, passos: rota.passos });
}

async function montar() {
  if (!spotify.conectado()) {
    if (!spotify.clientId()) return mostrar('conexoes');
    return spotify.entrar(rascunho('viagem'));
  }
  const parteNova = FONTES[v.fonte][1];
  const alvo = v.ms + (v.folga ? 10 * MIN : 0);
  const clima = CLIMAS[v.clima === 'destino' ? climaDoLugar(v.para) : v.clima];
  const quantas = Math.ceil(alvo / (3 * MIN) * parteNova * 1.6) + 10;
  const [favoritas, novas] = await Promise.all([
    spotify.favoritas(),
    parteNova ? spotify.novas(clima.buscas, quantas) : [],
  ]);
  const r = escolher({ favoritas, novas, alvo, parteNova, evitarExplicitas: v.limpa });
  if (!r.musicas.length) throw new Error('Não encontrei músicas com essas opções. Tente “Descobrir” ou permita letras explícitas.');
  Object.assign(v, { partes: distribuir(r.musicas, dividirRota(v.passos, v.ms)), total: r.total, coube: r.coube, salva: undefined });
  mostrar('playlist');
}

async function salvarPlaylist() {
  v.salva ??= {};
  v.nomePlaylist = `Viagem: ${v.para.nome}`;
  await spotify.criarPlaylist(v.nomePlaylist, `${textoTempo(v.total)} de música, feita com Music + Map.`,
    v.partes.flatMap((p) => p.musicas.map((m) => m.uri)), v.salva);
  mostrar('pronto');
}

const volta = await spotify.concluirLogin();
if (volta?.rascunho) v = { ...NOVA_VIAGEM, ...volta.rascunho };
mostrar(null, volta?.erro);
