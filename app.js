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
  { id: 'brasil', nome: 'Brasil', sigla: 'BR', em: 'no' },
  { id: 'eua', nome: 'EUA', sigla: 'EUA', em: 'nos' },
  { id: 'espanha', nome: 'Espanha', sigla: 'ES', em: 'na' },
  { id: 'mexico', nome: 'México', sigla: 'MX', em: 'no' },
  { id: 'argentina', nome: 'Argentina', sigla: 'AR', em: 'na' },
  { id: 'uruguai', nome: 'Uruguai', sigla: 'UY', em: 'no' },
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
// (nem asterisco de aproximado), mesmo que o JSON diga equivalencia "aproximado" — o nome já diz tudo.
const NAO_PESQUISADO = 'ainda não pesquisado';
const naoPesquisado = () => `<span class="sem-corte">${NAO_PESQUISADO}</span>`;
// Inclui "Sem corte próprio" e "Sem item próprio" (EUA): também é ausência de corte, não uma aproximação.
const ehSemEquivalente = (nome) => /^sem (equivalente|corte próprio|item próprio)/i.test(nome || '');
const temMaciez = (c) => Number.isInteger(c.maciez) && c.maciez >= 1 && c.maciez <= 5;
const nomeGordura = (c) => GORDURAS[c.gordura] || c.gordura;

