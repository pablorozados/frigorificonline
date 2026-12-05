'use strict';

// Para adicionar um animal: crie data/<id>.json no mesmo formato de data/boi.json.
// Enquanto o arquivo não existir, a aba aparece esmaecida como "em breve".
// O primeiro da lista é o animal que abre quando o endereço não diz qual.
const ANIMAIS = [
  { id: 'boi', nome: 'Boi', arquivo: 'data/boi.json' },
  { id: 'porco', nome: 'Porco', arquivo: 'data/porco.json' },
  { id: 'frango', nome: 'Frango', arquivo: 'data/frango.json' },
  { id: 'cordeiro', nome: 'Cordeiro', arquivo: 'data/cordeiro.json' },
];

const PAISES = [
  { id: 'brasil', nome: 'Brasil' },
  { id: 'eua', nome: 'EUA' },
  { id: 'espanha', nome: 'Espanha' },
  { id: 'mexico', nome: 'México' },
  { id: 'argentina', nome: 'Argentina' },
  { id: 'uruguai', nome: 'Uruguai' },
];

const PREPAROS = {
  grelha: 'Grelha/churrasco',
  frigideira: 'Frigideira/chapa',
  forno: 'Forno',
  pressao: 'Panela de pressão',
  lento: 'Cozimento lento/ensopado',
  defumacao: 'Defumação',
  bife: 'Bife/grelhado rápido',
  moido: 'Moído',
  caldo: 'Caldo/fervura',
};
const GORDURAS = { baixa: 'Baixa', media: 'Média', alta: 'Alta' };
// Atributo do corte ainda vazio (maciez, gordura, preparo, sugestão).
const SEM_DADOS = 'ainda sem dados';
const semDados = () => `<span class="sem-dados">${SEM_DADOS}</span>`;
// País que ainda não foi pesquisado para o corte (ex.: Espanha no porco).
// Já "Sem equivalente" é um resultado de pesquisa: vem do JSON como nome e não leva selo
// (nem "≈ aproximado"), mesmo que o JSON diga equivalencia "aproximado" — o nome já diz tudo.
const NAO_PESQUISADO = 'ainda não pesquisado';
const naoPesquisado = () => `<span class="sem-dados">${NAO_PESQUISADO}</span>`;
// Inclui "Sem corte próprio": também é ausência de corte, não uma aproximação.
const ehSemEquivalente = (nome) => /^sem (equivalente|corte próprio)/i.test(nome || '');
const temMaciez = (c) => Number.isInteger(c.maciez) && c.maciez >= 1 && c.maciez <= 5;
const nomeGordura = (c) => GORDURAS[c.gordura] || c.gordura;

const $ = (s) => document.querySelector(s);
const el = {
  pais: $('#pais'), abas: $('#abas'),
  animal: $('#animal'), busca: $('#busca'), contagem: $('#contagem'),
  filtros: $('#filtros'), filtrosAtivos: $('#filtros-ativos'), limpar: $('#limpar'),
  mapa: $('#mapa'), lista: $('#lista'), vazio: $('#vazio'),
  ficha: $('#ficha'), fichaConteudo: $('#ficha-conteudo'),
};

const estado = {
  pais: lerPais(),
  animal: null,
  dados: null,
  busca: '',
  vista: 'mapa',
  filtros: { maciez: new Set(), gordura: new Set(), preparo: new Set() },
  navInterna: false, // a ficha foi aberta por toque (dá para usar history.back ao fechar)
};
const carregados = {};

// Preferência de país é só conveniência; os dados vêm sempre do JSON.
function lerPais() {
  try {
    const p = localStorage.getItem('pais');
    return PAISES.some((x) => x.id === p) ? p : 'brasil';
  } catch { return 'brasil'; }
}
function salvarPais(p) { try { localStorage.setItem('pais', p); } catch {} }

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

// Sem acentos, minúsculo, só letras/números: "Entraña" -> "entrana"
const normalizar = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '')
  .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

const nomePais = (id) => (PAISES.find((p) => p.id === id) || {}).nome || id;

