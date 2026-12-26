// Ao mudar qualquer arquivo do site, troque a versão para forçar a atualização do cache.
const VERSAO = 'frigorifico-v26';

const ESSENCIAIS = [
  './', 'index.html', 'style.css', 'app.js', 'manifest.json', 'data/boi.json',
  'fonts/archivo-latin-standard-normal.woff2', 'fonts/mr-dafoe-latin-400-normal.woff2',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png',
];
// Desenhos das fichas do boi (um por corte).
const DESENHOS_BOI = [
  'pescoco', 'cupim', 'acem', 'paleta', 'miolo-da-paleta',
  'peito', 'musculo-dianteiro', 'costela', 'bife-ancho', 'contrafile',
  'file-mignon', 'ponta-de-agulha', 'diafragma', 'matambre', 'fraldinha',
  'fraldao', 'picanha', 'alcatra', 'maminha', 'patinho',
  'coxao-mole', 'coxao-duro', 'lagarto', 'musculo-traseiro', 'rabo',
].map((id) => `icons/cortes/boi/${id}.svg`);
// Guardados se existirem, ignorados se faltarem (não travam a instalação).
const OPCIONAIS = ['data/porco.json', 'data/frango.json', 'data/cordeiro.json', ...DESENHOS_BOI];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSAO).then(async (cache) => {
    await cache.addAll(ESSENCIAIS);
    await Promise.all(OPCIONAIS.map((u) => cache.add(u).catch(() => {})));
  }).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((nomes) => Promise.all(nomes.filter((n) => n !== VERSAO).map((n) => caches.delete(n))))
    .then(() => self.clients.claim()));
});

// Responde do cache na hora (rápido e offline) e atualiza o cache pela rede em segundo plano.
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(caches.open(VERSAO).then(async (cache) => {
    const salvo = await cache.match(req, { ignoreSearch: true });
    const rede = fetch(req).then((res) => {
      if (res.ok) cache.put(req, res.clone());
      return res;
    }).catch(() => salvo || Response.error());
    if (salvo) { e.waitUntil(rede); return salvo; }
    return rede;
  }));
});