const $ = (s) => document.querySelector(s);
const el = {
  pais: $('#pais'), abas: $('#abas'),
  animal: $('#animal'), busca: $('#busca'), contagem: $('#contagem'),
  filtros: $('#filtros'), filtrosAtivos: $('#filtros-ativos'), limpar: $('#limpar'),
  mapa: $('#mapa'), lista: $('#lista'), vazio: $('#vazio'),
  conteudo: $('.conteudo'), tituloLista: $('#titulo-lista'), rodapeLista: $('#rodape-lista'),
  cursiva: $('#cursiva'), siglas: $('#siglas'),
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
const prepPais = (id) => (PAISES.find((p) => p.id === id) || {}).em || 'em'; // no Uruguai, na Espanha, nos EUA

function nomeLocal(c, pais) {
  if (pais === 'brasil') return c.nome_br;
  if (pais === 'eua') return c.nome_us;
  return c.nomes_es?.[pais]?.nome;
}

const ehAproximado = (c, pais) => c.nomes_es?.[pais]?.equivalencia === 'aproximado' && !ehSemEquivalente(nomeLocal(c, pais));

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

// Barra de blocos: "cheios" pintados de um total (maciez em 5, gordura em 3).
function blocos(cheios, total, descricao) {
  let s = '';
  for (let i = 1; i <= total; i++) s += `<span${i <= cheios ? ' class="cheio"' : ''}></span>`;
  return `<div class="blocos" role="img" aria-label="${esc(descricao)}">${s}</div>`;
}

// Nome principal = texto até o primeiro " (" ou ". "; o resto é complemento, em letra pequena fora do laranja.
// "Clod heart / shoulder center (IMPS 114E). A raquete…" -> ["Clod heart / shoulder center", "(IMPS 114E). A raquete…"]
function dividirNome(nome) {
  const m = /\s\(|\.\s/.exec(nome || '');
  if (!m) return [nome, ''];
  const resto = nome.slice(m.index).trim();
  return [nome.slice(0, m.index), resto.startsWith('.') ? resto.slice(1).trim() : resto];
}
const complemento = (resto, classe = 'complemento') => (resto ? `<span class="${classe}">${esc(resto)}</span>` : '');

const RODAPE_APROXIMADO = '* nome aproximado: não há equivalente exato nas fontes oficiais.';
const doisDigitos = (n) => String(n).padStart(2, '0');

// Nome do corte no país: etiqueta laranja (asterisco = aproximado) ou tracejada, se não existe corte lá.
function etiquetaLocal(c, pais) {
  const nome = nomeLocal(c, pais);
  if (!nome) return naoPesquisado();
  const [principal, resto] = dividirNome(nome);
  const caixa = ehSemEquivalente(nome)
    ? `<span class="sem-corte">${esc(principal)}</span>`
    : `<span class="marca etiqueta${principal.length > 34 ? ' longa' : ''}">${esc(principal)}${ehAproximado(c, pais) ? '*' : ''}</span>`;
  return caixa + complemento(resto);
}

// Uma linha de corte: número, nome brasileiro e, à direita, o nome no país escolhido.
// No Brasil os dois seriam iguais: em vez da etiqueta, aparecem os apelidos embaixo do nome.
function linhaCorte(c, atributo, extra = '') {
  const brasil = estado.pais === 'brasil';
  const sub = brasil && c.apelidos_br?.length ? `<span class="sub">${esc(c.apelidos_br.join(', '))}</span>` : '';
  return `<li><button type="button" class="corte" ${atributo}="${c.id}">
    <span class="quem"><span class="num">${doisDigitos(c.numero_no_mapa)}</span>
    <span class="nomes"><strong>${esc(c.nome_br)}</strong>${sub}${extra}</span></span>
    ${brasil ? '' : `<span class="local">${etiquetaLocal(c, estado.pais)}</span>`}
  </button></li>`;
}

function itemHTML(c, termo) {
  const achado = termo && termo.texto !== c.nome_br
    ? `<span class="achado">achado como “${esc(termo.texto)}” · ${nomePais(termo.pais)}</span>` : '';
  return linhaCorte(c, 'data-id', achado);
}

// Linha da tabela "A mesma peça no mundo". Com observação, a linha abre ao toque.
function linhaPais(c, p) {
  const atual = p.id === estado.pais;
  const nome = nomeLocal(c, p.id);
  let nota = '';
  if (p.id === 'brasil') {
    if (c.apelidos_br?.length) nota = `Também: ${c.apelidos_br.join(', ')}`;
  } else if (!atual) { // a nota do país escolhido já está na caixa "Atenção"
    nota = c.nomes_es?.[p.id]?.nota || '';
  }
  let valor = naoPesquisado();
  let resto = '';
  if (nome) {
    const [principal, r] = dividirNome(nome);
    resto = r;
    valor = ehSemEquivalente(nome)
      ? `<span class="sem-corte">${esc(principal)}</span>`
      : `<span class="pais-valor${principal.length > 26 ? ' longo' : ''}">${esc(principal)}${ehAproximado(c, p.id) ? '*' : ''}</span>`;
  }
  const cab = `<span class="pais-nome">${p.nome}</span>${valor}`;
  const classe = `pais-linha${atual ? ' atual' : ''}`;
  // O complemento fica embaixo da linha, fora da faixa laranja do país escolhido.
  const extra = complemento(resto, 'complemento pais-resto');
  return nota
    ? `<details class="${classe}"><summary class="pais-cab">${cab}</summary>${extra}<p class="nota">${esc(nota)}</p></details>`
    : `<div class="${classe}"><div class="pais-cab">${cab}</div>${extra}</div>`;
}

const fichaTopo = (rotulo) => `
    <div class="ficha-topo">
      <span class="rotulo">${esc(rotulo)}</span>
      <button type="button" class="fechar" data-fechar aria-label="Fechar"><svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M2 2L16 16M16 2L2 16"/></svg></button>
    </div>`;

// O título da caixa já diz "Atenção": a nota que começa com essa palavra não a repete na tela
// (e o que sobra ganha maiúscula: "no manual…" vira "No manual…"). Os dados não mudam.
function semPrefixo(texto) {
  const resto = texto.replace(/^atenção( ao nome)?:\s*/i, '');
  return resto === texto ? texto : resto.charAt(0).toUpperCase() + resto.slice(1);
}
const caixaAviso = (titulo, texto) => (texto
  ? `<section class="aviso" role="note"><div class="aviso-titulo">${titulo}</div><p>${esc(semPrefixo(texto))}</p></section>` : '');

// Tamanho da letra na ficha: depende da maior palavra (não pode quebrar) e do comprimento total.
const maiorPalavra = (t) => Math.max(4, ...t.split(/[\s/]+/).map((x) => x.length));

// Faixa laranja com o nome no país (toque amplia, para mostrar ao açougueiro).
function faixaHTML(nome, aproximado) {
  const [principal, resto] = dividirNome(nome || NAO_PESQUISADO);
  const t = principal.length;
  const teto = t <= 10 ? 64 : t <= 18 ? 46 : t <= 32 ? 34 : t <= 60 ? 26 : 20;
  return `<div class="peca ${t <= 5 ? 'curta' : 'longa'}">
      <span class="rotulo">${prepPais(estado.pais)} ${nomePais(estado.pais)}</span>
      <button type="button" class="destaque${aproximado ? ' com-selo' : ''}" data-gigante style="--n:${maiorPalavra(principal)};--teto:${teto}px">
        <span class="grande">${esc(principal)}</span>
        <span class="dica">toque para ampliar e mostrar ao açougueiro</span>
      </button>
      ${aproximado ? '<span class="selo">Aproximado</span>' : ''}
      ${complemento(resto)}
    </div>`;
}

// Título da ficha: nome brasileiro e, em cursiva por cima, o nome em inglês (até o primeiro parêntese).
function tituloHTML(c) {
  const us = c.nome_us || '';
  let ingles = ehSemEquivalente(us) ? '' : us.split('(')[0].trim();
  const codigo = us.match(/(USDA|IMPS) \d+[A-Z]?((, |–)\d+[A-Z]?)*/)?.[0];
  // Nome em inglês longo: a cursiva leva só o começo. Primeiro corta no " / " ou " — ".
  // Com código IMPS/USDA, se ainda passar de 14 caracteres, ficam só as duas primeiras palavras e
  // o resto vai em letra pequena cinza na linha do código, à direita.
  // Sem código, nada fica solto: a cursiva leva o nome inteiro até o " / " (a alternativa já aparece
  // na linha dos EUA, em "A mesma peça no mundo").
  let resto = '';
  if (ingles.length > 14) {
    const corte = /\s[/—]\s/.exec(ingles);
    if (corte) { resto = ingles.slice(corte.index + 1).trim(); ingles = ingles.slice(0, corte.index).trim(); }
    const palavras = ingles.split(/\s+/);
    if (codigo && ingles.length > 14 && palavras.length > 2) {
      resto = [palavras.slice(2).join(' '), resto].filter(Boolean).join(' ');
      ingles = palavras.slice(0, 2).join(' ').replace(/[,;:]$/, '');
    }
    if (!codigo) resto = '';
  }
  const corpo = ingles.length <= 12 ? 46 : 40;
  const pe = codigo || resto
    ? `<div class="titulo-pe">${codigo ? `<span class="rotulo codigo">${esc(codigo)}</span>` : '<span></span>'}${complemento(resto)}</div>` : '';
  return `<div class="titulo" style="--n:${maiorPalavra(c.nome_br)};--c:${corpo}px">
      <h2>${esc(c.nome_br)}</h2>
      ${ingles ? `<span class="cursiva" lang="en">${esc(ingles)}</span>` : ''}
      ${pe}
    </div>`;
}

// Cursiva da ficha: sempre por cima do título, presa ao fim da última linha.
// - O desenho da cursiva entra cerca de 33% da própria altura na última linha.
// - Começa na metade direita da última letra e segue para fora: cobre no máximo 1,5 letra
//   (1 letra em títulos de até 5 letras).
// - Nenhuma letra do título fica mais de 35% coberta: se ficar, a sobreposição diminui só naquele caso.
// - Tamanho de 44px ou mais quando cabe com 16px de margem à direita; se não couber, diminui até 36px.
// As contas usam o desenho real das letras (medido no canvas), já com a inclinação de −8°.
const CURSIVA_MIN = 36;
const CURSIVA_INVADE = 0.33;
const CURSIVA_LETRAS = 0.5;
const COBERTURA_MAX = 0.35;
const CURSIVA_BOA = 44;
function ajustarCursiva() {
  const bloco = el.fichaConteudo.querySelector('.titulo');
  const cursiva = bloco?.querySelector('.cursiva');
  if (!cursiva) return;
  const h2 = bloco.querySelector('h2');
  cursiva.style.cssText = '';
  h2.style.marginBottom = '';
  const ctx = regua;

  // Letras do título: caixa só da parte desenhada (da linha de base até a altura das maiúsculas).
  const eh2 = getComputedStyle(h2);
  ctx.font = `${eh2.fontWeight} ${eh2.fontSize} Archivo`;
  const mH = ctx.measureText('H');
  const baseNaCaixa = mH.fontBoundingBoxAscent;
  const altCaixa = mH.actualBoundingBoxAscent;
  const texto = h2.firstChild;
  const faixa = document.createRange();
  const letras = [];
  for (let i = 0; i < texto.length; i++) {
    if (!texto.data[i].trim()) continue;
    faixa.setStart(texto, i); faixa.setEnd(texto, i + 1);
    const r = faixa.getBoundingClientRect();
    letras.push({ esq: r.left, dir: r.right, base: r.top + baseNaCaixa, topo: r.top + baseNaCaixa - altCaixa, linha: r.top });
  }
  const linhaUltima = Math.max(...letras.map((r) => r.linha));
  const ultima = letras.filter((r) => Math.abs(r.linha - linhaUltima) < 4);
  const fimLinha = Math.max(...ultima.map((r) => r.dir));
  const letra = (fimLinha - Math.min(...ultima.map((r) => r.esq))) / ultima.length;
  const base = Math.max(...ultima.map((r) => r.base));

  const area = el.fichaConteudo.getBoundingClientRect();
  const estilo = getComputedStyle(el.fichaConteudo);
  const limiteDireito = Math.min(area.right - Math.max(16, parseFloat(estilo.paddingRight)), window.innerWidth - 16);
  const limiteEsquerdo = area.left + parseFloat(estilo.paddingLeft);
  const caixaBloco = bloco.getBoundingClientRect();
  const nome = cursiva.textContent;
  const seno = Math.sin((-8 * Math.PI) / 180), cosseno = Math.cos((-8 * Math.PI) / 180);

  // Desenho da cursiva (retângulo inclinado) com a caixa no ponto (0, 0).
  const desenho = (corpo) => {
    ctx.font = `${corpo}px "Mr Dafoe"`;
    const m = ctx.measureText(nome);
    const largura = m.width, alt = corpo; // line-height: 1
    const linhaBase = (alt - (m.fontBoundingBoxAscent + m.fontBoundingBoxDescent)) / 2 + m.fontBoundingBoxAscent;
    const cx = largura / 2, cy = alt / 2;
    const gira = ([x, y]) => [cx + (x - cx) * cosseno - (y - cy) * seno, cy + (x - cx) * seno + (y - cy) * cosseno];
    const e = -m.actualBoundingBoxLeft, d = m.actualBoundingBoxRight;
    const t = linhaBase - m.actualBoundingBoxAscent, b = linhaBase + m.actualBoundingBoxDescent;
    const cantos = [[e, t], [d, t], [d, b], [e, b]].map(gira); // sup. esq., sup. dir., inf. dir., inf. esq.
    return { cantos, altura: b - t };
  };
  const dentro = (p, x, y) => {
    let sinal = 0;
    for (let i = 0; i < 4; i++) {
      const [ax, ay] = p[i], [bx, by] = p[(i + 1) % 4];
      const v = Math.sign((bx - ax) * (y - ay) - (by - ay) * (x - ax));
      if (v && sinal && v !== sinal) return false;
      if (v) sinal = v;
    }
    return true;
  };
  const maxLetras = (h2.textContent.match(/\p{L}/gu) || []).length <= 5 ? 1 : 1.5;
  // Zona que pode ser coberta: as últimas 1,5 letras (ou 1) da última linha. Fora dela, nada.
  const inicioZona = fimLinha - maxLetras * letra - 1;
  // Fração mais coberta de uma letra (amostragem 10 × 10): dentro da zona e fora dela.
  const cobertura = (p) => {
    let pior = 0, fora = 0, tocadas = 0;
    for (const r of letras) {
      let n = 0;
      for (let a = 0; a < 10; a++) for (let c = 0; c < 10; c++)
        if (dentro(p, r.esq + ((a + 0.5) / 10) * (r.dir - r.esq), r.topo + ((c + 0.5) / 10) * (r.base - r.topo))) n++;
      const f = n / 100;
      pior = Math.max(pior, f);
      if (f > 0.02) tocadas++;
      const naZona = Math.abs(r.linha - linhaUltima) < 4 && (r.esq + r.dir) / 2 >= inicioZona;
      if (!naZona) fora = Math.max(fora, f);
    }
    return { pior, fora, tocadas, ruim: pior > COBERTURA_MAX || fora > 0.02 };
  };
  // Calcula a posição para um tamanho, quantas letras cobrir e quanto subir.
  const posicao = (corpo, cobre, invade) => {
    const { cantos, altura } = desenho(corpo);
    const minX = Math.min(...cantos.map((q) => q[0])), maxX = Math.max(...cantos.map((q) => q[0]));
    let x = fimLinha - cobre * letra - minX;
    const passa = x + maxX - limiteDireito;
    if (passa > 0) x -= passa;
    x = Math.max(x, limiteEsquerdo - minX);
    const y = base - invade * altura - cantos[0][1];
    const p = cantos.map(([a, b]) => [a + x, b + y]);
    return { corpo, x, y, p, passa, cobre: (fimLinha - Math.min(...p.map((q) => q[0]))) / letra };
  };

  // 1. Tamanho: o maior (de --c, nunca abaixo de 44px se couber) que cabe sem cobrir letras demais.
  const folga = (maxLetras - CURSIVA_LETRAS) * letra;
  let corpo = Math.max(parseFloat(bloco.style.getPropertyValue('--c')) || 46, CURSIVA_BOA);
  while (corpo > CURSIVA_MIN && posicao(corpo, CURSIVA_LETRAS, CURSIVA_INVADE).passa > folga) corpo -= 2;
  corpo = Math.max(corpo, CURSIVA_MIN);
  // 2. Legibilidade: enquanto alguma letra ficar mais de 35% coberta, ou a cursiva tocar letras fora da zona
  //    (quando falta espaço à direita e ela precisa recuar), diminui a subida e depois o avanço: ela desce.
  let cobre = CURSIVA_LETRAS, invade = CURSIVA_INVADE;
  let pos = posicao(corpo, cobre, invade);
  for (let passo = 0; passo < 80 && cobertura(pos.p).ruim; passo++) {
    if (invade > 0.15) invade -= 0.04;
    else if (cobre > 0) cobre -= 0.25;
    else invade -= 0.05;
    pos = posicao(corpo, cobre, invade);
  }
  cursiva.style.fontSize = `${corpo}px`;
  cursiva.style.left = `${pos.x - caixaBloco.left}px`;
  cursiva.style.top = `${pos.y - caixaBloco.top}px`;
  Object.assign(cursiva.dataset, {
    invade: invade.toFixed(2), cobre: pos.cobre.toFixed(2), cobertura: cobertura(pos.p).pior.toFixed(2),
    fora: cobertura(pos.p).fora.toFixed(2), tocadas: cobertura(pos.p).tocadas, maxletras: maxLetras,
    direita: Math.max(...pos.p.map((q) => q[0])).toFixed(1), limite: limiteDireito.toFixed(1),
  });
  // Reserva o espaço que o desenho ocupa abaixo do título.
  const sobra = Math.max(...pos.p.map((q) => q[1])) - h2.getBoundingClientRect().bottom;
  if (sobra > 0) h2.style.marginBottom = `${sobra + 8}px`;
}

const NIVEL_GORDURA = { baixa: 1, media: 2, alta: 3 };

// Desenho do corte (campo opcional "desenho" no JSON). Em <img> para os ids internos dos SVGs não colidirem.
const desenhoHTML = (c) => (c.desenho
  ? `<img class="desenho" src="${esc(c.desenho)}" alt="${esc(`Desenho do corte ${c.nome_br}`)}">` : '');

function fichaHTML(c) {
  const p = estado.pais;
  return `${fichaTopo(`Ficha ${doisDigitos(c.numero_no_mapa)} · ${estado.dados.nome}`)}
    ${tituloHTML(c)}
    ${faixaHTML(nomeLocal(c, p), ehAproximado(c, p))}
    ${desenhoHTML(c)}
    ${caixaAviso('Atenção', c.nomes_es?.[p]?.nota)}
    ${caixaAviso('Atenção ao nome', c.aviso_br)}
    <div class="atributos">
      <div><h3>Maciez</h3>${temMaciez(c)
        ? `${blocos(c.maciez, 5, `maciez ${c.maciez} de 5`)}<div class="bloco-valor">${c.maciez} de 5</div>` : semDados()}</div>
      <div><h3>Gordura</h3>${c.gordura
        ? `${blocos(NIVEL_GORDURA[c.gordura] || 0, 3, `gordura ${nomeGordura(c)}`)}<div class="bloco-valor">${esc(nomeGordura(c))}</div>` : semDados()}</div>
    </div>
    <div class="preparo"><h3>Preparo</h3>
    ${c.preparos?.length
      ? `<ul class="tags">${c.preparos.map((x) => `<li class="marca">${PREPAROS[x] || esc(x)}</li>`).join('')}</ul>`
      : `<p>${semDados()}</p>`}</div>
    <div class="sugestao"><h3>Sugestão</h3>
    <p>${c.sugestao ? esc(c.sugestao) : semDados()}</p></div>
    <section class="mundo"><h2>A mesma peça no <span class="marca">mundo</span></h2>
      <div class="linhas">${PAISES.map((pp) => linhaPais(c, pp)).join('')}</div>
      ${PAISES.some((pp) => ehAproximado(c, pp.id)) ? `<p class="rodape">${RODAPE_APROXIMADO}</p>` : ''}
    </section>`;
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

// Largura de um texto na letra do mapa, para a caixinha de tinta ficar do tamanho do nome.
const regua = document.createElement('canvas').getContext('2d');
function larguraTexto(t, corpo) {
  regua.font = `900 ${corpo}px Archivo, Arial, sans-serif`;
  return regua.measureText(t).width;
}

// Lado do quadradinho dos números: até 54, ou menos se dois vizinhos se encostariam.
function ladoNumeros(regioes) {
  const pts = regioes.map((r) => r.rotulo || centro(r.pontos));
  let lado = 54;
  pts.forEach((a, i) => pts.slice(i + 1).forEach((b) => {
    lado = Math.min(lado, Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])) - 3);
  }));
  return Math.max(lado, 36);
}