function nomeLocal(c, pais) {
  if (pais === 'brasil') return c.nome_br;
  if (pais === 'eua') return c.nome_us;
  return c.nomes_es?.[pais]?.nome;
}

async function carregar(id) {
  if (carregados[id]) return carregados[id];
  const a = ANIMAIS.find((x) => x.id === id);
  const r = await fetch(a.arquivo);
  if (!r.ok) throw new Error(r.status);
  const dados = await r.json();
  dados.cortes.sort((x, y) => x.numero_no_mapa - y.numero_no_mapa);
  dados.cortes.forEach(prepararBusca);
  return (carregados[id] = dados);
}

// Todos os nomes do corte, em todos os países, viram termos de busca.
function prepararBusca(c) {
  c._termos = [
    { texto: c.nome_br, pais: 'brasil' },
    ...(c.apelidos_br || []).map((t) => ({ texto: t, pais: 'brasil' })),
    { texto: c.nome_us, pais: 'eua' },
    ...Object.entries(c.nomes_es || {}).map(([p, v]) => ({ texto: v.nome, pais: p })),
  ].filter((t) => t.texto).map((t) => ({ ...t, n: normalizar(t.texto) }));
  c._tudo = c._termos.map((t) => t.n).join(' | ');
}

// Retorna { ok, termo }: termo é o nome que casou com a busca (para mostrar "achado como").
function achar(c, q) {
  if (!q) return { ok: true };
  if (/^\d+$/.test(q)) return { ok: c.numero_no_mapa === Number(q) };
  const tokens = q.split(' ');
  if (!tokens.every((t) => c._tudo.includes(t))) return { ok: false };
  const termo = c._termos.find((t) => tokens.every((k) => t.n.includes(k)))
    || c._termos.find((t) => t.n.includes(tokens[0]));
  return { ok: true, termo };
}

function passaFiltros(c) {
  const f = estado.filtros;
  if (f.maciez.size && !f.maciez.has(c.maciez)) return false;
  if (f.gordura.size && !f.gordura.has(c.gordura)) return false;
  if (f.preparo.size && !(c.preparos || []).some((p) => f.preparo.has(p))) return false;
  return true;
}

function resultados() {
  const q = normalizar(estado.busca);
  return estado.dados.cortes
    .map((c) => ({ c, ...achar(c, q) }))
    .filter((r) => r.ok && passaFiltros(r.c));
}

/* ---------- Pedaços de HTML ---------- */

function pontos(n) {
  let s = '';
  for (let i = 1; i <= 5; i++) s += i <= n ? '●' : '<span class="off">●</span>';
  return `<span class="pontos" aria-label="maciez ${n} de 5">${s}</span>`;
}

const selo = (eq) => eq === 'equivalente'
  ? '<span class="selo equivalente">= equivalente</span>'
  : '<span class="selo aproximado">≈ aproximado</span>';

function itemHTML(c, termo) {
  let linha = '';
  if (estado.pais === 'brasil') {
    if (c.apelidos_br?.length) linha = `<span class="sub">${esc(c.apelidos_br.join(', '))}</span>`;
  } else {
    const e = c.nomes_es?.[estado.pais];
    const nome = nomeLocal(c, estado.pais);
    const aprox = e?.equivalencia === 'aproximado' && !ehSemEquivalente(nome) ? ' <em class="aprox">≈ aprox.</em>' : '';
    linha = nome ? `<span class="local">${esc(nome)}${aprox}</span>` : `<span class="local">${naoPesquisado()}</span>`;
  }
  const achado = termo && termo.texto !== c.nome_br
    ? `<span class="achado">achado como “${esc(termo.texto)}” · ${nomePais(termo.pais)}</span>` : '';
  return `<li><button type="button" class="corte" data-id="${c.id}">
    <span class="num">${c.numero_no_mapa}</span>
    <span class="nomes"><strong>${esc(c.nome_br)}</strong>${linha}${achado}</span>
    <span class="meta">${temMaciez(c) ? pontos(c.maciez) : ''}${c.gordura ? `<span>gord. ${esc(nomeGordura(c))}</span>` : ''}</span>
  </button></li>`;
}

