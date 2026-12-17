/*!
 * Veras Laraia Design · interações da página
 *  - pré-carregamento: uma linha de luz atravessa o nome e a tela se abre ao meio
 *  - linhas de luz (luz.js), o fundo de cada seção e a tinta que segue o cursor
 *  - morph thin → black das letras onde a luz passa
 *  - sobre: a frase acende palavra por palavra com a rolagem
 *  - faixa de logos em loop e trilho horizontal dos serviços
 *  - vitrine de landing pages, abertas ao vivo numa janela sobre o site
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
    if (parede && parede.sync) parede.sync();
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
     Uma linha de luz atravessa a tela pelo meio do nome e cada letra
     engrossa (thin → black) quando a luz passa por ela, como as letras
     da abertura. Quando tudo carrega, a tela se abre ao meio, cortada
     pela linha: metade do nome sobe, a outra desce.
     Fica no mínimo 1,6 s (para a passagem ser vista) e no máximo 5 s.
     --------------------------------------------------------- */

  function letrasDe(el) {
    var letras = [];
    var texto = el.textContent.replace(/\s+/g, ' ').trim();
    el.textContent = '';
    texto.split(' ').forEach(function (palavra, i) {
      if (i > 0) el.appendChild(document.createTextNode(' '));
      var p = document.createElement('span');
      p.className = 'carga__palavra';
      Array.from(palavra).forEach(function (ch) {
        var l = document.createElement('span');
        l.className = 'carga__letra';
        l.textContent = ch;
        p.appendChild(l);
        letras.push(l);
      });
      el.appendChild(p);
    });
    return letras;
  }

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
        setTimeout(function () { el.hidden = true; }, 1400);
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

    // o nome aparece quando a Archivo chega (ou em 0,9 s, com a fonte que houver)
    var mostrarNome = function () { el.classList.add('is-fonte'); };
    if (document.fonts && document.fonts.load) {
      Promise.race([
        document.fonts.load('100 1em Archivo'),
        new Promise(function (r) { setTimeout(r, 900); })
      ]).then(mostrarNome, mostrarNome);
    } else {
      mostrarNome();
    }

    // as duas metades da tela têm o mesmo nome; cada uma mostra a sua metade dele
    var copias = $$('[data-carga-nome]', el).map(letrasDe);
    var base = copias[0] || [];
    var cs = getComputedStyle(doc);
    var eixo = {
      tw: parseFloat(cs.getPropertyValue('--m-tw')) || 100,
      ts: parseFloat(cs.getPropertyValue('--m-ts')) || 125,
      bw: parseFloat(cs.getPropertyValue('--m-bw')) || 900,
      bs: parseFloat(cs.getPropertyValue('--m-bs')) || 100
    };
    var centros = new Float32Array(base.length * 2);

    var rapido = estatico(); // movimento reduzido ou pausado: sem passagem animada
    var minimo = rapido ? 0 : 1600;
    var inicio = performance.now();
    var ultimo = 0, mostrado = 0;
    var limite = setTimeout(function () { feitas = total; }, 5000);

    function pintar(p) {
      el.style.setProperty('--p', p.toFixed(4));
      // a luz está na ponta da linha; a letra engrossa quando a ponta passa por ela
      var x = p * window.innerWidth;
      var i, c;
      for (i = 0; i < base.length; i++) {
        var r = base[i].getBoundingClientRect();
        centros[i * 2] = r.left + r.width * 0.5;
        centros[i * 2 + 1] = Math.max(r.width, 10);
      }
      for (i = 0; i < base.length; i++) {
        var d = (x - centros[i * 2]) / (centros[i * 2 + 1] * 1.5);
        var t = rapido ? 1 : suave(-0.5, 0.5, d);
        var g = rapido || p >= 1 ? 0 : Math.exp(-d * d * 2.4);
        var peso = Math.round(eixo.tw + (eixo.bw - eixo.tw) * t);
        var largura = (eixo.ts + (eixo.bs - eixo.ts) * t).toFixed(1) + '%';
        for (c = 0; c < copias.length; c++) {
          var s = copias[c][i].style;
          s.fontWeight = peso;
          s.fontStretch = largura;
          s.setProperty('--l', t.toFixed(3));
          s.setProperty('--g', g.toFixed(3));
        }
      }
      if (!num) return;
      var n = Math.round(p * 100);
      num.textContent = n < 10 ? '00' + n : n < 100 ? '0' + n : '100';
    }

    function quadro(agora) {
      var dt = ultimo ? Math.min((agora - ultimo) / 1000, 0.1) : 0.016;
      ultimo = agora;
      var alvo = 0.08 + 0.92 * feitas / total;
      var meta = Math.min(alvo, minimo ? (agora - inicio) / minimo : 1);
      if (rapido) mostrado = meta;
      else mostrado += (meta - mostrado) * (1 - Math.exp(-dt * 6));
      if (meta >= 1 && mostrado > 0.996) mostrado = 1;
      pintar(mostrado);
      if (mostrado >= 1) {
        clearTimeout(limite);
        setTimeout(sair, rapido ? 0 : 220);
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
     Marcas: faixa de logos em loop, de borda a borda.
     O grupo é copiado até cobrir a largura da tela mais uma volta;
     cada cópia anda a própria largura (CSS), então o loop não emenda.
     A duração sai da largura, para a velocidade ser sempre a mesma.
     As cópias ficam escondidas dos leitores de tela.
     --------------------------------------------------------- */

  var MARCAS_VELOCIDADE = 42; // px por segundo

  function iniciarMarcas() {
    var faixa = $('[data-marcas-faixa]');
    var grupo = $('[data-marcas-grupo]');
    if (!faixa || !grupo) return;
    var larguraAnterior = 0;

    function montar() {
      var w = grupo.offsetWidth;
      if (!w) return;
      var precisa = Math.max(2, Math.ceil(faixa.clientWidth / w) + 1);
      var copias = $$('[data-marcas-copia]', faixa);
      var mudou = false;
      while (copias.length + 1 < precisa) {
        mudou = true;
        var c = grupo.cloneNode(true);
        c.removeAttribute('data-marcas-grupo');
        c.setAttribute('data-marcas-copia', '');
        c.setAttribute('aria-hidden', 'true');
        $$('img', c).forEach(function (img) { img.alt = ''; });
        faixa.appendChild(c);
        copias.push(c);
      }
      if (w !== larguraAnterior) {
        larguraAnterior = w;
        mudou = true;
        faixa.style.setProperty('--marcas-dur', (w / MARCAS_VELOCIDADE).toFixed(2) + 's');
      }
      // uma cópia nova começaria fora de fase: todas recomeçam juntas
      if (mudou) {
        faixa.classList.remove('is-andando');
        void faixa.offsetWidth;
        faixa.classList.add('is-andando');
      }
    }

    montar();
    if ('ResizeObserver' in window) new ResizeObserver(montar).observe(grupo);
    window.addEventListener('resize', montar);
  }

  /* ---------------------------------------------------------
     Serviços: trilho horizontal preso à rolagem (só no computador).
     Os cartões passam na horizontal e, no último, a página volta
     a rolar normalmente. No celular e no tablet a rolagem da
     página não mexe nos cartões: é um carrossel com setas.
     --------------------------------------------------------- */

  var trilho = { ativo: false, topo: 0, curso: 0, p: 0 };
  var mqTrilho = window.matchMedia('(min-width: 1024px) and (min-height: 520px) and (prefers-reduced-motion: no-preference)');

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
    iniciarCarrossel(lista);
  }

  // Celular e tablet: setas, contador e barra de progresso do carrossel
  function iniciarCarrossel(lista) {
    var ctrl = $('[data-controles]');
    if (!ctrl) return;
    var ant = $('[data-anterior]', ctrl), prox = $('[data-proximo]', ctrl);
    var atualEl = $('[data-atual]', ctrl), totalEl = $('[data-total]', ctrl);
    var barra = $('[data-barra]', ctrl);
    var cartoes = $$('.cartao', lista);
    var n = cartoes.length;
    var pendente = false;
    if (!n || !ant || !prox) return;
    function dois(x) { return (x < 10 ? '0' : '') + x; }
    if (totalEl) totalEl.textContent = dois(n);

    function ligado() { return !trilho.ativo && lista.scrollWidth > lista.clientWidth + 2; }
    // posição de rolagem em que cada cartão encosta na margem
    function posicao(i) { return cartoes[i].offsetLeft - cartoes[0].offsetLeft; }

    function indice() {
      var x = lista.scrollLeft, melhor = 0, dist = Infinity;
      for (var i = 0; i < n; i++) {
        var d = Math.abs(posicao(i) - x);
        if (d < dist) { dist = d; melhor = i; }
      }
      return melhor;
    }

    function atualizar() {
      pendente = false;
      if (!ligado()) { lista.classList.remove('no-fim'); return; }
      var max = lista.scrollWidth - lista.clientWidth;
      var x = lista.scrollLeft;
      var noFim = x >= max - 4;
      var i = noFim ? n - 1 : indice();
      if (atualEl) atualEl.textContent = dois(i + 1);
      if (barra) barra.style.transform = 'scaleX(' + limitar(1 / n + (1 - 1 / n) * (x / max), 0, 1).toFixed(4) + ')';
      ant.disabled = x <= 4;
      prox.disabled = noFim;
      lista.classList.toggle('no-fim', noFim);
    }
    function agendar() { if (!pendente) { pendente = true; requestAnimationFrame(atualizar); } }

    function ir(passo) {
      var i = limitar(indice() + passo, 0, n - 1);
      var suave = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      lista.scrollTo({ left: posicao(i), behavior: suave ? 'smooth' : 'auto' });
    }
    ant.addEventListener('click', function () { ir(-1); });
    prox.addEventListener('click', function () { ir(1); });
    lista.addEventListener('scroll', agendar, { passive: true });
    window.addEventListener('resize', agendar);
    atualizar();
  }

  /* ---------------------------------------------------------
     Projetos: as paredes de sites e de design.
     Sites: cada cartão abre a página ao vivo num iframe, numa janela sobre o
     site (<dialog>). Design: cada peça abre grande no visor (outro <dialog>).
     Os dois nascem do cartão clicado e voltam para ele ao fechar.
     Ctrl/⌘ + clique (ou sem JS) continua abrindo em nova aba.
     --------------------------------------------------------- */

  // as paredes (montarParede): a pausa, a janela e o visor falam com elas
  var paredes = [];
  var parede = {
    pausar: function (sim) { paredes.forEach(function (p) { p.pausar(sim); }); },
    sync: function () { paredes.forEach(function (p) { p.sync(); }); }
  };

  function iniciarVitrine() {
    var corpo = $('[data-galeria-palco]');
    var links = $$('[data-lp]');
    var pecas = $$('[data-peca]');
    links.forEach(function (a, i) {
      a.setAttribute('data-lp-i', i);
      a.setAttribute('aria-haspopup', 'dialog');
    });
    pecas.forEach(function (a, i) {
      a.setAttribute('data-peca-i', i);
      a.setAttribute('aria-haspopup', 'dialog');
    });

    // Capas dos sites: sem a imagem fica o nome do projeto; com a página
    // inteira (imagem mais alta que 4:5), ela desce dentro do cartão no hover
    function prepararCapa(li) {
      var img = $('.lp__capa img', li);
      if (!img) return;
      function pronta() {
        if (!img.naturalWidth) { li.classList.add('sem-capa'); return; }
        li.classList.remove('sem-capa');
        var sobra = (img.naturalHeight / img.naturalWidth) / 1.25 - 1;
        li.classList.toggle('rola', sobra > 0.08);
        if (sobra > 0.08) li.style.setProperty('--rolar', limitar(1.4 + sobra * 1.2, 2, 9).toFixed(2) + 's');
      }
      if (img.complete) pronta();
      img.addEventListener('load', pronta);
      img.addEventListener('error', function () { li.classList.add('sem-capa'); });
    }
    links.forEach(function (a) { prepararCapa(a.closest('.lp') || a); });

    $$('[data-parede]').forEach(function (palco) {
      var lista = $('[data-parede-lista]', palco);
      if (!lista) return;
      if (palco.getAttribute('data-parede') === 'design') {
        // muitas peças: cada coluna fica com as suas (1, 6, 11... com 5 colunas)
        paredes.push(montarParede(palco, lista, {
          item: '.peca',
          distribuir: true,
          colunas: function (w) { return w >= 1280 ? 6 : w >= 900 ? 5 : w >= 600 ? 4 : 2; }
        }));
      } else {
        // poucos sites: cada coluna tem todos, numa ordem diferente
        paredes.push(montarParede(palco, lista, {
          item: '.lp',
          distribuir: false,
          preparar: prepararCapa,
          colunas: function (w) { return w >= 1280 ? 5 : w >= 900 ? 4 : w >= 600 ? 3 : 2; }
        }));
      }
    });

    // A linha de luz da borda segue o cursor (um ouvinte só, para cartões e cópias)
    if (mqFino.matches && corpo) {
      var pedido = 0, ex = 0, ey = 0, alvo = null;
      corpo.addEventListener('pointermove', function (e) {
        ex = e.clientX; ey = e.clientY;
        alvo = e.target.closest ? e.target.closest('.lp__link, .peca__link') : null;
        if (pedido || !alvo) return;
        pedido = requestAnimationFrame(function () {
          pedido = 0;
          if (!alvo) return;
          var r = alvo.getBoundingClientRect();
          alvo.style.setProperty('--mx', Math.round(ex - r.left) + 'px');
          alvo.style.setProperty('--my', Math.round(ey - r.top) + 'px');
        });
      }, { passive: true });
    }

    if (links.length) iniciarJanela(links, corpo || document);
    if (pecas.length) iniciarVisor(pecas, corpo || document);
  }

  /* Uma parede: colunas que correm em loop.
     Cada coluna tem um conjunto de cartões e cópias dele até cobrir a altura;
     o trilho anda exatamente um conjunto e recomeça sem emenda. Com poucos
     itens (sites) cada coluna tem todos, em ordem girada; com muitos (design)
     cada coluna fica com os seus. Os originais ficam no primeiro conjunto de
     alguma coluna (são eles que o teclado e os leitores de tela encontram);
     as cópias ficam escondidas dos leitores de tela e fora do Tab, mas
     aceitam o clique. As colunas nunca param sob o mouse ou o dedo (parar e
     retomar dava trancos); só param fora da tela, com a janela aberta
     ou com movimento reduzido ou pausado, nada anda (e, nos dois últimos,
     volta a grade parada).
     Leveza: só os trilhos se movem (uma camada cada, que a GPU desloca sem
     redesenhar), devagar; nada é recalculado a cada quadro e as imagens só
     carregam quando a parede chega perto da tela. */
  function montarParede(palco, lista, opcoes) {
    var originais = $$(opcoes.item, lista);
    var n = originais.length;
    var VELOCIDADE = 20; // px por segundo
    var colunasEl = null, colunas = [];
    var montada = false, larguraMontada = 0;
    var naTela = false, porJanela = false, perto = false;
    var api = { pausar: function () {}, sync: function () {} };
    if (!n) return api;

    function copiar(li) {
      var c = li.cloneNode(true);
      c.setAttribute('aria-hidden', 'true');
      var a = $('a', c);
      if (a) { a.setAttribute('tabindex', '-1'); a.removeAttribute('aria-haspopup'); }
      if (perto) $$('img', c).forEach(function (img) { img.loading = 'eager'; });
      if (opcoes.preparar) opcoes.preparar(c);
      return c;
    }

    // as cópias usam as mesmas imagens: quando a parede chega perto, todas
    // carregam de uma vez (são poucas e pequenas), em vez de pipocar no loop
    function carregarImagens() {
      perto = true;
      $$('img[loading="lazy"]', palco).forEach(function (img) { img.loading = 'eager'; });
    }

    function desmontar() {
      colunas.forEach(function (col) { if (col.anim) col.anim.cancel(); });
      colunas = [];
      if (colunasEl) {
        originais.forEach(function (li) { lista.appendChild(li); });
        colunasEl.parentNode.removeChild(colunasEl);
        colunasEl = null;
      }
      lista.hidden = false;
      palco.classList.remove('is-viva');
      montada = false;
    }

    function montar() {
      desmontar();
      var nCols = opcoes.colunas(palco.clientWidth || window.innerWidth);
      var distribuir = opcoes.distribuir && n >= nCols * 2;
      larguraMontada = window.innerWidth;
      var por = Math.ceil(n / nCols);
      colunasEl = document.createElement('div');
      colunasEl.className = 'parede__colunas';
      colunasEl.style.setProperty('--cols', nCols);
      palco.classList.add('is-viva');
      palco.appendChild(colunasEl);

      for (var c = 0; c < nCols; c++) {
        var col = document.createElement('div');
        col.className = 'parede__coluna';
        var trilho = document.createElement('div');
        trilho.className = 'parede__trilho';
        var conj = document.createElement('ul');
        conj.className = 'parede__conjunto';
        conj.setAttribute('role', 'list');
        if (distribuir) {
          for (var i = c; i < n; i += nCols) conj.appendChild(originais[i]);
        } else {
          // ordem girada de um jeito diferente em cada coluna (0, n-1, n-2...)
          var ini = (c * (n - 1)) % n;
          for (var k = 0; k < n; k++) {
            var j = (ini + k) % n;
            var dono = j >= c * por && j < (c + 1) * por;
            conj.appendChild(dono ? originais[j] : copiar(originais[j]));
          }
        }
        trilho.appendChild(conj);
        col.appendChild(trilho);
        colunasEl.appendChild(col);
        colunas.push({ el: col, trilho: trilho, conj: conj, desce: c % 2 === 1, anim: null, raf: 0, dur: 0, h: 0 });
      }
      lista.hidden = true;

      // depois do layout: cópias até cobrir a coluna e o loop de cada uma.
      // A inclinação 3D entra na própria animação de cada trilho, girando em
      // volta do centro da parede (transform-origin): as colunas formam um plano
      // só e cada uma é uma camada que a GPU move sem redesenhar nada.
      var cs = getComputedStyle(palco);
      var giro = 'perspective(1800px) rotateX(' + (cs.getPropertyValue('--rx').trim() || '12deg') +
        ') rotateZ(' + (cs.getPropertyValue('--rz').trim() || '-6deg') + ') ';
      var rp = palco.getBoundingClientRect();
      var cx = rp.left + rp.width / 2, cy = rp.top + rp.height / 2;
      colunas.forEach(function (col, c) {
        var h = col.conj.offsetHeight;
        if (!h) return;
        var copias = Math.ceil(col.el.offsetHeight / h) + 1;
        for (var k = 0; k < copias; k++) {
          var extra = document.createElement('ul');
          extra.className = 'parede__conjunto';
          extra.setAttribute('aria-hidden', 'true');
          $$(opcoes.item, col.conj).forEach(function (li) { extra.appendChild(copiar(li)); });
          col.trilho.appendChild(extra);
        }
        col.h = h;
        col.dur = h / VELOCIDADE * 1000;
        var rt = col.trilho.getBoundingClientRect();
        col.trilho.style.transformOrigin = (cx - rt.left).toFixed(1) + 'px ' + (cy - rt.top).toFixed(1) + 'px';
        var de = col.desce ? -h : 0, ate = col.desce ? 0 : -h;
        col.anim = col.trilho.animate(
          [{ transform: giro + 'translate3d(0,' + de + 'px,0)' }, { transform: giro + 'translate3d(0,' + ate + 'px,0)' }],
          { duration: col.dur, iterations: Infinity, easing: 'linear' }
        );
        // cada coluna começa num ponto diferente do caminho
        col.anim.currentTime = col.dur * ((c * 0.381966) % 1);
        col.anim.pause();

      });

      montada = true;
      aplicar();
    }

    function aplicar() {
      var anda = montada && naTela && !porJanela;
      colunas.forEach(function (col) {
        if (!col.anim) return;
        if (anda && col.anim.playState !== 'running') col.anim.play();
        else if (!anda && col.anim.playState === 'running') col.anim.pause();
      });
    }

    api.pausar = function (sim) { porJanela = sim; aplicar(); };

    api.sync = function () {
      if (estatico()) { if (montada || colunasEl) desmontar(); return; }
      if (!montada) montar();
    };

    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (en) {
        naTela = en[0].isIntersecting;
        if (naTela) palco.classList.add('is-vista');
        aplicar();
      }, { rootMargin: '10% 0px' }).observe(palco);
      var io = new IntersectionObserver(function (en) {
        if (!en[0].isIntersecting) return;
        io.disconnect();
        carregarImagens();
      }, { rootMargin: '120% 0px' });
      io.observe(palco);
    } else {
      naTela = true;
      palco.classList.add('is-vista');
      carregarImagens();
    }

    var espera = 0;
    window.addEventListener('resize', function () {
      clearTimeout(espera);
      espera = setTimeout(function () {
        // a barra do celular muda só a altura: a parede fica como está
        if (montada && window.innerWidth !== larguraMontada) montar();
      }, 200);
    });
    // a altura dos cartões depende da fonte: com a Archivo carregada, remonta
    // (um conjunto medido com a fonte do sistema daria um degrau no loop)
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(function () { if (montada) montar(); });
    }

    api.sync();
    return api;
  }

  // ---- A janela: a landing page ao vivo
  function iniciarJanela(links, area) {
    var janela = $('[data-janela]');
    if (!janela || typeof janela.showModal !== 'function') return; // sem <dialog>: nova aba
    var caixa = $('[data-janela-caixa]', janela);
    var fundo = $('[data-janela-fundo]', janela);
    var tela = $('[data-janela-tela]', janela);
    var tituloEl = $('[data-janela-titulo]', janela);
    var dominioEl = $('[data-janela-dominio]', janela);
    var nova = $('[data-janela-nova]', janela);
    var aviso = $('[data-janela-aviso]', janela);
    var status = $('[data-janela-status]', janela);
    var botaoFechar = $('[data-janela-fechar]', janela);
    var modos = $$('[data-modo]', janela);
    var mqModos = window.matchMedia('(min-width: 900px)');
    var CURVA = 'cubic-bezier(.32, .72, 0, 1)';
    var AVISO = aviso ? aviso.textContent : '';
    var atual = -1, origem = null, fechando = false;
    var iframe = null, esperando = null, timerLento = 0, timerTroca = 0;

    function comMovimento() { return !estatico() && !!caixa.animate; }

    function capaDe(a) { return ($('.lp__capa', a) || a).getBoundingClientRect(); }

    // transform que leva a caixa (no lugar final) até o retângulo r
    function ate(r) {
      var f = caixa.getBoundingClientRect();
      var dx = r.left + r.width / 2 - (f.left + f.width / 2);
      var dy = r.top + r.height / 2 - (f.top + f.height / 2);
      return 'translate(' + dx.toFixed(1) + 'px, ' + dy.toFixed(1) + 'px) scale(' +
        (r.width / f.width).toFixed(4) + ', ' + (r.height / f.height).toFixed(4) + ')';
    }

    function tirarIframe() {
      esperando = null;
      iframeAdiado = null;
      clearTimeout(timerLento);
      if (iframe && iframe.parentNode) iframe.parentNode.removeChild(iframe);
      iframe = null;
    }

    function pronto(f) {
      if (f !== esperando) return;
      esperando = null;
      clearTimeout(timerLento);
      janela.classList.add('is-pronta');
      if (status) status.textContent = 'Página carregada.';
    }

    // Um iframe novo a cada página: trocar o src de um iframe que já está na
    // página criaria entradas no histórico (o botão voltar navegaria dentro dele).
    // O iframe só entra na página com a caixa parada, em tamanho real: o Chrome
    // desenha a página de outro site no tamanho que ela tinha ao entrar e, se a
    // caixa ainda estava encolhida pela animação de abertura, o site ficava
    // pequeno no canto da janela (no celular, sobretudo). "adiar" deixa o iframe
    // pronto e quem chama o coloca na tela depois (colocarIframe).
    var iframeAdiado = null;
    function colocarIframe() {
      if (!iframeAdiado) return;
      tela.appendChild(iframeAdiado);
      iframeAdiado = null;
    }

    function carregar(i, adiar) {
      var a = links[i];
      atual = i;
      origem = a;
      var url = a.href;
      var titulo = a.getAttribute('data-titulo') || '';
      tituloEl.textContent = titulo;
      dominioEl.textContent = a.getAttribute('data-dominio') || '';
      nova.href = url;
      janela.classList.remove('is-pronta');
      if (aviso) aviso.textContent = AVISO;
      if (status) status.textContent = 'Abrindo ' + titulo + '.';

      tirarIframe();
      var f = document.createElement('iframe');
      f.title = titulo + ', landing page ao vivo';
      f.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
      f.setAttribute('allow', 'fullscreen; clipboard-write');
      f.addEventListener('load', function () { pronto(f); });
      f.src = url;
      esperando = f;
      iframe = f;
      iframeAdiado = f;
      if (!adiar) colocarIframe();

      timerLento = setTimeout(function () {
        if (esperando !== f || !aviso) return;
        aviso.textContent = 'A página está demorando para abrir. ';
        var link = document.createElement('a');
        link.href = url;
        link.target = '_blank';
        link.rel = 'noopener';
        link.textContent = 'Abrir em nova aba';
        aviso.appendChild(link);
      }, 9000);
    }

    function definirModo(celular, animar) {
      modos.forEach(function (b) {
        b.setAttribute('aria-pressed', String((b.getAttribute('data-modo') === 'celular') === celular));
      });
      if (janela.classList.contains('is-celular') === celular) return;
      if (!animar || !comMovimento()) { janela.classList.toggle('is-celular', celular); return; }
      tela.classList.add('is-trocando');
      clearTimeout(timerTroca);
      timerTroca = setTimeout(function () {
        janela.classList.toggle('is-celular', celular);
        requestAnimationFrame(function () { tela.classList.remove('is-trocando'); });
      }, 180);
    }

    // el: o cartão clicado (pode ser uma cópia na parede): a janela nasce dele
    function abrir(i, el) {
      if (janela.open) { trocar(i); return; }
      fechando = false;
      if (!mqModos.matches) definirModo(false, false);
      doc.classList.add('modal-aberto');
      parede.pausar(true);
      var animar = comMovimento();
      carregar(i, animar);
      if (el) origem = el;
      janela.showModal();
      botaoFechar.focus({ preventScroll: true });
      if (!animar) return;
      var entrada = caixa.animate(
        [{ transform: ate(capaDe(origem)), opacity: 0.5 }, { transform: 'none', opacity: 1 }],
        { duration: 640, easing: CURVA }
      );
      // a página entra quando a caixa termina de crescer (ou se a animação for cortada)
      entrada.onfinish = colocarIframe;
      entrada.oncancel = colocarIframe;
      $$('.janela__barra, .janela__palco', caixa).forEach(function (el) {
        el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 360, delay: 220, easing: 'ease-out', fill: 'backwards' });
      });
      fundo.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 420, easing: 'ease-out' });
    }

    function trocar(i) {
      i = (i + links.length) % links.length;
      if (!comMovimento()) { carregar(i); return; }
      tela.classList.add('is-trocando');
      clearTimeout(timerTroca);
      timerTroca = setTimeout(function () {
        carregar(i);
        requestAnimationFrame(function () { tela.classList.remove('is-trocando'); });
      }, 180);
    }

    // limpa tudo quando a janela fecha (pelo botão, pelo fundo ou pelo Esc)
    function aoFechar() {
      tirarIframe();
      clearTimeout(timerTroca);
      tela.classList.remove('is-trocando');
      janela.classList.remove('is-pronta');
      doc.classList.remove('modal-aberto');
      parede.pausar(false);
      fechando = false;
      sujo = true;
      // o foco volta para o cartão original (as cópias da parede ficam fora do Tab)
      if (links[atual]) links[atual].focus({ preventScroll: true });
    }

    function fechar() {
      if (!janela.open || fechando) return;
      fechando = true;
      if (!comMovimento()) { janela.close(); return; }
      // o site sai antes de a caixa encolher (o fundo escuro da janela volta para a capa)
      tirarIframe();
      // volta para a capa de onde saiu, se ela estiver na tela
      var r = origem ? capaDe(origem) : null;
      var naTela = r && r.bottom > 0 && r.top < window.innerHeight && r.width > 0;
      var quadros = naTela
        ? [{ transform: 'none', opacity: 1 }, { opacity: 1, offset: 0.55 }, { transform: ate(r), opacity: 0 }]
        : [{ transform: 'none', opacity: 1 }, { transform: 'translateY(24px) scale(.97)', opacity: 0 }];
      var a1 = caixa.animate(quadros, { duration: naTela ? 460 : 260, easing: CURVA, fill: 'forwards' });
      var a2 = fundo.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 340, easing: 'ease-out', fill: 'forwards' });
      a1.onfinish = function () {
        janela.close();
        a1.cancel();
        a2.cancel();
      };
    }

    // um ouvinte para todos os cartões, inclusive as cópias da parede
    area.addEventListener('click', function (e) {
      var a = e.target.closest ? e.target.closest('[data-lp]') : null;
      if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      var i = parseInt(a.getAttribute('data-lp-i'), 10);
      if (isNaN(i) || !links[i]) return;
      e.preventDefault();
      abrir(i, a);
    });

    botaoFechar.addEventListener('click', fechar);
    fundo.addEventListener('click', fechar);
    janela.addEventListener('click', function (e) { if (e.target === janela) fechar(); });
    janela.addEventListener('cancel', function (e) { e.preventDefault(); fechar(); });
    janela.addEventListener('close', aoFechar);
    $('[data-janela-anterior]', janela).addEventListener('click', function () { trocar(atual - 1); });
    $('[data-janela-proximo]', janela).addEventListener('click', function () { trocar(atual + 1); });
    modos.forEach(function (b) {
      b.addEventListener('click', function () { definirModo(b.getAttribute('data-modo') === 'celular', true); });
    });
    aoMudar(mqModos, function (e) { if (!e.matches) definirModo(false, false); });
  }

  // ---- O visor: a peça de design grande, sobre o site
  // Abre na hora com a miniatura (que já está carregada) e troca pela imagem
  // grande quando ela chega. Setas do teclado e deslize para os lados passam
  // de peça; Esc, o fundo ou o X fecham, e a imagem volta para o cartão.
  function iniciarVisor(links, area) {
    var visor = $('[data-visor]');
    if (!visor || typeof visor.showModal !== 'function') return; // sem <dialog>: nova aba
    var fundo = $('[data-visor-fundo]', visor);
    var palco = $('[data-visor-palco]', visor);
    var img = $('[data-visor-img]', visor);
    var barra = $('.visor__barra', visor);
    var tituloEl = $('[data-visor-titulo]', visor);
    var tipoEl = $('[data-visor-tipo]', visor);
    var contador = $('[data-visor-contador]', visor);
    var botaoFechar = $('[data-visor-fechar]', visor);
    var CURVA = 'cubic-bezier(.32, .72, 0, 1)';
    var atual = -1, origem = null, fechando = false, timerTroca = 0, pedidoGrande = null;

    function comMovimento() { return !estatico() && !!img.animate; }
    function dois(x) { return (x < 10 ? '0' : '') + x; }
    function miniDe(a) { return a ? $('img', a) : null; }

    // a imagem ocupa o maior espaço possível no palco, no formato dela
    function encaixar() {
      var a = links[atual];
      if (!a) return;
      var w = parseFloat(a.getAttribute('data-w')) || 1200;
      var h = parseFloat(a.getAttribute('data-h')) || 1200;
      var r = palco.getBoundingClientRect();
      if (!r.width || !r.height) return;
      var k = Math.min(r.width / w, r.height / h, 1.2);
      img.style.width = Math.floor(w * k) + 'px';
      img.style.height = Math.floor(h * k) + 'px';
    }

    function carregar(i) {
      var a = links[i];
      atual = i;
      var mini = miniDe(a);
      tituloEl.textContent = a.getAttribute('data-titulo') || '';
      tipoEl.textContent = a.getAttribute('data-tipo') || '';
      contador.textContent = dois(i + 1) + ' / ' + dois(links.length);
      img.alt = mini ? mini.alt : '';
      img.src = mini ? (mini.currentSrc || mini.src) : a.href;
      encaixar();
      var grande = a.href;
      var p = new Image();
      pedidoGrande = p;
      p.src = grande;
      var trocarSrc = function () { if (pedidoGrande === p && atual === i) img.src = grande; };
      if (p.decode) p.decode().then(trocarSrc, function () {});
      else p.onload = trocarSrc;
    }

    // transform que leva a imagem (no lugar final) até o retângulo r
    function ate(r) {
      var f = img.getBoundingClientRect();
      var dx = r.left + r.width / 2 - (f.left + f.width / 2);
      var dy = r.top + r.height / 2 - (f.top + f.height / 2);
      return 'translate(' + dx.toFixed(1) + 'px, ' + dy.toFixed(1) + 'px) scale(' +
        (r.width / f.width).toFixed(4) + ', ' + (r.height / f.height).toFixed(4) + ')';
    }

    function abrir(i, el) {
      if (visor.open) { trocar(i, i > atual ? 1 : -1); return; }
      fechando = false;
      doc.classList.add('modal-aberto');
      parede.pausar(true);
      origem = el || links[i];
      visor.showModal();
      carregar(i);
      botaoFechar.focus({ preventScroll: true });
      if (!comMovimento()) return;
      var mini = miniDe(origem);
      var r = mini ? mini.getBoundingClientRect() : null;
      if (r && r.width) {
        img.animate([{ transform: ate(r), opacity: 0.6 }, { transform: 'none', opacity: 1 }], { duration: 560, easing: CURVA });
      } else {
        img.animate([{ transform: 'scale(.96)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 360, easing: CURVA });
      }
      barra.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }],
        { duration: 360, delay: 200, easing: 'ease-out', fill: 'backwards' });
      fundo.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 380, easing: 'ease-out' });
    }

    // dir: 1 para a próxima, -1 para a anterior (a imagem sai e entra de lado)
    function trocar(i, dir) {
      i = (i + links.length) % links.length;
      origem = links[i];
      if (!comMovimento()) { carregar(i); return; }
      clearTimeout(timerTroca);
      img.getAnimations().forEach(function (an) { an.cancel(); });
      img.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateX(' + (-dir * 28) + 'px)' }],
        { duration: 150, easing: 'ease-in', fill: 'forwards' });
      timerTroca = setTimeout(function () {
        img.getAnimations().forEach(function (an) { an.cancel(); });
        carregar(i);
        img.animate([{ opacity: 0, transform: 'translateX(' + (dir * 28) + 'px)' }, { opacity: 1, transform: 'none' }],
          { duration: 320, easing: CURVA });
      }, 150);
    }

    function aoFechar() {
      clearTimeout(timerTroca);
      pedidoGrande = null;
      img.getAnimations().forEach(function (an) { an.cancel(); });
      doc.classList.remove('modal-aberto');
      parede.pausar(false);
      fechando = false;
      sujo = true;
      // o foco volta para a peça original (as cópias da parede ficam fora do Tab)
      if (links[atual]) links[atual].focus({ preventScroll: true });
    }

    function fechar() {
      if (!visor.open || fechando) return;
      fechando = true;
      if (!comMovimento()) { visor.close(); return; }
      clearTimeout(timerTroca);
      img.getAnimations().forEach(function (an) { an.cancel(); });
      // volta para o cartão de onde saiu, se ele estiver à vista na parede
      var mini = miniDe(origem);
      var r = mini ? mini.getBoundingClientRect() : null;
      var caixa = origem && origem.closest('.parede');
      var rc = caixa ? caixa.getBoundingClientRect() : null;
      var visivel = r && r.width > 0 && r.bottom > 0 && r.top < window.innerHeight &&
        (!rc || (r.top > rc.top + rc.height * 0.12 && r.bottom < rc.bottom - rc.height * 0.12));
      var quadros = visivel
        ? [{ transform: 'none', opacity: 1 }, { opacity: 1, offset: 0.6 }, { transform: ate(r), opacity: 0 }]
        : [{ transform: 'none', opacity: 1 }, { transform: 'translateY(16px) scale(.97)', opacity: 0 }];
      var a1 = img.animate(quadros, { duration: visivel ? 440 : 240, easing: CURVA, fill: 'forwards' });
      var a2 = fundo.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 340, easing: 'ease-out', fill: 'forwards' });
      var a3 = barra.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, easing: 'ease-out', fill: 'forwards' });
      a1.onfinish = function () {
        visor.close();
        a1.cancel(); a2.cancel(); a3.cancel();
      };
    }

    // um ouvinte para todas as peças, inclusive as cópias da parede
    area.addEventListener('click', function (e) {
      var a = e.target.closest ? e.target.closest('[data-peca]') : null;
      if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      var i = parseInt(a.getAttribute('data-peca-i'), 10);
      if (isNaN(i) || !links[i]) return;
      e.preventDefault();
      abrir(i, a);
    });

    botaoFechar.addEventListener('click', fechar);
    fundo.addEventListener('click', fechar);
    visor.addEventListener('cancel', function (e) { e.preventDefault(); fechar(); });
    visor.addEventListener('close', aoFechar);
    $('[data-visor-anterior]', visor).addEventListener('click', function () { trocar(atual - 1, -1); });
    $('[data-visor-proximo]', visor).addEventListener('click', function () { trocar(atual + 1, 1); });
    visor.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowRight') { e.preventDefault(); trocar(atual + 1, 1); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); trocar(atual - 1, -1); }
    });

    // deslize para os lados na imagem (toque): passa de peça
    var x0 = 0, y0 = 0, toqueId = -1;
    img.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse') return;
      toqueId = e.pointerId; x0 = e.clientX; y0 = e.clientY;
    });
    img.addEventListener('pointerup', function (e) {
      if (e.pointerId !== toqueId) return;
      toqueId = -1;
      var dx = e.clientX - x0, dy = e.clientY - y0;
      if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.4) trocar(atual + (dx < 0 ? 1 : -1), dx < 0 ? 1 : -1);
    });
    img.addEventListener('pointercancel', function () { toqueId = -1; });

    window.addEventListener('resize', function () { if (visor.open) encaixar(); });
  }

  /* ---------------------------------------------------------
     Entradas: os blocos sobem e acendem quando chegam à tela.
     Só opacidade e translate (a GPU faz sozinha), com a mesma curva de saída
     do resto do site. Irmãos entram em cascata. Feito com WAAPI e a
     propriedade "translate", para não brigar com os transform e transitions
     próprios de cada elemento. Sem JS, com movimento reduzido ou pausado:
     tudo já aparece. A abertura e o Sobre têm as animações deles.
     --------------------------------------------------------- */

  function iniciarEntradas() {
    if (estatico() || !('IntersectionObserver' in window) || !document.body.animate) return;
    var alvos = $$([
      '.servicos .secao__titulo', '.servicos .secao__intro', '.servicos .cartao', '.servicos__controles',
      '.marcas',
      '.projetos .secao__titulo', '.projetos .secao__intro', '.projetos__nota', '.projetos__mais',
      '.contato .secao__titulo', '.contato__convite', '.contato__email', '.contato__acoes > *'
    ].join(','));
    var vh = window.innerHeight;
    // o que já está na tela ao carregar fica como está (sem piscar)
    alvos = alvos.filter(function (el) { return el.getBoundingClientRect().top > vh * 0.92; });
    alvos.forEach(function (el) { el.classList.add('aguarda'); });

    var fila = [], pedido = 0;
    function soltar() {
      pedido = 0;
      // cascata entre irmãos que entram juntos (até 6 degraus)
      var porPai = new Map();
      fila.forEach(function (el) {
        var k = porPai.get(el.parentNode) || 0;
        porPai.set(el.parentNode, k + 1);
        el.animate(
          [{ opacity: 0, translate: '0 32px' }, { opacity: 1, translate: '0 0' }],
          { duration: 1000, delay: Math.min(k, 6) * 90, easing: 'cubic-bezier(.23, 1, .32, 1)', fill: 'backwards' }
        );
        el.classList.remove('aguarda');
      });
      fila = [];
    }
    var io = new IntersectionObserver(function (en) {
      en.forEach(function (e) {
        if (!e.isIntersecting) return;
        // cartões de serviço: entram todos juntos (os de fora, na horizontal, também)
        var grupo = e.target.classList.contains('cartao') ? $$('.cartao.aguarda', e.target.parentNode) : [e.target];
        grupo.forEach(function (el) {
          io.unobserve(el);
          if (fila.indexOf(el) < 0) fila.push(el);
        });
      });
      if (fila.length && !pedido) pedido = requestAnimationFrame(soltar);
    }, { rootMargin: '0px 0px -8% 0px' });
    alvos.forEach(function (el) { io.observe(el); });

    // pausa ou movimento reduzido no meio do caminho: mostra tudo
    function mostrarTudo() {
      io.disconnect();
      $$('.aguarda').forEach(function (el) { el.classList.remove('aguarda'); });
    }
    aoMudar(mqReduz, function () { if (mqReduz.matches) mostrarTudo(); });
    var botao = $('[data-movimento]');
    if (botao) botao.addEventListener('click', function () { if (estatico()) mostrarTudo(); });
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
     Sobre: a frase acende palavra por palavra com a rolagem.
     A seção fica presa na tela enquanto a frase acende. Cada palavra
     tem duas versões empilhadas, thin e black, que trocam de opacidade
     (o layout não mexe); uma luz passa no fundo atrás da palavra que
     está acendendo. No fim aparece o texto de baixo.
     Com movimento reduzido, ou se a frase não couber na tela, ela
     aparece pronta.
     --------------------------------------------------------- */

  var sobre = { ativo: false, foco: [0, 0, 160, 0] };
  var mqMovimento = window.matchMedia('(prefers-reduced-motion: no-preference)');

  function iniciarSobre() {
    var secao = $('[data-sobre]');
    var palco = secao && $('[data-sobre-palco]', secao);
    var grade = palco && $('.sobre__grade', palco);
    var frase = secao && $('[data-acende]', secao);
    if (!palco || !grade || !frase) return;

    // a frase original fica para leitores de tela; a cópia visual é dividida em palavras
    var leitor = document.createElement('span');
    leitor.className = 'sr-only';
    leitor.innerHTML = frase.innerHTML;
    var visual = document.createElement('span');
    visual.className = 'acende';
    visual.setAttribute('aria-hidden', 'true');
    var palavras = [];

    function tratar(no, destino) {
      if (no.nodeType === 3) {
        no.textContent.split(/(\s+)/).forEach(function (parte) {
          if (!parte) return;
          if (/^\s+$/.test(parte)) { destino.appendChild(document.createTextNode(' ')); return; }
          var w = document.createElement('span');
          w.className = 'acende__palavra';
          var fina = document.createElement('span');
          fina.className = 'acende__fina';
          fina.textContent = parte;
          var forte = document.createElement('span');
          forte.className = 'acende__forte';
          forte.textContent = parte;
          w.appendChild(fina);
          w.appendChild(forte);
          destino.appendChild(w);
          palavras.push(w);
        });
      } else if (no.nodeType === 1) {
        // o fecho em <strong> ("a mesma língua.") acende em azul-gelo
        var grupo = document.createElement('span');
        grupo.className = 'acende__fecho';
        destino.appendChild(grupo);
        Array.prototype.slice.call(no.childNodes).forEach(function (f) { tratar(f, grupo); });
      }
    }
    Array.prototype.slice.call(frase.childNodes).forEach(function (f) { tratar(f, visual); });
    frase.textContent = '';
    frase.appendChild(leitor);
    frase.appendChild(visual);

    var N = palavras.length;
    var S = 2.4;               // quantas palavras a borda da luz ocupa
    var centros = [];          // centro de cada palavra: x, y (a partir do topo do palco), altura
    var secTop = 0, secH = 0, vh = 0;
    var ultimoP = -1, completo = false;
    var escrito = new Float32Array(N * 2);

    function limpar() {
      palavras.forEach(function (w) { w.style.removeProperty('--l'); w.style.removeProperty('--g'); });
      for (var i = 0; i < escrito.length; i++) escrito[i] = -1;
    }

    sobre.medir = function () {
      vh = window.innerHeight;
      // presa na tela só se a frase, o título e o texto couberem nela
      var ativo = mqMovimento.matches && grade.offsetHeight + 120 <= vh;
      if (ativo !== sobre.ativo) {
        sobre.ativo = ativo;
        doc.classList.toggle('sobre-ativo', ativo);
      }
      if (!ativo) {
        limpar();
        sobre.foco[3] = 0;
        secao.classList.add('is-completo');
        return;
      }
      var sy = window.scrollY;
      var rs = secao.getBoundingClientRect();
      secTop = rs.top + sy;
      secH = rs.height;
      var rp = palco.getBoundingClientRect();
      centros = palavras.map(function (w) {
        var r = w.getBoundingClientRect();
        return [r.left + r.width * 0.5, r.top - rp.top + r.height * 0.55, r.height];
      });
      for (var i = 0; i < escrito.length; i++) escrito[i] = -1;
      ultimoP = -1;
      sobre.aplicar();
    };

    sobre.aplicar = function () {
      if (!sobre.ativo) return;
      var sy = window.scrollY;
      var curso = Math.max(1, secH - vh);
      var bruto = limitar((sy - secTop) / curso, 0, 1);
      // a frase acende entre 5% e 83% do caminho; depois fica acesa um pouco
      var p = limitar((bruto - 0.05) / 0.78, 0, 1);
      var cabeca = -S + p * (N + 2 * S);

      if (Math.abs(p - ultimoP) > 0.0001) {
        ultimoP = p;
        for (var i = 0; i < N; i++) {
          var d = cabeca - i;
          var l = limitar(d / S + 0.5, 0, 1);
          var g = p < 1 ? Math.exp(-(d * d) / (S * S * 0.45)) : 0;
          if (Math.abs(l - escrito[i * 2]) > 0.003) {
            palavras[i].style.setProperty('--l', l.toFixed(3));
            escrito[i * 2] = l;
          }
          if (Math.abs(g - escrito[i * 2 + 1]) > 0.003) {
            palavras[i].style.setProperty('--g', g.toFixed(3));
            escrito[i * 2 + 1] = g;
          }
        }
        if (p >= 0.97 && !completo) {
          completo = true;
          secao.classList.add('is-completo');
        }
      }

      // a luz do fundo fica atrás da palavra que está acendendo
      var visivel = secTop - sy < vh && secTop + secH - sy > 0;
      var k = limitar(cabeca, 0, N - 1), k0 = Math.floor(k), k1 = Math.min(N - 1, k0 + 1), f = k - k0;
      var c0 = centros[k0], c1 = centros[k1];
      if (!c0 || !c1 || !visivel) { sobre.foco[3] = 0; return; }
      var topoPalco = Math.min(Math.max(secTop - sy, 0), secTop + secH - vh - sy);
      sobre.foco[0] = c0[0] + (c1[0] - c0[0]) * f;
      sobre.foco[1] = topoPalco + c0[1] + (c1[1] - c0[1]) * f;
      sobre.foco[2] = Math.max(110, c0[2] * 2.1);
      sobre.foco[3] = Math.min(1, p * 8) * Math.min(1, (1 - p) * 5);
    };

    aoMudar(mqMovimento, function () { sobre.medir(); medirTudo(); });
    sobre.medir();
  }

  /* ---------------------------------------------------------
     Rolagem: trilho e sobre (também sem WebGL)
     --------------------------------------------------------- */

  var pedidoRolagem = 0;
  function aoRolar() {
    if (pedidoRolagem) return;
    pedidoRolagem = requestAnimationFrame(function () {
      pedidoRolagem = 0;
      if (trilho.aplicar) trilho.aplicar();
      if (sobre.aplicar) sobre.aplicar();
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
        py: new Float32Array(letras.length),
        medido: false,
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
    remedirLetras = true;
  }

  // Leitura: centro de cada letra visível. As posições ficam guardadas em
  // coordenadas da página e só são relidas de tempos em tempos (e depois de
  // mudanças de layout): ler a caixa de cada letra a cada quadro, logo depois de
  // mudar o peso delas, forçava um layout inteiro por quadro e travava a rolagem
  // no celular. Os pares de eixos mantêm a largura da palavra, então a letra
  // quase não sai do lugar quando engrossa.
  var letrasMedidasEm = 0;
  var remedirLetras = true;
  var remedirAte = 0;

  function lerLetras(agora) {
    var sy = window.scrollY;
    var todas = remedirLetras || agora < remedirAte || agora - letrasMedidasEm > 1200;
    if (todas) { letrasMedidasEm = agora; remedirLetras = false; }
    for (var m = 0; m < morphs.length; m++) {
      var it = morphs[m];
      if (!it.visivel) continue;
      var i;
      if (todas || !it.medido) {
        for (i = 0; i < it.letras.length; i++) {
          var r = it.letras[i].getBoundingClientRect();
          it.cx[i] = r.left + r.width * 0.5;
          it.py[i] = r.top + sy + r.height * 0.56;
        }
        it.medido = true;
      }
      for (i = 0; i < it.letras.length; i++) it.cy[i] = it.py[i] - sy;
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

  // seções com fundo próprio no shader (a ordem é a do luz.js: o sobre entrou por último)
  var SECOES = ['hero', 'servicos', 'projetos', 'contato', 'sobre'];
  var medidas = { secoes: {}, servicos: null, galeria: null, contato: null, email: null, titulos: [] };

  var estado = {
    tempo: 0,
    dt: 1 / 60,
    fase: 0,
    desenho: 1,
    pulso: 1,
    scrollY: 0,
    mouse: [-9999, -9999, 0],
    secoes: [[0, 0], [0, 0], [0, 0], [0, 0], [0, 0]],
    borda: 160,
    // brilho líquido: 0-2 e 9-10 nos serviços, 3-5 no contato, 6-8 nos projetos, 11-14 no sobre
    fontes: [
      [0, 0, 1, 0], [0, 0, 1, 0], [0, 0, 1, 0],
      [0, 0, 1, 0], [0, 0, 1, 0], [0, 0, 1, 0],
      [0, 0, 1, 0], [0, 0, 1, 0], [0, 0, 1, 0],
      [0, 0, 1, 0], [0, 0, 1, 0],
      [0, 0, 1, 0], [0, 0, 1, 0], [0, 0, 1, 0], [0, 0, 1, 0]
    ],
    // luz que atravessa cada título de seção com a rolagem (só as letras a sentem)
    luzes: [],
    // sobre: a luz atrás da palavra que acende [x, y, raio, força]
    foco: [0, 0, 160, 0],
    // tinta do cursor: respingos do quadro [x, y, dx, dy, tipo, ...]
    tinta: { ligado: false, respingos: [], rolagem: 0 },
    grao: 0.03
  };

  // sobreBotao: o cursor está num botão ou link (a luz dele fica mais fraca)
  var ponteiro = { x: 0, y: 0, ate: 0, toque: false, sobreBotao: false };
  // posição do mouse para a tinta (ux/uy: onde estava no quadro anterior) e cliques
  var tinta = { x: 0, y: 0, ux: -1, uy: -1, mexeu: false, cliques: [] };
  // a abertura (linhas traçando) só começa quando o pré-carregamento sai da frente
  var cena = { inicio: Infinity, comAbertura: false, impulso: 0, ultimoY: 0, yTinta: 0, mx: 0, my: 0 };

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
    // projetos: o brilho fica atrás da galeria
    var gp = $('[data-galeria-palco]');
    if (gp) {
      var rg = gp.getBoundingClientRect();
      medidas.galeria = { top: rg.top + sy, h: rg.height };
    }
    var c = medidas.secoes.contato;
    if (c) {
      medidas.contato = { top: c.top, bottom: c.bottom };
      var rod = $('.rodape');
      if (rod) c.bottom = rod.getBoundingClientRect().bottom + sy;
    }
    var em = $('.contato__email');
    if (em) {
      var re = em.getBoundingClientRect();
      medidas.email = { left: re.left, top: re.top + sy, width: re.width, height: re.height };
    }
    // títulos das seções: a caixa do texto (a largura é a das letras, não a da coluna)
    medidas.titulos = $$('.secao__titulo .morph').map(function (m) {
      var rt = m.getBoundingClientRect();
      return { left: rt.left, top: rt.top + sy, width: rt.width, height: rt.height };
    });
    while (estado.luzes.length < medidas.titulos.length) estado.luzes.push([0, 0, 1, 0]);
    estado.luzes.length = medidas.titulos.length;
  }

  function atualizarCena(luz, dt, agora, parado) {
    var vw = luz.vw, vh = luz.vh;
    var sy = window.scrollY;
    estado.scrollY = sy;
    estado.dt = dt;

    // seções na tela (a abertura acende até o topo; o contato, até o fim)
    for (var i = 0; i < SECOES.length; i++) {
      var s = medidas.secoes[SECOES[i]];
      if (!s) continue;
      estado.secoes[i][0] = s.top - sy - (SECOES[i] === 'hero' ? 400 : 0);
      estado.secoes[i][1] = s.bottom - sy + (SECOES[i] === 'contato' ? 400 : 0);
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
    // sobre um botão a luz do cursor baixa, para o hover não estourar de brilho
    var alvoForca = ativo ? (ponteiro.toque ? 0.85 : ponteiro.sobreBotao ? 0.4 : 1) : 0;
    if (parado) estado.mouse[2] = 0;
    else estado.mouse[2] += (alvoForca - estado.mouse[2]) * (1 - Math.exp(-dt * (ativo ? 5 : 1.6)));

    // tinta: o caminho do mouse desde o último quadro vira uma fileira de respingos
    var T = estado.tinta;
    T.respingos.length = 0;
    T.ligado = !parado && !!luz.tinta;
    T.rolagem = sy - cena.yTinta;
    cena.yTinta = sy;
    if (T.ligado) {
      if (tinta.mexeu) {
        if (tinta.ux >= 0) {
          var tdx = tinta.x - tinta.ux, tdy = tinta.y - tinta.uy;
          var td = Math.sqrt(tdx * tdx + tdy * tdy);
          if (td > 0.5 && td < Math.max(vw, vh) * 0.35) {
            var nr = Math.min(6, Math.ceil(td / 26));
            for (var q = 1; q <= nr; q++) {
              T.respingos.push(tinta.ux + tdx * q / nr, tinta.uy + tdy * q / nr, tdx / nr, tdy / nr, 1);
            }
          }
        }
        tinta.ux = tinta.x;
        tinta.uy = tinta.y;
        tinta.mexeu = false;
      }
      for (var c2 = 0; c2 + 1 < tinta.cliques.length; c2 += 2) {
        T.respingos.push(tinta.cliques[c2], tinta.cliques[c2 + 1], 0, 0, 2);
      }
    }
    tinta.cliques.length = 0;

    // profundidade: as duas metades do VL se deslocam um pouco com o cursor
    var forca = estado.mouse[2];
    var mx = (estado.mouse[0] / vw - 0.5) * forca, my = (estado.mouse[1] / vh - 0.5) * forca;
    cena.mx += (mx - cena.mx) * (1 - Math.exp(-dt * 3));
    cena.my += (my - cena.my) * (1 - Math.exp(-dt * 3));
    if (luz.figuras[0]) { luz.figuras[0].ox = -cena.mx * 16; luz.figuras[0].oy = -cena.my * 10; }
    if (luz.figuras[1]) { luz.figuras[1].ox = cena.mx * 22; luz.figuras[1].oy = cena.my * 14; }

    // títulos das seções: enquanto o título sobe pela tela, uma luz invisível
    // o atravessa da esquerda para a direita e as letras engrossam por onde ela passa
    var TT = medidas.titulos;
    for (var k = 0; k < TT.length; k++) {
      var tt = TT[k], lz = estado.luzes[k];
      var topoT = tt.top - sy;
      if (topoT > vh || topoT + tt.height < 0) { lz[3] = 0; continue; }
      var pT = limitar((vh - topoT) / (vh + tt.height), 0, 1);
      lz[0] = tt.left - tt.width * 0.15 + tt.width * 1.3 * pT;
      lz[1] = topoT + tt.height * 0.55;
      lz[2] = Math.max(36, tt.height * 0.5);
      lz[3] = 0.95;
    }

    // sobre: a luz segue a palavra que acende, deslizando de uma para a outra
    var fo = sobre.foco, ef = estado.foco;
    var kf = parado ? 1 : 1 - Math.exp(-dt * 7);
    if (ef[3] < 0.01) { ef[0] = fo[0]; ef[1] = fo[1]; }
    ef[0] += (fo[0] - ef[0]) * kf;
    ef[1] += (fo[1] - ef[1]) * kf;
    ef[2] = fo[2];
    ef[3] += (fo[3] - ef[3]) * kf;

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
      // anomalias: duas manchas que vagam pela seção e respiram (o raio pulsa devagar)
      var sTop = Sv.secTop - sy, sH = Sv.secBottom - Sv.secTop;
      F[9][0] = vw * (0.42 + 0.16 * Math.sin(t * 0.09 + 1.3)) + vw * 0.08 * pv;
      F[9][1] = sTop + sH * (0.16 + 0.06 * Math.cos(t * 0.12 + 0.4));
      F[9][2] = base * 0.13 * (1 + 0.16 * Math.sin(t * 0.37));
      F[9][3] = 0.62;
      F[10][0] = vw * (0.04 + 0.08 * Math.cos(t * 0.1 + 2.2));
      F[10][1] = cy + Sv.h * (0.32 + 0.08 * Math.sin(t * 0.14 + 1.1));
      F[10][2] = base * 0.17 * (1 + 0.14 * Math.sin(t * 0.29 + 2));
      F[10][3] = 0.7;
    }

    // sobre: quatro anomalias azuis em volta do texto, vagando e respirando.
    // A maior fica no alto, à direita; a do meio cruza a seção devagar.
    var So = medidas.secoes.sobre;
    if (So) {
      var aT = So.top - sy, aH = So.bottom - So.top;
      F[11][0] = vw * (retr ? 0.96 : 0.9) + Math.sin(t * 0.13) * vw * 0.04;
      F[11][1] = aT + aH * 0.2 + Math.cos(t * 0.11 + 1) * aH * 0.06;
      F[11][2] = base * 0.22 * (1 + 0.12 * Math.sin(t * 0.31));
      F[11][3] = 0.85;
      F[12][0] = vw * 0.06 + Math.cos(t * 0.12 + 3) * vw * 0.05;
      F[12][1] = aT + aH * 0.86 + Math.sin(t * 0.15 + 2) * aH * 0.05;
      F[12][2] = base * 0.2 * (1 + 0.14 * Math.sin(t * 0.27 + 1.5));
      F[12][3] = 0.75;
      F[13][0] = vw * (0.5 + 0.22 * Math.sin(t * 0.07 + 0.6));
      F[13][1] = aT + aH * (0.58 + 0.12 * Math.sin(t * 0.09 + 2.4));
      F[13][2] = base * 0.11 * (1 + 0.2 * Math.sin(t * 0.43 + 0.8));
      F[13][3] = 0.5;
      F[14][0] = vw * (retr ? 0.72 : 0.62) + Math.cos(t * 0.16 + 5) * vw * 0.05;
      F[14][1] = aT + aH * 0.94 + Math.cos(t * 0.13 + 4) * aH * 0.04;
      F[14][2] = base * 0.09 * (1 + 0.22 * Math.sin(t * 0.39 + 3));
      F[14][3] = 0.45;
    }

    // projetos: o brilho líquido do contato atrás da vitrine.
    // A grade é alta, então a fonte grande acompanha a tela (fica atrás dos
    // cartões que estão à vista) e é mais fraca, para não apagar as legendas.
    var G = medidas.galeria;
    if (G) {
      var gy = G.top - sy + G.h * 0.5;
      var gMeio = limitar(vh * 0.5, G.top - sy + vh * 0.3, G.top - sy + G.h - vh * 0.3);
      F[6][0] = vw * (retr ? 0.5 : 0.56) + Math.sin(t * 0.17) * vw * 0.08;
      F[6][1] = gMeio + Math.cos(t * 0.13) * vh * 0.06;
      F[6][2] = base * (retr ? 0.24 : 0.2);
      F[6][3] = 0; // sem a mancha central (só ficam as das bordas)
      F[7][0] = vw * (retr ? 0.06 : 0.1) + Math.cos(t * 0.11 + 4) * vw * 0.04;
      F[7][1] = gy + G.h * 0.62 + Math.sin(t * 0.19 + 3) * G.h * 0.04;
      F[7][2] = base * 0.2;
      F[7][3] = 0.6;
      // a menor fica no alto, à direita, sem apagar o texto de introdução
      F[8][0] = vw * (retr ? 0.97 : 0.93) + Math.sin(t * 0.14 + 2) * vw * 0.03;
      F[8][1] = gy - G.h * (retr ? 0.5 : 0.62) + Math.cos(t * 0.15 + 1) * G.h * 0.04;
      F[8][2] = base * 0.13;
      F[8][3] = 0.45;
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
    var desfoque = mqFino.matches;
    // as letras sobem durante a entrada: a posição delas é relida a cada quadro até o fim
    remedirAte = performance.now() + 2800;
    $$('.morph .linha', h1).forEach(function (linha, li) {
      $$('.letra', linha).forEach(function (letra, i) {
        letra.animate(
          desfoque ? [
            { opacity: 0, transform: 'translateY(.38em)', filter: 'blur(8px)' },
            { opacity: 1, transform: 'none', filter: 'blur(0px)' }
          ] : [
            { opacity: 0, transform: 'translateY(.38em)' },
            { opacity: 1, transform: 'none' }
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
      topo.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 700, delay: 900, easing: curva, fill: 'backwards' });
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

  // Toque: o hero usa a altura da tela medida uma vez (ver .hero no CSS)
  function congelarHero() {
    var hero = $('.hero');
    if (!hero || mqFino.matches) return;
    var largura = 0;
    function medir() {
      if (window.innerWidth === largura) return;
      largura = window.innerWidth;
      // a menor altura (com as barras à mostra), como o svh no Safari
      hero.style.setProperty('--vhf', (Math.min(window.innerHeight, document.documentElement.clientHeight) / 100).toFixed(2) + 'px');
    }
    medir();
    window.addEventListener('resize', medir);
  }

  function iniciarLuz() {
    var canvas = $('[data-luz]');
    var Luz = window.Luz;
    // a luz é feita de brilhos suaves: não precisa da densidade toda de uma tela retina.
    // A tinta só existe com mouse (no toque ela pesaria e não tem cursor para seguir).
    var luz = canvas && Luz ? new Luz(canvas, {
      qualidade: 1,
      dprMax: mqFino.matches ? 1.5 : 1.25,
      tinta: mqFino.matches && !mqReduz.matches,
      seguir: !mqFino.matches
    }) : null;
    if (luz && luz.ok && luz.seguir) {
      // margem de 22% da tela acima e abaixo: cobre um deslize rápido entre dois quadros
      luz.margem = Math.round(Math.max(window.innerHeight, 480) * 0.22);
      canvas.style.setProperty('--luz-m', luz.margem + 'px');
      canvas.classList.add('segue');
      // Altura congelada em px: no Chrome do celular as barras entram e saem
      // durante a rolagem e a altura "da tela" muda; cada mudança apagava e
      // recriava o canvas (piscada). Agora só a largura (girar o celular) mexe.
      var larguraLuz = window.innerWidth;
      var congelar = function () {
        canvas.style.height = '';
        canvas.style.height = canvas.clientHeight + 'px';
      };
      congelar();
      window.addEventListener('resize', function () {
        if (window.innerWidth === larguraLuz) return;
        larguraLuz = window.innerWidth;
        congelar();
      });
      luz.redimensionar();
    }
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
    return luz;
  }

  var luzAtiva = null;

  function medirTudo() {
    if (trilho.medir) trilho.medir();
    if (sobre.medir) sobre.medir();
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
    iniciarSobre();
    iniciarMarcas();
    congelarHero();
    iniciarVitrine();
    iniciarEntradas();
    window.addEventListener('scroll', aoRolar, { passive: true });

    var espera = 0;
    function aoRedimensionar() {
      clearTimeout(espera);
      espera = setTimeout(medirTudo, 140);
    }
    // No celular a barra de endereço some e volta durante a rolagem e cada vez a
    // janela muda de altura. Nada no layout depende disso (vh, svh e lvh não
    // mudam), então só a largura ou um salto grande de altura pedem nova medida.
    var janelaW = window.innerWidth, janelaH = window.innerHeight;
    window.addEventListener('resize', function () {
      var w = window.innerWidth, h = window.innerHeight;
      var soBarra = !mqFino.matches && w === janelaW && Math.abs(h - janelaH) < 200;
      janelaW = w; janelaH = h;
      if (!soBarra) aoRedimensionar();
    });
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
      esperarFontes(2500).then(function () {
        carga.concluir('fontes');
        medirTudo();
      });
      carga.aoSair(function () { doc.classList.remove('is-entrando'); });
      return;
    }

    esperarFontes(2500).then(function () {
      carga.concluir('fontes');
      luzAtiva = luz;
      prepararMorphs();
      medirTudo();
      observarPonteiro();

      cena.comAbertura = comMovimento && !estatico();
      cena.ultimoY = window.scrollY;
      cena.yTinta = window.scrollY;
      laco(luz, function () { carga.concluir('luz'); });

      // a abertura começa quando o pré-carregamento sai da frente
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
        var alvo = e.target;
        ponteiro.sobreBotao = !!(alvo && alvo.closest && alvo.closest('.botao, .behance, .cartao__acao, .servicos__seta, .lp__link, .peca__link, .movimento'));
        tinta.x = e.clientX;
        tinta.y = e.clientY;
        tinta.mexeu = true;
      }
    }, { passive: true });

    document.addEventListener('mouseout', function (e) {
      if (e.relatedTarget) return;
      ponteiro.ate = 0;
      tinta.ux = -1; // ao voltar, a tinta recomeça do ponto onde o mouse entrar
    });

    window.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse') {
        if (e.button === 0 && tinta.cliques.length < 8) tinta.cliques.push(e.clientX, e.clientY);
        return;
      }
      // toque: sem luz no dedo (no celular ela engrossava o título da abertura
      // no primeiro deslize e a página dava um tranco)
    }, { passive: true });
  }

  /* ---------------------------------------------------------
     Laço de animação
     --------------------------------------------------------- */

  var rafId = 0;

  function laco(luz, aoPrimeiroQuadro) {
    var ultimo = 0;
    var ultimoScroll = -1;
    var toque = !mqFino.matches;
    var movidoEm = 0; // última vez que a página rolou
    var primeiro = true;

    function quadro(agora) {
      rafId = requestAnimationFrame(quadro);
      // a janela da vitrine e o menu cobrem a tela: a luz espera (o iframe agradece)
      if (doc.classList.contains('modal-aberto') || doc.classList.contains('menu-aberto')) {
        ultimo = 0;
        return;
      }
      var sy = window.scrollY;
      if (sy !== ultimoScroll) movidoEm = agora;
      // Telas de toque: ~30 quadros por segundo com a página parada, para poupar
      // bateria; rolando, a luz acompanha a tela a cada quadro (a 30 qps o fundo
      // ficava atrasado em relação ao conteúdo e a rolagem parecia engasgar).
      // sem limite de quadros: a 30 qps a luz e as anomalias andavam aos trancos
      var capado = false;
      if (!ultimo) ultimo = agora;
      var bruto = agora - ultimo;
      if (capado && bruto < 30 && !primeiro) return;
      ultimo = agora;
      var dt = Math.min(bruto / 1000, 1 / 20);

      var parado = estatico();
      if (parado && !sujo && sy === ultimoScroll) return;
      ultimoScroll = sy;
      sujo = false;

      // 1. leitura
      lerLetras(agora);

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
      if (!parado) luz.medirQuadro(bruto, capado ? 48 : 26);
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