const seTocam = (a, b) => Math.abs(a.x - b.x) * 2 < a.l + b.l && Math.abs(a.y - b.y) * 2 < a.a + b.a;

// Caixas (centro e tamanho) que envolvem os desenhos, medidas pelo próprio navegador num SVG provisório.
function caixasDe(desenhos) {
  if (!desenhos.length) return [];
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.style.cssText = 'position:absolute;width:0;height:0;visibility:hidden';
  svg.innerHTML = desenhos.map((d) => `<path d="${d}"/>`).join('');
  document.body.append(svg);
  const caixas = [...svg.children].map((p) => p.getBBox())
    .map((b) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2, l: b.width, a: b.height }));
  svg.remove();
  return caixas;
}

// Número que ficaria embaixo de uma subdivisão: procura o lugar livre mais perto, dentro da própria região.
// Se não houver, tenta um quadradinho menor. Sem lugar nenhum (subdivisões cobrem a região toda): null, sem número.
function desviarNumero(caixa, d, obstaculos) {
  if (!d || !obstaculos.some((o) => seTocam(caixa, o))) return caixa;
  const forma = new Path2D(d);
  const dentro = (c) => [[0, 0], [-1, -1], [1, -1], [-1, 1], [1, 1]]
    .every(([i, j]) => regua.isPointInPath(forma, c.x + (i * c.l) / 2, c.y + (j * c.a) / 2));
  for (const escala of [1, 0.8, 0.62]) {
    let melhor = null;
    for (let dx = -200; dx <= 200; dx += 5) {
      for (let dy = -200; dy <= 200; dy += 5) {
        const c = { x: caixa.x + dx, y: caixa.y + dy, l: caixa.l * escala, a: caixa.a * escala, longe: Math.hypot(dx, dy) };
        if ((!melhor || c.longe < melhor.longe) && dentro(c) && !obstaculos.some((o) => seTocam(c, o))) melhor = c;
      }
    }
    if (melhor) return melhor;
  }
  return null;
}

