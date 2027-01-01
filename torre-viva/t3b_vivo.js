// t3b_vivo.js — O RELOGIO QUE MANDA EM TUDO da Torre 3BRAIN (01/10/2026).
//
// A licao 01 do Lab de Animacao (o artefacto dele): "nao sao 20 animacoes soltas. E um unico tick() que gera dado novo.
// Cada peca so reage ao dado." Aqui o tick nao SIMULA nada: le. Um so agendador busca cada ficheiro a sua cadencia, guarda
// a ultima leitura, e avisa quem quer saber (T3B.on). Os hologramas, o nucleo, o anel, o chat, os cartoes e a torre 3D
// sao todos ouvintes - nenhum busca dados sozinho.
//
// O QUE SE LE (e de quanto em quanto):
//   /vivo.json?desde=N   1 s   quem mexeu, ao segundo (mercado/torre_vivo.py, dentro do servidor da sala)
//   torre.json           2 s   os numeros do dinheiro e do instrumento (o torre.py escreve de 15 em 15 s)
//   enxame.json          10 s  a S.H.I.E.L.D. (vigia, cargos, visitas, parecer do Stark)
//   /estrutura.json      60 s  andares, sectores, programas e o censo (substitui o predio.json de 1 MB)
//   pendencias.json      60 s  o que ele nao quer esquecer
//   conversa.json        1 vez o historico do chat; dai em diante as mensagens chegam pelo /vivo.json
// Com a aba escondida tudo abranda 5x (o custo de uma aba esquecida aberta e o de quem a deixou ali, nao o da torre).
//
// A REGRA DELE QUE ESTE FICHEIRO SERVE: "cada atualizacao na torre, seja de tempo, de numero ou de informacao, o
// funcionario responsavel por essa mudanca, ate dos segundos, tem que piscar ali nos cartoes". Cada evento do /vivo.json
// traz o id de quem o fez; cada numero do ecra sabe quem o produz (AUTORES) e, quando muda, diz o nome.
'use strict';
(function () {
  var T3B = window.T3B = window.T3B || {};
  var ouvintes = {};
  T3B.on = function (nome, fn) { (ouvintes[nome] = ouvintes[nome] || []).push(fn); };
  T3B.emit = function (nome, d) { (ouvintes[nome] || []).forEach(function (fn) { try { fn(d); } catch (e) { if (window.console) console.warn('t3b ' + nome, e); } }); };

  // ---------------------------------------------------------------- utilitarios (partilhados com os outros ficheiros)
  var $ = function (id) { return document.getElementById(id); };
  function txt(el, s) { s = String(s == null ? '' : s); if (el && el.textContent !== s) el.textContent = s; }
  function lista(x) { return Array.isArray(x) ? x : []; }
  function obj(x) { return (x && typeof x === 'object' && !Array.isArray(x)) ? x : {}; }
  function escH(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]; }); }
  var FMT = {};
  function fmt(v, c) {
    v = Number(v); if (!isFinite(v)) return '—'; c = c == null ? 2 : c;
    var f = FMT[c] || (FMT[c] = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: c, maximumFractionDigits: c }));
    return f.format(v);
  }
  function sinal(v, c) { v = Number(v); if (!isFinite(v)) return '—'; return (v > 0 ? '+' : v < 0 ? '−' : '') + fmt(Math.abs(v), c); }
  function semente(s) { var h = 2166136261; s = String(s || ''); for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = (h * 16777619) >>> 0; } return h; }
  // a hora de Brasilia de um ISO (04/10: um ISO em UTC - "Z" - mostrava a hora de Londres, 3 h a frente)
  var FMT_H = null; try { FMT_H = new Intl.DateTimeFormat('pt-PT', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }); } catch (e) { }
  function hhmmss(iso) {
    if (!iso) return '…'; var s = String(iso);
    if (FMT_H && /(Z|[+-]\d\d:?\d\d)$/.test(s) && !/-03:?00$/.test(s)) { var d = new Date(s); if (isFinite(d)) return FMT_H.format(d); }
    var m = /T(\d\d:\d\d:\d\d)/.exec(s); return m ? m[1] : s.slice(-8);
  }
  function epoch(iso) { var t = Date.parse(iso); return isFinite(t) ? t : 0; }
  function haQuanto(ms) { var s = Math.max(0, Math.round(ms / 1000)); return s < 60 ? s + ' s' : s < 3600 ? Math.round(s / 60) + ' min' : Math.round(s / 3600) + ' h'; }
  var calmo = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);

  // as cores: OURO e a marca; as divisoes tem cor propria; verde/ambar/vermelho so para ESTADO (regra do artefacto)
  var COR_DIVISAO = { Dados: '#2dd4e8', Negociacao: '#f2c230', Controlo: '#b265f5', Topo: '#e8e4d8' };
  var COR_ESTADO = { ok: '#3fd69a', a_correr: '#60a5fa', atrasado: '#fbbf24', erro: '#ff5a5f', sem_tarefa: '#6a6a76', a_dormir: '#6a6a76' };
  function divisaoDoAndar(n) { var a = andarPorN[n]; return a ? (a.divisao || (n >= 52 ? 'Topo' : 'Dados')) : (n >= 52 ? 'Topo' : null); }
  function corDoAndar(n) { return COR_DIVISAO[divisaoDoAndar(n)] || '#9797a3'; }

  // o busto de cada funcionario: deterministico pelo nome (a mesma cara no cartao, no chat e no painel). Estilo dos
  // bonecos da torre 3D (cabeca grande, mini): pele, cabelo, olhos que piscam, casaco da cor da divisao e, para quem
  // tem cargo de heroi, o anel de ouro. Sem imagens do MCU (direitos): ilustracao nossa.
  var cacheAv = {};
  function avatarSVG(nome, cor, feminino, heroi) {
    var k = nome + '|' + cor + '|' + (feminino ? 1 : 0) + '|' + (heroi ? 1 : 0);
    if (cacheAv[k]) return cacheAv[k];
    var h = semente(nome), peles = ['#f1c9a5', '#e0b088', '#c58c63', '#9a6644', '#f6d7bf', '#6e4630'];
    var cabelos = ['#17171c', '#3b2416', '#6e4527', '#c9922b', '#d8d3c8', '#5b2a1e', '#2b2f55', '#8b3a2e'];
    var pele = peles[h % peles.length], cab = cabelos[(h >> 3) % cabelos.length], est = (h >> 6) % 3;
    cor = cor || '#2dd4e8';
    var cabelo = feminino
      ? '<path d="M15 31 C13 13 51 13 49 31 L50 46 C46 42 45 36 43 28 C37 32 27 32 21 25 C19 34 18 41 14 46 Z" fill="' + cab + '"/>'
      : (est === 0 ? '<path d="M16 29 C16 12 48 12 48 29 L45 23 C38 18 26 18 19 23 Z" fill="' + cab + '"/>'
        : est === 1 ? '<path d="M17 27 C20 11 44 11 47 27 L43 20 L35 16 L28 16 L21 20 Z" fill="' + cab + '"/>'
          : '<path d="M16 30 C16 15 48 15 48 30 L47 31 L17 31 Z" fill="' + cab + '"/>');
    var oculos = (h >> 9) % 3 === 0, barba = !feminino && (h >> 11) % 4 === 0, brinco = feminino && (h >> 12) % 2 === 0;
    var gravata = !feminino && (h >> 13) % 2 === 0 ? ['#7a1f2b', '#1f3a6e', '#c9922b', '#2d2d33'][(h >> 14) % 4] : null;
    var d = 'g' + (h % 100000);
    var s = '<svg viewBox="0 0 64 64" aria-hidden="true"><defs><radialGradient id="' + d + '" cx="50%" cy="30%" r="75%"><stop offset="0" stop-color="#1d1a12"/><stop offset="1" stop-color="#0b0b0f"/></radialGradient></defs>' +
      '<rect x="0" y="0" width="64" height="64" fill="url(#' + d + ')"/>' +
      // 07/10 (Q5 C3, av_busto: "gola, oculos, mais detalhe no rosto"): busto - casaco na cor da divisao, camisa com gola,
      // gravata para alguns, pescoco, orelhas, sobrancelhas, olhos com branco e pupila, nariz, bochechas; oculos, barba e brincos
      // pelo nome (o mesmo funcionario tem sempre a mesma cara)
      '<path d="M6 64 C6 50 19 45 32 45 C45 45 58 50 58 64 Z" fill="' + cor + '" fill-opacity=".92"/>' +
      '<path d="M25 46 L32 57 L39 46 Z" fill="#f3f1ea"/>' +
      '<path d="M25 46 L29.5 52 L23.5 57 Z M39 46 L34.5 52 L40.5 57 Z" fill="' + cor + '" stroke="#000" stroke-opacity=".35" stroke-width=".8"/>' +
      (gravata ? '<path d="M31 51 L33 51 L34.2 58 L32 61 L29.8 58 Z" fill="' + gravata + '"/>' : '') +
      '<rect x="28" y="39" width="8" height="9" rx="2" fill="' + pele + '"/><rect x="28" y="39" width="8" height="3" fill="#000" fill-opacity=".12"/>' +
      '<ellipse cx="18" cy="31" rx="2.3" ry="3.6" fill="' + pele + '"/><ellipse cx="46" cy="31" rx="2.3" ry="3.6" fill="' + pele + '"/>' +
      '<rect x="18" y="14" width="28" height="31" rx="13" fill="' + pele + '"/>' + cabelo +
      (brinco ? '<circle cx="17.6" cy="35.4" r="1.2" fill="#f2c230"/><circle cx="46.4" cy="35.4" r="1.2" fill="#f2c230"/>' : '') +
      '<path d="M23 27.2 Q26 25.6 29 27 M35 27 Q38 25.6 41 27.2" stroke="' + cab + '" stroke-width="1.4" fill="none" stroke-linecap="round"/>' +
      '<ellipse cx="26" cy="31" rx="2.6" ry="1.9" fill="#fbfaf6"/><ellipse cx="38" cy="31" rx="2.6" ry="1.9" fill="#fbfaf6"/>' +
      '<circle cx="26.4" cy="31.2" r="1.3" fill="#1d1a17"/><circle cx="38.4" cy="31.2" r="1.3" fill="#1d1a17"/>' +
      '<circle cx="26.9" cy="30.7" r=".4" fill="#fff"/><circle cx="38.9" cy="30.7" r=".4" fill="#fff"/>' +
      (oculos ? '<rect x="22.4" y="28.4" width="7.2" height="5.4" rx="2" fill="#fff" fill-opacity=".08" stroke="#1b1b22" stroke-width="1.2"/>' +
        '<rect x="34.4" y="28.4" width="7.2" height="5.4" rx="2" fill="#fff" fill-opacity=".08" stroke="#1b1b22" stroke-width="1.2"/>' +
        '<path d="M29.6 30.6 L34.4 30.6" stroke="#1b1b22" stroke-width="1.1"/>' : '') +
      '<path d="M32 31.5 Q30.8 35.2 32.6 36" stroke="#000" stroke-opacity=".22" stroke-width="1" fill="none" stroke-linecap="round"/>' +
      '<circle cx="23.6" cy="36.6" r="2" fill="#e98f7a" fill-opacity=".22"/><circle cx="40.4" cy="36.6" r="2" fill="#e98f7a" fill-opacity=".22"/>' +
      (barba ? '<path d="M20 35 C21.5 46.5 42.5 46.5 44 35 C41 42 23 42 20 35 Z" fill="' + cab + '" fill-opacity=".88"/>' : '') +
      '<path d="M28 39 Q32 41.5 36 39" stroke="#5a3a2a" stroke-width="1.3" fill="none" stroke-linecap="round"/>' +
      (heroi ? '<rect x="1.5" y="1.5" width="61" height="61" rx="9" fill="none" stroke="#f2c230" stroke-width="2.5"/>' : '') +
      '</svg>';
    cacheAv[k] = s;
    return s;
  }

  // 04/10 (obra 4, "caracteres bugados"): o texto que vem dos dados passa SEMPRE por aqui antes de ir para o ecra -
  // limpar (mojibake, losango, bandeiras, controlo), cortar por grafemas (nunca meio emoji), markdown -> negrito/listas
  var TX = window.T3BTexto;
  function limpo(s) { return TX ? TX.limpar(s) : String(s == null ? '' : s); }
  function cortar(s, n) { return TX ? TX.cortar(s, n) : String(s == null ? '' : s).slice(0, n); }
  T3B.util = { $: $, txt: txt, lista: lista, obj: obj, escH: escH, fmt: fmt, sinal: sinal, semente: semente, hhmmss: hhmmss, epoch: epoch,
    haQuanto: haQuanto, calmo: calmo, corDoAndar: corDoAndar, divisaoDoAndar: divisaoDoAndar, avatarSVG: avatarSVG,
    COR_DIVISAO: COR_DIVISAO, COR_ESTADO: COR_ESTADO, limpo: limpo, cortar: cortar };

  // ---------------------------------------------------------------- o estado (a ultima leitura de cada ficheiro)
  var E = T3B.estado = { T: null, ENX: null, EST: null, PEND: null, vivoSeq: 0, eventos: [], programas: {}, idadeT: null };
  var andarPorN = {};
  T3B.andar = function (n) { return andarPorN[n] || null; };

  // ---------------------------------------------------------------- o agendador (um relogio so)
  var FONTES = [
    { nome: 'vivo', url: function () { return 'vivo.json?desde=' + E.vivoSeq + (document.hidden ? '' : '&vista=1') + (window.T3B_PUBLICADO ? '&_=' + Math.floor(Date.now() / 15000) : ''); }, cada: window.T3B_PUBLICADO ? 15000 : 1000, aplicar: aplicarVivo },   // 09/10: na copia publica o '&_=' fura a cache de 10 min do site (a mesma fotografia vinha repetida)   // 05/10: vista=1 liga o modo espectador (mercado/espectador.py)
    // 16/11 (ele: "tao pesados, travando demais"). MEDIDO com a torre parada: 79 pedidos e 2,6 MB de JSON por minuto (o torre.json 878 KB,
    // as pendencias 735, a estrutura 466, o enxame 204). Cada fonte passa a vir ao ritmo a que o servidor a REESCREVE (o torre.py de 15 em
    // 15 s, a estrutura de 3 em 3 min, a evolucao de 5 em 5) e com o ETag: o que nao mudou volta como 304, sem corpo nem JSON.parse.
    { nome: 'torre', url: function () { return 'torre.json'; }, cada: 15000, aplicar: aplicarTorre, escondida: 60000 },   // 13/10: era 2 s (78 KB; muda ~1x/min); 16/11: 5 -> 15 s (o torre.py escreve de 15 em 15 s)
    { nome: 'enxame', url: function () { return 'enxame.json'; }, cada: 20000, aplicar: aplicarEnxame },   // 16/11: 10 -> 20 s
    { nome: 'estrutura', url: function () { return 'estrutura.json'; }, cada: 180000, aplicar: aplicarEstrutura, primeiro: true },   // 16/11: 1 -> 3 min (o mapa refaz-se de 3 em 3 min)
    { nome: 'pend', url: function () { return 'pendencias.json'; }, cada: 300000, aplicar: aplicarPend },   // 16/11: 1 -> 5 min (735 KB; no PC o bloco nem aparece)
    { nome: 'ordens', url: function () { return 'ordens.json'; }, cada: 30000, aplicar: aplicarOrdens, opcional: true },   // 01/01/2027: as ordens e quem responde por cada uma (o setor reescreve de minuto a minuto)
    { nome: 'evolucao', url: function () { return 'evolucao.json'; }, cada: 300000, aplicar: aplicarEvolucao, primeiro: true, opcional: true },   // 05/10: a evolucao de todos os canais; 16/11: 1 -> 5 min (o servidor refaz de 5 em 5)
    { nome: 'conversa', url: function () { return 'conversa.json'; }, cada: 0, aplicar: function (c) { T3B.emit('conversa_historia', c); } },
    // 03/10: o ALERTA 3D. sala/alertas.json e escrito pelo conserto (mercado/conserto.py: alertas()) quando a escada inteira
    // nao resolveu; sem ficheiro (404) ou vazio = nada aparece, e isso NAO e erro (opcional).
    { nome: 'alertas', url: function () { return 'alertas.json'; }, cada: 15000, aplicar: aplicarAlertas, opcional: true },
    // 15/10 (ele: "tem muitos pedidos no chat que eu nao vejo se sao resolvidos"): o ponto do circuito de cada pedido do barramento
    // (mercado/barramento.py escrever_estados_chat, a cada volta do carteiro) - o chat mostra-o em cada pedido
    { nome: 'pedidos', url: function () { return 'pedidos_estado.json'; }, cada: 120000, aplicar: function (d) { E.pedidos = d; T3B.emit('pedidos_estado', d); }, opcional: true }   // 16/11: 1 -> 2 min
  ];
  var SEM_MUDANCA = {};   // 16/11: a resposta 304 (o ETag bateu): nada mudou, nada se aplica
  FONTES.forEach(function (f) { f.ult = 0; f.emVoo = false; f.falhas = 0; f.feito = false; });
  function buscar(f, agora) {
    f.emVoo = true; f.ult = agora;
    var u = f.url(); u += (u.indexOf('?') >= 0 ? '&' : '?') + 't=' + agora;
    // 16/10 (medido 15/10 23:35: um /vivo.json pendurado deixou a fonte 'em voo' 170 s e os contadores congelados no ultimo valor):
    // cada pedido tem tempo-limite - o vivo 8 s no PC (10 s na copia publica, o ficheiro e maior), os outros 15 s
    // 16/10 (medido pelo CDP com a maquina carregada: 11 /vivo.json seguidos abortados aos 4,0 s sem cabecalho, com o servidor a responder
    // em 4-5 s aos outros pedidos da mesma pagina): 4 s deitava fora respostas que chegavam. 8 s ainda corta um pedido pendurado, e o
    // pedido seguinte leva tudo desde o ultimo seq (nada se perde)
    var ctl = window.AbortController ? new AbortController() : null;
    var tm = ctl ? setTimeout(function () { try { ctl.abort(); } catch (e) { } }, f.nome === 'vivo' ? (window.T3B_PUBLICADO ? 10000 : 8000) : 15000) : null;
    // 16/11 (leve): o ETag da ultima resposta vai no pedido; sem mudanca, o servidor (mercado/servidor_sala.py) responde 304 sem corpo
    var op = { cache: 'no-store' }; if (ctl) op.signal = ctl.signal; if (f.etag && f.feito) op.headers = { 'If-None-Match': f.etag };
    fetch(u, op).then(function (r) { if (r.status === 304) return SEM_MUDANCA; if (!r.ok) { if (f.opcional) return null; throw new Error(r.status); } f.etag = r.headers.get('ETag') || null; return r.json(); })
      .then(function (d) { f.falhas = 0; f.feito = true; if (d !== SEM_MUDANCA) f.aplicar(d); })
      .catch(function (e) { f.falhas++; if (f.falhas === 3 && window.console) console.warn('t3b: ' + f.nome + ' falha', String(e).slice(0, 80)); })
      .then(function () { if (tm) clearTimeout(tm); f.emVoo = false; });
  }
  function tique() {
    var agora = Date.now(), lento = document.hidden ? 5 : 1;
    for (var i = 0; i < FONTES.length; i++) {
      var f = FONTES[i];
      if (f.emVoo) continue;
      if (f.cada === 0) { if (!f.feito && f.falhas < 3 && agora - f.ult > 4000) buscar(f, agora); continue; }
      // a estrutura chega primeiro: sem andares nao ha a quem dar os eventos
      if (!f.primeiro && !FONTES[3].feito && f.nome !== 'torre') continue;
      // 16/11 (leve): com a aba ESCONDIDA so o vivo (de 5 em 5 s, para nao perder o fio) e o torre.json (de minuto a minuto) continuam;
      // o resto espera - ao voltar a aba, o tique seguinte busca logo tudo o que venceu entretanto
      if (document.hidden && f.nome !== 'vivo' && !f.escondida) continue;
      var cada = (document.hidden && f.escondida ? f.escondida : f.cada * lento) * (f.falhas > 2 ? 3 : 1);
      if (agora - f.ult >= cada) buscar(f, agora);
    }
  }

  // ---------------------------------------------------------------- estrutura (andares, sectores, programas, censo)
  function aplicarEstrutura(d) {
    E.EST = d;
    andarPorN = {};
    lista(d.andares).forEach(function (a) { andarPorN[a.n] = a; });
    E.programas = {};
    lista(d.programas).forEach(function (p) { E.programas[p.id] = p; });
    pintarHUDEstrutura();
    pintarDirectorio();
    // 04/10: os hologramas representam sectores pela ESPECIALIDADE; os numeros dos andares sao os de agora (o organograma muda)
    if (window.T3BLigacoes) window.T3BLigacoes.definirAndares(lista(d.andares));
    T3B.emit('estrutura', d);
  }
  T3B.quem = function (id) {
    var p = E.programas[id];
    if (p) return { id: id, nome: p.curto || id, titulo: p.titulo || id, andar: p.andar, cargo: p.cargo, sector: p.sector, feminino: !!p.feminino,
      heroi: p.nivel === 'heroi' || /^(Director|Directora|Supervisor|Supervisora|Gerente de Operacoes|Sr\.)/.test(p.curto || ''), estado: p.estado };
    return null;
  };

  // ---------------------------------------------------------------- o vivo (quem mexeu, ao segundo)
  var ultimoPorId = {};     // id -> epoch ms do ultimo evento dele (para saber a quem dar um numero que mudou)
  var desdeAbriu = { n: 0, ids: {} };
  function aplicarVivo(d) {
    if (!d || d.seq == null) return;
    if (d.seq < E.vivoSeq) E.vivoSeq = 0;                     // o servidor reiniciou: o anel e outro
    var historia = !E.vivoSeq;                                // a 1.a leitura traz os ultimos 60 (passado): nao e um enxame de agora
    // 16/10 (medido na copia publica 15/10 23:39: depois do reinicio do servidor, 96 eventos do anel antigo tinham o s MAIOR que o
    // seq novo e entravam outra vez a cada leitura - 57 eventos tocados 2 a 8 vezes): na copia publica cada evento entra UMA vez
    // (a chave e o proprio evento: s, hora, quem, tipo); no PC continua o s (o anel e um so)
    var JA = E.jaTocados || (E.jaTocados = {}), msAgora = Date.now();
    var evs = lista(d.eventos).filter(function (e) {
      if (!window.T3B_PUBLICADO) return e.s > E.vivoSeq;
      var k = e.s + '|' + e.t + '|' + e.id + '|' + e.k;
      if (JA[k]) return false;
      JA[k] = msAgora; return true;
    });
    if (window.T3B_PUBLICADO) {
      if (!(E.jaLimpo > msAgora - 60000)) { E.jaLimpo = msAgora; Object.keys(JA).forEach(function (k) { if (msAgora - JA[k] > 30 * 60000) delete JA[k]; }); }
      if (d.publicado_em !== E.pubEm) { E.pubEm = d.publicado_em; E.pubEmMudou = msAgora; }   // 16/10: para dizer quando a fotografia parou
    }
    E.vivoSeq = d.seq;
    // 15/10: o ritmo do SERVIDOR fica so para diagnostico (o cabecalho, o coracao e o vortex usam o dos eventos TOCADOS, abaixo)
    E.ritmoServidor = { n: d.ritmo_60s || 0, quem: d.quem_60s || 0, porAndar: obj(d.por_andar_60s), agora: d.agora };
    if (d.cota) E.cota = d.cota;                                  // 04/10: o modo da cota (a ampulheta)
    evs.forEach(function (e) {
      e.ms = epoch(e.t);
      ultimoPorId[e.id] = Math.max(ultimoPorId[e.id] || 0, e.ms || Date.now());
      E.eventos.push(e); desdeAbriu.n++; desdeAbriu.ids[e.id] = 1;
    });
    if (E.eventos.length > 400) E.eventos.splice(0, E.eventos.length - 400);
    if (evs.length) {
      if (window.T3B_PUBLICADO) tocarPublicado(evs, historia);   // 09/10: a copia publica toca em diferido continuo
      else if (historia) { evs.forEach(function (e) { e.historia = true; }); filaDeCartoes(evs); T3B.emit('eventos', evs); }
      else repetirNoRitmo(evs);
    }
  }
  // 09/10 00:3x (ele, a ver a torre-viva no PC-HuntAI: "os hologramas travam e nao sincronizam"). MEDIDO: a fotografia publica
  // trazia ~2 min de eventos e chegava de ~9 em 9 min; a 1.a leitura era "historia" (nada reagia) e cada lote novo era
  // comprimido em 15 s - 15 s de movimento a cada 9 min. Agora (com o publicar_torre a juntar os ultimos 12 min): cada evento
  // sai a hora em que aconteceu MAIS um atraso fixo PUB.D (o relogio diferido). A 1.a leitura toca ja os ultimos 6 min; se uma
  // fotografia chegar tarde, o atraso estica (nunca encolhe: a ordem mantem-se). A torre no PC (ao vivo) nao muda.
  var PUB = { D: null }, PUB_ARRANQUE_MS = 6 * 60 * 1000;
  // 21/10 19h (ele, print da copia publica: "os hologramas ainda nao estao sincronizados, parece mais bugado"): MEDIDO - a pagina
  // aberta mostrava 0 eventos/min com o vivo.json publico fresco (203 eventos, 19:02); numa pagina aberta de novo tocava 100/min.
  // O atraso PUB.D so esticava: um evento VELHO num lote que nao era o 1.o (o servidor da sala foi reiniciado as 17:4x) puxava
  // o atraso para horas e tudo o que chegava depois ficava agendado para daqui a horas - a pagina muda ate ser recarregada.
  // Agora: (1) em TODOS os lotes o que e mais velho que a janela de arranque (6 min antes do mais novo) e historia (conta, nao
  // toca, nao estica o atraso); (2) o atraso nunca passa de PUB_ATRASO_MAX - se passar, volta a acertar pelo lote de agora.
  // PURA: atrasoPublico (testes_t3b.js).
  var PUB_ATRASO_MAX = 8 * 60 * 1000;
  // <atraso-puro>
  function atrasoPublico(D, agora, maisVelhoMs) {
    var precisa = agora - maisVelhoMs;
    if (D == null || maisVelhoMs + D < agora - 2000) D = precisa;          // chegou tarde: estica (a ordem mantem-se)
    if (D > PUB_ATRASO_MAX) D = Math.min(Math.max(precisa, 0), PUB_ATRASO_MAX);   // nunca horas: volta a acertar
    return D;
  }
  // </atraso-puro>
  // 16/10: a hora a que cada evento CHEGOU a torre (c, do servidor) - e por ela que a copia publica toca, como a torre do PC: um lote
  // que chegou de uma vez (os genes da previa, calculados ao longo de 10 min e escritos no fim) toca quando chegou, nao espalhado
  // pelo passado (antes esticava o atraso de tudo o resto). Um evento que chegou ate 10 s depois de acontecer toca a SUA hora (o
  // segundo exacto dentro da volta do varrimento); sem c (fotografias antigas): a hora do evento. PURA (testes_t3b.js).
  // <chegada-puro>
  function msDeChegada(e) {
    var c = Number(e && e.c) * 1000, m = Number(e && e.ms);
    if (!(isFinite(c) && c > 0)) return isFinite(m) && m > 0 ? m : 0;
    // 21/10: chegou mais de 30 min depois de acontecer = o passado relido (um arranque do servidor), nao algo de agora: a hora dele
    return (isFinite(m) && m > 0 && ((c - m >= -2000 && c - m <= 10000) || c - m > 1800000)) ? m : c;
  }
  // </chegada-puro>
  function tocarPublicado(evs, primeira) {
    var agora = Date.now(), ok = evs.filter(function (e) { e.mc = msDeChegada(e); return isFinite(e.mc) && e.mc > 0; });
    if (!ok.length) return;
    ok.sort(function (a, b) { return a.mc - b.mc; });
    var maxMs = ok[ok.length - 1].mc;
    // (21/10: em TODOS os lotes, nao so no 1.o) o que e mais velho que a janela de arranque fica como historia
    var velhos = ok.filter(function (e) { return e.mc < maxMs - PUB_ARRANQUE_MS; });
    if (velhos.length) { velhos.forEach(function (e) { e.historia = true; }); filaDeCartoes(velhos); T3B.emit('eventos', velhos); }
    ok = ok.filter(function (e) { return e.mc >= maxMs - PUB_ARRANQUE_MS; });
    if (!ok.length) return;
    PUB.D = atrasoPublico(PUB.D, agora, ok[0].mc);
    var grupos = [], porT = {};
    ok.forEach(function (e) { var k = String(Math.floor(e.mc / 1000)); if (!porT[k]) { porT[k] = []; grupos.push(porT[k]); } porT[k].push(e); });
    grupos.forEach(function (g) {
      var atraso = g[0].mc + PUB.D - agora;
      // 16/10 18h: a hora a que o grupo DEVIA tocar - o contador conta por ela (o telemovel congela os setTimeout com a pagina em
      // segundo plano e, ao voltar, disparam todos de uma vez: contados pela hora do disparo, o numero subia para 98 'acelerado')
      var alvo = g[0].mc + PUB.D; g.forEach(function (e) { e.alvo_ms = alvo; });
      var soltar = function () { filaDeCartoes(g); T3B.emit('eventos', g); medirNoCompasso(g); };   // 21/10 21h: sai a SUA hora; o compasso so conta
      if (atraso < 30) soltar(); else setTimeout(soltar, atraso);
    });
  }
  // 08/10 (OBRA 11, ele: "tem que ta tudo sincronizado"): o lote do /vivo.json chega de 1 em 1 s (de 15 em 15 s na copia publica);
  // cada SEGUNDO do lote sai a sua hora relativa - o coracao, o vortex, os cartoes, os hologramas e o chat recebem o MESMO grupo no
  // MESMO instante, ao ritmo real da torre (o que aconteceu no mesmo segundo sai junto: e o enxame)
  function repetirNoRitmo(evs) {
    var grupos = [], porT = {}, m0 = Infinity, teto = (window.T3B_PUBLICADO ? 15000 : 1000) - 100;
    evs.forEach(function (e) { var k = String(e.t || ''); if (!porT[k]) { porT[k] = []; grupos.push(porT[k]); } porT[k].push(e); if (e.ms && e.ms < m0) m0 = e.ms; });
    // 16/10 (medido 15/10 23:38: o servidor demorou e chegaram 28 eventos com 170 s de idade, espremidos em 900 ms - 2 batidas para
    // 28 pontos): um lote que abarca MAIS do que a janela espalha os seus segundos a >= 170 ms cada (no maximo 5 s no total) - cada
    // segundo real tem a sua batida. O lote normal (1 s) nao muda.
    var span = 0; grupos.forEach(function (g) { if (g[0].ms && isFinite(m0)) span = Math.max(span, g[0].ms - m0); });
    var n1 = grupos.length - 1, passo = n1 > 0 ? Math.min(5000, Math.max(170 * n1, Math.min(span, 5000))) / n1 : 0;
    var agoraR = Date.now();
    grupos.forEach(function (g, i) {
      var atraso = span <= teto ? (isFinite(m0) && g[0].ms ? Math.min(teto, Math.max(0, g[0].ms - m0)) : 0) : Math.min(5000, i * passo);
      var alvoR = agoraR + atraso; g.forEach(function (e) { e.alvo_ms = alvoR; });   // 16/10 18h: a hora a que devia tocar
      var soltar = function () { filaDeCartoes(g); T3B.emit('eventos', g); medirNoCompasso(g); };   // 21/10 21h: sai a SUA hora; o compasso so conta
      if (atraso < 30) soltar(); else setTimeout(soltar, atraso);
    });
  }

  // 15/10 (ele: "nao sei se a quantidade de eventos por minuto da torre esta sincronizada, precisa sincronizar esses eventos").
  // MEDIDO: o numero (cabecalho, coracao, vortex) era o ritmo_60s do SERVIDOR e as batidas sao os eventos que a pagina TOCA - duas
  // fontes. Com o servidor lento (23:38: 28 eventos tocados num minuto e o numero a dizer 2) e na copia publica (o numero era o da
  // fotografia de 2 em 2 min e as batidas tocam em diferido) nao batiam. Agora ha UM contador: os eventos que a pagina tocou no
  // ultimo minuto, quantos funcionarios diferentes e por andar - o cabecalho, o coracao, o vortex, o equalizador e o predio mostram
  // o mesmo, e e o das batidas que se veem. O passado que a 1.a leitura traz (na torre do PC) conta pela hora dele. PURA: ritmoDosTocados.
  // 16/10 (ele: "vejo 10, 15 eventos por minuto, quando era para ter bem mais"): cada evento traz n = as accoes reais que junta (os
  // genes de um lab num minuto, as regras de um ficheiro de testes, as linhas novas de um contratado) e grupo = 1 quando sao n
  // funcionarios diferentes. O numero e a SOMA dos n (o servidor conta igual: torre_vivo.ritmo_do_anel) e os funcionarios contam os
  // n dos grupos; um funcionario que age varias vezes conta uma. Os registos (eventos no fio) ficam ao lado, para diagnostico.
  // 16/10 17h (ele, com a print do telemovel: "o coracao da torre ainda bate errado, as vezes 300/min, as vezes 10/min"): o numero
  // era a SOMA dos n do ULTIMO MINUTO - um lote de 300 genes num minuto dava 345 e o minuto seguinte, sem lote, 10. O coracao diz
  // "cada evento e uma batida": o numero passa a ser EVENTOS por minuto (um evento conta 1, seja qual for o seu n), na MEDIA dos
  // ultimos RITMO_JANELA_MS (5 min: a copia publica recebe os eventos em lotes de 2 em 2 min e a torre trabalha em voltas de 1-2
  // min - uma janela de 1 min so via picos e buracos). As accoes (a soma dos n) ficam ao lado, na mesma janela (acoes/min). Os
  // funcionarios e o por andar continuam no ultimo minuto (os hologramas e o andar mais vivo foram calibrados assim). `desdeMs` =
  // quando a pagina comecou a tocar: com a janela ainda a encher divide-se pelo tempo coberto (nunca menos de 1 min).
  // <ritmo-puro>
  var RITMO_JANELA_MS = 5 * 60000;
  function nDoEvento(e) { var v = Number(e && e.n); return isFinite(v) && v >= 1 ? Math.floor(v) : 1; }
  function ritmoDosTocados(log, agora, janelaMs, desdeMs) {
    janelaMs = janelaMs || RITMO_JANELA_MS;
    var reg = 0, acc = 0, reg60 = 0, acc60 = 0, ids = {}, nIds = 0, extra = 0, porAndar = {}, t0 = Infinity;
    (log || []).forEach(function (x) {
      if (!x || !(agora - x.t <= janelaMs) || x.t > agora + 1000) return;
      var k = nDoEvento(x);
      reg++; acc += k; if (x.t < t0) t0 = x.t;
      if (agora - x.t > 60000) return;                        // daqui para baixo: so o ultimo minuto
      reg60++; acc60 += k;
      if (x.g) extra += k;
      else if (x.id != null && !ids[x.id]) { ids[x.id] = 1; nIds++; }
      if (x.andar != null) porAndar[x.andar] = (porAndar[x.andar] || 0) + k;
    });
    var d = Number(desdeMs), ini = Math.min(isFinite(d) && d > 0 ? d : agora - janelaMs, t0);
    var min = Math.max(1, Math.min(janelaMs, agora - Math.max(agora - janelaMs, ini)) / 60000);
    return { n: Math.round(reg / min), acoes: Math.round(acc / min), janela_min: Math.round(min * 10) / 10, registos: reg,
             eventos_60s: reg60, acoes_60s: acc60, quem: nIds + extra, porAndar: porAndar };
  }
  // 16/10 18h: a hora com que um evento tocado entra no contador - a que devia tocar (alvo) quando ja passou; senao a de agora
  function tempoDoTocado(alvo, agora) { return isFinite(alvo) && alvo > 0 && alvo <= agora ? alvo : agora; }
  // </ritmo-puro>
  // 21/10 20h (ele: "o vortex, o coracao, o equalizador, o livro e o laboratorio nao estao sincronizados aos eventos por minuto ou
  // por segundo; a cada segundo o sistema tem que identificar quantas batidas da, para ser um ritmo facil de medir; os chats e os
  // movimentos de mercado tambem; o vortex e o coracao sao praticamente 1"). O COMPASSO: tudo o que toca durante um segundo cai no
  // balde desse segundo e, na virada do segundo do relogio, sai DE UMA VEZ para todos (coracao, vortex, equalizador, livro,
  // laboratorio, radar, chat, cartoes, a torre 3D) - o mesmo instante para todos. Cada segundo e uma batida com o seu numero
  // (quantos eventos, quantas accoes, por andar, por tipo: trabalho, chat, mercado); o 'por minuto' e a SOMA dos ultimos 60
  // segundos - o mesmo numero no cabecalho, no coracao e no vortex. PURAS (testes_t3b.js).
  // <compasso-puro>
  // 21/10 22h20: para o OXIMETRO um evento conta no maximo 20 accoes (um lote de 300 genes inflava o normal da torre e o coracao
  // ficava a 35 bpm com a torre a trabalhar normalmente)
  var OXI_TETO_EVENTO = 20;
  var K_CHAT = { recado: 1, falou: 1, conversa: 1, resposta: 1, pergunta: 1, mensagem: 1 };
  var RX_MERCADO = /numeros_reais|binance|liquidac|noticias_cripto|noticias_eua|mesa|executor|cotac|preco|ordens|pnl|realizado|fecho|nucleos|reactor|ouro/;
  var RX_CHAT = /^(conversa|noticias_chat|chat|barramento|carteiro)/;
  function tipoDoEvento(e) {
    var k = String((e && e.k) || ''), id = String((e && e.id) || '').toLowerCase();
    if (K_CHAT[k] || RX_CHAT.test(id)) return 'chat';
    if (RX_MERCADO.test(id)) return 'mercado';
    return 'trabalho';
  }
  function resumoDoSegundo(g, t) {
    var r = { t: t, n: 0, acoes: 0, acoesOxi: 0, quem: 0, porAndar: {}, porTipo: { trabalho: 0, chat: 0, mercado: 0 } }, ids = {};
    (g || []).forEach(function (e) {
      if (!e) return;
      var k = nDoEvento(e); r.n++; r.acoes += k; r.acoesOxi += Math.min(OXI_TETO_EVENTO, k); r.porTipo[tipoDoEvento(e)]++;
      if (e.andar != null) r.porAndar[e.andar] = (r.porAndar[e.andar] || 0) + k;
      if (e.id != null && !ids[e.id]) { ids[e.id] = 1; r.quem++; }
    });
    return r;
  }
  function somaDaSerie(serie, agora, janelaMs) {
    var o = { n: 0, acoes: 0, acoesOxi: 0, segundos: 0, comBatida: 0, porTipo: { trabalho: 0, chat: 0, mercado: 0 } };
    (serie || []).forEach(function (s) {
      if (!s || agora - s.t > (janelaMs || 60000)) return;
      o.segundos++; o.n += s.n; o.acoes += s.acoes; o.acoesOxi += s.acoesOxi || 0; if (s.n > 0) o.comBatida++;
      Object.keys(o.porTipo).forEach(function (k) { o.porTipo[k] += (s.porTipo || {})[k] || 0; });
    });
    return o;
  }
  // 21/10 21h (ele: "o coracao detecta quantas accoes por segundo a torre faz e converte, como um oximetro; o normal da torre e o
  // basal dela; 60-100 e o normal do corpo humano"): o OXIMETRO - a taxa (accoes/s) e uma media que esquece devagar (como o
  // oximetro media as ultimas batidas), o BASAL e a mediana das accoes por minuto da ultima hora, e a frequencia e 72 bpm no basal,
  // a subir/descer com a raiz da razao (2x o basal = 102 bpm, 4x = 144, metade = 51), entre 35 e 190.
  function emaTaxa(taxa, valor, dtS, tauS) { if (taxa == null || !isFinite(taxa)) return valor; return taxa + (valor - taxa) * (1 - Math.exp(-dtS / tauS)); }
  function mediana(xs) { var v = (xs || []).filter(function (x) { return isFinite(x); }).slice().sort(function (a, b) { return a - b; }); if (!v.length) return null; var m = v.length >> 1; return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2; }
  function freqDoOximetro(taxa, basal) { if (!(basal > 0) || !(taxa >= 0)) return 72; return Math.max(35, Math.min(190, Math.round(72 * Math.sqrt(taxa / basal)))); }
  // </compasso-puro>
  // 21/10 21h (ele: "nao vamos sincronizar os sectores, nao quero que mude o ritmo dos laboratorios"): os eventos voltam a sair a SUA
  // hora (cada sector no seu ritmo); o compasso so CONTA - as accoes de cada segundo, mais cada valor de mercado que mudou (1 por moeda
  // por segundo: "algum valor que muda") - e mede o pulso da torre inteira (o oximetro). O coracao e o vortex batem por ele.
  var COMPASSO = { balde: [], serie: [], soma: null, valores: {}, taxa: null, minutos: [], basal: null, nSeg: 0 };
  // 21/10 22h20: chave nova (o basal antigo vinha inflado pela rajada do arranque e pelos lotes de genes)
  try { var basalGuardado = Number(localStorage.getItem('t3b_basal2')); if (basalGuardado > 0) COMPASSO.basal = basalGuardado; } catch (e) { }
  function medirNoCompasso(g) { Array.prototype.push.apply(COMPASSO.balde, g || []); }
  T3B.valorMudou = function (sym) { COMPASSO.valores[String(sym)] = 1; };
  function batidaDoCompasso() {
    var agora = Date.now(), g = COMPASSO.balde; COMPASSO.balde = [];
    var s = resumoDoSegundo(g, agora), nv = Object.keys(COMPASSO.valores).length; COMPASSO.valores = {};
    s.valores = nv; s.acoes += nv; s.acoesOxi += nv; s.porTipo.mercado += nv;
    COMPASSO.serie.push(s); while (COMPASSO.serie.length && agora - COMPASSO.serie[0].t > 61000) COMPASSO.serie.shift();
    COMPASSO.soma = somaDaSerie(COMPASSO.serie, agora, 60000);
    COMPASSO.taxa = emaTaxa(COMPASSO.taxa, s.acoesOxi, 1, 8);
    COMPASSO.nSeg++;
    // 21/10 22h20: os 2 primeiros minutos da pagina (a rajada do arranque) nao entram no normal; o normal so com 3 minutos limpos
    if (COMPASSO.nSeg % 60 === 0 && COMPASSO.nSeg > 120) {
      COMPASSO.minutos.push(COMPASSO.soma.acoesOxi); if (COMPASSO.minutos.length > 60) COMPASSO.minutos.shift();
      if (COMPASSO.minutos.length >= 3) { COMPASSO.basal = mediana(COMPASSO.minutos) / 60; try { localStorage.setItem('t3b_basal2', String(COMPASSO.basal)); } catch (e) { } }
    }
    var basal = COMPASSO.basal || (COMPASSO.nSeg >= 20 && COMPASSO.soma ? COMPASSO.soma.acoesOxi / Math.max(1, COMPASSO.soma.segundos) : null);
    E.oxi = { bpm: freqDoOximetro(COMPASSO.taxa, basal), taxa: COMPASSO.taxa || 0, basal: basal };
    T3B.emit('compasso', { segundo: s, minuto: COMPASSO.soma, taxa: E.oxi.taxa, basal: basal, bpm: E.oxi.bpm });
  }
  // na virada do segundo do relogio, re-agendada a cada batida (o setInterval derivava ate 700 ms dentro do segundo)
  (function agendarCompasso() { setTimeout(function () { batidaDoCompasso(); agendarCompasso(); }, 1000 - (Date.now() % 1000) + 5); })();
  T3B.compasso = function () { return { serie: COMPASSO.serie.slice(-60), minuto: COMPASSO.soma }; };
  T3B.nDoEvento = nDoEvento;
  var TOCADOS = [], PAGINA_DESDE = Date.now();
  T3B.on('eventos', function (g) {
    var agora = Date.now();
    (g || []).forEach(function (e) {
      if (!e) return;
      // 16/10 18h: conta pela hora a que o evento DEVIA tocar (alvo_ms) - um disparo atrasado (pagina em segundo plano no
      // telemovel) conta no minuto dele, e o que ja passou da janela nao entra
      var a = Number(e.alvo_ms), x = { t: tempoDoTocado(a, agora), id: e.id, andar: e.andar, n: nDoEvento(e), g: e.grupo ? 1 : 0 };
      // o passado que a 1.a leitura traz (torre do PC) conta pela hora a que CHEGOU a torre (c; sem ele, a do evento) - igual ao servidor
      if (e.historia) { if (window.T3B_PUBLICADO) return; var c = Number(e.c) * 1000; x.t = isFinite(c) && c > 0 ? c : e.ms; if (!(x.t > 0)) return; }
      TOCADOS.push(x);
    });
    if (TOCADOS.length > 20000) TOCADOS.splice(0, TOCADOS.length - 20000);
  });
  setInterval(function () {
    var agora = Date.now();
    while (TOCADOS.length && agora - TOCADOS[0].t > RITMO_JANELA_MS + 60000) TOCADOS.shift();
    var r = ritmoDosTocados(TOCADOS, agora, RITMO_JANELA_MS, PAGINA_DESDE);
    r.agora = new Date(agora).toISOString(); r.servidor = E.ritmoServidor ? E.ritmoServidor.n : null;
    // 21/10: o numero que se ve e o do COMPASSO - os eventos dos ultimos 60 segundos (o mesmo do coracao e do vortex); a media de
    // 5 min fica no titulo
    var cp = COMPASSO.soma;
    if (cp && cp.segundos >= 5) { r.media5 = r.n; r.n = cp.n; r.acoes = cp.acoes; r.compasso = cp; }
    E.ritmo = r;
    // 16/10: na copia publica, a fotografia parada (o servidor do PC nao responde ao publicar) diz-se - nunca um numero velho calado
    var parada = window.T3B_PUBLICADO && E.pubEmMudou && agora - E.pubEmMudou > 4 * 60000 && E.pubEm;
    txt($('b_ritmo'), r.n + ' ev/min · ' + (E.oxi ? '♥ ' + E.oxi.bpm + ' bpm · ' + String((E.oxi.taxa || 0).toFixed(1)).replace('.', ',') + ' acções/s · ' : '') + r.quem + ' func.' + (parada ? ' · fotografia parada desde ' + String(E.pubEm).slice(-8, -3) : ''));
    var br = $('b_ritmo'); if (br) br.title = r.n + ' eventos no último minuto (o compasso: soma dos últimos 60 segundos' + (cp ? '; ' + cp.comBatida + ' segundos com batida; trabalho ' + cp.porTipo.trabalho + ' · chat ' + cp.porTipo.chat + ' · mercado ' + cp.porTipo.mercado : '') + '; média de 5 min: ' + (r.media5 != null ? r.media5 : r.n) + ') · ' + r.acoes + ' acções/min (um lote de genes ou de regras conta cada uma) · no último minuto: ' + r.eventos_60s + ' eventos e ' + r.acoes_60s + ' acções de ' + r.quem + ' funcionários' + (r.servidor != null ? ' · servidor: ' + r.servidor : '');
    T3B.emit('ritmo', r);
  }, 1000);

  // A QUEM SE DA UM NUMERO QUE MUDOU: a quem produz o ficheiro de onde ele vem. Vence o candidato que escreveu mais
  // recentemente (3 min); sem nenhum, o Analista do torre.json - que foi, sem duvida, quem escreveu o numero no ecra.
  var AUTORES = {
    cap: ['capital', 'alocador', 'capital_fatia'], dia: ['painel', 'papel_cripto', 'papel', 'binance_real'],
    abe: ['binance_real', 'papel_cripto', 'painel'], ini: ['realizado', 'painel'], mes: ['mesa', 'painel'], org: ['torre'],
    cota: ['cota', 'regulador', 'cota_torre'], velocimetro: ['painel', 'papel_cripto'], trilho: ['painel'],
    stark: ['stark', 'sr_stark', 'alocador'], risco: ['risco', 'painel'], mesa: ['papel_cripto', 'papel', 'binance_real', 'fabrica_execucao', 'mesa'],
    lab: ['organismo', 'fabrica_ideias', 'organismo_p7', 'mesa_de_agentes'], numeros: ['realizado', 'painel', 'pulso'],
    turnos: ['turnos', 'forca_trabalho'], consertos: ['autoconserto', 'conserto', 'fila_consertos'], avarias: ['enxame', 'conserto']
  };
  T3B.autorDe = function (chave) {
    var c = AUTORES[chave] || [], melhor = null, tm = 0, agora = Date.now();
    c.forEach(function (id) { var t = ultimoPorId[id] || 0; if (t > tm && agora - t < 180000) { tm = t; melhor = id; } });
    var id = melhor || (ultimoPorId.torre ? 'torre' : (c[0] || 'torre'));
    var q = T3B.quem(id);
    return { id: id, nome: q ? q.nome : id, ms: tm || ultimoPorId.torre || 0 };
  };
  // um numero mudou: acende o cartao de quem o mudou (como se fosse um evento - e e: o ecra mudou por causa dele)
  T3B.creditar = function (chave, rotulo) {
    var a = T3B.autorDe(chave);
    filaDeCartoes([{ k: 'numero', id: a.id, t: new Date().toISOString(), ms: Date.now(), txt: rotulo, quem: a.nome, andar: (T3B.quem(a.id) || {}).andar }]);
    return a;
  };

  // ---------------------------------------------------------------- odometro (licao 15 do artefacto)
  // Cada digito e uma fita 0-9 numa janela de 1 linha; muda o numero, a fita rola ate ele. Os outros caracteres
  // (sinal, virgula, US$) ficam parados. So transform anima - a GPU faz o trabalho.
  // 03/10 noite (q31 "a cada segundo e ate antes de um segundo"): cada fita tem 11 casas (0-9 e outra vez 0) e o ULTIMO
  // digito pode receber a fraccao (`frac`, 0-1): no conta-quilometros vivo ele rola CONTINUO entre dois valores, como um de
  // verdade, em vez de saltar de digito em digito.
  function odometro(el, texto, frac) {
    if (!el) return false;
    texto = String(texto);
    var temFrac = frac != null && isFinite(frac);
    if (el.dataset.v === texto && !temFrac) return false;
    var antes = el.dataset.v; el.dataset.v = texto;
    var forma = texto.replace(/\d/g, '0');
    if (el.dataset.f !== forma) {                 // a forma mudou (mais um digito, outro sinal): reconstroi
      el.dataset.f = forma; el.innerHTML = '';
      var odo = document.createElement('span'); odo.className = 'odo';
      for (var i = 0; i < texto.length; i++) {
        var ch = texto[i];
        if (/\d/.test(ch)) {
          var dg = document.createElement('span'); dg.className = 'dg';
          var fi = document.createElement('span'); fi.className = 'fita';
          for (var k = 0; k <= 10; k++) { var sp = document.createElement('span'); sp.textContent = k % 10; fi.appendChild(sp); }
          fi.style.transitionDelay = (i * 35) + 'ms';
          dg.appendChild(fi); odo.appendChild(dg);
        } else { var s = document.createElement('span'); s.className = /[.,:]/.test(ch) ? 'sep' : 'ch'; s.textContent = ch; if (ch === ' ') s.style.width = '.25em'; odo.appendChild(s); }
      }
      el.appendChild(odo);
    }
    var fitas = el.querySelectorAll('.fita'), j = 0, nd = fitas.length;
    for (var x = 0; x < texto.length; x++) if (/\d/.test(texto[x])) {
      var d = Number(texto[x]) + (temFrac && j === nd - 1 ? Math.max(0, Math.min(0.999, frac)) : 0);
      fitas[j].classList.toggle('cont', temFrac && j === nd - 1);
      fitas[j].style.transform = 'translateY(' + (-d * 100 / 11).toFixed(3) + '%)'; j++;
    }
    return antes != null && antes !== texto;      // a primeira escrita nao e "mudanca"
  }
  T3B.odometro = odometro;

  function piscarCelula(id, chave, rotulo) {
    var c = $(id); if (!c) return;
    // 04/10 (obra 4): o "void offsetWidth" obrigava o browser a refazer o layout da pagina inteira a cada numero que mudava;
    // agora a luz e uma animacao do compositor (Web Animations) - nada a refazer
    var fl = c.querySelector(':scope > .fl'); if (!fl) { fl = document.createElement('i'); fl.className = 'fl'; c.appendChild(fl); }
    if (fl.animate && !calmo) fl.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 1600, easing: 'ease-out' });
    var a = T3B.creditar(chave, rotulo), ch = c.querySelector('.autor');
    if (ch) { ch.textContent = 'por ' + a.nome; ch.classList.add('on'); clearTimeout(ch._t); ch._t = setTimeout(function () { ch.classList.remove('on'); }, 4500); }
  }
  function numeroCasa(chave, celula, idV, texto, classe, rotulo) {
    var el = $(idV);
    if (odometro(el, texto)) piscarCelula(celula, chave, rotulo + ' → ' + texto);
    if (el) el.className = 'v' + (classe ? ' ' + classe : '');
  }
  // q31 (ordem dele): "os numeros VIVOS a mudar em tempo real, a cada segundo e ate antes de um segundo". Entre duas
  // leituras o numero nao salta: INTERPOLA (1,6 s, suavizado) e a fita do odometro rola a 10 Hz. O credito ao
  // funcionario e o flash da celula acontecem UMA vez, quando chega o valor novo - nunca a cada passo.
  var VIVOS = {};
  function numeroVivo(chave, celula, idV, valor, formatar, classe, rotulo) {
    var el = $(idV); if (!el) return;
    valor = Number(valor);
    if (!isFinite(valor)) { odometro(el, formatar(NaN)); return; }
    var v = VIVOS[chave];
    if (!v) { VIVOS[chave] = { de: valor, para: valor, t0: 0, el: el, formatar: formatar, dur: 1600 }; odometro(el, formatar(valor)); el.className = 'v vivo' + (classe ? ' ' + classe : ''); return; }
    if (v.para === valor) { el.className = 'v vivo' + (classe ? ' ' + classe : ''); return; }
    v.de = v.actual == null ? v.para : v.actual; v.para = valor; v.t0 = performance.now(); v.el = el; v.formatar = formatar;
    el.className = 'v vivo' + (classe ? ' ' + classe : '');
    piscarCelula(celula, chave, rotulo + ' → ' + formatar(valor));
  }
  // q31: a interpolacao corre a CADA QUADRO (era 10 Hz): o numero desliza entre duas leituras e o ultimo digito rola
  // continuo (a fraccao das centesimas) - "vivos a cada fraccao de segundo onde o dado e ao vivo"
  var ultVivos = 0;
  function quadroVivos() {
    requestAnimationFrame(quadroVivos);
    if (document.hidden) return;
    var agora = performance.now();
    if (agora - ultVivos < 32) return; ultVivos = agora;            // 04/10 (obra 4): 30 vezes por segundo chega para o rolar continuo
    passoFita(agora);
    Object.keys(VIVOS).forEach(function (k) {
      var v = VIVOS[k]; if (!v.t0) return;
      if (!isFinite(v.para)) { v.t0 = 0; v.actual = null; return; }    // 10/10: nunca se anima PARA um NaN...
      if (!isFinite(v.de)) v.de = v.para;                             // ...nem A PARTIR de um (o "—" preso do em aberto)
      var p = Math.min(1, (agora - v.t0) / v.dur), e = 1 - Math.pow(1 - p, 3);
      v.actual = v.de + (v.para - v.de) * e;
      var esc = 100, f = Math.abs(v.actual) * esc; f = f - Math.floor(f);
      odometro(v.el, v.formatar(v.actual), p >= 1 ? null : f);
      if (p >= 1) { v.t0 = 0; v.actual = null; }
    });
  }
  requestAnimationFrame(quadroVivos);
  function cls(v) { v = Number(v); return !isFinite(v) || Math.abs(v) < 0.005 ? '' : (v > 0 ? 'up' : 'dn'); }

  // ---------------------------------------------------------------- torre.json (o dinheiro)
  var assTorre = '';
  // <micro-puro>
  // 30/10 17:4x (ele: "o card mostra so a operacao atual - quero o saldo do dia acumulativo, igual o outro que tem em cima; e o capital
  // da micro junto no capital da casa"): o patrimonio do micro (0 sem ele) e o DIA de Brasilia (torre.py: micro_hoje). PURAS.
  function microPat(T) {
    var m = (T && T.micro) || {}, p = Number(m.patrimonio);
    return (m.capital != null && isFinite(p) && p > 0) ? p : 0;
  }
  function microDia(T) {
    var m = (T && T.micro) || {}, h = m.hoje_brt_usd != null ? Number(m.hoje_brt_usd) : Number(m.resultado_usd);
    return isFinite(h) ? h : null;
  }
  // 31/10 10:5x (ele: "porque nao esta positivo se todas fecham com lucro?"): o numero grande e o LUCRO FECHADO de hoje; o em aberto (as
  // fatias a espera de vender com lucro) vai por baixo, a parte
  function microFechado(T) {
    var m = (T && T.micro) || {}, h = m.realizado_hoje_usd != null ? Number(m.realizado_hoje_usd) : NaN;
    return isFinite(h) ? h : microDia(T);
  }
  // </micro-puro>
  // 30/10 (ele: "cards da micro explicando o ganho e a perda, o tanto de capital"): o micro ao vivo (torre.py: cartao_micro)
  function pintarMicro(T) {
    var mi = obj(T && T.micro);
    var contaInteira = !!(T && T.real && T.real.conta && T.real.conta.total_usd != null);   // 22/11: a micro ja esta dentro
    E.microPat = contaInteira ? 0 : microPat(T);
    if (mi.capital == null) { txt($('n_micro_s'), 'à espera do capital (depósito)'); return; }
    var d = microFechado(T), s2 = function (v) { v = Number(v); return isFinite(v) ? sinal(v, 2) : '—'; };
    var s4 = function (v) { v = Number(v); return isFinite(v) ? sinal(v, 4) : '—'; };
    // 31/10 13:3x (ele: "nao quero que mostre em centimos, so em dolares e centavos"): 2 casas
    numeroVivo('micro', 'c_micro', 'n_micro', d != null ? d : NaN, function (v) { return sinal(v, 2) + ' US$'; }, cls(d), 'micro hoje');
    // 04/11 18:4x (ele: "zera o card da micro"): com o marco zero de hoje (torre.py: marco_de_hoje), o numero conta desde ele
    var mz = mi.marco_t != null ? new Date(Number(mi.marco_t) * 1000) : null;
    var desde = mz ? ' operações fechadas desde ' + ('0' + mz.getHours()).slice(-2) + ':' + ('0' + mz.getMinutes()).slice(-2) +
      ' (marco zero)' : ' operações fechadas hoje';
    txt($('n_micro_s'), (mi.ops_hoje_brt != null ? mi.ops_hoje_brt : (mi.ops_hoje || 0)) + desde + ' · em aberto ' +
      s2(mi.aberto_usd) + ' (' + (mi.fatias_com_btc || 0) + ' à espera de vender com lucro) · desde o depósito ' + s2(mi.resultado_usd) +
      ' · ' + (mi.estado || ''));
    var c = $('c_micro'); if (c) c.title = (mi.posicao || '') + ' · capital ' + fmt(Number(mi.capital), 2) + ' US$ (somado ao capital da casa)' +
      ' · variante ' + (mi.variante || '');
  }
  // 31/10 (ele: "e so adicionar mais um card com essa informacao, pode ser no instrumento do dia"): as VENDAS do mes em reais contra
  // os R$ 35 mil de isencao (acima, o lucro do mes paga 15-22,5% e ha DARF) - o micro e a macro somados (torre.py: vendas_do_mes)
  function pintarVendasMes(T) {
    var v = obj(T && T.vendas_mes), c = $('c_vmes');
    if (v.total_brl == null) { txt($('k_vmes_det'), v.estado === 'sem_cambio' ? 'sem o câmbio do dólar' : 'à espera das vendas do mês'); return; }
    var brl = function (x) { x = Number(x); return isFinite(x) ? 'R$ ' + x.toLocaleString('pt-BR', { maximumFractionDigits: 0 }) : '—'; };
    txt($('k_vmes'), brl(v.total_brl) + ' de ' + brl(v.limite_brl));
    txt($('k_vmes_det'), 'micro ' + brl(v.micro_brl) + ' (' + (v.vendas_micro || 0) + ' vendas) · macro ' + brl(v.macro_brl) + ' (' +
      (v.vendas_macro || 0) + ') · faltam ' + brl(v.falta_brl) + ' · dólar a R$ ' + Number(v.cambio).toFixed(2));
    if (c) {
      c.style.borderLeft = '3px solid ' + (v.estado === 'acima' ? '#ff6b6b' : (v.estado === 'perto' ? '#ffd23f' : '#4ade80'));
      c.title = 'vendas de ' + (v.mes || '') + ' (o valor vendido, não o lucro), cada uma ao dólar do seu dia; acima de ' +
        brl(v.limite_brl) + ' o lucro do mês paga 15-22,5% e há DARF (segundo a Binance Brasil)';
    }
  }
  function aplicarTorre(T) {
    if (!T) return;
    E.idadeT = T.t_iso ? epoch(T.t_iso) : null;
    if (T.t_iso === assTorre) return;             // o mesmo ficheiro: nada mudou, nada se toca
    assTorre = T.t_iso; E.T = T;
    try { if (window.__torrePintar) window.__torrePintar(T); } catch (e) { }
    pintarCasa(T);
    pintarMicro(T);                                // 30/10: o micro ao vivo
    pintarVendasMes(T);                            // 31/10: as vendas do mes x os R$ 35 mil (o imposto)
    marcarAoVivo(T);
    pintarExtrasHUD(T);
    pintarHUDTorre(T);
    pintarFita(T);
    T3B.emit('torre', T);
  }
  // 10/10 (ordem dele): "quando o dinheiro real comecar a girar na torre os numeros dela tem que ser reiniciados, como se a
  // gente tivesse acabado de comecar com os 99$". Com o bloco real activo (torre.json -> real, mercado/numeros_reais.py) a casa
  // mostra a CONTA REAL (capital, hoje, em aberto, desde o inicio) e o papel passa a linha de baixo, como o cerebro que o real
  // espelha. Antes da 1.a volta real com patrimonio medido fica o papel. PURA (sem DOM): testada em sala/testes_t3b.js.
  function casaReal(T) {
    var rl = (T && T.real) || {};
    var num = function (x) { if (x == null || x === '') return null; x = Number(x); return isFinite(x) ? x : null; };
    var pat = num(rl.patrimonio);
    if (!rl.ativo || pat == null) return null;
    var custo = 0, pos = [];
    (Array.isArray(rl.posicoes) ? rl.posicoes : []).forEach(function (p) {
      var q = num(p && p.qty), e = num(p && p.entrada), cu = num(p && p.custo_usdt);
      if (!(e > 0) && q > 0 && cu > 0) e = cu / q;          // 10/10: o executor nao guarda a entrada - custo / qty (com a comissao)
      if (q && e) { pos.push({ sym: String(p.simbolo), qty: q, ref: e, ag: num(p && p.agora) }); if (p.rotulo) pos[pos.length - 1].nome = String(p.rotulo); custo += cu != null ? cu : q * e; }   // 16/11: + ag (o preco do ficheiro)
    });
    var usdt = num(rl.usdt_livre);
    // 22/11 ~20h (ele, com o print: "arruma todos esses numeros desses cards, parece que ta tudo errado"): os cartoes partiam de LIVROS
    // (a casa, a micro somada, o USDT livre ao segundo) e de um registo de aportes com 3 dos 6 Pix. A CONTA INTEIRA (real.conta,
    // mercado/conta_inteira.py: a vista + Funding contra os Pix reais) passa a mandar: capital = o total; hoje = total - o das 00h;
    // desde o inicio = total - os Pix; realizado = desde o inicio - em aberto (a soma da legenda fecha sempre).
    var ct = (rl.conta && typeof rl.conta === 'object') ? rl.conta : null, conta = null;
    if (ct && num(ct.total_usd) != null) {
      conta = { tot: num(ct.total_usd), aport: num(ct.aportado_usd), aportBrl: num(ct.aportado_brl), n: num(ct.n_aportes), saidas: num(ct.n_saidas),
        ini: num(ct.desde_inicio_usd), iniPct: num(ct.desde_inicio_pct), hoje: num(ct.hoje_usd),
        ativos: (Array.isArray(ct.ativos) ? ct.ativos : []).filter(function (a) { return a && !a.estavel && num(a.q) > 0 && num(a.px) > 0; })
          .map(function (a) { return { sym: String(a.a) + 'USDT', qty: num(a.q), ref: num(a.px), ag: num(a.px) }; }) };
    }
    var R = { cap: pat, hoje: num(rl.hoje_usd), aberto: num(rl.aberto_usd), ini: num(rl.desde_o_inicio_usd),
      iniPct: num(rl.desde_o_inicio_pct), inicial: num(rl.capital_inicial), realizado: num(rl.realizado_usd) || 0, pos: pos,
      aportado: num(rl.capital_aportado),        // 12/10 (ele): o capital depositado nao e ganho - o 'desde o inicio' conta-se dele
      usdt: usdt, baseCap: (usdt != null ? usdt : pat - custo) + custo, travado: !!rl.travado, velho: !!rl.da_ultima_volta_boa,
      comecou: rl.comecou_em || rl.desde || null,
      // 15/10: o deposito que a conta ainda nao leu (ja somado ao patrimonio e ao USDT livre pelo numeros_reais.py) e a hora a
      // que o executor LEU a conta (com o executor parado, os numeros sao os dessa leitura x o preco de agora)
      pend: num(rl.aportes_pendentes_usd), pendT: rl.aportes_pendentes_t || null, medidoT: rl.patrimonio_hora_t || rl.patrimonio_t || null };
    if (conta) {
      R.conta = conta; R.cap = conta.tot; R.baseCap = conta.tot; R.hoje = conta.hoje; R.ini = conta.ini; R.iniPct = conta.iniPct;
      R.aportado = conta.aport; R.pend = 0;
      if (conta.ini != null && R.aberto != null) R.realizado = Math.round((conta.ini - R.aberto) * 100) / 100;
    }
    return R;
  }
  // 10/10 19:0x (ele: "nao vejo eles mexer faz tempo"): o executor real mede o patrimonio de HORA a HORA; o "Hoje" e o "Desde o
  // inicio" sao esse patrimonio menos uma base FIXA (o inicio do dia = pat - hoje; o capital inicial). Com o patrimonio AO VIVO
  // (o capital da casa, que ja segue a Binance) saem ao segundo. PURA: testada em testes_t3b.js.
  function vivosDoReal(capV, R) {
    capV = Number(capV);
    if (!R || !isFinite(capV)) return null;
    var pat = Number(R.pat), hoje = Number(R.hoje), ini = Number(R.ini);
    return { dia: (R.pat != null && R.hoje != null && isFinite(pat) && isFinite(hoje)) ? capV - (pat - hoje) : null,
      ini: (R.ini != null && isFinite(ini) && ini > 0) ? capV - ini : null };
  }
  // 10/10 21:3x (ordem dele: "nao pode mostrar nada dos numeros de simulacao"): o TRILHO DO DIA da conta REAL escreve-se aqui,
  // um ponto por minuto, a partir do "hoje" ao vivo (o executor real so mede o patrimonio de hora a hora); guarda-se no browser
  // por dia para sobreviver a um recarregar. PURA: acumularSerie, testada em testes_t3b.js.
  function acumularSerie(serie, hhmm, v, max) {
    v = Number(v); if (!isFinite(v) || !hhmm) return Array.isArray(serie) ? serie : [];
    var s = Array.isArray(serie) ? serie.slice() : [], ult = s.length ? s[s.length - 1] : null, r = Math.round(v * 100) / 100;
    if (ult && ult[0] === hhmm) s[s.length - 1] = [hhmm, r]; else s.push([hhmm, r]);
    max = max || 720; if (s.length > max) s = s.slice(s.length - max);
    return s;
  }
  var SERIE_REAL = { dia: null, s: [] };
  function hhmmAgora() { var d = new Date(); return (d.getHours() < 10 ? '0' : '') + d.getHours() + ':' + (d.getMinutes() < 10 ? '0' : '') + d.getMinutes(); }
  function tocarSerieReal(T, v) {
    var dia = String(obj(T && T.reactor).dia || new Date().toISOString().slice(0, 10));
    if (SERIE_REAL.dia !== dia) {
      SERIE_REAL.dia = dia; SERIE_REAL.s = [];
      try { var g = JSON.parse(localStorage.getItem('t3b_serie_real:' + dia) || '[]'); if (Array.isArray(g)) SERIE_REAL.s = g; } catch (e) { }
    }
    var antes = SERIE_REAL.s.length, s = acumularSerie(SERIE_REAL.s, hhmmAgora(), v, 720);
    SERIE_REAL.s = s; T3B.estado.serieReal = s; T3B.estado.realHoje = Number(v);
    if (s.length !== antes) { try { localStorage.setItem('t3b_serie_real:' + dia, JSON.stringify(s)); } catch (e) { } T3B.emit('serieReal', s); }
  }
  var ROTULO_PAPEL = { c_cap: 'capital da casa', c_dia: 'realizado hoje', c_ini: 'realizado desde o início', c_mes: 'livro da mesa' };
  // 15/10 (ele: "o hoje positivo e o em aberto negativo - sao bug?"): nao - o HOJE e o patrimonio de agora menos o das 00h; o EM
  // ABERTO e cada posicao contra o preco a que foi COMPRADA (dias antes). Os rotulos passam a dize-lo.
  var ROTULO_REAL = { c_cap: 'capital da casa · real', c_dia: 'hoje · desde as 00h', c_abe: 'em aberto · desde a compra', c_ini: 'desde o início · real', c_mes: 'realizado · vendas fechadas' };
  function rotulos(R) { Object.keys(R).forEach(function (id) { var c = $(id), u = c && c.querySelector('u'); if (u) txt(u, R[id]); }); }
  function dataCurta(iso) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || '')); return m ? m[3] + '/' + m[2] : '—'; }
  // 15/10 21:3x (ele: "um card mostra -118 desde o inicio; confirma se todos mostram a informacao do sitio certo"): as legendas
  // dizem DE ONDE vem cada numero - o aportado (com o deposito que a conta ainda nao leu), a hora a que o executor leu a conta
  // quando esta parado (IP recusado, rede em baixo). PURA: testada em testes_t3b.js.
  // <legendas-puro>
  function horaBrt(iso) {
    var ms = Date.parse(String(iso || '')); if (!isFinite(ms)) return '';
    var d = new Date(ms - 3 * 3600000), p = function (x) { return (x < 10 ? '0' : '') + x; };
    return p(d.getUTCHours()) + ':' + p(d.getUTCMinutes());
  }
  function legendasReal(rc, seg, f2) {
    f2 = f2 || function (x) { return (Math.round(Number(x) * 100) / 100).toFixed(2).replace('.', ','); };
    var parado = rc.travado ? ' · executor parado' : '';
    var cap = rc.aportado != null ? 'aportado ' + f2(rc.aportado) + ' US$' : 'começou com ' + f2(rc.inicial) + ' US$';
    if (rc.conta && rc.conta.aport != null) cap = 'aportado ' + f2(rc.conta.aport) + ' US$ (' + (rc.conta.n || 0) + ' Pix' + (rc.conta.saidas ? ' − ' + rc.conta.saidas + ' venda(s) para reais' : '') + ') · a conta inteira (casa + micro + escada)';
    if (rc.pend > 0) cap += ' · depósito de ' + f2(rc.pend) + (horaBrt(rc.pendT) ? ' às ' + horaBrt(rc.pendT) : '');
    else if (!rc.travado) cap += ' · Binance';
    var lida = rc.travado && horaBrt(rc.medidoT) ? ' · conta lida às ' + horaBrt(rc.medidoT) : '';
    var np = rc.pos ? rc.pos.length : 0;
    return { cap: cap + parado, dia: np + (np === 1 ? ' posição' : ' posições') + (seg || '') + lida, mes: parado };
  }
  // </legendas-puro>
  function pintarCasa(T) {
    var r = obj(T.reactor), c = obj(r.conta), g = obj(r.ganho), je = obj(r.ja_entrou), p = obj(T.pepper), est = obj(obj(p.totais).estrategias), org = obj(T.orgaos);
    var fUS = function (v) { return fmt(v, 2) + ' US$'; }, sUS = function (v) { return sinal(v, 2) + ' US$'; };
    var rc = casaReal(T);
    if (rc) {
      rotulos(ROTULO_REAL);
      // 10/10 19:0x: com o preco ao vivo a chegar, o capital, o hoje e o desde o inicio sao os do aoPreco (ao segundo) - o
      // ficheiro (de hora a hora) nao os puxa para tras a cada leitura; sem preco ao vivo, valem os do ficheiro
      var aoVivoOk = !!(AOVIVO.real && AOVIVO.tPreco && Date.now() - AOVIVO.tPreco < 15000), seg = aoVivoOk ? ' · ao segundo' : ' · do ficheiro';
      var mp = rc.conta ? 0 : microPat(T); E.microPat = mp;   // 22/11: a conta inteira ja tem a micro dentro   // 30/10 17:4x (ele): o capital do micro SOMADO ao da casa (o hoje e o desde o inicio nao)
      if (!aoVivoOk) numeroVivo('cap', 'c_cap', 'n_cap', rc.cap + mp, fUS, '', 'capital');
      var lg = legendasReal(rc, seg, function (x) { return fmt(x, 2); });
      LEG_CAP = lg.cap + (mp > 0 ? ' · + micro ' + fmt(mp, 2) + ' US$' : ''); if (!aoVivoOk) E.capAgora = rc.cap + mp; pintarReais();   // 15/10: curto; 16/10: com o valor em reais por cima
      if (!aoVivoOk) numeroVivo('dia', 'c_dia', 'n_dia', rc.hoje, sUS, cls(rc.hoje), 'hoje');
      T3B.estado.realActivo = true; if (!aoVivoOk && rc.hoje != null) tocarSerieReal(T, rc.hoje);     // 10/10 21:3x: o trilho real (de hora a hora, sem preco ao vivo)
      txt($('n_dia_s'), lg.dia);
      if (!aoVivoOk) { numeroVivo('ini', 'c_ini', 'n_ini', rc.ini, sUS, cls(rc.ini), 'desde o início'); T3B.estado.realIni = rc.ini; }
      var abAgora = (AOVIVO.aberto != null && Date.now() - AOVIVO.tPreco < 15000) ? AOVIVO.aberto : rc.aberto;   // 15/10: a conta que ele pediu
      txt($('n_ini_s'), (rc.iniPct != null ? sinal(rc.iniPct, 2) + '% · ' : '') + '= realizado ' + sinal(rc.realizado, 2) + (abAgora != null ? ' + em aberto ' + sinal(abAgora, 2) : ''));
    } else {
    T3B.estado.realActivo = false; T3B.estado.realHoje = null; T3B.estado.realIni = null; T3B.estado.realAberto = null;
    rotulos(ROTULO_PAPEL);
    numeroVivo('cap', 'c_cap', 'n_cap', c.capital_escala, fUS, '', 'capital');
    txt($('n_cap_s'), 'acumulado em papel ' + sinal(c.acumulado_papel, 2) + ' US$');
    numeroVivo('dia', 'c_dia', 'n_dia', g.realizado_usd, sUS, cls(g.realizado_usd), 'realizado hoje');
    txt($('n_dia_s'), (g.n_entrou_hoje || 0) + ' entrada(s) · ' + (g.n_saiu_hoje || 0) + ' saída(s) · cripto ' + sinal(g.realizado_cripto_usd, 2));
    numeroVivo('ini', 'c_ini', 'n_ini', je.liquido, sUS, cls(je.liquido), 'desde o início');
    txt($('n_ini_s'), fmt(je.operacoes, 0) + ' operações · taxas ' + fmt(je.taxa, 2) + ' US$');
    }
    if (rc) {      // 10/10 21:4x (ordem dele): o livro da mesa e das estrategias em PAPEL - com a conta real activa o card e o realizado REAL de hoje
      numeroVivo('mes', 'c_mes', 'n_mes', rc.realizado, sUS, cls(rc.realizado), 'realizado · conta real');
      txt($('n_mes_s'), rc.conta ? 'o que ja fechou: casa + micro + escada · desde ' + dataCurta(rc.comecou)
        : 'desde ' + dataCurta(rc.comecou) + ' · USDT livre ' + fmt(rc.usdt, 2) + legendasReal(rc).mes);
    } else {
    numeroVivo('mes', 'c_mes', 'n_mes', est.realizado, sUS, cls(est.realizado), 'livro da mesa');
    txt($('n_mes_s'), (est.n_linhas || 0) + ' estratégias · ' + (est.n || 0) + ' operações');
    }
    pintarEvolucao(T);                                                    // 05/10: no lugar dos "orgaos prontos" (ordem dele)
    abertoDoFicheiro = rc ? Number(rc.aberto) : Number(r.aberto_total_usd);
    pintarAberto(false);
  }
  // o "em aberto" mexe ao segundo pelo livro da Binance (o reactor.js calcula-o e escreve-o em #k_aberto); entre
  // leituras do torre.json vale o do ficheiro. Quem o mexeu ao segundo e o MERCADO, nao um funcionario: diz-se isso.
  var abertoDoFicheiro = NaN, ultimoAbertoTxt = '';
  // <compras-puro>
  // 22/12 (ele, 21/12: "tem que mostrar em relação ao momento que a gente comprou o btc o preço que foi e o preço que ta"). PURA.
  function linhaDasCompras(pos, mid, real, fmt, sinal) {
    if (!real || !Array.isArray(pos)) return '';
    return pos.filter(function (p) { return p && p.qty > 0 && p.ref > 0 && ((mid || {})[p.sym] || p.ag) > 0; }).map(function (p) {
      var m = (mid || {})[p.sym] || p.ag, c = p.ref >= 1000 ? 0 : 2;
      return { t: (p.nome || String(p.sym).replace(/USDT$/, '')) + ' ' + fmt(p.ref, c) + ' → ' + fmt(m, c) + ' (' + sinal(p.qty * (m - p.ref), 1) + ')', v: p.qty * p.ref };
    }).sort(function (a, b) { return b.v - a.v; }).map(function (x) { return x.t; }).join(' · ');
  }
  // </compras-puro>
  function pintarAberto(doTique) {
    // 05/10 (ele: "nao estao mudando em tempo real"; as 2 prints: -3,12 as 20:25 e as 20:58): o "ao segundo" lia o #k_aberto
    // do reactor.js, que deixou de ser actualizado quando a ligacao DELE a Binance caiu (e a marca __mdVivo nunca voltava a
    // falso). Agora e a propria pagina: as posicoes de cripto do torre.json x o preco ao vivo (AOVIVO, abaixo).
    var vivo = (AOVIVO.aberto != null && Date.now() - AOVIVO.tPreco < 15000) ? AOVIVO.aberto : null;
    var v = vivo != null ? vivo : abertoDoFicheiro;
    var txtV = sinal(v, 2) + ' US$';
    var el = $('n_abe');
    if (txtV === ultimoAbertoTxt) return;
    if (isFinite(v)) { E.abertoVivo = v; T3B.emit('aberto', v); }   // a mesa (G9) amostra o em aberto a cada mudanca
    var mudou = ultimoAbertoTxt !== '';
    ultimoAbertoTxt = txtV;
    // q31: interpola entre leituras (900 ms: o livro da Binance mexe ao segundo e o numero nunca salta)
    // 10/10 (ele: "o card 'em aberto se fechasse agora' ta bugado"): o 1.o valor era NaN (a pagina abre antes do torre.json) e a
    // animacao partia DELE - NaN + qualquer coisa = NaN - e como o valor seguinte (0,12 no real) nunca mudava, o card ficava no
    // "—" para sempre. Agora: sem valor, o traco sem animar; o 1.o valor bom entra direito; a animacao nunca parte de um NaN.
    var vv = VIVOS.abe;
    if (!isFinite(v)) { if (vv) { vv.t0 = 0; vv.actual = null; vv.para = NaN; } odometro(el, txtV); }
    else if (!vv || !isFinite(vv.para)) { VIVOS.abe = { de: v, para: v, t0: 0, el: el, formatar: function (x) { return sinal(x, 2) + ' US$'; }, dur: 900 }; odometro(el, txtV); }
    else { vv.de = vv.actual == null || !isFinite(vv.actual) ? vv.para : vv.actual; vv.para = v; vv.t0 = performance.now(); vv.el = el; }
    if (vivo == null) { var bx0 = $('bx_abe'); txt(bx0, txtV); if (bx0) bx0.className = cls(v); }   // 10/10: a barra do topo tambem (so mudava ao vivo)
    if (el) el.className = 'v vivo ' + cls(v);
    var lc = linhaDasCompras(AOVIVO.posCasa || AOVIVO.pos, AOVIVO.mid, AOVIVO.real, fmt, sinal);   // 22/12 (ele): cada compra, o preço pago e o de agora
    txt($('n_abe_s'), lc ? lc : 'contra o preço de compra · ' + (vivo != null ? 'ao segundo' + (AOVIVO.fonte === 'rest' ? ' (5 s)' : '') : 'do ficheiro'));
    if (mudou && !doTique) piscarCelula('c_abe', 'abe', 'em aberto → ' + txtV);
    // (05/10: o tique do mercado ja nao acende a etiqueta - agora chega 4 vezes por segundo e tapava o numero; o subtitulo diz 'ao segundo')
  }

  // ---------------------------------------------------------------- 05/10: OS NUMEROS AO VIVO
  // As posicoes de CRIPTO do torre.json (quantidade e o preco a que o ficheiro as marcou) x o preco AO VIVO da Binance
  // (bookTicker, o meio entre a melhor compra e a melhor venda, pela ligacao unica da pagina - t3b_ws.js): a diferenca mexe o
  // CAPITAL DA CASA e o EM ABERTO ao segundo, para cima e para baixo. O realizado (hoje, desde o inicio, o livro da mesa) so
  // muda quando uma operacao FECHA - esse nao se inventa. As accoes ficam no preco do ficheiro (nao ha fluxo gratis ao segundo).
  var AOVIVO = { pos: [], fluxos: {}, mid: {}, base: null, ult: 0, tPreco: 0, aberto: null, delta: 0 };
  // 16/10 20h: o livro de ofertas (t3b_holo.js) le o mesmo preco ao vivo de cada posicao real que o cartao 'em aberto' usa
  T3B.precoVivo = function (sym) { var m = AOVIVO.mid[String(sym || '')]; return (m > 0 && Date.now() - AOVIVO.tPreco < 30000) ? m : null; };
  function marcarAoVivo(T) {
    var r = obj(T.reactor), c = obj(r.conta), rc = casaReal(T);
    if (rc) {                                       // 10/10: a conta REAL - o em aberto e o que cada posicao vale a mais do que custou
      AOVIVO.base = { cap: rc.baseCap, abe: 0 };
      AOVIVO.pos = rc.pos.map(function (p) { return { sym: p.sym.replace(/USD$/, 'USDT'), qty: p.qty, ref: p.ref, ag: p.ag, nome: p.nome }; });
      AOVIVO.real = { pat: rc.cap, hoje: rc.hoje, ini: (rc.aportado != null ? rc.aportado : rc.inicial) };   // 12/10: os aportes nao sao ganho
      AOVIVO.posCasa = null;
      if (rc.conta) {                               // 22/11: a conta inteira ao segundo; o em aberto continua o das posicoes da casa
        AOVIVO.posCasa = AOVIVO.pos;
        AOVIVO.pos = rc.conta.ativos.slice();
        rc.pos.forEach(function (p) { var s2 = p.sym.replace(/USD$/, 'USDT'); if (!AOVIVO.pos.some(function (a) { return a.sym === s2; })) AOVIVO.pos.push({ sym: s2, qty: 0, ref: p.ag || p.ref, ag: p.ag }); });
        AOVIVO.base = { cap: rc.conta.tot, abe: 0 };
      }
    } else {
    AOVIVO.real = null;
    AOVIVO.base = { cap: Number(c.capital_escala), abe: Number(r.aberto_total_usd) };
    AOVIVO.pos = lista(r.posicoes).filter(function (p) { return p.cripto && isFinite(Number(p.qty)) && Number(p.agora) > 0; })
      .map(function (p) { return { sym: String(p.simbolo).replace(/USD$/, 'USDT'), qty: Number(p.qty), ref: Number(p.agora) }; });
    }
    if (!window.T3BBinance) return;
    // 16/10 (ele: "o valor em reais em tempo real"): o USDT/BRL da Binance ao segundo, so com a conta real (uma vez)
    if (AOVIVO.real && !AOVIVO.brlLigado) {
      AOVIVO.brlLigado = true;
      try { window.T3BBinance.assinar('usdtbrl@bookTicker', function (d) { d = d && d.data ? d.data : d; var b = Number(d && d.b), a = Number(d && d.a); if (b > 0 && a > 0) { AOVIVO.brl = (a + b) / 2; AOVIVO.tBrl = Date.now(); pintarReais(); } }); } catch (e) { }
    }
    var quer = {}; AOVIVO.pos.forEach(function (p) { quer[p.sym.toLowerCase() + '@bookTicker'] = p.sym; });
    Object.keys(AOVIVO.fluxos).forEach(function (f) { if (!quer[f]) { try { window.T3BBinance.largar(f); } catch (e) { } delete AOVIVO.fluxos[f]; } });
    Object.keys(quer).forEach(function (f) {
      if (AOVIVO.fluxos[f]) return; AOVIVO.fluxos[f] = 1;
      (function (sym) { window.T3BBinance.assinar(f, function (d) { AOVIVO.fonte = 'ws'; aoPreco(sym, d); }); })(quer[f]);
    });
  }
  function aoPreco(sym, d) {
    d = d && d.data ? d.data : d;
    var b = Number(d && d.b), a = Number(d && d.a); if (!(b > 0 && a > 0)) return;
    var midVelho = AOVIVO.mid[sym]; AOVIVO.mid[sym] = (a + b) / 2; AOVIVO.tPreco = Date.now();
    if (midVelho !== AOVIVO.mid[sym] && T3B.valorMudou) T3B.valorMudou(sym);   // 21/10 21h: um valor que mudou conta no pulso da torre
    var agora = performance.now(); if (agora - AOVIVO.ult < 250) return; AOVIVO.ult = agora;     // 4 vezes por segundo chega
    // 16/11 (MEDIDO na pagina: "pico +23,32" no Instrumento do dia com o dia a -0,24): no 1.o preco que chega (o do BTC), as moedas ainda
    // sem preco ao vivo (DASH, HYPE) contavam ao preco de COMPRA - o capital subia 23 US$ por um instante e o pico ficava gravado o dia
    // todo. Sem preco ao vivo, vale o preco do ficheiro (torre.json -> real.posicoes[].agora); so sem nenhum, o de compra.
    var dl = 0; AOVIVO.pos.forEach(function (p) { var m = AOVIVO.mid[p.sym] || p.ag; if (m) dl += p.qty * (m - p.ref); });
    AOVIVO.delta = dl;
    if (AOVIVO.base && isFinite(AOVIVO.base.cap)) quieto('cap', AOVIVO.base.cap + dl + (E.microPat || 0), 700);   // 30/10 17:4x: + o micro
    if (AOVIVO.real && AOVIVO.base && isFinite(AOVIVO.base.cap)) { E.capAgora = AOVIVO.base.cap + dl + (E.microPat || 0); if (Date.now() - (AOVIVO.tReais || 0) > 1000) { AOVIVO.tReais = Date.now(); pintarReais(); } }   // 16/10: os reais ao segundo
    if (AOVIVO.real && AOVIVO.base && isFinite(AOVIVO.base.cap)) {      // 10/10 19:0x: no real, HOJE e DESDE O INICIO tambem ao segundo
      var vr = vivosDoReal(AOVIVO.base.cap + dl, AOVIVO.real);
      if (vr && vr.dia != null) quietoCls('dia', 'n_dia', vr.dia);
      if (vr && vr.ini != null) { quietoCls('ini', 'n_ini', vr.ini); T3B.estado.realIni = vr.ini; }   // 15/10: o velocimetro mostra o mesmo
      if (vr && vr.dia != null) tocarSerieReal(T3B.estado.T, vr.dia);                                    // 10/10 21:3x: o trilho real ao segundo
    }
    AOVIVO.aberto = AOVIVO.base && isFinite(AOVIVO.base.abe) ? AOVIVO.base.abe + dl : null;
    if (AOVIVO.posCasa) {                             // 22/11: com a conta inteira, o em aberto = as posicoes da casa contra a compra
      var da = 0; AOVIVO.posCasa.forEach(function (p) { var m = AOVIVO.mid[p.sym] || p.ag; if (m) da += p.qty * (m - p.ref); });
      AOVIVO.aberto = da;
    }
    T3B.estado.realAberto = AOVIVO.real ? AOVIVO.aberto : null;   // 16/10: o Instrumento do dia (reactor.js) le o mesmo em aberto
    if (AOVIVO.aberto != null) { var bx = $('bx_abe'); txt(bx, sinal(AOVIVO.aberto, 2) + ' US$'); if (bx) bx.className = cls(AOVIVO.aberto); }
    pintarAberto(true);
  }
  // 15/10 (ele: "o instrumento do dia nao atualiza em tempo real"): se o fluxo da Binance nao trouxer preco em 10 s (a porta
  // bloqueada na rede movel, o websocket caido), a pagina pede o livro a Binance de 5 em 5 s - o hoje, o em aberto, o desde o
  // inicio e o velocimetro continuam a mexer. A API publica de dados (data-api.binance.vision) aceita pedidos de qualquer pagina.
  // <rest-puro>
  function midsDoRest(lista) {
    var m = {};
    (Array.isArray(lista) ? lista : []).forEach(function (x) {
      var b = Number(x && x.bidPrice), a = Number(x && x.askPrice);
      if (x && x.symbol && b > 0 && a > 0 && isFinite(b) && isFinite(a)) m[String(x.symbol)] = { b: b, a: a };
    });
    return m;
  }
  // </rest-puro>
  // 16/10 (ele: "embaixo do capital da casa em dolar, o valor em reais em tempo real"): o capital x o USDT/BRL. PURA: textoReais.
  // <reais-puro>
  function textoReais(capUsd, brl) {
    capUsd = Number(capUsd); brl = Number(brl);
    if (!(capUsd > 0) || !(brl > 0) || !isFinite(capUsd) || !isFinite(brl)) return '';
    var v = Math.round(capUsd * brl * 100) / 100, ip = Math.floor(v), dec = Math.round((v - ip) * 100);
    var s = String(ip).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    return '≈ R$ ' + s + ',' + (dec < 10 ? '0' : '') + dec;
  }
  // </reais-puro>
  var LEG_CAP = '';
  // 16/10 20h (ele: "porque a conversao em reais nao aparece em alguns navegadores?"): os reais so apareciam se o PROPRIO navegador
  // chegasse a Binance (o websocket na porta 9443 ou o livro publico) - numa rede ou num navegador que bloqueia a Binance, nunca. Agora,
  // sem a cotacao do navegador (ou com ela parada ha mais de 2 min), vale a do torre.json (real.usdt_brl, o servidor da torre pede-a
  // junto com os precos das posicoes): os reais aparecem em qualquer navegador.
  function cotacaoBrl() {
    if (AOVIVO.brl > 0 && Date.now() - (AOVIVO.tBrl || 0) < 120000) return { v: AOVIVO.brl, fonte: 'ao segundo (Binance, par USDTBRL)' };
    var s = Number(obj(E.T && E.T.real).usdt_brl);
    return s > 0 ? { v: s, fonte: 'da torre (Binance, par USDTBRL, de 15 em 15 s)' } : null;
  }
  function pintarReais() {
    var el = $('n_cap_s'); if (!el || !AOVIVO.real) return;
    var cb = cotacaoBrl(), r = cb ? textoReais(E.capAgora, cb.v) : '';
    txt(el, LEG_CAP);                                    // 21/10: os reais passaram para o cartao proprio, ao lado (amarelo)
    var vb = $('n_brl'), sb = $('n_brl_s');
    if (vb) txt(vb, r ? r.replace('≈ R$ ', '') : '—');
    if (sb) txt(sb, cb ? 'USDT a R$ ' + Number(cb.v).toFixed(3).replace('.', ',') + (cb.fonte.indexOf('segundo') >= 0 ? ' · ao segundo' : ' · de 15 em 15 s') : 'sem cotação do real ainda');
    if (r && vb) vb.parentNode.title = 'o capital da casa em reais: USDT a R$ ' + Number(cb.v).toFixed(3) + ' ' + cb.fonte;
  }
  var REST_URL = 'https://data-api.binance.vision/api/v3/ticker/bookTicker?symbols=', REST_EM_VOO = false, BRL_EM_VOO = false;
  setInterval(function () {      // 16/10: sem o fluxo do USDT/BRL ha 30 s, o livro publico
    if (BRL_EM_VOO || !AOVIVO.real || !window.fetch || (AOVIVO.tBrl && Date.now() - AOVIVO.tBrl < 30000)) return;
    BRL_EM_VOO = true;
    fetch(REST_URL + encodeURIComponent('["USDTBRL"]'), { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : []; })
      .then(function (lista) { var m = midsDoRest(lista); if (m.USDTBRL) { AOVIVO.brl = (m.USDTBRL.a + m.USDTBRL.b) / 2; AOVIVO.tBrl = Date.now(); pintarReais(); } })
      .catch(function () { })
      .then(function () { BRL_EM_VOO = false; });
  }, 5000);
  setInterval(function () {
    if (REST_EM_VOO || !AOVIVO.pos.length || !window.fetch || Date.now() - AOVIVO.tPreco < 10000) return;
    var syms = AOVIVO.pos.map(function (p) { return p.sym; });
    REST_EM_VOO = true;
    fetch(REST_URL + encodeURIComponent(JSON.stringify(syms)), { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : []; })
      .then(function (lista) {
        var m = midsDoRest(lista), ks = Object.keys(m);
        ks.forEach(function (s, i) { if (i === ks.length - 1) AOVIVO.ult = 0; aoPreco(s, m[s]); });
        if (ks.length) AOVIVO.fonte = 'rest';
      })
      .catch(function () { })
      .then(function () { REST_EM_VOO = false; });
  }, 5000);
  // (10/10 19:0x) o mesmo, e a cor segue o sinal (o hoje pode passar de verde a vermelho ao segundo)
  function quietoCls(chave, id, valor) { quieto(chave, valor, 700); var el = $(id), c = cls(valor); if (el) el.className = 'v vivo' + (c ? ' ' + c : ''); }
  // o numero desliza para o valor novo SEM piscar a celula (o mercado mexeu, nao um funcionario)
  function quieto(chave, valor, dur) { var v = VIVOS[chave]; if (!v || !isFinite(valor) || v.para === valor) return; v.de = v.actual == null ? v.para : v.actual; v.para = valor; v.t0 = performance.now(); v.dur = dur || 700; }
  // 05/10 (ele: "orgaos prontos nao pode ser isso, quero que seja algo como novas evolucoes... o quanto fez de evolucao no dia
  // e quanto pretende fazer nas proximas horas; importante que esse numero sempre va aumentando"): o TOTAL de avaliacoes de genes
  // desde sempre (so sobe), o que entrou HOJE (as geracoes de hoje, hora de Brasilia) e a previsao das proximas 3 h pelo ritmo das
  // ultimas 6 h. (As fontes - Instagram, YouTube, noticias, GitHub - entram quando ele confirmar a conta: OBRA_9 ponto 5.)
  function brtDia(ms) { return new Date(ms - 3 * 3600000).toISOString().slice(0, 10); }
  // <idade-puro>
  // 16/11 (ele: "tudo que tem ali no site da torre ta desatualizado"). PURAS (sala/testes_t3b_idade.js).
  // textoProxima: uma hora FUTURA para o ecra - 'HH:MM' se for hoje (Brasilia), 'DD/MM HH:MM' se for outro dia; passada ou lixo: ''.
  function textoProxima(ms, agoraMs) {
    ms = Number(ms); agoraMs = Number(agoraMs);
    if (!isFinite(ms) || !isFinite(agoraMs) || ms < agoraMs) return '';
    var b = new Date(ms - 3 * 3600000).toISOString(), hoje = new Date(agoraMs - 3 * 3600000).toISOString().slice(0, 10);
    return (b.slice(0, 10) === hoje ? '' : b.slice(8, 10) + '/' + b.slice(5, 7) + ' ') + b.slice(11, 16);
  }
  // desdeDoItem: desde quando uma pendencia existe - a data mais antiga do item (os pedidos dele 'id@AAAA-MM-DDTHH:MM', criado_em,
  // proposta_em, o que o sector disse) em 'DD/MM'; sem data nenhuma: ''. A lista tinha 715 itens de setembro e outubro sem data.
  function desdeDoItem(x) {
    if (!x || typeof x !== 'object') return '';
    var ds = [], rx = /(20\d\d)-(\d\d)-(\d\d)/;
    var poe = function (s) { var m = rx.exec(String(s || '')); if (m) ds.push(m[1] + m[2] + m[3]); };
    (Array.isArray(x.pedidos) ? x.pedidos : []).forEach(poe);
    poe(x.criado_em); poe(x.proposta_em); poe(x.confirmado_desde); poe(x.sector_diz && x.sector_diz.quando);
    if (!ds.length) return '';
    ds.sort(); var p = ds[0];
    return p.slice(6, 8) + '/' + p.slice(4, 6);
  }
  // </idade-puro>
  // 05/10 21:4x (ele confirmou: "sim, de todos os canais que a gente evolui e consulta"): /evolucao.json (mercado/evolucao_canais.py)
  // - genes + pesquisa + agentes (YouTube...) + Instagram + prints + ideias + GitHub, num total que so sobe; o detalhe por canal
  // fica no title do cartao. Sem a rota (servidor antigo), vale o calculo so dos genes (abaixo).
  var NOME_CANAL = { genes: 'genes', pesquisa: 'pesquisa', agentes: 'YouTube e agentes', instagram: 'Instagram', prints: 'prints', ideias: 'ideias', github: 'GitHub' };
  function aplicarEvolucao(d) {
    if (!d || d.total == null || d.erro) return;
    E.evo = d;
    if (d.balde) T3B.emit('balde', d.balde);       // 21/10: o laboratorio, o livro e o radar mostram o balde
    // 21/10 (ele: "a torre so engorda, nada vira musculo"): o cartao passa a contar MUSCULO - sinais conferidos pelo juiz contra o
    // preco (so sobe, mas so com o que foi testado de verdade); por baixo, os de hoje, o balde, as fontes provadas e o conselho.
    var musculo = d.medida === 'musculo';
    // 21/10 20h (ele: "o musculo esta zerado e nao mostra nada ha um tempo"): o numero = conferidos AO VIVO + conferidos pelo juiz no
    // PASSADO (as torneiras com historia, o ultimo ano, a mesma regua); por baixo, separados, e a hora da proxima conferencia ao vivo
    var hi = obj(d.historico), totM = (Number(d.total) || 0) + (Number(hi.conferidos) || 0);
    // 16/11 (MEDIDO: a 'proxima conferencia' era de 22/10 e a dica escrevia '23:14 de amanha' - todo o dia que nao fosse hoje virava
    // "amanha"): passada, nao se escreve; de outro dia, com a data (mercado/torre_vivo.proxima_conferencia ja so da o futuro)
    var pcf = d.proxima_conferencia ? new Date(d.proxima_conferencia) : null, pcfTxt = textoProxima(pcf ? pcf.getTime() : NaN, Date.now());
    numeroVivo('org', 'c_org', 'n_org', musculo ? totM : d.total, function (v) { return fmt(v, 0); }, 'up', musculo ? 'músculo' : 'evolução');
    txt($('n_org_s'), musculo
      ? 'ao vivo ' + fmt(d.total, 0) + (Number(d.total) ? ' (hoje +' + fmt(d.hoje, 0) + ')' : (pcfTxt ? ' · 1.ª às ' + pcfTxt : '')) + ' · histórico ' + fmt(hi.conferidos || 0, 0) + ' em ' + fmt(hi.dias || 0, 0) + ' d · ' + fmt(d.no_balde, 0) + ' no balde · provadas ' + fmt(d.provadas, 0) + ' (histórico ' + lista(hi.provadas_estaveis).length + ')'
      : 'hoje +' + fmt(d.hoje, 0) + ' · próximas 3 h ≈ +' + fmt(d.proximas_3h, 0));
    txt($('bx_hoje'), '+' + fmt(d.hoje, 0));
    var pc = obj(d.por_canal_hoje), det = Object.keys(pc).sort(function (a, b) { return pc[b] - pc[a]; }).map(function (k) { return (NOME_CANAL[k] || k) + ' +' + fmt(pc[k], 0); }).join(' · ');
    var c = $('c_org'); if (c) c.title = (musculo ? 'sinais conferidos pelo juiz contra o preço. Ao vivo: ' + fmt(d.total, 0) + (det ? ' (hoje: ' + det + ')' : '') + (pcfTxt ? ' · próxima conferência ' + pcfTxt : '') + (d.conferencias_atrasadas ? ' · ' + fmt(d.conferencias_atrasadas, 0) + ' sinais com o prazo vencido ainda sem conferência' : '') + ' · no passado (' + (hi.de || '?') + ' a ' + (hi.ate || '?') + '): ' + fmt(hi.conferidos || 0, 0) + ' de ' + fmt(hi.fontes || 0, 0) + ' torneiras; melhores: ' + lista(hi.melhores).map(function (m) { return m.fonte + ' h' + m.horizonte_d + ' t=' + m.t + (m.estavel ? ' estável' : ''); }).join(', ') : 'evolução de hoje por canal: ' + det + ' · total desde sempre (só sobe): ' + fmt(d.total, 0));
  }
  function pintarEvolucao(T) {
    if (E.evo) return;
    var ex = obj(T.extremis), gs = lista(ex.geracoes), hoje = brtDia(Date.now()), agora = Date.now(), hojeN = 0, hojeR = 0, ult6 = 0;
    gs.forEach(function (g) { var ms = epoch(g.quando); if (!ms) return; if (brtDia(ms) === hoje) { hojeN += Number(g.avaliados) || 0; hojeR += Number(g.robustos) || 0; } if (agora - ms < 6 * 3600000) ult6 += Number(g.avaliados) || 0; });
    numeroVivo('org', 'c_org', 'n_org', ex.n_avaliacoes, function (v) { return fmt(v, 0); }, 'up', 'evolução');
    txt($('n_org_s'), 'hoje +' + fmt(hojeN, 0) + ' (' + fmt(hojeR, 0) + ' robustos) · próximas 3 h ≈ +' + fmt(Math.round(ult6 / 6 * 3), 0));
    txt($('bx_hoje'), '+' + fmt(hojeN, 0));
  }

  // 05/10 22:xx (ele: "as escritas que ficam ali embaixo [dos numeros] vao ficar em carrossel tambem"): cada linha que nao cabe corre
  // de um lado ao outro e volta (so a que nao cabe; medido de 2 em 2 s)
  // 16/11 (ele: "tao pesados, travando demais"). MEDIDO (tracing, torre parada): 56 recalculos de estilo por SEGUNDO, 70% deles sem
  // ninguem a pedi-los - eram estas legendas: a animacao CSS 'vaivem' tinha var(--falta) nos keyframes, e uma animacao com variavel nao
  // vai para o compositor - o browser refazia o estilo (e as camadas) de 6 elementos a 60 q/s no fio principal, por cima do relogio de
  // 20 q/s da pagina. Agora e a mesma ida e volta (0-12% parada, 88-100% parada, vai e volta) numa Web Animation com os pixeis escritos:
  // o compositor anima-a sozinho. So se refaz quando a distancia muda (o texto mudou de tamanho). PURA a parte das contas: passosVaivem.
  // <vaivem-puro>
  function passosVaivem(falta) {
    var x = 'translateX(' + (-Math.round(Number(falta) || 0)) + 'px)';
    return [{ transform: 'translateX(0px)', offset: 0, easing: 'ease-in-out' }, { transform: 'translateX(0px)', offset: 0.12, easing: 'ease-in-out' },
      { transform: x, offset: 0.88, easing: 'ease-in-out' }, { transform: x, offset: 1 }];
  }
  function duracaoVaivem(falta) { return Math.max(6, Math.round((Number(falta) || 0) / 18) + 4) * 1000; }
  // </vaivem-puro>
  function vaivem(s, falta) {
    var k = Math.round(falta) + '|' + duracaoVaivem(falta);
    if (s._vv && s._vvK === k) return;
    if (s._vv) { try { s._vv.cancel(); } catch (e) { } s._vv = null; }
    s._vvK = k; s.classList.remove('corre');
    if (calmo || !s.animate) return;
    s._vv = s.animate(passosVaivem(falta), { duration: duracaoVaivem(falta), iterations: Infinity, direction: 'alternate' });
  }
  function semVaivem(s) { if (s._vv) { try { s._vv.cancel(); } catch (e) { } s._vv = null; } s._vvK = ''; s.classList.remove('corre'); }
  setInterval(function () {
    if (document.hidden) return;
    Array.prototype.forEach.call(document.querySelectorAll('.casa .s'), function (s) {
      var cel = s.parentElement; if (!cel) return;
      var falta = Math.ceil(s.scrollWidth - (cel.clientWidth - 32));
      if (falta > 4) vaivem(s, falta); else semVaivem(s);
    });
  }, 2000);

  // ---------------------------------------------------------------- HUD
  function pintarHUDEstrutura() {
    var d = E.EST; if (!d) return;
    var ands = lista(d.andares), obras = ands.filter(function (a) { return a.obra === 'em_obras'; }).length;
    txt($('b_andares'), ands.length + ' · ' + (ands.length - obras) + ' hab · ' + obras + ' obras');
    var pt = obj(obj(d.predio).totais), ce = obj(pt.censo_especies);
    var censo = pt.censo || obj(d.totais).peoes;
    txt($('b_func'), fmt(censo, 0) + ' · ' + (pt.funcionarios || lista(d.programas).length) + ' prog.');
    var b = $('b_func_c');
    if (b) b.title = fmt(censo, 0) + ' funcionários no censo = ' + Object.keys(ce).map(function (k) { return fmt(ce[k], 0) + ' ' + k + (ce[k] === 1 ? '' : 's'); }).join(' + ') +
      '. Destes, ' + (pt.funcionarios || 0) + ' são PROGRAMAS do registo: os que escrevem ficheiros e por isso acendem os cartões ao segundo. Algoritmos e regras trabalham dentro deles.' +
      (pt.censo_retirados ? ' Fora do censo: ' + fmt(pt.censo_retirados, 0) + ' fichas da frota grátis RETIRADAS (13/11, a frota foi desligada; o trabalho que chega ao dinheiro passou ao Claude: Haiku e Sonnet).' : '');
    var maus = lista(d.programas).filter(function (p) { return p.estado === 'erro'; });
    estadoBase = maus.length ? (maus.length + ' em erro: ' + maus.slice(0, 2).map(function (p) { return limpo(p.curto || p.id); }).join(', ')) : 'torre de pé';
    // 05/10 22:xx (ele: "a parte '3 em erro' sai, fica so a luz vermelha quando tiver algum erro e verde quando ok"): o texto saiu do
    // cabecalho (t3b.css #b_estado). 09/10: a COR e a dica da luz sao do radar da S.H.I.E.L.D. (t3b_holo.pintarLegendaRadar) - uma
    // fonte so, para a luz e o radar nunca discordarem.
  }
  var estadoBase = '';
  function pintarHUDTorre(T) {
    txt($('b_fase'), String(T.fase || '—'));
    var org = obj(T.orgaos), prox = obj(org.proximo);
    txt($('b_prox'), prox.nome ? (String(prox.nome).replace('Tesouraria-', '') + ' em ' + fmt(prox.em_min, 0) + ' min') : '—');
    var j = obj(T.jarvis); txt($('b_portao'), j.portao ? String(j.portao) : '—');
    barra('jb_ses', 'jt_ses', j.sessao_pct, 'cota'); barra('jb_sem', 'jt_sem', j.semana_pct, 'cota');
  }
  var ultimaCota = {};
  function barra(idBarra, idTexto, pct, chave) {
    var el = $(idBarra), b = $(idTexto); if (!el || pct == null) return;
    var i = el.firstChild; if (i) i.style.width = Math.max(0, Math.min(100, pct)) + '%';
    var s = fmt(pct, 0) + '%';
    if (ultimaCota[idBarra] != null && ultimaCota[idBarra] !== s) T3B.creditar(chave, 'cota ' + s);
    ultimaCota[idBarra] = s;
    txt(b, s);
  }
  // BRT e NY sao RELOGIOS: andam ao segundo. Ao lado do estado conta-se a IDADE do dado - diz quando chegou, nao finge.
  function relogio() {
    var a = new Date(), hora = function (tz) { try { return a.toLocaleTimeString('pt-PT', { timeZone: tz, hour12: false }); } catch (e) { return '—'; } };
    txt($('b_brt'), hora('America/Sao_Paulo')); txt($('b_ny'), hora('America/New_York'));
    var s = E.idadeT ? Math.max(0, Math.round((Date.now() - E.idadeT) / 1000)) : null;
    txt($('b_estado'), (estadoBase || 'a ligar…') + (s == null ? '' : ' · dado há ' + (s < 90 ? s + ' s' : Math.round(s / 60) + ' min')));
    pintarAberto(true);
    pintarRodapeCartoes();
  }

  // a fita de cotacoes: as posicoes abertas com o preco VIVO (o reactor guarda o ultimo preco da Binance ancorado)
  var fitaAss = '';
  var NOME_CRIPTO = { BTC: 'Bitcoin', ETH: 'Ethereum', SOL: 'Solana', AAVE: 'Aave', DOT: 'Polkadot', ONDO: 'Ondo', UNI: 'Uniswap', PAXG: 'PAX Gold',
    BCH: 'Bitcoin Cash', XRP: 'XRP', ADA: 'Cardano', DOGE: 'Dogecoin', LINK: 'Chainlink', AVAX: 'Avalanche', LTC: 'Litecoin', BNB: 'BNB', TRX: 'Tron',
    XLM: 'Stellar', ATOM: 'Cosmos', NEAR: 'Near', APT: 'Aptos', ARB: 'Arbitrum', OP: 'Optimism', SUI: 'Sui', HBAR: 'Hedera', FIL: 'Filecoin',
    ETC: 'Ethereum Classic', MATIC: 'Polygon', POL: 'Polygon', SHIB: 'Shiba Inu', PEPE: 'Pepe', TON: 'Toncoin', ICP: 'Internet Computer', ALGO: 'Algorand',
    MKR: 'Maker', CRV: 'Curve', LDO: 'Lido', INJ: 'Injective', RNDR: 'Render', RENDER: 'Render', FET: 'Fetch.ai', TIA: 'Celestia', SEI: 'Sei', WLD: 'Worldcoin',
    ENA: 'Ethena', JUP: 'Jupiter', PYTH: 'Pyth', HYPE: 'Hyperliquid', TAO: 'Bittensor', USDT: 'Tether', USDC: 'USD Coin' };
  function pintarFita(T) {
    var el = $('fita_mov'); if (!el) return;
    var pos = lista(obj(obj(T || E.T).reactor).posicoes), vivos = {};
    try { if (window.__md && window.__md.S && window.__md.S.cr) vivos = window.__md.S.cr; } catch (e) { }
    // 05/10 22:xx (ele: "o carrossel dos valores no cabecalho tem que falar o nome todo do activo e nao so a sigla"): o nome inteiro
    // (as accoes trazem-no no torre.json; as cripto pelo dicionario NOME_CRIPTO) + a sigla; o preco e o P&L das cripto AO VIVO
    // (AOVIVO, o mesmo bookTicker que mexe o "em aberto")
    var pecas = pos.map(function (p) {
      var s = String(p.simbolo || ''), c = obj(vivos[s]), base = s.replace(/USDT?$/, ''), mid = AOVIVO.mid[base + 'USDT'];
      var preco = p.cripto && mid && Date.now() - AOVIVO.tPreco < 15000 ? mid : (c.bin != null && c.basis != null) ? (c.bin + c.basis) : Number(p.agora);
      var pnl = Number(p.pnl_aberto_usd), pct = Number(p.pnl_aberto_pct), ent = Number(p.entrada), q = Number(p.qty);
      if (p.cripto && mid && isFinite(ent) && ent > 0 && isFinite(q)) { pnl = (preco - ent) * q; pct = (preco / ent - 1) * 100 * (q < 0 ? -1 : 1); }
      var k = cls(pnl), nome = p.cripto ? (NOME_CRIPTO[base] || base) : limpo(p.nome || s);
      return '<span><u>' + escH(nome) + ' <small>' + escH(base) + '</small></u>' + (isFinite(preco) ? fmt(preco, preco > 100 ? 2 : 4) : '—') +
        '<i class="' + k + '">' + (isFinite(pct) ? sinal(pct, 2) + '%' : '') + '</i><i class="' + k + '">' + (isFinite(pnl) ? sinal(pnl, 2) + ' US$' : '') + '</i></span>';
    });
    if (!pecas.length) pecas = ['<span><u>sem posições abertas</u></span>'];
    var html = pecas.join('') + pecas.join('');
    if (html === fitaAss) return;
    fitaAss = html; el.innerHTML = html; FITA.meia = 0;
  }
  // 04/10 (obra 4, medido por processo do Chrome): a fita a correr por CSS (40 s, infinita) obrigava o compositor a refazer o
  // ecra inteiro a cada vsync, para sempre (60 vezes por segundo no ecra dele) - o processo da GPU nunca descansava. Agora anda
  // pelo relogio da pagina (t3b_ritmo.js, ~20 quadros/s): a mesma velocidade (metade da largura em 40 s, ~25 px/s = ~1,2 px por
  // quadro, a vista igual) e o compositor so trabalha quando ela anda.
  var FITA = { x: 0, meia: 0, t: 0 };
  function passoFita(agora) {
    var el = $('fita_mov'); if (!el || calmo) return;
    if (!FITA.meia) FITA.meia = el.scrollWidth / 2;          // (uma leitura de layout so quando o conteudo muda)
    var dt = FITA.t ? Math.min(0.25, (agora - FITA.t) / 1000) : 0; FITA.t = agora;
    if (FITA.meia < 10) return;
    FITA.x = (FITA.x + dt * FITA.meia / 40) % FITA.meia;
    el.style.transform = 'translate3d(' + (-FITA.x).toFixed(1) + 'px,0,0)';
  }

  // ---------------------------------------------------------------- enxame (S.H.I.E.L.D.)
  function aplicarEnxame(d) {
    if (!d) return;
    var ass = (d.batimento && d.batimento.seq) + '|' + d.t_iso;
    if (E.ENX && E.ENX._ass === ass) return;
    d._ass = ass; E.ENX = d;
    pintarBarraTurnos(d);
    T3B.emit('enxame', d);
  }

  // 04/10 (obra 4, t07 dele): a barra do topo com os 7 numeros dos turnos - registados, em turno, a trabalhar agora, a evoluir,
  // faltaram ao turno, consertos de hoje feitos sozinhos, avarias abertas (obra 2: sala/enxame.json -> pessoal.turnos.barra).
  // Cada numero e um conta-quilometros e, quando muda, acende o cartao de quem o produz.
  var CHAVE_DA_BARRA = { registados: 'turnos', em_turno: 'turnos', a_trabalhar_agora: 'turnos', a_evoluir: 'turnos', faltaram: 'turnos', consertos_sozinhos: 'consertos', avarias_abertas: 'avarias' };
  function pintarBarraTurnos(d) {
    var tb = obj(obj(d.pessoal).turnos), barra = lista(tb.barra);
    barra.forEach(function (x) {
      var el = $('bt_' + x.id + '_v'); if (!el || x.valor == null) return;
      var v = fmt(x.valor, 0);
      if (odometro(el, v)) { var c = $('bt_' + x.id); if (c && c.animate && !calmo) c.animate([{ color: '#ffdc6a' }, { color: 'inherit' }], { duration: 1200 }); T3B.creditar(CHAVE_DA_BARRA[x.id] || 'turnos', String(x.rotulo || x.id) + ' → ' + v); }
      if (x.id === 'faltaram' || x.id === 'avarias_abertas') el.className = 'num ' + (x.valor > 0 ? 'mau' : 'ok');
      var c2 = $('bt_' + x.id); if (c2) c2.title = String(x.rotulo || x.id) + ': ' + v + (tb.t_iso ? ' · medido ' + String(tb.t_iso).slice(11, 16) : '') + (x.id === 'em_turno' && tb.carga_horaria_pct != null ? ' · carga horária ' + fmt(tb.carga_horaria_pct, 1) + '%' : '');
    });
  }

  // ---------------------------------------------------------------- ALERTAS (03/10): o que a escada inteira nao resolveu
  // O FORMATO (o mesmo que mercado/conserto.py escreve em sala/alertas.json e dados/enxame/alertas.json):
  //   { "t_iso": "...", "regra": "...", "alertas": [ { "id", "funcionario" (id do programa), "andar", "tipo", "sev_agora"
  //     ("vermelho"|"amarelo"|"sem_vigia"), "aberto_em" (ISO), "fechado_ts" (epoch s, quando a escada desistiu),
  //     "tentativas" (n), "ultimo_modelo" ("haiku"|"sonnet"|"opus"), "o_que_falhou" (texto), "prova" (texto) } ] }
  // Sem ficheiro, ou com "alertas": [] -> nada aparece. Um alerta por funcionario (o mais recente). Tudo o que falte
  // fica a "—": a pagina nunca inventa um numero.
  function aplicarAlertas(d) {
    var A = d && typeof d === 'object' ? d : { alertas: [] };
    A.alertas = lista(A.alertas).filter(function (a) { return a && typeof a === 'object' && a.funcionario; }).map(function (a, i) { if (!a.id) a.id = 'al' + i + ':' + a.funcionario; return a; });
    var ass = A.alertas.map(function (a) { return a.id + ':' + a.sev_agora + ':' + a.tentativas + ':' + a.fechado_ts; }).join('|');
    if (E.ALERTAS && E.ALERTAS._ass === ass) return;
    A._ass = ass; E.ALERTAS = A;
    var b = $('b_alertas'); if (b) { txt(b, A.alertas.length ? A.alertas.length + ' por resolver' : 'nenhum'); b.className = A.alertas.length ? 'mau' : ''; }
    txt($('pc_alertas'), String(A.alertas.length));
    T3B.emit('alertas', A);
  }
  T3B.alertaDetalhe = function (al) {
    var p = $('alerta_det'), c = $('ad_corpo'); if (!p || !c) return;
    var A = E.ALERTAS || { alertas: [] };
    if (!al) {                                             // a lista inteira (clique no HUD)
      txt($('ad_tit'), A.alertas.length ? A.alertas.length + ' alerta(s) por resolver' : 'sem alertas');
      c.innerHTML = A.alertas.length ? '<div class="lista">' + A.alertas.map(function (a) { var q = T3B.quem(a.funcionario); return '<div data-id="' + escH(a.id) + '">⚠ <b>' + escH(limpo(q ? q.nome : a.funcionario)) + '</b> · and. ' + escH(a.andar != null ? a.andar : '?') + ' · ' + escH(cortar(limpo(a.o_que_falhou || a.tipo || ''), 70)) + '</div>'; }).join('') + '</div>'
        : '<p style="color:var(--mute)">A escada de conserto (3 tentativas por passo, Haiku → Sonnet → Opus alto) não deixou nada por resolver. O ficheiro sala/alertas.json está vazio ou não existe — e é assim que deve estar.</p>';
      p.hidden = false; return;
    }
    var q = T3B.quem(al.funcionario), and = andarPorN[al.andar] || {};
    var ha = al.fechado_ts ? haQuanto(Date.now() - Number(al.fechado_ts) * 1000) : (al.aberto_em ? haQuanto(Date.now() - epoch(al.aberto_em)) : '—');
    var desde = al.aberto_em ? haQuanto(Date.now() - epoch(al.aberto_em)) : '—';
    var passos = ['haiku', 'sonnet médio', 'sonnet alto', 'opus médio', 'opus alto'], ult = String(al.ultimo_modelo || '').toLowerCase(), idx = /opus/.test(ult) ? 4 : /sonnet/.test(ult) ? 2 : /haiku/.test(ult) ? 0 : -1;
    txt($('ad_tit'), '⚠ ' + (q ? q.nome : al.funcionario));
    c.innerHTML = '<div style="color:var(--mute)">' + escH(q ? (q.cargo || q.titulo || '') : '') + '</div>' +
      '<div class="l"><u>o que falhou</u><span>' + escH(limpo(al.o_que_falhou || al.tipo || 'sem descrição')) + '</span>' +
      '<u>prova do vigia</u><span>' + escH(limpo(al.prova || 'sem prova escrita')) + '</span>' +
      '<u>andar</u><span>' + escH(al.andar != null ? al.andar + ' · ' + (and.nome || '') : '—') + '</span>' +
      '<u>estado agora</u><span style="color:' + (al.sev_agora === 'vermelho' ? 'var(--mau)' : 'var(--am)') + '">' + escH(al.sev_agora || '—') + '</span>' +
      '<u>aberto há</u><span>' + escH(desde) + (al.aberto_em ? ' · ' + escH(String(al.aberto_em).slice(0, 16).replace('T', ' ')) : '') + '</span>' +
      '<u>a escada desistiu há</u><span>' + escH(ha) + '</span>' +
      '<u>tentativas</u><span>' + escH(al.tentativas != null ? al.tentativas : '—') + (al.ultimo_modelo ? ' · a última com ' + escH(al.ultimo_modelo) : '') + '</span>' +
      '<u>id do caso</u><span class="mono" style="font-size:10px">' + escH(al.id) + '</span></div>' +
      '<div class="escada">' + passos.map(function (s, i) { return '<span class="' + (i <= idx ? 'feito' : '') + '">' + escH(s) + '</span>'; }).join('') + '</div>' +
      '<p style="color:var(--mute);font-size:11px;margin:8px 0 0">A escada inteira de conserto (3 tentativas por passo, do Haiku ao Opus alto) não resolveu e o vigia continua a não dar verde. É contigo: ' +
      (al.andar != null ? '<button type="button" class="ad-and" data-n="' + escH(al.andar) + '" style="background:none;border:1px solid var(--ouro-dk);border-radius:8px;color:var(--ouro);padding:2px 8px;cursor:pointer;font:inherit">puxar a gaveta do andar ' + escH(al.andar) + '</button>' : '') + '</p>';
    p.hidden = false;
  };
  T3B.on('alertaDetalhe', T3B.alertaDetalhe);
  document.addEventListener('click', function (ev) {
    var t = ev.target;
    if (t.closest && t.closest('#b_alertas_c')) { T3B.alertaDetalhe(null); return; }
    if (t.closest && t.closest('#ad_fx')) { $('alerta_det').hidden = true; return; }
    var li = t.closest && t.closest('#alerta_det .lista div'); if (li) { var al = lista(E.ALERTAS && E.ALERTAS.alertas).filter(function (a) { return a.id === li.dataset.id; })[0]; if (al) T3B.alertaDetalhe(al); return; }
    var ba = t.closest && t.closest('#alerta_det .ad-and'); if (ba) { T3B.abrirAndar(Number(ba.dataset.n), true); return; }
  });

  // ---------------------------------------------------------------- ordens: quem responde por cada uma
  // <ordens-puro>
  // 01/01/2027 (pedido nº 1: "A torre não é só pra bonito: é pra ser mais fácil delegar e dizer quem é responsável pelo quê"). As abertas primeiro, da mais nova à mais velha; as acabadas das
  // últimas 24 h no fim. Na cópia pública não vem o resumo (mercado/setor_ordens.py: publico), e a linha aparece sem ele.
  function linhasOrdens(d, max) {
    var L = ((d && d.ordens) || []).filter(function (x) { return x && x.id && x.estado !== 'junto com outra'; }), ab = function (x) { return x.estado === 'aberta'; };
    return L.filter(ab).concat(L.filter(function (x) { return !ab(x); })).slice(0, max || 40).map(function (x) {
      return { id: x.id, hora: x.hora || '', de: x.de || '', quem: x.quem || 'SEM RESPONSÁVEL', resp: [x.gerente, x.setor].filter(Boolean).join(', '), andar: x.andar || '', n: x.n || null, espera: x.espera || '',
        estado: x.falta_de ? 'à espera de ' + x.falta_de : x.estado || '', classe: x.passou === false || !x.quem ? 'mal' : !ab(x) ? 'ok' : x.falta_de ? 'fora' : 'ab', resumo: x.resumo || '' };
    });
  }
  function cabecaOrdens(d) {
    if (!d || !d.ordens) return '';
    var q = d.por_quem || {}, p = Object.keys(q).sort(function (a, b) { return q[b] - q[a]; }).map(function (k) { return k + ' ' + q[k]; }).join(' · ');
    return d.abertas + (d.abertas === 1 ? ' aberta' : ' abertas') + (p ? ' · ' + p : '') + (d.sem_responsavel ? ' · ' + d.sem_responsavel + ' SEM RESPONSÁVEL' : '');
  }
  // </ordens-puro>
  var ORD = { ass: '' };
  function aplicarOrdens(d) {
    E.ORD = d; var cx = $('or_lista'), bl = $('bl_ords'); if (!cx || !bl) return;
    var L = linhasOrdens(d, 40), s = obj(d && d.setor); bl.hidden = !L.length;
    txt($('or_kn'), cabecaOrdens(d)); txt($('or_setor'), s.gerente ? 'setor de ' + s.nome + ' · ' + s.gerente : 'quem responde');
    var ass = JSON.stringify(L); if (ass === ORD.ass) return; ORD.ass = ass;             // nada mudou: o DOM fica como esta
    cx.innerHTML = L.map(function (x) {
      return '<div class="or-it ' + x.classe + '"><b>' + escH(x.quem) + '</b><span' + (x.n ? ' data-n="' + escH(x.n) + '" title="' + escH(x.andar) + '"' : '') + '>' + escH(x.resp) + '</span><i>' + escH(x.hora) + '</i>' +
        (x.resumo ? '<p title="' + escH(x.resumo) + '">' + escH(x.resumo) + '</p>' : '') + '<em>' + escH([x.de, x.espera, x.estado].filter(Boolean).join(' · ')) + '</em></div>';
    }).join('');
  }
  (function () { var cx = $('or_lista'); if (cx) cx.addEventListener('click', function (ev) { var s = ev.target.closest && ev.target.closest('span[data-n]'); if (s) T3B.abrirAndar(Number(s.dataset.n), true); }); })();

  // ---------------------------------------------------------------- pendencias
  // 16/11 (ele: "tao pesados, travando demais"): MEDIDO - os 715 itens (~3 mil nos) eram refeitos a cada minuto DENTRO de um bloco que no
  // PC nem aparece (t3b.css: .lado #bl_pend { display: none }). Agora a lista so se faz quando o bloco esta a vista e o conteudo mudou;
  // mostra os primeiros PEND_MAX e um botao para o resto (nada se perde: e so a lista inteira quando ele a pedir).
  var PEND_MAX = 120, PEND = { ass: '', todas: false };
  function aplicarPend(p) {
    E.PEND = p;
    var itens = lista(p && p.itens).filter(function (x) { return !/^\[(FEITO|RESOLVIDO)\b/.test(String(x.titulo || '')); });
    var bl = $('bl_pend');
    if (bl) bl.hidden = !itens.length;
    var dele = itens.filter(function (x) { return x.quem === 'ele'; }).length;
    txt($('pd_kn'), itens.length ? (itens.length + ' em aberto · ' + dele + ' dependem dele') : '');
    pintarPend(itens);
  }
  function pintarPend(itens) {
    var cx = $('pendencias'), bl = $('bl_pend');
    if (!cx || (bl && bl.offsetParent === null && getComputedStyle(bl).display === 'none')) return;   // escondido: nada a desenhar
    var mostra = PEND.todas ? itens : itens.slice(0, PEND_MAX);
    var ass = (PEND.todas ? 'T' : 'P') + itens.length + '|' + mostra.map(function (x) { return (x.id || '') + ':' + String(x.titulo || '').length + ':' + String(x.falta || '').length; }).join(',');
    if (ass === PEND.ass) return;                                                     // nada mudou: o DOM fica como esta
    PEND.ass = ass;
    cx.innerHTML = mostra.map(function (x) {
      var dele = String(x.quem || '') === 'ele', desde = desdeDoItem(x);   // 16/11: desde quando (a lista e de setembro e outubro)
      return '<div class="pd-it ' + escH(x.peso || 'media') + '"><i class="' + (dele ? 'dele' : '') + '">' + escH(x.peso || '') + ' · ' +
        (dele ? 'depende dele' : (x.quem === 'eu' ? 'é comigo' : 'dos dois')) + (desde ? ' · desde ' + escH(desde) : ' · sem data') + '</i><b>' + escH(TX ? TX.semMarkdown(limpo(x.titulo || '')) : x.titulo) + '</b>' +
        (x.falta ? '<em>' + escH(TX ? TX.semMarkdown(limpo(x.falta)) : x.falta) + '</em>' : '') + '</div>';
    }).join('') + (itens.length > mostra.length ? '<button type="button" class="pd-todas" data-pd-todas="1">mostrar as outras ' + (itens.length - mostra.length) + '</button>' : '');
  }
  (function () {
    var cx = $('pendencias');
    if (cx) cx.addEventListener('click', function (ev) { if (ev.target && ev.target.getAttribute && ev.target.getAttribute('data-pd-todas')) { PEND.todas = true; PEND.ass = ''; aplicarPend(E.PEND); } });
    var tr = null;   // o telemovel a rodar: o bloco pode aparecer (uma vez, 400 ms depois do ultimo resize)
    window.addEventListener('resize', function () { if (tr) clearTimeout(tr); tr = setTimeout(function () { tr = null; if (E.PEND) aplicarPend(E.PEND); }, 400); });
  })();

  // ---------------------------------------------------------------- directorio dos andares
  function pintarDirectorio() {
    var cx = $('dir'), d = E.EST; if (!cx || !d) return;
    var ass = lista(d.andares).map(function (a) { return a.n + ':' + a.n_peoes + ':' + a.obra; }).join('|');
    if (cx.dataset.ass === ass) return;
    cx.dataset.ass = ass;
    // 05/10 (ele: "essa barra no rodape poderia andar em tempo real pro lado"): corre sozinha; a copia e igual ao original; o
    // rato por cima para-a; o clique e um so para as duas (delegado no #dir, abaixo)
    var tr = cx.querySelector('.car-tr'); if (!tr) { cx.innerHTML = '<div class="car-tr"><span class="car-orig"></span><span class="car-copia" aria-hidden="true"></span></div>'; tr = cx.querySelector('.car-tr'); }
    var orig = tr.querySelector('.car-orig'); orig.innerHTML = '';
    lista(d.andares).slice().sort(function (a, b) { return b.n - a.n; }).forEach(function (a) {
      var b = document.createElement('button'); b.type = 'button';
      b.className = a.obra === 'em_obras' ? 'obra' : '';
      b.dataset.n = a.n;
      b.innerHTML = '<u>' + escH(a.n) + '</u>' + escH(limpo(a.nome)) + ' · ' + escH(a.n_peoes);
      b.style.borderLeft = '3px solid ' + corDoAndar(a.n);
      orig.appendChild(b);
    });
    tr.querySelector('.car-copia').innerHTML = orig.innerHTML;
    tr.style.setProperty('--dur', Math.max(40, Math.round(orig.scrollWidth / 35)) + 's');   // ~35 px por segundo
  }
  (function () { var cx = $('dir'); if (cx) cx.addEventListener('click', function (ev) { var b = ev.target.closest && ev.target.closest('button[data-n]'); if (b) T3B.abrirAndar(Number(b.dataset.n), true); }); })();
  // 05/10 (ele: a barra do cabecalho "em carrossel vivo... e tem que atualizar em tempo real conforme a torre"): a barra corre
  // sozinha; a copia (sem ids) segue o original de segundo a segundo; o rato por cima para-a para se ler
  function ligarCarrossel(idTr, pxPorSeg) {
    var tr = $(idTr); if (!tr || tr._car) return; tr._car = true;
    var orig = tr.querySelector('.car-orig'), copia = tr.querySelector('.car-copia'); if (!orig || !copia) return;
    // 21/10 23h45 (medido: 'sinc' 3,7% do fio principal): a copia e a medida da largura (que obriga o browser a refazer o layout) so
    // quando o texto mudou; de 2 em 2 s
    function sinc() {
      var h0 = orig.innerHTML; if (orig._h0 === h0) return; orig._h0 = h0;
      var h = h0.replace(/\sid="[^"]*"/g, ''); if (copia._h !== h) { copia._h = h; copia.innerHTML = h; }
      var w = orig.scrollWidth; if (w && Math.abs(w - (tr._w || 0)) > 40) { tr._w = w; tr.style.setProperty('--dur', Math.max(30, Math.round(w / pxPorSeg)) + 's'); }
    }
    sinc(); setInterval(function () { if (!document.hidden) sinc(); }, 2000);
  }
  ligarCarrossel('hud_tr', 45);
  // as celulas novas da barra (05/10): o que a torre tem aberto e o que evoluiu
  function pintarExtrasHUD(T) {
    // 10/10 21:4x (ordem dele): com a conta real activa a celula conta as posicoes REAIS
    var r = obj(T.reactor), ex = obj(T.extremis), rcH = casaReal(T), ps = rcH ? rcH.pos : lista(r.posicoes), cr = rcH ? ps.length : ps.filter(function (p) { return p.cripto; }).length;
    txt($('bx_pos'), rcH ? ps.length + ' (conta real · Binance)' : ps.length + ' (' + cr + ' cripto · ' + (ps.length - cr) + ' ações)');
    txt($('bx_ger'), fmt(ex.geracao_actual, 0)); txt($('bx_fam'), fmt(ex.n_familias, 0)); txt($('bx_rob'), fmt(ex.robustos_alguma_vez, 0));
  }
  T3B.on('eventos', function (evs) {             // o botao do andar acende quando alguem la mexe
    var cx = $('dir'); if (!cx) return;
    evs.forEach(function (e) {
      if (e.andar == null) return;
      Array.prototype.forEach.call(cx.querySelectorAll('button[data-n="' + e.andar + '"]'), function (b) {   // o original e a copia do carrossel
        b.classList.add('vivo'); clearTimeout(b._t); b._t = setTimeout(function () { b.classList.remove('vivo'); }, 2500);
      });
    });
  });

  // ---------------------------------------------------------------- abrir um andar (painel + camara)
  T3B.abrirAndar = function (n, voar) {
    var a = andarPorN[n]; if (!a) return;
    E.andarAberto = n;
    pintarPainel(a);
    Array.prototype.forEach.call(document.querySelectorAll('#dir button'), function (b) { b.classList.toggle('on', Number(b.dataset.n) === n); });
    T3B.emit('abrirAndar', { n: n, voar: voar !== false });
  };
  function pintarPainel(a) {
    var p = $('painel'); if (!p) return;
    txt($('pn_tit'), 'Andar ' + a.n + ' · ' + a.nome);
    txt($('pn_kn'), (a.obra === 'em_obras' ? 'em obras · ' : '') + fmt(a.n_peoes, 0) + ' funcionários · ' + lista(a.sectores).length + ' sectores · ' + (a.divisao || 'topo'));
    var progs = lista(E.EST && E.EST.programas).filter(function (x) { return x.andar === a.n; });
    var h = '';
    if (a.obra === 'em_obras') h += '<p>Andar em obras: ainda sem gente. Os contadores estão a zero porque o andar ainda não existe — um ecrã que lhe desse números seria um ecrã a mentir. O Arquiteto decide quando abre.</p>';
    h += '<div class="sect">' + lista(a.sectores).slice().sort(function (x, y) { return y.n - x.n; }).slice(0, 60).map(function (s) {
      return '<span title="' + escH(s.id) + (s.lider ? ' · líder ' + escH(s.lider) : '') + (s.resp ? ' · responsável ' + escH(s.resp) + (s.dir != null ? ' · direcionado ' + escH(s.dir) + '%' : '') : '') + '">' + escH(s.nome) + '<b>' + escH(s.n) + '</b></span>';
    }).join('') + (lista(a.sectores).length > 60 ? '<span>+' + (lista(a.sectores).length - 60) + ' sectores</span>' : '') + '</div>';
    if (a.gerente) h += '<p style="color:var(--mute);font-size:11px">gerente do andar: <b style="color:var(--ouro)">' + escH(a.gerente) + '</b> · mínimo ' + escH(a.minimo || '—') + ' · tecto ' + escH(a.tecto || '—') + '</p>';
    // 14/11 (Construtor R): o responsável de cada sector de trabalho do andar (o modelo pela importância) e o que chegou ao destino
    if (a.responsavel && lista(a.responsavel.lista).length) h += '<p style="color:var(--mute);font-size:11px">responsáveis: ' + lista(a.responsavel.lista).map(function (r) { return '<b style="color:var(--ouro)">' + escH(r.nome || r.ws) + '</b> (' + escH(r.modelo || '?') + (r.direcionado_pct != null ? ' · ' + escH(r.direcionado_pct) + '% direcionado' : '') + ')'; }).join(' · ') + (a.responsavel.direcionado_pct != null ? ' · andar: <b>' + escH(a.responsavel.direcionado_pct) + '%</b> direcionado' : '') + '</p>';
    if (progs.length) {
      h += '<details><summary>' + progs.length + ' programas neste andar</summary><table><thead><tr><th>programa</th><th>cargo</th><th>estado</th><th>último</th></tr></thead><tbody>' + progs.map(function (x) {
        var t = ultimoPorId[x.id];
        return '<tr><td>' + escH(x.curto) + '</td><td>' + escH(x.cargo || '') + '</td><td style="color:' + (COR_ESTADO[x.estado] || '#999') + '">' + escH(String(x.estado || '').replace('_', ' ')) + '</td><td>' + (t ? 'há ' + haQuanto(Date.now() - t) : '—') + '</td></tr>';
      }).join('') + '</tbody></table></details>';
    }
    if (window.T3BHolo && window.T3BHolo.blocoDoAndar) { try { h += window.T3BHolo.blocoDoAndar(a) || ''; } catch (e) { } }
    $('pn_corpo').innerHTML = h;
    p.classList.remove('fechando');
    p.classList.add('aberto'); p.setAttribute('aria-hidden', 'false');
    // ponto 4 (q20/r04): o cartao do andar e pequeno, no canto, e FECHA SOZINHO (8 s; com o rato em cima espera)
    clearTimeout(p._t);
    var agendar = function () { clearTimeout(p._t); p._t = setTimeout(function () { if (p.matches(':hover')) { agendar(); return; } p.classList.add('fechando'); setTimeout(function () { if (p.classList.contains('fechando')) fecharPainel(); }, 480); }, 8000); };
    agendar();
    if (!p._ligado) { p._ligado = true; p.addEventListener('mouseleave', agendar); }
  }
  function fecharPainel() { var p = $('painel'); if (p) { clearTimeout(p._t); p.classList.remove('aberto', 'fechando'); p.setAttribute('aria-hidden', 'true'); T3B.emit('layout'); } }
  T3B.fecharPainel = fecharPainel;

  // ================================================================ OS CARTOES AO VIVO
  // A ordem dele, cinco vezes (19-22/09): "cada funcionario que reagir acende o seu cartao; tipo um carrossel, cada card a
  // reagir aparece ali na linha; nao pode aparecer aquele '+9'; e para ser assim com TODOS OS FUNCIONARIOS; o cartao e
  // somente reagir/acender - a informacao do chat fica so no chat; os textos nao podem ficar uns em cima dos outros."
  // COMO: N lugares fixos (os que cabem na largura, sem barra de rolagem). Quem mexe e ja tem cartao no ecra re-acende o
  // SEU (nao se duplica); quem nao tem entra no lugar mais antigo. Uma rajada (o pulso traz 12 de uma vez) e espalhada a
  // 4 por segundo, para se ver cada um acender - a hora no cartao e sempre a do EVENTO, ao segundo.
  // 04/10 (v08 "diminui um pouquinho so o tamanho deles, ta cabendo so 4 um do lado do outro quero pelo menos 5"): 186 px no M
  var lugares = [], fila = [], filaT = null, porId = {}, larguraLugar = { s: 124, m: 152, g: 200 }, tamanho = 'm';
  try { tamanho = localStorage.getItem('t3b_cart') || 'm'; } catch (e) { }
  function quantosLugares() {
    var cx = $('lugares'); if (!cx) return 0;
    return Math.max(5, Math.min(24, Math.floor((cx.clientWidth - 16 + 8) / (larguraLugar[tamanho] + 8))));   // n cartoes tem n-1 intervalos (05/10: contava um a mais e perdia o 6.o lugar)
  }
  function montarLugares() {
    var cx = $('lugares'); if (!cx) return;
    var n = quantosLugares();
    if (n === lugares.length) return;
    var velhos = lugares.filter(function (l) { return l.id; }).sort(function (a, b) { return b.ms - a.ms; }).slice(0, n);
    cx.innerHTML = ''; lugares = []; porId = {};
    for (var i = 0; i < n; i++) {
      var el = document.createElement('div'); el.className = 'cartao vazio';
      el.innerHTML = '<span class="brilho"></span>';
      cx.appendChild(el); lugares.push({ el: el, id: null, ms: 0, n: 0, evs: [] });
    }
    velhos.reverse().forEach(function (v) { ocupar(v.id, v.ultimoEv, true); });
  }
  // 08/10 (OBRA 11, ele: "cada acao... o seu responsavel tem que PISCAR ali nos cartoes; tem que ta tudo sincronizado"): a fila ja
  // nao deita fora ninguem (era 60) e anda ao ritmo do que chega - em cada passo acende varios (um enxame acende varios cartoes ao
  // mesmo tempo), nunca mais de ~1,5 s atras do vortex e do coracao. Quem FALA vai a frente: o cartao acende com a mensagem no chat.
  function filaDeCartoes(evs) {
    var frente = [];
    evs.forEach(function (e) { if (e && e.id && e.id !== 'ele' && !(e.k === 'recado' && e.chat)) ((e.k === 'falou' || e.k === 'recado') ? frente : fila).push(e); });   // 'ele' = o dono a perguntar no chat: nao e um funcionario
    if (frente.length) fila = frente.concat(fila);
    if (fila.length > 400) fila.splice(frente.length, fila.length - 400);
    T3B.estado.sync = T3B.estado.sync || { eventos: 0, cartoes: 0, leitores: 0 }; T3B.estado.sync.eventos += evs.length;
    if (!filaT) correrFila();
  }
  function correrFila() {
    if (!fila.length) { filaT = null; return; }
    var k = Math.max(1, Math.ceil(fila.length / 6));
    for (var i = 0; i < k && fila.length; i++) { var e = fila.shift(); ocupar(e.id, e, false); leitores(e); T3B.estado.sync.cartoes++; }
    filaT = setTimeout(correrFila, 160);
  }
  // quem LE o que este escreveu (o 'le' do registo: para_ids) e ja tem cartao no ecra acende-o a AZUL no mesmo instante - nao toma o
  // lugar a ninguem (nao foi ele que agiu: recebeu)
  // 16/11 (ele: "tao pesados, travando demais"): o aceso azul e uma sombra animada (repinta o cartao a cada quadro durante 1,3 s) e numa
  // rajada cada leitor recomecava-a a cada evento. Agora: um cartao nao reacende antes de 1,5 s, e no maximo 3 por segundo na pagina
  var LEIT = { n: 0, t0: 0 };
  function leitores(e) {
    if (calmo || !e || !e.para_ids || !e.para_ids.length) return;
    var agoraL = performance.now();
    if (agoraL - LEIT.t0 > 1000) { LEIT.t0 = agoraL; LEIT.n = 0; }
    e.para_ids.forEach(function (pid) {
      var l = porId[pid]; if (!l || pid === e.id || !l.el.animate) return;
      if (agoraL - (l.tLeitor || 0) < 1500 || LEIT.n >= 3) return;
      l.tLeitor = agoraL; LEIT.n++;
      l.el.animate([{ boxShadow: '0 0 0 1px rgba(45,212,232,.95), 0 0 16px rgba(45,212,232,.6)' }, { boxShadow: '0 0 0 1px rgba(45,212,232,0), 0 0 0 rgba(45,212,232,0)' }], { duration: 1300, easing: 'ease-out' });
      T3B.estado.sync.leitores++;
    });
  }
  function ocupar(id, e, semAnimar) {
    if (!lugares.length) montarLugares();
    if (!lugares.length) return;
    var l = porId[id];
    if (!l) {
      l = lugares.slice().sort(function (a, b) { return a.ms - b.ms; })[0];
      if (l.id) delete porId[l.id];
      l.id = id; l.n = 0; l.evs = [];
      porId[id] = l;
      pintarCartao(l, e);
      if (!semAnimar && !calmo && performance.now() - (l.tAnim || 0) > 900 && l.el.animate) { l.tAnim = performance.now(); l.el.animate([{ opacity: 0.55, transform: 'translateY(6px) scale(.98)' }, { opacity: 1, transform: 'none' }], { duration: 450, easing: 'cubic-bezier(.2,.8,.2,1)' }); }   // 03/10: numa rajada a entrada recomecava a cada 250 ms e o cartao ficava invisivel (opacidade 0 no inicio da animacao)
    }
    l.ms = Date.now(); l.n++; l.ultimoEv = e;
    l.evs.unshift(e); if (l.evs.length > 12) l.evs.length = 12;
    l.hist = l.hist || []; l.hist.push(e.ms || Date.now()); if (l.hist.length > 80) l.hist.shift();
    var hh = l.el.querySelector('.hh');
    // v08 ("otimizar as informacoes"): no cartao estreito a linha de baixo leva a hora do EVENTO (ao segundo) e quantas vezes
    // agiu; o andar e o tipo ficam no titulo do cartao (passar o rato) e no detalhe (clicar)
    if (hh) { hh.innerHTML = escH(hhmmss(e.t)) + '<b class="vz">' + l.n + '×</b>'; l.el.title = (l.q ? l.q.nome : id) + (l.q && l.q.andar != null ? ' · andar ' + l.q.andar : '') + ' · ' + rotuloDoTipo(e.k) + ' às ' + hhmmss(e.t) + ' · ' + l.n + ' vez(es) desde que abriste a torre'; }
    l.el.dataset.acendeu = String(Date.now());   // q27: o andar na linha da hora (antes do tipo: nunca e ele que se corta)
    var ct = l.el.querySelector('.cont'); if (ct) ct.innerHTML = l.n + '<small>' + (l.n === 1 ? 'vez' : 'vezes') + '</small>';   // q27: quantas vezes agiu
    desenharSpark(l);                                                                                                   // q27: o mini grafico
    // v08 "confirma que eles estao reagindo/acendendo conforme atividade": cada evento acende o cartao de quem o fez (o brilho
    // e o aro dourado, 1,5 s) - pelo compositor, sem refazer o layout
    if (!semAnimar && !calmo) {
      l.acesos = (l.acesos || 0) + 1; T3B.estado.cartoesAcesos = (T3B.estado.cartoesAcesos || 0) + 1;
      // 16/11 (leve): numa rajada o mesmo cartao recomecava as duas animacoes a cada evento (5 por segundo); dentro de 1 s do ultimo
      // aceso ele ja esta aceso - nao se recomeca (a contagem e o grafico de cima continuam a mexer)
      var agoraC = performance.now();
      if (agoraC - (l.tAceso || 0) > 1000) {
        l.tAceso = agoraC;
        var br = l.el.querySelector('.brilho'), ar = l.el.querySelector('.aro-c');
        if (br && br.animate) br.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 1500, easing: 'ease-out' });
        if (ar && ar.animate) ar.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 1500, easing: 'ease-out' });
      }
    }
    T3B.emit('cartao', { id: id, ev: e });
  }
  // o mini grafico do cartao (q27, estilo ATS): os eventos deste funcionario nos ultimos 10 min, em 20 caixas
  function desenharSpark(l) {
    var c = l.el.querySelector('canvas.spark'); if (!c || !l.hist) return;
    var g = c.getContext('2d', { willReadFrequently: true }), w = c.width, h = c.height, agora = Date.now(), caixas = new Array(20).fill(0), mx = 1;   // (software: ver t3b_holo.js cena)
    l.hist.forEach(function (ms) { var k = Math.floor((agora - ms) / 30000); if (k >= 0 && k < 20) caixas[19 - k]++; });
    caixas.forEach(function (v) { if (v > mx) mx = v; });
    g.clearRect(0, 0, w, h);
    g.strokeStyle = 'rgba(242,194,48,.25)'; g.beginPath(); g.moveTo(0, h - 1); g.lineTo(w, h - 1); g.stroke();
    var bw = w / 20;
    caixas.forEach(function (v, i) { var bh = v ? Math.max(3, v / mx * (h - 4)) : 1; g.fillStyle = i === 19 ? '#ffdc6a' : v ? 'rgba(242,194,48,.75)' : 'rgba(255,255,255,.08)'; g.fillRect(i * bw + 1, h - 1 - bh, bw - 2, bh); });
  }
  function rotuloDoTipo(k) { return ({ escreveu: 'escreveu', mudou: 'mudou', falou: 'falou', visita: 'visita', recado: 'recado', batimento: 'bateu', numero: 'número', avaria: 'avaria', consertou: 'consertou', genes: 'genes', turno: 'turno',
    regras: 'regras correram', tratou: 'tratou pedidos', frota: 'frota grátis', claude: 'andar Claude', ensaio: 'mediu regras' })[k] || k || ''; }   // 16/10: as fontes novas
  function identidade(id, e) {
    var q = T3B.quem(id);
    if (q) return q;
    var a = obj(e && e.autor);
    // 04/10 (c01 "ids em vez de nomes"): o sector do barramento pelo nome do seu andar (o servidor manda-o em de_nome/quem), um
    // lab pelo nome do lab; um id de maquina sem nome fica legivel (sem os traços baixos)
    if (String(id).indexOf('sector:') === 0) {
      var nome = limpo((e && (e.de_nome || e.quem)) || (TX ? TX.nomeDeId(id) : String(id).slice(7)));
      return { id: id, nome: 'Sector ' + nome, titulo: nome, andar: e && e.andar, cargo: 'sector (recados entre sectores)', feminino: false, heroi: false };
    }
    if (String(id).indexOf('lab:') === 0) return { id: id, nome: limpo((e && e.quem) || 'Lab'), titulo: limpo((e && e.quem) || 'Lab'), andar: e && e.andar, cargo: 'os genes deste lab (prévia, revisão, evolução)', feminino: false, heroi: false };
    var qn = (e && e.quem) || a.titulo || (TX ? TX.nomeDeId(id) : id);
    return { id: id, nome: limpo(qn), titulo: limpo(a.titulo || qn), andar: (e && e.andar) != null ? e.andar : a.andar,
      cargo: limpo(a.cargo || (e && e.cargo) || ''), feminino: !!a.feminino, heroi: /Stark|Director|Supervisor/.test(a.titulo || (e && e.quem) || '') };
  }
  function funcaoCurta(t) {   // 04/10: a funcao resumida do cartao (pura)
    var s = String(t || '').split(/:|\(|;| - | — /)[0].replace(/\s+/g, ' ').trim();
    if (s.length <= 34) return s;
    var c = s.slice(0, 33), esp = c.lastIndexOf(' ');
    return (esp > 12 ? c.slice(0, esp) : c).replace(/[ ,.;-]+$/, '') + '…';
  }
  function pintarCartao(l, e) {
    var q = identidade(l.id, e), cor = corDoAndar(q.andar);
    l.q = q;
    l.el.className = 'cartao';
    // q26/q27 (estilo ATS em grande): busto, nome, cargo, hora e tipo, contador de vezes, LED de estado, andar e o mini grafico
    // ponto 8 (r07 "falta so do jeito que tinhamos definido"): o CARGO INTEIRO, sem reticencias - quanto mais comprido, mais
    // pequena a letra (classes l / xl), nunca cortado
    // 04/10 20:1x, ele: "e so pra aparecer o nome do funcionario e a funcao dele, resumido" (substitui o r07 do cargo inteiro):
    // a funcao = o cargo ate ao primeiro ':' '(' ';' ' - ' ("Dimensionador Sonnet"), numa linha; o cargo inteiro fica no title
    // 05/10 (questionario 4, C1 "nome + sector" e C2 "andar + luz"): sairam a hora, as vezes e o mini grafico; a funcao e o
    // cargo inteiro ficam no title (passar o rato) e no detalhe (clicar)
    var cgInteiro = limpo(String(q.cargo || q.sector || '')), sec = limpo(String(q.sector || (andarPorN[q.andar] || {}).nome || '')) || funcaoCurta(cgInteiro);
    l.el.innerHTML = '<span class="brilho"></span><i class="aro-c" aria-hidden="true"></i><span class="av">' + avatarSVG(q.titulo || q.nome, cor, q.feminino, q.heroi) + '</span>' +
      '<span class="nm" title="' + escH(q.titulo) + '">' + escH(q.nome) + '</span>' +
      '<span class="cg curta" title="' + escH(cgInteiro) + '">' + escH(sec) + (q.andar != null ? ' · and. ' + escH(q.andar) : '') + '</span>' +   // 05/10: o andar na linha do sector (o nome cabe inteiro)
      '<i class="k" style="background:' + (COR_ESTADO[q.estado] || cor) + ';color:' + (COR_ESTADO[q.estado] || cor) + '" title="' + escH(q.estado || '') + '"></i>' +
      '<span class="and">' + (q.andar != null ? 'and. ' + escH(q.andar) : '') + '</span>';
    l.el.style.borderLeftColor = cor;
  }
  function pintarRodapeCartoes() {
    // 04/10 (v08): o "desde que abriu: N acenderam" saiu - cada cartao ja diz quantas vezes o seu funcionario agiu
    var ult = lugares.filter(function (l) { return l.id; }).sort(function (a, b) { return b.ms - a.ms; })[0];
    txt($('ct_r2'), ult ? 'último: ' + cortar(ult.q ? ult.q.nome : ult.id, 26) + ' há ' + haQuanto(Date.now() - ult.ms) : 'à espera do primeiro…');
  }
  // o detalhe abre ao clicar (ordem dele 19/09: "essas informacoes so se apertar no card e expandir")
  var det = null, detDe = null;
  document.addEventListener('click', function (ev) {
    var c = ev.target.closest && ev.target.closest('.cartao');
    if (det && ev.target.closest && ev.target.closest('.cartao-det .fx')) { det.remove(); det = null; detDe = null; window.__t3b3d && window.__t3b3d.ocultarGlobo && window.__t3b3d.ocultarGlobo(false); return; }
    if (det && !(ev.target.closest && ev.target.closest('.cartao-det'))) { var era = detDe; det.remove(); det = null; detDe = null; window.__t3b3d && window.__t3b3d.ocultarGlobo && window.__t3b3d.ocultarGlobo(false); if (!c || c === era) return; }
    if (!c) return;
    var l = lugares.filter(function (x) { return x.el === c; })[0]; if (!l || !l.id) return;
    var q = l.q || identidade(l.id, l.ultimoEv);
    det = document.createElement('div'); det.className = 'cartao-det'; detDe = c;
    if (window.__t3b3d && window.__t3b3d.ocultarGlobo) window.__t3b3d.ocultarGlobo(true);   // 04/10: o detalhe nao tapa o globo
    det.setAttribute('data-painel', 'cartao-det');
    det.innerHTML = '<button type="button" class="fx" aria-label="fechar">✕</button><h4>' + escH(q.titulo || q.nome) + '</h4><div style="color:var(--mute);font-size:11px">' + escH(q.cargo || '') + '</div>' +
      '<div class="l"><u>andar</u><span>' + escH(q.andar != null ? q.andar + ' · ' + ((andarPorN[q.andar] || {}).nome || '') : '—') + '</span>' +
      '<u>sector</u><span>' + escH(q.sector || '—') + '</span><u>estado</u><span style="color:' + (COR_ESTADO[q.estado] || '#999') + '">' + escH(q.estado || '—') + '</span>' +
      '<u>acendeu</u><span>' + l.n + ' vez(es) desde que abriu</span><u>id</u><span class="mono" style="font-size:10px">' + escH(l.id) + '</span></div>' +
      '<div class="ult">' + l.evs.map(function (e) { return '<div>' + escH(hhmmss(e.t)) + ' · ' + escH(rotuloDoTipo(e.k)) + ' · ' + escH(cortar(limpo(TX ? TX.semMarkdown(e.txt || e.ficheiro || '') : (e.txt || e.ficheiro || '')), 140)) + '</div>'; }).join('') + '</div>';
    document.body.appendChild(det);
    lugarDoDetalhe(det, c);
  });
  // 04/10 (c02 "texto por cima de texto"): o detalhe abria por cima dos hologramas da esquerda e da barra dos niveis.
  // Agora abre no espaco livre do palco - entre a coluna da esquerda e a coluna perto da torre, por baixo dos contadores
  // e por cima dos niveis - so por cima do 3D. Sem esse espaco (telemovel), fica por cima do cartao, como antes.
  function lugarDoDetalhe(det, c) {
    function rr(sel) { var e = document.querySelector(sel); if (!e || !e.offsetParent) return null; var r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 ? r : null; }
    function borda(sel, lado) {   // a borda dos hologramas visiveis de uma coluna (o contentor e mais largo do que eles)
      var v = null; Array.prototype.forEach.call(document.querySelectorAll(sel), function (e) { if (!e.offsetParent) return; var r = e.getBoundingClientRect(); if (r.width <= 0) return; v = v == null ? r[lado] : (lado === 'right' ? Math.max(v, r[lado]) : Math.min(v, r[lado])); }); return v;
    }
    var L = borda('.palco .holos.esq .holo', 'right'), Rr = borda('.palco .holos.perto .holo', 'left');
    if (Rr == null) Rr = borda('.palco .holos.dir .holo', 'left');
    var pc = rr('#pc'), fita = rr('.fita-cot'), niv = rr('#niveis');
    var T = Math.max(pc ? pc.bottom : 0, fita ? fita.bottom : 0) + 8, B = (niv ? niv.top : innerHeight) - 8;
    if (L != null && Rr != null && Rr - L - 16 >= 230 && B - T >= 200) {
      var w = Math.min(320, Rr - L - 16);
      det.style.width = w + 'px'; det.style.maxHeight = (B - T) + 'px'; det.style.overflow = 'auto';
      det.style.left = Math.round(L + (Rr - L - w) / 2) + 'px';
      det.style.top = Math.round(Math.max(T, B - det.offsetHeight)) + 'px';
      return;
    }
    var r = c.getBoundingClientRect();
    det.style.left = Math.max(8, Math.min(innerWidth - 330, r.left)) + 'px';
    det.style.top = Math.max(8, r.top - det.offsetHeight - 8) + 'px';
  }
  function ligarTamanhos() {
    var cx = $('cartoes'); if (!cx) return;
    function aplicar(t) {
      tamanho = t; try { localStorage.setItem('t3b_cart', t); } catch (e) { }
      cx.classList.remove('s', 'g'); if (t !== 'm') cx.classList.add(t);
      Array.prototype.forEach.call(cx.querySelectorAll('.tam button'), function (b) { b.classList.toggle('on', b.dataset.t === t); });
      montarLugares();
    }
    Array.prototype.forEach.call(cx.querySelectorAll('.tam button'), function (b) { b.addEventListener('click', function () { aplicar(b.dataset.t); }); });
    aplicar(tamanho);
  }

  // ---------------------------------------------------------------- a gaveta, a coluna, o painel, as teclas
  function ligarInterface() {
    var gv = $('gaveta'), bt = $('btn_gaveta');
    function gaveta(abrir) { if (!gv) return; gv.hidden = !abrir; if (bt) bt.classList.toggle('on', abrir); T3B.emit('gaveta', abrir); if (abrir && window.__md && window.__md.recalcular) try { window.__md.recalcular(); } catch (e) { } }
    T3B.gaveta = gaveta;
    if (bt) bt.addEventListener('click', function () { gaveta(gv.hidden); });
    if ($('gv_fx')) $('gv_fx').addEventListener('click', function () { gaveta(false); });
    if ($('pn_fx')) $('pn_fx').addEventListener('click', fecharPainel);
    if ($('pd_bh')) $('pd_bh').addEventListener('click', function () { $('bl_pend').classList.toggle('dobrado'); });
    var tg = $('lado_tg'), corpo = $('corpo');
    var fechado = false; try { fechado = localStorage.getItem('t3b_lado') === '1'; } catch (e) { }
    function lado(f) { fechado = f; corpo.classList.toggle('lado-fechado', f); tg.textContent = f ? '▶' : '◀'; try { localStorage.setItem('t3b_lado', f ? '1' : '0'); } catch (e) { } T3B.emit('layout'); }
    if (tg && corpo) { tg.addEventListener('click', function () { lado(!fechado); }); lado(fechado); }
    document.addEventListener('keydown', function (e) {
      if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
      if (e.key === 'Escape') { if (gv && !gv.hidden) gaveta(false); else fecharPainel(); if (det) { det.remove(); det = null; detDe = null; window.__t3b3d && window.__t3b3d.ocultarGlobo && window.__t3b3d.ocultarGlobo(false); } var ad = $('alerta_det'); if (ad) ad.hidden = true; }
    });
    // ponto 4: na gaveta os hologramas saem do caminho; a aba tra-los de volta (por cima da cena) e leva-os outra vez.
    // (o abrir/minimizar de cada holograma vive no t3b_holo.js)
    var aba = $('holos_tab');
    if (aba) aba.addEventListener('click', function () { var pl = $('palco'); pl.classList.toggle('holos-de-volta'); aba.textContent = pl.classList.contains('holos-de-volta') ? 'esconder' : 'hologramas'; T3B.emit('layout'); });
    // ecra pequeno (ordem dele, 21/09): sem torre 3D; o instrumento e os numeros sao a pagina
    var mq = window.matchMedia && matchMedia('(max-width: 900px)');
    function modo() { var p = !!(mq && mq.matches); T3B.pequeno = p; document.body.classList.toggle('pequeno', p); if (p && gv) gv.hidden = false; T3B.emit('modo', p); }
    if (mq) { mq.addEventListener ? mq.addEventListener('change', modo) : mq.addListener(modo); }
    modo();
    var t = null; addEventListener('resize', function () { clearTimeout(t); t = setTimeout(function () { montarLugares(); T3B.emit('layout'); }, 200); });
  }

  // ---------------------------------------------------------------- arranque
  function arrancar() {
    ligarInterface(); ligarTamanhos(); montarLugares();
    tique(); setInterval(tique, 250);
    relogio(); setInterval(relogio, 1000);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) tique(); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', arrancar); else arrancar();
})();
