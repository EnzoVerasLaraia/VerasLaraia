/*!
 * Veras Laraia Design · interações da página
 *  - pré-carregamento: uma linha de luz atravessa o nome e a tela se abre ao meio
 *  - linhas de luz (luz.js), o fundo de cada seção e a tinta que segue o cursor
 *  - morph thin → black das letras onde a luz passa
 *  - sobre: a frase acende palavra por palavra com a rolagem
 *  - faixa de logos em loop e trilho horizontal dos serviços
 *  - menu, topo, copiar e-mail e pausa das animações
 *  (a galeria de projetos fica no galeria.js)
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

  // seções com fundo próprio no shader (o sobre fica no azul-escuro, com a luz da leitura)
  var SECOES = ['hero', 'servicos', 'projetos', 'contato'];
  var medidas = { secoes: {}, servicos: null, galeria: null, contato: null, email: null, titulos: [] };

  var estado = {
    tempo: 0,
    dt: 1 / 60,
    fase: 0,
    desenho: 1,
    pulso: 1,
    scrollY: 0,
    mouse: [-9999, -9999, 0],
    secoes: [[0, 0], [0, 0], [0, 0], [0, 0]],
    borda: 160,
    // brilho líquido: 0-2 nos serviços, 3-5 no contato, 6-8 nos projetos
    fontes: [
      [0, 0, 1, 0], [0, 0, 1, 0], [0, 0, 1, 0],
      [0, 0, 1, 0], [0, 0, 1, 0], [0, 0, 1, 0],
      [0, 0, 1, 0], [0, 0, 1, 0], [0, 0, 1, 0]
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
      estado.secoes[i][0] = s.top - sy - (i === 0 ? 400 : 0);
      estado.secoes[i][1] = s.bottom - sy + (i === SECOES.length - 1 ? 400 : 0);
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
    }

    // projetos: onde antes passava o anel, o brilho líquido do contato.
    // Uma fonte grande atrás da fileira de capas e duas menores nos cantos.
    var G = medidas.galeria;
    if (G) {
      var gy = G.top - sy + G.h * 0.5;
      F[6][0] = vw * 0.5 + Math.sin(t * 0.17) * vw * 0.06;
      F[6][1] = gy + G.h * 0.08 + Math.cos(t * 0.13) * G.h * 0.06;
      F[6][2] = base * (retr ? 0.27 : 0.24);
      F[6][3] = 0.95;
      F[7][0] = vw * (retr ? 0.06 : 0.1) + Math.cos(t * 0.11 + 4) * vw * 0.04;
      F[7][1] = gy + G.h * 0.62 + Math.sin(t * 0.19 + 3) * G.h * 0.04;
      F[7][2] = base * 0.2;
      F[7][3] = 0.7;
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
    // a luz é feita de brilhos suaves: não precisa da densidade toda de uma tela retina.
    // A tinta só existe com mouse (no toque ela pesaria e não tem cursor para seguir).
    var luz = canvas && Luz ? new Luz(canvas, {
      qualidade: 1,
      dprMax: mqFino.matches ? 1.5 : 1.25,
      tinta: mqFino.matches && !mqReduz.matches
    }) : null;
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
        ponteiro.sobreBotao = !!(alvo && alvo.closest && alvo.closest('.botao, .behance, .cartao__acao, .galeria__seta, .movimento'));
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