function linhaPais(c, p) {
  let nome, extra = '';
  if (p.id === 'brasil') {
    nome = c.nome_br;
    if (c.apelidos_br?.length) extra = `<span class="nota">Também: ${esc(c.apelidos_br.join(', '))}</span>`;
  } else if (p.id === 'eua') {
    nome = c.nome_us;
  } else {
    const e = c.nomes_es?.[p.id];
    nome = e?.nome;
    if (e) extra = (ehSemEquivalente(nome) ? '' : selo(e.equivalencia)) + (e.nota ? `<span class="nota">${esc(e.nota)}</span>` : '');
  }
  return `<div class="pais-linha${p.id === estado.pais ? ' atual' : ''}">
    <dt>${p.nome}</dt><dd>${nome ? `<strong>${esc(nome)}</strong>` : naoPesquisado()}${extra}</dd></div>`;
}

function fichaHTML(c) {
  const p = estado.pais;
  const e = c.nomes_es?.[p];
  return `
    <div class="ficha-topo">
      <span class="num">${c.numero_no_mapa}</span>
      <h2>${esc(c.nome_br)}</h2>
      <button type="button" class="fechar" data-fechar aria-label="Fechar">✕</button>
    </div>
    ${c.aviso_br ? `<p class="aviso" role="note"><span class="aviso-icone" aria-hidden="true">⚠</span>
      <span><strong>Atenção ao nome</strong>${esc(c.aviso_br)}</span></p>` : ''}
    <button type="button" class="destaque" data-gigante>
      <span class="rotulo">Peça assim — ${nomePais(p)}:</span>
      <span class="grande">${nomeLocal(c, p) ? esc(nomeLocal(c, p)) : naoPesquisado()}</span>
      ${e && !ehSemEquivalente(nomeLocal(c, p)) ? selo(e.equivalencia) : ''}
      <span class="dica">toque para ampliar e mostrar ao açougueiro</span>
    </button>
    <dl class="paises">${PAISES.map((pp) => linhaPais(c, pp)).join('')}</dl>
    <div class="atributos">
      <div><h3>Maciez</h3>${temMaciez(c) ? `${pontos(c.maciez)} ${c.maciez}/5` : semDados()}</div>
      <div><h3>Gordura</h3>${c.gordura ? esc(nomeGordura(c)) : semDados()}</div>
    </div>
    <h3>Preparo</h3>
    ${c.preparos?.length
      ? `<ul class="tags">${c.preparos.map((x) => `<li>${PREPAROS[x] || esc(x)}</li>`).join('')}</ul>`
      : `<p>${semDados()}</p>`}
    <h3>Sugestão</h3>
    <p class="sugestao">${c.sugestao ? esc(c.sugestao) : semDados()}</p>`;
}

function centro(pontosStr) {
  const pts = pontosStr.trim().split(/\s+/).map((p) => p.split(',').map(Number));
  const x = pts.reduce((s, p) => s + p[0], 0) / pts.length;
  const y = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  return [Math.round(x), Math.round(y)];
}

