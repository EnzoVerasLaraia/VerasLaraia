/*!
 * Veras Laraia Design · interações da página
 *  - pré-carregamento (o VL se desenha enquanto a página carrega)
 *  - linhas de luz (luz.js) e o fundo de cada seção
 *  - morph thin → black das letras onde a luz passa
 *  - trilho horizontal dos serviços e abertura
 *  - menu, topo, copiar e-mail e pausa das animações
 */
(function () {
  'use strict';

  var doc = document.documentElement;
  var mqReduz = window.matchMedia('(prefers-reduced-motion: reduce)');
  var mqFino = window.matchMedia('(hover: hover) and (pointer: fine)');

  function $(s, c) { return (c || document).querySelector(s); }
  function $$(s, c) { return Array.prototype.slice.call((c || document).querySelectorAll(s)); }
  function limitar(x, a, b) { return x < a ? a : x > b ? b : x; }
  function suave(a, b, x) {
    var t = limitar((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  }
  function saida(t) { return 1 - Math.pow(1 - t, 3); }
  function aoMudar(mq, fn) {
    if (mq.addEventListener) mq.addEventListener('change', fn);
    else if (mq.addListener) mq.addListener(fn);
  }

  /* ---------------------------------------------------------
     Preferência de movimento (botão de pausa)
     --------------------------------------------------------- */

  var pausado = false;
  try { pausado = localStorage.getItem('vl-movimento') === 'pausado'; } catch (e) {}
  var sujo = true; // pede um novo desenho quando a cena está parada

  function estatico() { return pausado || mqReduz.matches; }
  function sincronizarParado() {
    doc.classList.toggle('parado', estatico());
    sujo = true;
  }

  function iniciarPausa() {
    sincronizarParado();
    aoMudar(mqReduz, sincronizarParado);
    var botao = $('[data-movimento]');
    var rotulo = $('[data-movimento-rotulo]');
    if (!botao || !rotulo) return;
    function sincronizar() {
      botao.setAttribute('data-estado', pausado ? 'pausado' : 'ativo');
      rotulo.textContent = pausado ? 'Retomar animações' : 'Pausar animações';
      botao.title = rotulo.textContent;
    }
    sincronizar();
    botao.addEventListener('click', function () {
      pausado = !pausado;
      try { localStorage.setItem('vl-movimento', pausado ? 'pausado' : 'ativo'); } catch (e) {}
      sincronizar();
      sincronizarParado();
    });
  }

  /* ---------------------------------------------------------
     Pré-carregamento
     O contorno do VL se desenha e o número vai de thin a black
     enquanto a fonte, a luz e a página carregam. Fica no mínimo
     1,5 s (para o desenho ser visto) e no máximo 5 s.
     --------------------------------------------------------- */

  function iniciarCarga() {
    var el = $('[data-carga]');
    var num = $('[data-carga-num]');
    var tarefas = { fontes: false, luz: false, load: false };
    var feitas = 0, total = 3;
    var ouvintes = [];
    var saiu = false;

    var api = {
      concluir: function (nome) {
        if (tarefas[nome] !== false) return;
        tarefas[nome] = true;
        feitas++;
      },
      aoSair: function (fn) {
        if (saiu) fn();
        else ouvintes.push(fn);
      }
    };

    function sair() {
      if (saiu) return;
      saiu = true;
      doc.classList.remove('carregando');
      if (el) {
        el.classList.add('is-saindo');
        setTimeout(function () { el.hidden = true; }, 1100);
      }
      var lista = ouvintes;
      ouvintes = [];
      lista.forEach(function (fn) { fn(); });
    }

    // a trava do <head> já liberou a página (o script demorou demais): não volta a cobrir
    clearTimeout(window.vlTrava);
    if (!el || !doc.classList.contains('carregando')) {
      if (el) el.hidden = true;
      doc.classList.remove('carregando');
      saiu = true;
      return api;
    }
    el.style.animation = 'none'; // daqui em diante quem tira a tela é este script

    var rapido = estatico(); // movimento reduzido ou pausado: sem contagem animada
    var minimo = rapido ? 0 : 1500;
    var inicio = performance.now();
    var ultimo = 0, mostrado = 0;
    var limite = setTimeout(function () { feitas = total; }, 5000);

    function pintar(p) {
      el.style.setProperty('--p', p.toFixed(4));
      if (!num) return;
      var n = Math.round(p * 100);
      num.textContent = n < 10 ? '00' + n : n < 100 ? '0' + n : '100';
      num.style.fontWeight = Math.round(100 + 800 * p);
      num.style.fontStretch = (125 - 25 * p).toFixed(1) + '%';
    }

    function quadro(agora) {
      var dt = ultimo ? Math.min((agora - ultimo) / 1000, 0.1) : 0.016;
      ultimo = agora;
      var alvo = 0.08 + 0.92 * feitas / total;
      var meta = Math.min(alvo, minimo ? (agora - inicio) / minimo : 1);
      if (rapido) mostrado = meta;
      else mostrado += (meta - mostrado) * (1 - Math.exp(-dt * 7));
      if (meta >= 1 && mostrado > 0.996) mostrado = 1;
      pintar(mostrado);
      if (mostrado >= 1) {
        clearTimeout(limite);
        setTimeout(sair, rapido ? 0 : 260);
        return;
      }
      requestAnimationFrame(quadro);
    }
    requestAnimationFrame(quadro);
    return api;
  }

  /* ---------------------------------------------------------
     Menu (celular e tablet)
     --------------------------------------------------------- */

  function iniciarMenu() {
    var botao = $('[data-menu-botao]');
    var menu = $('[data-menu]');
    var rotulo = $('[data-menu-rotulo]');
    if (!botao || !menu) return;
    var fundo = [$('main'), $('.rodape')];
    var aberto = false;

    function definir(abrir, devolverFoco) {
      aberto = abrir;
      menu.classList.toggle('is-aberto', abrir);
      botao.setAttribute('aria-expanded', String(abrir));
      if (rotulo) rotulo.textContent = abrir ? 'Fechar' : 'Menu';
      doc.classList.toggle('menu-aberto', abrir);
      fundo.forEach(function (el) {
        if (!el) return;
        if (abrir) el.setAttribute('inert', '');
        else el.removeAttribute('inert');
      });
      if (abrir) {
        var primeiro = menu.querySelector('a');
        if (primeiro) setTimeout(function () { primeiro.focus({ preventScroll: true }); }, 80);
      } else if (devolverFoco) {
        botao.focus({ preventScroll: true });
      }
    }

    botao.addEventListener('click', function () { definir(!aberto, true); });
    menu.addEventListener('click', function (e) {
      if (e.target.closest('a')) definir(false, false);
    });
    document.addEventListener('keydown', function (e) {
      if (aberto && e.key === 'Escape') definir(false, true);
    });
    aoMudar(window.matchMedia('(min-width: 1024px)'), function (e) {
      if (e.matches && aberto) definir(false, false);
    });
  }

  /* ---------------------------------------------------------
     Topo: some ao descer a página e volta ao subir
     --------------------------------------------------------- */

  function iniciarTopo() {
    var topo = $('[data-topo]');
    if (!topo) return;
    var ultimoY = window.scrollY;
    var acumulado = 0;
    var escondido = false;

    function definir(esconder) {
      if (esconder === escondido) return;
      escondido = esconder;
      topo.classList.toggle('is-escondido', esconder);
    }

    // quem navega pelo teclado nunca perde o topo de vista
    function focoNoTopo() {
      var f = document.activeElement;
      if (!f || !topo.contains(f)) return false;
      try { return f.matches(':focus-visible'); } catch (e) { return true; }
    }

    window.addEventListener('scroll', function () {
      var y = window.scrollY;
      var dy = y - ultimoY;
      ultimoY = y;
      if (y < 120 || doc.classList.contains('menu-aberto') || focoNoTopo()) {
        acumulado = 0;
        definir(false);
        return;
      }
      // soma o deslocamento enquanto a direção não muda; ignora tremidas pequenas
      acumulado = (dy > 0) === (acumulado > 0) ? acumulado + dy : dy;
      if (acumulado > 32) definir(true);
      else if (acumulado < -32) definir(false);
    }, { passive: true });

    topo.addEventListener('focusin', function () { definir(false); });
  }

  /* ---------------------------------------------------------
     Copiar e-mail
     --------------------------------------------------------- */

  function iniciarCopiar() {
    var aviso = $('[data-aviso]');
    $$('[data-copiar]').forEach(function (botao) {
      var original = botao.textContent;
      var timer = 0;

      function mostrar(texto, falar) {
        botao.textContent = texto;
        if (aviso) aviso.textContent = falar;
        clearTimeout(timer);
        timer = setTimeout(function () {
          botao.textContent = original;
          if (aviso) aviso.textContent = '';
        }, 2400);
      }
      function deuCerto() { mostrar('E-mail copiado', 'E-mail copiado.'); }
      function deuErrado() {
        mostrar('Não foi possível copiar', 'Não foi possível copiar. O e-mail está escrito logo acima.');
      }
      function alternativa(texto) {
        try {
          var campo = document.createElement('textarea');
          campo.value = texto;
          campo.setAttribute('readonly', '');
          campo.style.position = 'fixed';
          campo.style.opacity = '0';
          document.body.appendChild(campo);
          campo.select();
          var ok = document.execCommand('copy');
          document.body.removeChild(campo);
          if (ok) deuCerto(); else deuErrado();
        } catch (e) { deuErrado(); }
      }

      botao.addEventListener('click', function () {
        var texto = botao.getAttribute('data-copiar');
        if (navigator.clipboard && window.isSecureContext) {
          navigator.clipboard.writeText(texto).then(deuCerto, function () { alternativa(texto); });
        } else {
          alternativa(texto);
        }
      });
    });
  }

  /* ---------------------------------------------------------
     Serviços: trilho horizontal preso à rolagem (computador)
     --------------------------------------------------------- */

  var trilho = { ativo: false, topo: 0, curso: 0, p: 0 };
  var mqTrilho = window.matchMedia('(min-width: 1024px) and (min-height: 600px) and (prefers-reduced-motion: no-preference)');

  function iniciarTrilho() {
    var pista = $('[data-pista]');
    var palco = $('[data-palco]');
    var lista = $('[data-trilho]');
    var barra = $('[data-progresso]');
    if (!pista || !palco || !lista) return;
    var ultimo = -1;

    trilho.medir = function () {
      var ativo = mqTrilho.matches;
      if (ativo !== trilho.ativo) {
        trilho.ativo = ativo;
        doc.classList.toggle('trilho-ativo', ativo);
      }
      if (!ativo) {
        pista.style.height = '';
        lista.style.transform = '';
        if (barra) barra.style.transform = '';
        trilho.p = 0;
        ultimo = -1;
        return;
      }
      trilho.curso = Math.max(0, lista.offsetWidth - palco.clientWidth);
      var altura = Math.round(palco.offsetHeight + trilho.curso);
      if (pista.style.height !== altura + 'px') pista.style.height = altura + 'px';
      trilho.topo = pista.getBoundingClientRect().top + window.scrollY;
      ultimo = -1;
      trilho.aplicar();
    };

    trilho.aplicar = function () {
      if (!trilho.ativo) return;
      var p = trilho.curso ? limitar((window.scrollY - trilho.topo) / trilho.curso, 0, 1) : 0;
      trilho.p = p;
      if (Math.abs(p - ultimo) < 0.00005) return;
      ultimo = p;
      lista.style.transform = 'translate3d(' + (-p * trilho.curso).toFixed(1) + 'px,0,0)';
      if (barra) barra.style.transform = 'scaleX(' + p.toFixed(4) + ')';
    };

    // Teclado: o cartão que recebe o foco vem para o meio da tela
    lista.addEventListener('focusin', function (e) {
      if (!trilho.ativo) return;
      var cartao = e.target.closest('.cartao');
      if (!cartao) return;
      palco.scrollLeft = 0;
      var alvo = cartao.offsetLeft + cartao.offsetWidth / 2 - palco.clientWidth / 2;
      var p = trilho.curso ? limitar(alvo / trilho.curso, 0, 1) : 0;
      var y = Math.round(trilho.topo + p * trilho.curso);
      if (Math.abs(window.scrollY - y) > 2) window.scrollTo({ top: y, behavior: 'instant' });
      trilho.aplicar();
    });

    aoMudar(mqTrilho, function () { trilho.medir(); medirTudo(); });
    trilho.medir();
  }

  /* ---------------------------------------------------------
     Cartões: as folhas de linhas se abrem quando o cartão aparece
     --------------------------------------------------------- */

  function iniciarCartoes() {
    var cartoes = $$('.cartao');
    if (!('IntersectionObserver' in window)) {
      cartoes.forEach(function (c) { c.classList.add('is-visivel'); });
      return;
    }
    var io = new IntersectionObserver(function (entradas) {
      entradas.forEach(function (en) {
        if (en.isIntersecting) {
          en.target.classList.add('is-visivel');
          io.unobserve(en.target);
        }
      });
    }, { threshold: 0.6 });
    cartoes.forEach(function (c) { io.observe(c); });
  }

  /* ---------------------------------------------------------
     Rolagem: trilho (também sem WebGL)
     --------------------------------------------------------- */

  var pedidoRolagem = 0;
  function aoRolar() {
    if (pedidoRolagem) return;
    pedidoRolagem = requestAnimationFrame(function () {
      pedidoRolagem = 0;
      if (trilho.aplicar) trilho.aplicar();
    });
  }

  /* ---------------------------------------------------------
     Letras do morph
     Cada letra vira um <span>; o texto original fica para leitores de tela.
     --------------------------------------------------------- */

  var morphs = [];

  function dividir(el) {
    var linhasOriginais = $$('.linha', el);
    var fontes = linhasOriginais.length ? linhasOriginais : [el];
    var texto = el.textContent.replace(/\s+/g, ' ').trim();

    var leitor = document.createElement('span');
    leitor.className = 'sr-only';
    leitor.textContent = texto;

    var visual = document.createElement('span');
    visual.className = 'morph';
    visual.setAttribute('aria-hidden', 'true');

    var letras = [];
    fontes.forEach(function (fonte) {
      var destino = visual;
      if (linhasOriginais.length) {
        destino = document.createElement('span');
        destino.className = 'linha';
        visual.appendChild(destino);
      }
      fonte.textContent.trim().split(/\s+/).forEach(function (palavra, i) {
        if (i > 0) destino.appendChild(document.createTextNode(' '));
        var p = document.createElement('span');
        p.className = 'palavra';
        Array.from(palavra).forEach(function (ch) {
          var l = document.createElement('span');
          l.className = 'letra';
          l.textContent = ch;
          p.appendChild(l);
          letras.push(l);
        });
        destino.appendChild(p);
      });
    });

    el.textContent = '';
    el.appendChild(leitor);
    el.appendChild(visual);
    return letras;
  }

  function prepararMorphs() {
    $$('[data-morph]').forEach(function (el) {
      var letras = dividir(el);
      var escrito = new Float32Array(letras.length);
      for (var i = 0; i < escrito.length; i++) escrito[i] = -1;
      morphs.push({
        el: el,
        letras: letras,
        t: new Float32Array(letras.length),
        escrito: escrito,
        cx: new Float32Array(letras.length),
        cy: new Float32Array(letras.length),
        visivel: false,
        eixos: null
      });
    });
    lerEixos();

    if ('IntersectionObserver' in window) {
      var io = new IntersectionObserver(function (entradas) {
        entradas.forEach(function (en) {
          for (var i = 0; i < morphs.length; i++) {
            if (morphs[i].el === en.target) morphs[i].visivel = en.isIntersecting;
          }
        });
        sujo = true;
      }, { rootMargin: '15% 0px' });
      morphs.forEach(function (m) { io.observe(m.el); });
    } else {
      morphs.forEach(function (m) { m.visivel = true; });
    }
  }

  function lerEixos() {
    morphs.forEach(function (m) {
      var cs = getComputedStyle(m.el);
      m.eixos = {
        tw: parseFloat(cs.getPropertyValue('--m-tw')) || 100,
        ts: parseFloat(cs.getPropertyValue('--m-ts')) || 112,
        bw: parseFloat(cs.getPropertyValue('--m-bw')) || 900,
        bs: parseFloat(cs.getPropertyValue('--m-bs')) || 89
      };
      for (var i = 0; i < m.escrito.length; i++) m.escrito[i] = -1;
    });
  }

  // Leitura: centro de cada letra visível (antes de qualquer escrita no quadro)
  function lerLetras() {
    for (var m = 0; m < morphs.length; m++) {
      var it = morphs[m];
      if (!it.visivel) continue;
      for (var i = 0; i < it.letras.length; i++) {
        var r = it.letras[i].getBoundingClientRect();
        it.cx[i] = r.left + r.width * 0.5;
        it.cy[i] = r.top + r.height * 0.56;
      }
    }
  }

  // Escrita: peso e largura de cada letra pela luz que chega nela
  function escreverLetras(luz, dt, imediato) {
    var k = imediato ? 1 : 1 - Math.exp(-dt * 9);
    for (var m = 0; m < morphs.length; m++) {
      var it = morphs[m];
      if (!it.visivel) continue;
      var e = it.eixos;
      for (var i = 0; i < it.letras.length; i++) {
        var alvo = suave(0.22, 0.95, luz.campo(it.cx[i], it.cy[i]));
        var t = it.t[i] + (alvo - it.t[i]) * k;
        it.t[i] = t;
        if (Math.abs(t - it.escrito[i]) > 0.006) {
          var s = it.letras[i].style;
          s.fontWeight = Math.round(e.tw + (e.bw - e.tw) * t);
          s.fontStretch = (e.ts + (e.bs - e.ts) * t).toFixed(1) + '%';
          it.escrito[i] = t;
        }
      }
    }
  }

  function soltarLetras() {
    morphs.forEach(function (m) {
      m.letras.forEach(function (l) { l.style.fontWeight = ''; l.style.fontStretch = ''; });
    });
  }

  /* ---------------------------------------------------------
     Cenas: o que a luz faz em cada seção
     --------------------------------------------------------- */

  var SECOES = ['hero', 'servicos', 'projetos', 'sobre', 'contato'];
  var medidas = { secoes: {}, servicos: null, contato: null, sobre: null, email: null };

  var estado = {
    tempo: 0,
    fase: 0,
    desenho: 1,
    pulso: 1,
    scrollY: 0,
    mouse: [-9999, -9999, 0],
    secoes: [[0, 0], [0, 0], [0, 0], [0, 0], [0, 0]],
    borda: 160,
    anel: [0, 0, 1, 0],
    // brilho líquido: 0-2 nos serviços, 3-5 no contato
    fontes: [[0, 0, 1, 0], [0, 0, 1, 0], [0, 0, 1, 0], [0, 0, 1, 0], [0, 0, 1, 0], [0, 0, 1, 0]],
    sobre: [0, 0, 1],
    grao: 0.03
  };

  var ponteiro = { x: 0, y: 0, ate: 0, toque: false };
  // a abertura (linhas traçando) só começa quando o pré-carregamento sai da frente
  var cena = { inicio: Infinity, comAbertura: false, impulso: 0, ultimoY: 0, mx: 0, my: 0 };

  function medirPagina() {
    var sy = window.scrollY;
    SECOES.forEach(function (nome) {
      var el = $('[data-secao="' + nome + '"]');
      if (!el) return;
      var r = el.getBoundingClientRect();
      medidas.secoes[nome] = { top: r.top + sy, bottom: r.bottom + sy };
    });
    // serviços: o brilho fica atrás dos cartões (o palco, que pode estar preso na tela)
    var pista = $('[data-pista]'), palco = $('[data-palco]'), s = medidas.secoes.servicos;
    if (pista && palco && s) {
      medidas.servicos = {
        top: pista.getBoundingClientRect().top + sy,
        h: palco.offsetHeight,
        secTop: s.top,
        secBottom: s.bottom
      };
    }
    var c = medidas.secoes.contato;
    if (c) {
      medidas.contato = { top: c.top, bottom: c.bottom };
      var rod = $('.rodape');
      if (rod) c.bottom = rod.getBoundingClientRect().bottom + sy;
    }
    var svg = $('[data-linhas="sobre"]');
    if (svg) {
      var rs = svg.getBoundingClientRect();
      medidas.sobre = { x: rs.left + rs.width / 2, y: rs.top + sy + rs.height / 2, r: Math.max(rs.width, 140) };
    }
    var em = $('.contato__email');
    if (em) {
      var re = em.getBoundingClientRect();
      medidas.email = { left: re.left, top: re.top + sy, width: re.width, height: re.height };
    }
  }

  function atualizarCena(luz, dt, agora, parado) {
    var vw = luz.vw, vh = luz.vh;
    var sy = window.scrollY;
    estado.scrollY = sy;

    // seções na tela (a abertura acende até o topo; o contato, até o fim)
    for (var i = 0; i < SECOES.length; i++) {
      var s = medidas.secoes[SECOES[i]];
      if (!s) continue;
      estado.secoes[i][0] = s.top - sy - (i === 0 ? 400 : 0);
      estado.secoes[i][1] = s.bottom - sy + (i === 4 ? 400 : 0);
    }
    // passagem longa entre uma seção e outra (o fundo muda sem degrau)
    estado.borda = Math.max(160, vh * 0.32);

    // tempo, abertura e pulsos (a rolagem acelera os pulsos)
    var vel = Math.abs(sy - cena.ultimoY) / Math.max(dt, 1 / 120);
    cena.ultimoY = sy;
    var desde = (agora - cena.inicio) / 1000;
    if (parado) {
      estado.desenho = 1;
      estado.pulso = 1;
      cena.impulso = 0;
    } else {
      estado.tempo += dt;
      cena.impulso += (Math.min(vel / 700, 4) - cena.impulso) * (1 - Math.exp(-dt * (vel > 1 ? 6 : 2)));
      estado.fase += dt * (1 + cena.impulso);
      estado.desenho = cena.comAbertura ? saida(limitar((desde - 0.15) / 1.9, 0, 1)) : 1;
      estado.pulso = cena.comAbertura ? limitar((desde - 1.7) / 1, 0, 1) : 1;
    }

    // cursor (no toque, um clarão breve onde o dedo encosta)
    var ativo = !parado && agora < ponteiro.ate;
    var kM = 1 - Math.exp(-dt * 12);
    if (ativo) {
      if (estado.mouse[2] < 0.02) { estado.mouse[0] = ponteiro.x; estado.mouse[1] = ponteiro.y; }
      estado.mouse[0] += (ponteiro.x - estado.mouse[0]) * kM;
      estado.mouse[1] += (ponteiro.y - estado.mouse[1]) * kM;
    }
    var alvoForca = ativo ? (ponteiro.toque ? 0.85 : 1) : 0;
    if (parado) estado.mouse[2] = 0;
    else estado.mouse[2] += (alvoForca - estado.mouse[2]) * (1 - Math.exp(-dt * (ativo ? 5 : 1.6)));

    // profundidade: as duas metades do VL se deslocam um pouco com o cursor
    var forca = estado.mouse[2];
    var mx = (estado.mouse[0] / vw - 0.5) * forca, my = (estado.mouse[1] / vh - 0.5) * forca;
    cena.mx += (mx - cena.mx) * (1 - Math.exp(-dt * 3));
    cena.my += (my - cena.my) * (1 - Math.exp(-dt * 3));
    if (luz.figuras[0]) { luz.figuras[0].ox = -cena.mx * 16; luz.figuras[0].oy = -cena.my * 10; }
    if (luz.figuras[1]) { luz.figuras[1].ox = cena.mx * 22; luz.figuras[1].oy = cena.my * 14; }

    // projetos: anel neon que gira enquanto a seção passa
    var P = medidas.secoes.projetos;
    if (P) {
      var prog = limitar((vh - (P.top - sy)) / (vh + (P.bottom - P.top)), 0, 1);
      var retrato = vw / vh < 0.9;
      var R = Math.max(vw, vh) * (retrato ? 0.62 : 0.5) * (0.92 + 0.16 * prog);
      estado.anel[0] = vw * (retrato ? 0.96 : 1.02);
      estado.anel[1] = vh * 0.46;
      estado.anel[2] = R;
      estado.anel[3] = parado ? 0.8 : estado.tempo * 0.06 + prog * 2.8;
    }

    // sobre: brilho atrás do VL
    if (medidas.sobre) {
      estado.sobre[0] = medidas.sobre.x;
      estado.sobre[1] = medidas.sobre.y - sy;
      estado.sobre[2] = medidas.sobre.r * 0.55;
    }

    var t = estado.tempo;
    var base = Math.min(vw, vh);
    var retr = vw / vh < 0.9;
    var F = estado.fontes;

    // serviços: o mesmo brilho líquido do contato, atrás dos cartões.
    // Com o trilho, o palco fica preso na tela e o brilho anda junto com os cartões.
    var Sv = medidas.servicos;
    if (Sv) {
      var palcoY = Sv.top - sy;
      if (trilho.ativo) palcoY += limitar(sy - Sv.top, 0, trilho.curso);
      var cy = palcoY + Sv.h * 0.55;
      var pv = trilho.ativo ? trilho.p : limitar((sy + vh - Sv.secTop) / (vh + Sv.secBottom - Sv.secTop), 0, 1);
      F[0][0] = vw * ((retr ? 0.7 : 0.74) - 0.3 * pv) + Math.sin(t * 0.21) * vw * 0.03;
      F[0][1] = cy + Math.cos(t * 0.17) * Sv.h * 0.05;
      F[0][2] = base * 0.2;
      F[0][3] = 1;
      F[1][0] = vw * (0.97 - 0.1 * pv) + Math.sin(t * 0.13 + 2) * vw * 0.03;
      F[1][1] = cy + Sv.h * 0.38 + Math.cos(t * 0.15 + 1) * Sv.h * 0.03;
      F[1][2] = base * 0.22;
      F[1][3] = 0.85;
      F[2][0] = vw * (0.12 + 0.22 * pv) + Math.cos(t * 0.11 + 4) * vw * 0.04;
      F[2][1] = cy - Sv.h * 0.3 + Math.sin(t * 0.19 + 3) * Sv.h * 0.03;
      F[2][2] = base * 0.12;
      F[2][3] = 0.55;
    }

    // contato: três fontes de brilho líquido em volta do e-mail
    var C = medidas.contato, E = medidas.email;
    if (C && E) {
      var ch = C.bottom - C.top, ct = C.top - sy;
      var et = E.top - sy;
      F[3][0] = E.left + E.width * (retr ? 0.78 : 0.84) + Math.sin(t * 0.21) * vw * 0.03;
      F[3][1] = et + E.height * 0.5 + Math.cos(t * 0.17) * E.height * 0.4;
      F[3][2] = Math.max(E.height * 1.25, base * 0.13);
      F[3][3] = 1;
      F[4][0] = vw * (retr ? 0.96 : 0.95) + Math.sin(t * 0.13 + 2) * vw * 0.03;
      F[4][1] = ct + ch * 0.86 + Math.cos(t * 0.15 + 1) * ch * 0.04;
      F[4][2] = base * 0.2;
      F[4][3] = 0.85;
      F[5][0] = vw * (retr ? 0.9 : 0.8) + Math.cos(t * 0.11 + 4) * vw * 0.04;
      F[5][1] = ct + ch * 0.3 + Math.sin(t * 0.19 + 3) * ch * 0.04;
      F[5][2] = base * 0.12;
      F[5][3] = 0.6;
    }

    estado.grao = parado ? 0.02 : 0.03;
  }

  /* ---------------------------------------------------------
     Abertura
     --------------------------------------------------------- */

  function abertura(comMovimento) {
    var h1 = $('.hero__titulo');
    var base = $('.hero__base');
    var topo = $('[data-topo]');
    doc.classList.remove('is-entrando');
    if (!comMovimento || !h1 || !h1.animate) return;

    var curva = 'cubic-bezier(.23, 1, .32, 1)';
    $$('.morph .linha', h1).forEach(function (linha, li) {
      $$('.letra', linha).forEach(function (letra, i) {
        letra.animate(
          [
            { opacity: 0, transform: 'translateY(.38em)', filter: 'blur(8px)' },
            { opacity: 1, transform: 'none', filter: 'blur(0px)' }
          ],
          { duration: 1000, delay: 260 + li * 130 + i * 34, easing: curva, fill: 'backwards' }
        );
      });
    });
    if (base) {
      base.animate(
        [{ opacity: 0, transform: 'translateY(16px)' }, { opacity: 1, transform: 'none' }],
        { duration: 800, delay: 1100, easing: curva, fill: 'backwards' }
      );
    }
    if (topo) {
      topo.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 700, delay: 900, easing: 'ease', fill: 'backwards' });
    }
  }

  /* ---------------------------------------------------------
     Início
     --------------------------------------------------------- */

  function esperarFontes(ms) {
    if (!document.fonts || !document.fonts.load) return Promise.resolve();
    var carga = Promise.all([
      document.fonts.load('100 1em Archivo'),
      document.fonts.load('900 1em Archivo')
    ]).catch(function () {});
    var limite = new Promise(function (r) { setTimeout(r, ms); });
    return Promise.race([carga, limite]);
  }

  function iniciarLuz() {
    var canvas = $('[data-luz]');
    var Luz = window.Luz;
    // a luz é feita de brilhos suaves: não precisa da densidade toda de uma tela retina
    var luz = canvas && Luz ? new Luz(canvas, { qualidade: 1, dprMax: mqFino.matches ? 1.5 : 1.25 }) : null;
    if (!luz || !luz.ok) {
      doc.classList.add('sem-webgl');
      return null;
    }
    var hero = $('[data-linhas="hero"]');
    var secHero = $('[data-secao="hero"]');
    if (hero) {
      $$('[data-figura]', hero).forEach(function (g) {
        luz.adicionarFigura(hero, g, { recorte: secHero, desbotar: 0.3, velocidade: 240 });
      });
    }
    var sobre = $('[data-linhas="sobre"]');
    var gs = sobre && $('[data-figura]', sobre);
    if (gs) luz.adicionarFigura(sobre, gs, { velocidade: 110 });
    return luz;
  }

  var luzAtiva = null;

  function medirTudo() {
    if (trilho.medir) trilho.medir();
    if (luzAtiva) {
      luzAtiva.redimensionar();
      luzAtiva.medir();
      medirPagina();
      lerEixos();
    }
    sujo = true;
  }

  function iniciar() {
    var carga = iniciarCarga();
    iniciarPausa();
    iniciarMenu();
    iniciarTopo();
    iniciarCopiar();
    iniciarTrilho();
    iniciarCartoes();
    window.addEventListener('scroll', aoRolar, { passive: true });

    var espera = 0;
    function aoRedimensionar() {
      clearTimeout(espera);
      espera = setTimeout(medirTudo, 140);
    }
    window.addEventListener('resize', aoRedimensionar);
    if ('ResizeObserver' in window) new ResizeObserver(aoRedimensionar).observe(document.body);
    if (document.readyState === 'complete') carga.concluir('load');
    window.addEventListener('load', function () {
      carga.concluir('load');
      aoRedimensionar();
    });

    var comMovimento = doc.classList.contains('is-entrando') && !mqReduz.matches;
    var luz = iniciarLuz();
    if (!luz) {
      carga.concluir('luz');
      esperarFontes(2500).then(function () { carga.concluir('fontes'); });
      carga.aoSair(function () { doc.classList.remove('is-entrando'); });
      return;
    }

    esperarFontes(2500).then(function () {
      carga.concluir('fontes');
      luzAtiva = luz;
      prepararMorphs();
      luz.redimensionar();
      luz.medir();
      medirPagina();
      observarPonteiro();

      cena.comAbertura = comMovimento && !estatico();
      cena.ultimoY = window.scrollY;
      laco(luz, function () { carga.concluir('luz'); });

      // a abertura começa quando o pré-carregamento sobe
      carga.aoSair(function () {
        cena.inicio = performance.now();
        abertura(comMovimento);
      });

      luz.aoPerder = function () {
        cancelAnimationFrame(rafId);
        rafId = 0;
        luzAtiva = null;
        soltarLetras();
        doc.classList.add('sem-webgl');
        carga.concluir('luz');
      };
    });
  }

  function observarPonteiro() {
    window.addEventListener('pointermove', function (e) {
      if (e.pointerType === 'mouse' || e.pointerType === 'pen') {
        ponteiro.x = e.clientX;
        ponteiro.y = e.clientY;
        ponteiro.toque = false;
        ponteiro.ate = performance.now() + 3200;
      }
    }, { passive: true });

    document.addEventListener('mouseout', function (e) {
      if (!e.relatedTarget) ponteiro.ate = 0;
    });

    window.addEventListener('pointerdown', function (e) {
      if (e.pointerType !== 'touch') return;
      ponteiro.x = e.clientX;
      ponteiro.y = e.clientY;
      ponteiro.toque = true;
      ponteiro.ate = performance.now() + 1300;
    }, { passive: true });
  }

  /* ---------------------------------------------------------
     Laço de animação
     --------------------------------------------------------- */

  var rafId = 0;

  function laco(luz, aoPrimeiroQuadro) {
    var ultimo = 0;
    var ultimoScroll = -1;
    var capado = !mqFino.matches; // telas de toque: ~30 quadros por segundo
    var primeiro = true;

    function quadro(agora) {
      rafId = requestAnimationFrame(quadro);
      if (!ultimo) ultimo = agora;
      var bruto = agora - ultimo;
      if (capado && bruto < 30 && !primeiro) return;
      ultimo = agora;
      var dt = Math.min(bruto / 1000, 1 / 20);

      var parado = estatico();
      var sy = window.scrollY;
      if (parado && !sujo && sy === ultimoScroll) return;
      ultimoScroll = sy;
      sujo = false;

      // 1. leitura
      lerLetras();

      // 2. cena e luz
      atualizarCena(luz, dt, agora, parado);
      luz.preparar(estado);

      // 3. escrita
      escreverLetras(luz, dt, parado);

      // 4. desenho
      luz.desenhar(estado);
      if (primeiro) {
        primeiro = false;
        luz.canvas.classList.add('is-pronto');
        if (aoPrimeiroQuadro) aoPrimeiroQuadro();
      }
      if (!parado) luz.medirQuadro(bruto, capado ? 48 : 24);
    }

    rafId = requestAnimationFrame(quadro);

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      } else if (!rafId && !luz.perdido) {
        ultimo = 0;
        sujo = true;
        rafId = requestAnimationFrame(quadro);
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', iniciar);
  } else {
    iniciar();
  }
})();