const numeroHTML = ({ n, chave, x, y, l }) => `<g class="etiqueta-mapa" data-rotulo="${chave}" data-membros="${chave}">
  <rect x="${x - l / 2}" y="${y - l / 2}" width="${l}" height="${l}"/>
  <text x="${x}" y="${y + l * 0.235}" font-size="${Math.round(l * 0.66)}">${n}</text></g>`;

// Nome de um grupo: caixinha de tinta que não sai do desenho e se afasta dos números e de outros nomes.
function nomeGrupoHTML(g, viewBox, ocupados) {
  const [vx, vy, vl, va] = viewBox.split(/\s+/).map(Number);
  const partes = g.nome.split(/ (?=[/(])/); // quebra antes de " /" e " ("
  // Letra de 28 no desenho, ou maior se a tela for estreita: nunca menos de 11px na tela.
  const corpo = Math.max(28, Math.ceil((11 * vl) / larguraMapa()));
  const altura = Math.round(corpo * 1.15);
  const l = Math.max(...partes.map((t) => larguraTexto(t, corpo))) + 16;
  const a = partes.length * altura + 6;
  const folga = 3; // a caixa nunca encosta na borda do painel
  const limitar = (v, ini, tam, lado) => Math.min(Math.max(v, ini + lado / 2 + folga), ini + tam - lado / 2 - folga);
  const em = (dx, dy) => ({ x: limitar(g.x + dx, vx, vl, l), y: limitar(g.y + dy, vy, va, a), l, a });
  let caixa = em(0, 0);
  busca: for (let raio = 0; raio <= 90; raio += 6) {
    for (const [i, j] of [[0, 1], [0, -1], [-1, 0], [1, 0], [-1, 1], [1, 1], [-1, -1], [1, -1]]) {
      const c = em(i * raio, j * raio);
      if (!ocupados.some((o) => seTocam(c, o))) { caixa = c; break busca; }
    }
  }
  ocupados.push(caixa);
  const { x, y } = caixa;
  return `<g class="etiqueta-mapa" data-rotulo="${g.chave}" data-membros="${g.membros}">
    <rect x="${x - l / 2}" y="${y - a / 2}" width="${l}" height="${a}"/>
    <text font-size="${corpo}">${partes
    .map((t, i) => `<tspan x="${x}" y="${y - a / 2 + 3 + altura * (i + 0.8)}">${esc(t)}</tspan>`).join('')}</text></g>`;
}

// Largura em que o desenho do mapa aparece na tela (o painel tem 12px de margem e 1px de borda de cada lado).
// Com o mapa escondido (Grade, busca), usa a largura da área de conteúdo.
function larguraMapa() {
  const w = el.mapa.getBoundingClientRect().width || el.conteudo.getBoundingClientRect().width || 360;
  return Math.max(w - 26, 100);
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
    const formas = (classe) => membros.map((r) => (r.d ? `<path class="${classe}" d="${r.d}"/>` : `<polygon class="${classe}" points="${r.pontos}"/>`)).join('');
    nomesGrupos.push({ nome: g.nome, x, y, chave: `grupo-${i}`, membros: ids });
    return `<g class="regiao grupo m${maciez}" data-chave="grupo-${i}" data-grupo="${i}" data-membros="${ids}" tabindex="0" role="button"
      aria-label="${esc(g.nome)}: ${esc(cortes.map((c) => c.nome_br).join(', '))}">
      ${formas('borda')}<g filter="url(#${fundir})">${formas('forma')}</g></g>`;
  };
  // Os nomes dos grupos ficam numa camada por cima de tudo (regiões sobrepostas não os escondem).
  // Os números também têm camada própria, acima das regiões e abaixo das subdivisões.
  const nomesGrupos = [];
  const nomesSubs = [];
  const numeros = [];
  const lado = ladoNumeros(m.regioes);
  const subs = subdivisoesDoPais(d, estado.pais);
  const caixasSubs = caixasDe(subs.map((s) => s.d)).map((c, i) => ({ ...c, dentro: subs[i].dentro_de }));
  const camadaNumeros = () => `<g class="numeros">${numeros.map(numeroHTML).join('')}</g>`;
  const camadaNomes = () => {
    const ocupados = [...numeros, ...caixasSubs];
    return `<g class="nomes-grupos">${nomesGrupos.map((g) => nomeGrupoHTML(g, m.viewBox, ocupados)).join('')}${nomesSubs.join('')}</g>`;
  };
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
    const obstaculos = caixasSubs.filter((s) => s.dentro === r.numero);
    if (obstaculos.length) {
      m.regioes.filter((o) => o !== r && grupoDe[o.numero] === undefined)
        .forEach((o) => { const [ox, oy] = o.rotulo || centro(o.pontos); obstaculos.push({ x: ox, y: oy, l: lado, a: lado }); });
    }
    const lugar = desviarNumero({ x, y, l: lado, a: lado }, r.d, obstaculos);
    if (lugar) numeros.push({ n: r.numero, chave: c.id, ...lugar });
    return `<g class="regiao m${temMaciez(c) ? c.maciez : 0}${r.sobreposta ? ' sobreposta' : ''}" data-chave="${c.id}" data-id="${c.id}" tabindex="0" role="button" aria-label="${r.numero}. ${esc(c.nome_br)}">
      ${forma}</g>`;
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
      if (s.rotulo) nomesSubs.push(`<g class="etiqueta-mapa solta" data-rotulo="sub-${i}" data-membros="${c.id}"><g${girar}><text x="${x}" y="${y + 6}" font-size="18">${esc(s.nome.split(' ')[0])}</text></g></g>`);
      return `<g class="regiao subdivisao" data-chave="sub-${i}" data-sub="${i}" data-membros="${c.id}" tabindex="0" role="button"
        aria-label="${esc(s.nome)} (dentro de ${esc(c.nome_br)})"><path class="forma" d="${s.d}"/></g>`;
    }).join('');
    return lista ? `<g class="subdivisoes">${lista}</g>` : '';
  };
  // Sem maciez em nenhum corte (animal recém-cadastrado), a cor não quer dizer nada: a legenda não fala dela.
  const temCor = d.cortes.some(temMaciez);
  const cor = temCor ? ' · laranja mais forte = mais macio' : '';
  const topo = `<div class="mapa-topo"><span class="rotulo">${esc(d.nome)}</span>${temCor ? '<span class="rotulo">Cor = maciez</span>' : ''}</div>`;
  const escala = temCor ? `<div class="legenda" aria-hidden="true">${[1, 2, 3, 4, 5].map((n) => `<span class="m${n}">${n}</span>`).join('')}</div>
    <div class="legenda-pontas" aria-hidden="true"><span class="rotulo">Mais firme</span><span class="rotulo">Mais macio</span></div>` : '';
  const legenda = escala + (grupos.length || subdivisoesDoPais(d, estado.pais).length
    ? `<figcaption>Peças como são cortadas em: ${esc(nomePais(estado.pais))} · toque numa região${cor}</figcaption>`
    : `<figcaption>Toque numa região${cor}</figcaption>`);
  const abre = `${topo}<svg viewBox="${m.viewBox}" role="img" aria-label="Mapa de cortes: ${esc(d.nome)}">`;
  if (!m.contorno) {
    return `${abre}${defsFundir ? `<defs>${defsFundir}</defs>` : ''}<g class="atras">${enfeites(m.atras)}</g>${pecas(m.regioes)}${camadaNumeros()}${subdivisoes()}${enfeites(m.frente)}${camadaNomes()}</svg>${legenda}`;
  }
  const soltas = pecas(m.regioes.filter((r) => r.recortar === false));
  const internas = pecas(m.regioes.filter((r) => r.recortar !== false));
  return `${abre}
    <defs><clipPath id="${clip}"><path d="${m.contorno}"/></clipPath>${defsFundir}</defs>
    <g class="atras">${enfeites(m.atras)}</g>${soltas}
    <path class="corpo" d="${m.contorno}"/>
    <g clip-path="url(#${clip})">${internas}${camadaNumeros()}${subdivisoes()}</g>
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
  el.cursiva.textContent = d.nome;
  el.cursiva.style.setProperty('--n', d.nome.length);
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
  el.conteudo.classList.toggle('com-mapa', !el.mapa.hidden);
  el.tituloLista.innerHTML = `Como se pede ${prepPais(estado.pais)} <span class="marca">${nomePais(estado.pais)}</span>`;
  el.rodapeLista.hidden = !res.some((r) => ehAproximado(r.c, estado.pais));
  const total = estado.dados.cortes.length;
  el.contagem.textContent = res.length === total ? `${total} cortes` : `${res.length} de ${total} cortes`;

  document.querySelectorAll('[data-vista]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.vista === estado.vista));
  const n = Object.values(estado.filtros).reduce((s, f) => s + f.size, 0);
  el.filtrosAtivos.textContent = n ? `(${n})` : '';
}

// Painel de uma peça do país (grupo de regiões brasileiras).
function grupoHTML(g) {
  const porNumero = Object.fromEntries(estado.dados.cortes.map((c) => [c.numero_no_mapa, c]));
  return pecaHTML(g, 'No Brasil isso corresponde a:', g.regioes.map((n) => porNumero[n]).filter(Boolean));
}

// Painel de uma peça menor do país (subdivisão de uma região brasileira).
function subdivisaoHTML(s) {
  const c = estado.dados.cortes.find((x) => x.numero_no_mapa === s.dentro_de);
  return pecaHTML(s, `No Brasil, isso fica dentro de: ${c?.nome_br || '—'}`, c ? [c] : []);
}

function pecaHTML(peca, titulo, cortes) {
  return `${fichaTopo(`Peça · ${estado.dados.nome}`)}
    ${faixaHTML(peca.nome, false)}
    ${caixaAviso('Atenção', peca.nota)}
    <section class="correspondencia"><h2>${esc(titulo)}</h2>
      ${cortes.length ? `<ul class="membros">${cortes.map((c) => linhaCorte(c, 'data-abrir')).join('')}</ul>` : ''}
      ${cortes.some((c) => ehAproximado(c, estado.pais)) ? `<p class="rodape">${RODAPE_APROXIMADO}</p>` : ''}
    </section>`;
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
  ajustarCursiva();
  document.fonts?.load('46px "Mr Dafoe"').then(ajustarCursiva).catch(() => {});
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
// Duas metades: no celular cada uma fica numa linha; no computador, lado a lado.
const metade = Math.ceil(PAISES.length / 2);
el.siglas.innerHTML = [PAISES.slice(0, metade), PAISES.slice(metade)]
  .map((g) => `<span>${g.map((p) => p.sigla).join(' · ')}</span>`).join('');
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

// Região sob o mouse ou com foco do teclado: pinta de tinta e inverte o número/nome, que fica em outra camada.
function marcarRegiao(alvo, ligado) {
  const g = alvo.closest?.('[data-chave]');
  if (!g) return;
  g.classList.toggle('ativo', ligado);
  el.mapa.querySelector(`[data-rotulo="${g.dataset.chave}"]`)?.classList.toggle('ativo', ligado);
}
el.mapa.addEventListener('pointerover', (e) => { if (e.pointerType === 'mouse') marcarRegiao(e.target, true); });
el.mapa.addEventListener('pointerout', (e) => { if (!e.target.closest?.('[data-chave]:focus-visible')) marcarRegiao(e.target, false); });
el.mapa.addEventListener('focusin', (e) => { if (e.target.matches(':focus-visible')) marcarRegiao(e.target, true); });
el.mapa.addEventListener('focusout', (e) => marcarRegiao(e.target, false));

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
// Os rótulos do mapa dependem da largura da tela: redesenha quando ela muda de verdade.
let larguraDesenhada = 0;
function redesenharMapa() {
  if (!estado.dados) return;
  larguraDesenhada = larguraMapa();
  el.mapa.innerHTML = mapaHTML(estado.dados);
  renderAnimal();
}
let esperaLargura;
window.addEventListener('resize', () => {
  clearTimeout(esperaLargura);
  esperaLargura = setTimeout(() => {
    if (Math.abs(larguraMapa() - larguraDesenhada) > 20) redesenharMapa();
    if (el.ficha.open) ajustarCursiva();
  }, 200);
});
// Os nomes do mapa são medidos na letra do site: redesenha quando ela terminar de carregar.
document.fonts?.load('900 28px Archivo').then(redesenharMapa).catch(() => {});
verificarAnimais();

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