// Mapa: cada região é um caminho SVG ("d") ou polígono ("pontos"). "atras"/"frente" são enfeites
// (cabeça, canelas). Opcional: "contorno" recorta as regiões ("recortar": false = fora do recorte).
// "sobreposta": true = região desenhada por cima de outra (corte sem área própria no desenho).
// Fora do Brasil, "mapas_paises[pais]" agrupa regiões brasileiras numa peça só daquele país:
// mesma cor, uma área clicável e sem os traços internos (o filtro "fundir" fecha as frestas).
// "mapas_paises[pais]" pode ser a lista de grupos ou { grupos, subdivisoes }.
// "subdivisoes" faz o contrário: divide uma região brasileira ("dentro_de") em peças menores,
// desenhadas por cima dela só naquele país. O desenho original não muda.
// Uma subdivisão pode trazer "forma": nome de um desenho guardado em "formas_subdivisoes"
// (com "dentro_de", "d" e "rotulo"), para vários países usarem o mesmo desenho.
function mapaDoPais(d, pais) {
  const m = pais === 'brasil' ? null : d.mapas_paises?.[pais];
  if (!m) return { grupos: [], subdivisoes: [] };
  if (Array.isArray(m)) return { grupos: m, subdivisoes: [] };
  const formas = d.formas_subdivisoes || {};
  const subdivisoes = (m.subdivisoes || []).map((s) => (s.forma ? { ...formas[s.forma], ...s } : s));
  return { grupos: m.grupos || [], subdivisoes };
}
const gruposDoPais = (d, pais) => mapaDoPais(d, pais).grupos;
const subdivisoesDoPais = (d, pais) => mapaDoPais(d, pais).subdivisoes;

// Área aproximada de um caminho (fórmula do laço sobre os pontos), para achar a maior região do grupo.
function area(r) {
  const n = (r.d || r.pontos || '').match(/-?\d+(\.\d+)?/g)?.map(Number) || [];
  let s = 0;
  for (let i = 0; i + 3 < n.length; i += 2) s += n[i] * n[i + 3] - n[i + 2] * n[i + 1];
  return Math.abs(s / 2);
}

function rotuloGrupo(nome, x, y, membros) {
  const partes = nome.split(/ (?=[/(])/); // quebra antes de " /" e " ("
  const altura = 30;
  const y0 = y - ((partes.length - 1) * altura) / 2;
  return `<text class="nome-grupo" data-membros="${membros}" x="${x}" y="${y0}">${partes
    .map((t, i) => `<tspan x="${x}" dy="${i ? altura : 0}">${esc(t)}</tspan>`).join('')}</text>`;
}

function mapaHTML(d) {
  const m = d.mapa;
  if (!m) return '';
  const porNumero = Object.fromEntries(d.cortes.map((c) => [c.numero_no_mapa, c]));
  const clip = `contorno-${d.animal}`;
  const fundir = `fundir-${d.animal}`;
  const enfeites = (lista) => (lista || []).map((p) => `<path class="${p.classe || 'fundo'}" d="${p.d}"/>`).join('');
  const grupos = gruposDoPais(d, estado.pais);
  const grupoDe = {};
  grupos.forEach((g, i) => g.regioes.forEach((n) => { grupoDe[n] = i; }));
  const grupo = (i) => {
    const g = grupos[i];
    const membros = m.regioes.filter((r) => g.regioes.includes(r.numero) && porNumero[r.numero]);
    const cortes = membros.map((r) => porNumero[r.numero]);
    const comMaciez = cortes.filter(temMaciez);
    const maciez = comMaciez.length ? Math.round(comMaciez.reduce((s, c) => s + c.maciez, 0) / comMaciez.length) : 0;
    // Nome na posição do rótulo da maior região (ou em "rotulo" do grupo, se o JSON trouxer).
    const maior = membros.reduce((a, b) => (area(b) > area(a) ? b : a));
    const [x, y] = g.rotulo || maior.rotulo || centro(maior.pontos);
    const ids = cortes.map((c) => c.id).join(' ');
    const formas = membros.map((r) => (r.d ? `<path class="forma" d="${r.d}"/>` : `<polygon class="forma" points="${r.pontos}"/>`)).join('');
    nomes.push(rotuloGrupo(g.nome, x, y, ids));
    return `<g class="regiao grupo m${maciez}" data-grupo="${i}" data-membros="${ids}" tabindex="0" role="button"
      aria-label="${esc(g.nome)}: ${esc(cortes.map((c) => c.nome_br).join(', '))}">
      <g filter="url(#${fundir})">${formas}</g></g>`;
  };
  // Os nomes dos grupos ficam numa camada por cima de tudo (regiões sobrepostas não os escondem).
  const nomes = [];
  const camadaNomes = () => (nomes.length ? `<g class="nomes-grupos">${nomes.join('')}</g>` : '');
  // Cada grupo é desenhado no lugar do seu primeiro membro; os demais membros são pulados.
  const pecas = (lista) => {
    const feitos = new Set();
    return lista.map((r) => {
      const i = grupoDe[r.numero];
      if (i === undefined) return regiao(r);
      if (feitos.has(i)) return '';
      feitos.add(i);
      return grupo(i);
    }).join('');
  };
  const defsFundir = grupos.length
    ? `<filter id="${fundir}"><feMorphology operator="dilate" radius="9"/><feMorphology operator="erode" radius="9"/></filter>` : '';
  const regiao = (r) => {
    const c = porNumero[r.numero];
    if (!c) return '';
    const [x, y] = r.rotulo || centro(r.pontos);
    const forma = r.d ? `<path class="forma" d="${r.d}"/>` : `<polygon class="forma" points="${r.pontos}"/>`;
    return `<g class="regiao m${temMaciez(c) ? c.maciez : 0}${r.sobreposta ? ' sobreposta' : ''}" data-id="${c.id}" tabindex="0" role="button" aria-label="${r.numero}. ${esc(c.nome_br)}">
      ${forma}<text x="${x}" y="${y}">${r.numero}</text></g>`;
  };
  // Peças menores do país, por cima da região brasileira em que ficam. Os nomes vão para a
  // camada de cima; "data-membros" faz a peça apagar junto com a região na busca/filtros.
  const subdivisoes = () => {
    const lista = subdivisoesDoPais(d, estado.pais).map((s, i) => {
      const c = porNumero[s.dentro_de];
      if (!c) return '';
      // Rótulo curto (primeira palavra do nome). "rotulo": [x, y] ou [x, y, giro em graus] para peças estreitas.
      const [x, y, giro] = s.rotulo || [];
      const girar = giro ? ` transform="rotate(${giro} ${x} ${y})"` : '';
      if (s.rotulo) nomes.push(`<text class="nome-sub" data-membros="${c.id}" x="${x}" y="${y}"${girar}>${esc(s.nome.split(' ')[0])}</text>`);
      return `<g class="regiao subdivisao" data-sub="${i}" data-membros="${c.id}" tabindex="0" role="button"
        aria-label="${esc(s.nome)} (dentro de ${esc(c.nome_br)})"><path class="forma" d="${s.d}"/></g>`;
    }).join('');
    return lista ? `<g class="subdivisoes">${lista}</g>` : '';
  };
  // Sem maciez em nenhum corte (animal recém-cadastrado), a cor não quer dizer nada: a legenda não fala dela.
  const cor = d.cortes.some(temMaciez) ? ' · cor mais escura = mais macio' : '';
  const legenda = grupos.length || subdivisoesDoPais(d, estado.pais).length
    ? `<figcaption>Peças como são cortadas em: ${esc(nomePais(estado.pais))} · toque numa região${cor}</figcaption>`
    : `<figcaption>Toque numa região${cor}</figcaption>`;
  const abre = `<svg viewBox="${m.viewBox}" role="img" aria-label="Mapa de cortes: ${esc(d.nome)}">`;
  if (!m.contorno) {
    return `${abre}${defsFundir ? `<defs>${defsFundir}</defs>` : ''}${enfeites(m.atras)}${pecas(m.regioes)}${subdivisoes()}${enfeites(m.frente)}${camadaNomes()}</svg>${legenda}`;
  }
  const soltas = pecas(m.regioes.filter((r) => r.recortar === false));
  const internas = pecas(m.regioes.filter((r) => r.recortar !== false));
  return `${abre}
    <defs><clipPath id="${clip}"><path d="${m.contorno}"/></clipPath>${defsFundir}</defs>
    ${enfeites(m.atras)}${soltas}
    <path class="corpo" d="${m.contorno}"/>
    <g clip-path="url(#${clip})">${internas}${subdivisoes()}</g>
    <path class="contorno" d="${m.contorno}"/>
    ${enfeites(m.frente)}${camadaNomes()}
  </svg>${legenda}`;
}

/* ---------- Telas ---------- */

const ANIMAL_PADRAO = ANIMAIS[0].id;

// Abas no topo. Quem tem arquivo de dados vira link; quem não tem fica esmaecido, "em breve".
// Enquanto o arquivo carrega, a aba aparece esmaecida e sem etiqueta.
const situacao = {}; // id -> 'ok' | 'em-breve'

function abaHTML(a) {
  const atual = a.id === estado.animal;
  if (situacao[a.id] === 'ok' || atual) {
    return `<a class="aba" href="#/${a.id}" data-animal="${a.id}"${atual ? ' aria-current="page"' : ''}>${a.nome}</a>`;
  }
  const etiqueta = situacao[a.id] === 'em-breve' ? ' <small>em breve</small>' : '';
  return `<span class="aba indisponivel" aria-disabled="true">${a.nome}${etiqueta}</span>`;
}

function montarAbas() {
  el.abas.innerHTML = ANIMAIS.map(abaHTML).join('');
}

function verificarAnimais() {
  for (const a of ANIMAIS) {
    carregar(a.id)
      .then(() => { situacao[a.id] = 'ok'; })
      .catch(() => { situacao[a.id] = 'em-breve'; })
      .finally(montarAbas);
  }
}

function montarAnimal() {
  const d = estado.dados;
  estado.busca = '';
  el.busca.value = '';
  Object.values(estado.filtros).forEach((f) => f.clear());

  // Só oferece filtros que existem nos dados deste animal.
  const preparos = Object.keys(PREPAROS).filter((p) => d.cortes.some((c) => (c.preparos || []).includes(p)));
  const opcoes = {
    maciez: [1, 2, 3, 4, 5].map((n) => [n, String(n)]),
    gordura: Object.entries(GORDURAS),
    preparo: preparos.map((p) => [p, PREPAROS[p]]),
  };
  for (const [grupo, lista] of Object.entries(opcoes)) {
    el.filtros.querySelector(`[data-filtro="${grupo}"]`).innerHTML = lista
      .map(([v, rot]) => `<button type="button" data-valor="${v}" aria-pressed="false">${esc(rot)}</button>`).join('');
  }
  el.mapa.innerHTML = mapaHTML(d);
  renderAnimal();
}

function renderAnimal() {
  const res = resultados();
  const ids = new Set(res.map((r) => r.c.id));

  el.mapa.hidden = estado.vista !== 'mapa' || !!estado.busca || !estado.dados.mapa;
  el.mapa.querySelectorAll('[data-id]').forEach((g) => g.classList.toggle('apagado', !ids.has(g.dataset.id)));
  el.mapa.querySelectorAll('[data-membros]').forEach((g) =>
    g.classList.toggle('apagado', !g.dataset.membros.split(' ').some((id) => ids.has(id))));

  el.lista.className = estado.vista === 'grade' ? 'lista grade' : 'lista';
  el.lista.innerHTML = res.map((r) => itemHTML(r.c, r.termo)).join('');
  el.vazio.hidden = res.length > 0;
  el.contagem.textContent = `${res.length} de ${estado.dados.cortes.length} cortes`;

  document.querySelectorAll('[data-vista]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.vista === estado.vista));
  const n = Object.values(estado.filtros).reduce((s, f) => s + f.size, 0);
  el.filtrosAtivos.textContent = n ? `(${n})` : '';
}

// Painel de uma peça do país (grupo de regiões brasileiras).
function grupoHTML(g) {
  const porNumero = Object.fromEntries(estado.dados.cortes.map((c) => [c.numero_no_mapa, c]));
  const cortes = g.regioes.map((n) => porNumero[n]).filter(Boolean);
  return `
    <div class="ficha-topo">
      <h2>${esc(g.nome)}</h2>
      <button type="button" class="fechar" data-fechar aria-label="Fechar">✕</button>
    </div>
    <button type="button" class="destaque" data-gigante>
      <span class="rotulo">Peça assim — ${nomePais(estado.pais)}:</span>
      <span class="grande">${esc(g.nome)}</span>
      <span class="dica">toque para ampliar e mostrar ao açougueiro</span>
    </button>
    ${g.nota ? `<p class="sugestao">${esc(g.nota)}</p>` : ''}
    <h3>No Brasil isso corresponde a:</h3>
    <ul class="membros">${cortes.map((c) => `<li><button type="button" class="corte" data-abrir="${c.id}">
      <span class="num">${c.numero_no_mapa}</span>
      <span class="nomes"><strong>${esc(c.nome_br)}</strong><span class="local">${nomeLocal(c, estado.pais) ? esc(nomeLocal(c, estado.pais)) : naoPesquisado()}</span></span>
    </button></li>`).join('')}</ul>`;
}

// Painel de uma peça menor do país (subdivisão de uma região brasileira).
function subdivisaoHTML(s) {
  const c = estado.dados.cortes.find((x) => x.numero_no_mapa === s.dentro_de);
  return `
    <div class="ficha-topo">
      <h2>${esc(s.nome)}</h2>
      <button type="button" class="fechar" data-fechar aria-label="Fechar">✕</button>
    </div>
    <button type="button" class="destaque" data-gigante>
      <span class="rotulo">Peça assim — ${nomePais(estado.pais)}:</span>
      <span class="grande">${esc(s.nome)}</span>
      <span class="dica">toque para ampliar e mostrar ao açougueiro</span>
    </button>
    ${s.nota ? `<p class="sugestao">${esc(s.nota)}</p>` : ''}
    <h3>No Brasil, isso fica dentro de: ${esc(c?.nome_br || '—')}</h3>
    ${c ? `<ul class="membros"><li><button type="button" class="corte" data-abrir="${c.id}">
      <span class="num">${c.numero_no_mapa}</span>
      <span class="nomes"><strong>${esc(c.nome_br)}</strong><span class="local">${nomeLocal(c, estado.pais) ? esc(nomeLocal(c, estado.pais)) : naoPesquisado()}</span></span>
    </button></li></ul>` : ''}`;
}

function mostrarSubdivisao(i) {
  const s = subdivisoesDoPais(estado.dados, estado.pais)[i];
  if (!s) { history.replaceState(null, '', `#/${estado.animal}`); if (el.ficha.open) el.ficha.close(); return; }
  el.fichaConteudo.innerHTML = subdivisaoHTML(s);
  if (!el.ficha.open) el.ficha.showModal();
  el.ficha.scrollTop = 0;
}

function mostrarGrupo(i) {
  const g = gruposDoPais(estado.dados, estado.pais)[i];
  if (!g) { history.replaceState(null, '', `#/${estado.animal}`); if (el.ficha.open) el.ficha.close(); return; }
  el.fichaConteudo.innerHTML = grupoHTML(g);
  if (!el.ficha.open) el.ficha.showModal();
  el.ficha.scrollTop = 0;
}

function mostrarFicha(id) {
  if (id.startsWith('grupo-')) { mostrarGrupo(Number(id.slice(6))); return; }
  if (id.startsWith('sub-')) { mostrarSubdivisao(Number(id.slice(4))); return; }
  const c = estado.dados.cortes.find((x) => x.id === id);
  if (!c) return;
  el.fichaConteudo.innerHTML = fichaHTML(c);
  if (!el.ficha.open) el.ficha.showModal();
  el.ficha.scrollTop = 0;
}

/* ---------- Rotas: #/boi  e  #/boi/fraldinha ---------- */

// Sem animal no endereço (site recém-aberto, "#" ou "#/"): mostra o animal padrão (boi).
async function rota() {
  const [, pedido, corte] = location.hash.split('/');
  const animal = pedido || ANIMAL_PADRAO;
  if (estado.animal !== animal) {
    try {
      estado.dados = await carregar(animal);
    } catch {
      // Animal sem dados (ou endereço errado): volta para o padrão sem criar passo extra no "voltar".
      history.replaceState(null, '', `#/${ANIMAL_PADRAO}`);
      if (animal !== ANIMAL_PADRAO) rota();
      return;
    }
    estado.animal = animal;
    montarAnimal();
    montarAbas();
  }
  if (corte) {
    mostrarFicha(corte);
  } else {
    estado.navInterna = false;
    if (el.ficha.open) el.ficha.close();
  }
}

function abrirCorte(id) {
  estado.navInterna = true;
  location.hash = `#/${estado.animal}/${id}`;
}

/* ---------- Eventos ---------- */

el.pais.innerHTML = PAISES.map((p) => `<option value="${p.id}">${p.nome}</option>`).join('');
el.pais.value = estado.pais;
el.pais.addEventListener('change', () => {
  estado.pais = el.pais.value;
  salvarPais(estado.pais);
  if (estado.dados) el.mapa.innerHTML = mapaHTML(estado.dados);
  if (estado.dados) renderAnimal();
  const corte = location.hash.split('/')[2];
  // A peça de um país não existe nos outros: fecha o painel dela.
  if (el.ficha.open && corte) /^(grupo|sub)-/.test(corte) ? el.ficha.close() : mostrarFicha(corte);
});

// Tocar na aba do animal que já está aberto só volta ao topo (sem criar passo no "voltar").
el.abas.addEventListener('click', (e) => {
  const a = e.target.closest('[aria-current]');
  if (!a) return;
  e.preventDefault();
  if (el.ficha.open) el.ficha.close();
  window.scrollTo({ top: 0, behavior: 'smooth' });
});

el.busca.addEventListener('input', () => { estado.busca = el.busca.value; renderAnimal(); });
el.busca.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter') return;
  el.busca.blur();
  const res = resultados();
  if (res.length === 1) abrirCorte(res[0].c.id);
});

document.querySelector('.alternar').addEventListener('click', (e) => {
  const b = e.target.closest('[data-vista]');
  if (b) { estado.vista = b.dataset.vista; renderAnimal(); }
});

el.filtros.addEventListener('click', (e) => {
  const b = e.target.closest('[data-valor]');
  if (!b) return;
  const grupo = b.parentElement.dataset.filtro;
  const v = grupo === 'maciez' ? Number(b.dataset.valor) : b.dataset.valor;
  const f = estado.filtros[grupo];
  f.has(v) ? f.delete(v) : f.add(v);
  b.setAttribute('aria-pressed', f.has(v));
  renderAnimal();
});

el.limpar.addEventListener('click', () => {
  Object.values(estado.filtros).forEach((f) => f.clear());
  el.filtros.querySelectorAll('[data-valor]').forEach((b) => b.setAttribute('aria-pressed', 'false'));
  renderAnimal();
});

const aoTocarCorte = (e) => {
  const alvo = e.target.closest('[data-id], [data-grupo], [data-sub]');
  if (!alvo) return;
  abrirCorte(alvo.dataset.id || (alvo.dataset.sub ? `sub-${alvo.dataset.sub}` : `grupo-${alvo.dataset.grupo}`));
};
el.lista.addEventListener('click', aoTocarCorte);
el.mapa.addEventListener('click', aoTocarCorte);
el.mapa.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); aoTocarCorte(e); } });

el.ficha.addEventListener('click', (e) => {
  if (e.target === el.ficha || e.target.closest('[data-fechar]')) el.ficha.close();
  const g = e.target.closest('[data-gigante]');
  if (g) g.classList.toggle('gigante');
  const a = e.target.closest('[data-abrir]');
  if (a) abrirCorte(a.dataset.abrir);
});

// Ao fechar a ficha (X, fundo, Esc), tira o corte da URL.
el.ficha.addEventListener('close', () => {
  if (!location.hash.split('/')[2]) return;
  if (estado.navInterna) {
    history.back();
  } else {
    history.replaceState(null, '', `#/${estado.animal}`);
  }
});

window.addEventListener('hashchange', rota);

montarAbas();
rota();
verificarAnimais();

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
