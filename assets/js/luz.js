/*!
 * Veras Laraia Design · linhas de luz (WebGL)
 *  - o contorno do VL desenhado como luz, com pulsos que percorrem as linhas
 *  - um fundo por seção: brilho na abertura, brilho líquido (serviços e
 *    contato) e anel neon (projetos), com passagens longas entre elas
 *  - campo(x, y): quanta luz chega a um ponto da tela (usado no morph das letras)
 *
 * As medidas são em px de CSS, com origem no canto superior esquerdo da tela.
 */
(function () {
  'use strict';

  var RAIO = 64;           // px em volta de cada segmento que o shader de linhas pode acender
  var SIGMA_PULSO = 46;    // alcance de um pulso sobre as letras
  var SEM_LIMITE = 9000;   // "infinito" que cabe em mediump
  var RASTRO = [1, 0.6, 0.35, 0.18]; // peso da cabeça do pulso e de três pontos atrás dela

  /* ---------------------------------------------------------
     Caminhos do SVG: só comandos absolutos M, L, H, V e Z,
     que é o que o desenho do VL usa.
     --------------------------------------------------------- */

  function lerPoligonos(d) {
    var tokens = d.match(/[MLHVZ]|-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) || [];
    var polys = [];
    var atual = null;
    var x = 0, y = 0, cmd = '', i = 0;

    function fechar() {
      if (!atual) return;
      var p0 = atual[0], pn = atual[atual.length - 1];
      if (atual.length > 1 && Math.abs(p0[0] - pn[0]) < 1e-3 && Math.abs(p0[1] - pn[1]) < 1e-3) atual.pop();
      if (atual.length > 2) polys.push(atual);
      atual = null;
    }

    while (i < tokens.length) {
      var t = tokens[i];
      if (/^[A-Za-z]$/.test(t)) {
        cmd = t.toUpperCase();
        i++;
        if (cmd === 'Z') fechar();
        continue;
      }
      var v = parseFloat(t);
      i++;
      if (cmd === 'M') { fechar(); x = v; y = parseFloat(tokens[i++]); atual = [[x, y]]; cmd = 'L'; }
      else if (cmd === 'L') { x = v; y = parseFloat(tokens[i++]); if (atual) atual.push([x, y]); }
      else if (cmd === 'H') { x = v; if (atual) atual.push([x, y]); }
      else if (cmd === 'V') { y = v; if (atual) atual.push([x, y]); }
    }
    fechar();
    return polys;
  }

  function sorteio(semente) {
    var s = semente % 2147483647;
    if (s <= 0) s += 2147483646;
    return function () { s = s * 16807 % 2147483647; return (s - 1) / 2147483646; };
  }

  function frac(x) { return x - Math.floor(x); }

  /* ---------------------------------------------------------
     Shaders
     --------------------------------------------------------- */

  var VS_FUNDO = [
    'attribute vec2 aPos;',
    'void main() { gl_Position = vec4(aPos, 0.0, 1.0); }'
  ].join('\n');

  var COMUM = [
    'const vec3 NOITE = vec3(0.008, 0.016, 0.047);',
    'const vec3 ABISMO = vec3(0.020, 0.051, 0.141);',
    'const vec3 MARINHO = vec3(0.043, 0.114, 0.302);',
    'const vec3 COBALTO = vec3(0.122, 0.310, 1.0);',
    'const vec3 ELETRICO = vec3(0.298, 0.553, 1.0);',
    'const vec3 GELO = vec3(0.839, 0.902, 1.0);'
  ].join('\n');

  var FS_FUNDO = [
    'uniform vec2 uRes;',
    'uniform vec2 uEscala;',
    'uniform vec2 uVp;',
    'uniform float uTempo;',
    'uniform vec2 uSec[5];',
    'uniform float uBorda;',
    'uniform vec3 uMouse;',
    'uniform vec4 uAnel;',
    'uniform vec4 uFontes[6];',
    'uniform vec3 uSobre;',
    'uniform float uGrao;',
    COMUM,
    'float hash(vec2 p) {',
    '  vec3 p3 = fract(vec3(p.xyx) * 0.1031);',
    '  p3 += dot(p3, p3.yzx + 33.33);',
    '  return fract((p3.x + p3.y) * p3.z);',
    '}',
    'float ruido(vec2 p) {',
    '  vec2 i = floor(p); vec2 f = fract(p);',
    '  vec2 u = f * f * (3.0 - 2.0 * f);',
    '  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);',
    '}',
    // peso de uma seção na altura y; a passagem entre seções vizinhas tem 2 × uBorda
    'float faixa(vec2 s, float y) {',
    '  return smoothstep(s.x - uBorda, s.x + uBorda, y) * (1.0 - smoothstep(s.y - uBorda, s.y + uBorda, y));',
    '}',
    'float gauss(vec2 d, float s) { return exp(-dot(d, d) / (2.0 * s * s)); }',
    'vec3 rampa(float v) {',
    '  vec3 c = mix(NOITE, ABISMO, smoothstep(0.0, 0.28, v));',
    '  c = mix(c, MARINHO, smoothstep(0.22, 0.62, v));',
    '  c = mix(c, COBALTO, smoothstep(0.56, 1.08, v));',
    '  c = mix(c, ELETRICO, smoothstep(1.0, 1.42, v));',
    '  c = mix(c, GELO, smoothstep(1.36, 2.1, v));',
    '  return c;',
    '}',
    // abertura: dois brilhos presos à seção, atrás de cada metade do VL;
    // o de baixo fica um pouco acima do pé, para a passagem aos serviços ser escura e suave
    'float heroLuz(vec2 p) {',
    '  float h = max(uSec[0].y - uSec[0].x - 400.0, 420.0);',
    '  float topo = uSec[0].y - h;',
    '  float e = 0.4 * gauss(p - vec2(uVp.x * 0.86, topo + h * 0.86), h * 0.34);',
    '  e += 0.18 * gauss(p - vec2(uVp.x * 0.06, topo + h * 0.04), h * 0.3);',
    '  return e;',
    '}',
    // projetos: anel neon que gira com a rolagem
    'vec3 anel(vec2 p) {',
    '  vec2 q = p - uAnel.xy;',
    '  float r = length(q);',
    '  float ang = atan(q.y, q.x);',
    '  float R = uAnel.z;',
    '  float d = r - R;',
    '  float forca = 0.5 + 0.5 * sin(ang + uAnel.w * 0.7);',
    '  float nucleo = exp(-d * d / 4.0);',
    '  float halo = exp(-abs(d) / 22.0) * 0.5 + exp(-abs(d) / 130.0) * 0.24;',
    '  halo *= d < 0.0 ? 1.0 : 0.55;',
    '  float tom = 0.5 + 0.5 * sin(ang * 1.6 + uAnel.w);',
    '  vec3 cor = mix(COBALTO, vec3(0.36, 0.78, 1.0), tom);',
    '  vec3 c = (cor * halo + mix(cor, GELO, 0.75) * nucleo * 0.85) * (0.35 + 0.65 * forca);',
    '  float d2 = r - R * 0.8;',
    '  float n2 = exp(-d2 * d2 / 2.5);',
    '  float b2 = exp(-abs(d2) / 16.0) * 0.3 + exp(-abs(d2) / 70.0) * 0.1;',
    '  vec3 cor2 = mix(ELETRICO, vec3(0.42, 0.40, 1.0), tom);',
    '  c += (cor2 * b2 + GELO * n2 * 0.42) * (0.3 + 0.7 * (1.0 - forca));',
    '  return c;',
    '}',
    // serviços e contato: brilho líquido (três gaussianas com o espaço torcido por ruído)
    'float liquido(vec2 p, vec4 a, vec4 b, vec4 c) {',
    '  vec2 w = vec2(ruido(p / 360.0 + vec2(uTempo * 0.04, 1.7)), ruido(p / 360.0 + vec2(4.1, uTempo * 0.035))) - 0.5;',
    '  vec2 q = p + w * 230.0;',
    '  float e = a.w * gauss(q - a.xy, a.z) + b.w * gauss(q - b.xy, b.z) + c.w * gauss(q - c.xy, c.z);',
    '  return smoothstep(0.04, 1.0, e) * 1.55;',
    '}',
    'void main() {',
    '  vec2 p = vec2(gl_FragCoord.x / uEscala.x, (uRes.y - gl_FragCoord.y) / uEscala.y);',
    '  float wH = faixa(uSec[0], p.y);',
    '  float wS = faixa(uSec[1], p.y);',
    '  float wP = faixa(uSec[2], p.y);',
    '  float wB = faixa(uSec[3], p.y);',
    '  float wC = faixa(uSec[4], p.y);',
    '  float E = 0.08 + 0.05 * p.y / uVp.y;',
    '  if (wH > 0.002) E += wH * heroLuz(p);',
    '  if (wS > 0.002) E += wS * liquido(p, uFontes[0], uFontes[1], uFontes[2]);',
    '  if (wB > 0.002) E += wB * 0.4 * gauss(p - uSobre.xy, uSobre.z);',
    '  if (wC > 0.002) E += wC * liquido(p, uFontes[3], uFontes[4], uFontes[5]);',
    '  vec2 dm = p - uMouse.xy;',
    '  E += uMouse.z * 0.2 * exp(-dot(dm, dm) / (2.0 * 240.0 * 240.0));',
    '  vec3 col = rampa(E);',
    '  if (wP > 0.002) col += wP * anel(p);',
    '  vec2 uv = p / uVp - 0.5;',
    '  col *= 1.0 - 0.3 * smoothstep(0.3, 0.9, length(uv * vec2(1.0, 1.15)));',
    '  col += (hash(gl_FragCoord.xy + fract(uTempo * 7.13) * 91.0) - 0.5) * uGrao;',
    '  gl_FragColor = vec4(col, 1.0);',
    '}'
  ].join('\n');

  var VS_LINHAS = [
    'attribute vec4 aAB;',
    'attribute vec2 aCanto;',
    'attribute vec4 aS;',
    'attribute vec4 aPulso;',
    'uniform vec2 uVp;',
    'uniform float uR;',
    'uniform float uFase;',
    'uniform float uDesenho;',
    'uniform float uPulso;',
    'uniform vec4 uFigM[3];',
    'uniform vec4 uFigT[3];',
    'uniform vec4 uFigC[3];',
    'varying vec2 vP;',
    'varying vec4 vAB;',
    'varying vec4 vS;',
    'varying vec4 vH;',
    'varying vec4 vC;',
    'void main() {',
    '  vec4 M = uFigM[0]; vec4 T = uFigT[0]; vec4 C = uFigC[0];',
    '  if (aS.w > 1.5) { M = uFigM[2]; T = uFigT[2]; C = uFigC[2]; }',
    '  else if (aS.w > 0.5) { M = uFigM[1]; T = uFigT[1]; C = uFigC[1]; }',
    '  vec2 a = vec2(M.x * aAB.x + M.z * aAB.y + T.x, M.y * aAB.x + M.w * aAB.y + T.y);',
    '  vec2 b = vec2(M.x * aAB.z + M.z * aAB.w + T.x, M.y * aAB.z + M.w * aAB.w + T.y);',
    '  vec2 d = b - a;',
    '  float L = length(d);',
    '  d = L > 0.0001 ? d / L : vec2(1.0, 0.0);',
    '  vec2 n = vec2(-d.y, d.x);',
    '  vec2 p = mix(a, b, aCanto.x) + d * (aCanto.x * 2.0 - 1.0) * uR + n * aCanto.y * uR;',
    '  float per = aS.z;',
    '  float h = fract(uFase * aPulso.x + aPulso.y) * per;',
    '  float prog = clamp((uDesenho - aPulso.w) / (1.0 - aPulso.w), 0.0, 1.0);',
    '  float lim = prog > 0.9999 ? 9000.0 : prog * per;',
    '  float cab = (prog > 0.0 && prog < 0.9999) ? prog * per : -9000.0;',
    '  vP = p;',
    '  vAB = vec4(a, b);',
    '  vS = vec4(aS.x, aS.y, per, T.w);',
    '  vH = vec4(h, lim, cab, aPulso.z * uPulso);',
    '  vC = vec4(C.x, C.y, C.z, T.z);',
    '  gl_Position = T.z < 0.002 ? vec4(2.0, 2.0, 2.0, 1.0) : vec4(p.x / uVp.x * 2.0 - 1.0, 1.0 - p.y / uVp.y * 2.0, 0.0, 1.0);',
    '}'
  ].join('\n');

  var FS_LINHAS = [
    'uniform vec3 uMouse;',
    'varying vec2 vP;',
    'varying vec4 vAB;',
    'varying vec4 vS;',
    'varying vec4 vH;',
    'varying vec4 vC;',
    COMUM,
    'vec3 luzEm(vec2 q) {',
    '  vec2 a = vAB.xy; vec2 ab = vAB.zw - a;',
    '  float t = clamp(dot(q - a, ab) / max(dot(ab, ab), 0.0001), 0.0, 1.0);',
    '  float d = length(q - a - ab * t);',
    '  float s = mix(vS.x, vS.y, t);',
    '  float per = vS.z; float k = vS.w;',
    '  float vis = clamp((vH.y - s) * k + 0.5, 0.0, 1.0);',
    '  float nucleo = exp(-d * d / 1.3);',
    '  float halo = exp(-d / 5.0);',
    '  vec3 c = (GELO * nucleo * 0.42 + ELETRICO * halo * 0.15) * vis;',
    '  float ds1 = mod(vH.x - s + per, per) * k;',
    '  float ds2 = mod(vH.x + per * 0.5 - s + per, per) * k;',
    '  float ds = min(ds1, ds2);',
    '  float rastro = exp(-ds / 150.0);',
    '  float cabeca = exp(-ds / 14.0);',
    '  float pul = vH.w * vis;',
    '  c += pul * rastro * (GELO * nucleo * 0.9 + ELETRICO * halo * 0.45);',
    '  c += pul * cabeca * (GELO * nucleo * 1.4 + ELETRICO * exp(-d / 10.0) * 0.9 + COBALTO * exp(-d * d / 512.0) * 0.55);',
    '  float ponta = exp(-abs(s - vH.z) * k / 10.0);',
    '  c += ponta * (GELO * nucleo * 1.6 + ELETRICO * exp(-d / 8.0) * 1.1 + COBALTO * exp(-d * d / 700.0) * 0.6);',
    '  return c;',
    '}',
    'void main() {',
    '  vec2 p = vP;',
    '  float m = step(vC.x, p.y) * (1.0 - smoothstep(vC.y - vC.z, vC.y, p.y)) * vC.w;',
    '  if (m <= 0.0) discard;',
    '  vec3 c = luzEm(p);',
    '  vec2 dm = p - uMouse.xy;',
    '  c *= 1.0 + 1.3 * uMouse.z * exp(-dot(dm, dm) / (2.0 * 170.0 * 170.0));',
    '  gl_FragColor = vec4(c * m, 1.0);',
    '}'
  ].join('\n');

  /* ---------------------------------------------------------
     Motor
     --------------------------------------------------------- */

  function Luz(canvas, opcoes) {
    opcoes = opcoes || {};
    this.canvas = canvas;
    this.ok = false;
    this.perdido = false;
    this.qualidade = opcoes.qualidade || 1;
    this.dprMax = opcoes.dprMax || 2;
    this.figuras = [];
    this.vw = 1; this.vh = 1;
    this._pontos = new Float32Array(3 * 256);
    this._nPontos = 0;
    this._segs = [];
    this._media = 0;
    this._contagem = 0;

    var attrs = {
      alpha: false, antialias: false, depth: false, stencil: false,
      premultipliedAlpha: false, preserveDrawingBuffer: false, powerPreference: 'high-performance'
    };
    var gl = null;
    try { gl = canvas.getContext('webgl', attrs) || canvas.getContext('experimental-webgl', attrs); } catch (e) { gl = null; }
    if (!gl) return;
    this.gl = gl;

    var alta = gl.getShaderPrecisionFormat &&
      gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT).precision > 0;
    var prec = 'precision ' + (alta ? 'highp' : 'mediump') + ' float;\n';

    this.pf = this._programa(VS_FUNDO, prec + FS_FUNDO, ['aPos'], [
      'uRes', 'uEscala', 'uVp', 'uTempo', 'uSec', 'uBorda', 'uMouse', 'uAnel', 'uFontes', 'uSobre', 'uGrao'
    ]);
    this.pl = this._programa('precision highp float;\n' + VS_LINHAS, prec + FS_LINHAS, ['aAB', 'aCanto', 'aS', 'aPulso'], [
      'uVp', 'uR', 'uFase', 'uDesenho', 'uPulso', 'uFigM', 'uFigT', 'uFigC', 'uMouse'
    ]);
    if (!this.pf || !this.pl) return;

    this.triangulo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.triangulo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    this.vbo = gl.createBuffer();
    this.ibo = gl.createBuffer();
    this.nIndices = 0;

    var self = this;
    canvas.addEventListener('webglcontextlost', function (e) {
      e.preventDefault();
      self.perdido = true;
      if (self.aoPerder) self.aoPerder();
    });

    this.ok = true;
  }

  Luz.prototype._programa = function (vsTexto, fsTexto, atributos, uniformes) {
    var gl = this.gl;
    function compilar(tipo, texto) {
      var s = gl.createShader(tipo);
      gl.shaderSource(s, texto);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) {
        if (window.console) console.warn('luz.js: shader', gl.getShaderInfoLog(s));
        return null;
      }
      return s;
    }
    var vs = compilar(gl.VERTEX_SHADER, vsTexto);
    var fs = compilar(gl.FRAGMENT_SHADER, fsTexto);
    if (!vs || !fs) return null;
    var p = gl.createProgram();
    gl.attachShader(p, vs);
    gl.attachShader(p, fs);
    atributos.forEach(function (nome, i) { gl.bindAttribLocation(p, i, nome); });
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) {
      if (window.console) console.warn('luz.js: programa', gl.getProgramInfoLog(p));
      return null;
    }
    var u = {};
    uniformes.forEach(function (nome) {
      u[nome] = gl.getUniformLocation(p, nome) || gl.getUniformLocation(p, nome + '[0]');
    });
    return { prog: p, u: u, n: atributos.length };
  };

  /* ---------- Figuras: grupos <g> de um <svg> com os caminhos do VL ---------- */

  // opcoes: recorte (elemento cuja caixa corta a figura), desbotar (fração da
  // altura do recorte que apaga no pé), velocidade (unidades da figura por s)
  Luz.prototype.adicionarFigura = function (svg, grupo, opcoes) {
    opcoes = opcoes || {};
    var indice = this.figuras.length;
    if (indice > 2) return null;
    var rnd = sorteio(97 + indice * 131);
    var fig = {
      indice: indice, svg: svg, grupo: grupo,
      recorte: opcoes.recorte || null, desbotar: opcoes.desbotar || 0,
      polys: [], caixa: [Infinity, Infinity, -Infinity, -Infinity],
      base: null, ox: 0, oy: 0, alvoAlpha: 1, alpha: 0, k: 1,
      M: [1, 0, 0, 1], T: [0, 0], C: [-SEM_LIMITE, SEM_LIMITE, 1]
    };
    var vel = opcoes.velocidade || 230;
    var caminhos = grupo.querySelectorAll('path');
    var n = 0;
    for (var c = 0; c < caminhos.length; c++) {
      var polys = lerPoligonos(caminhos[c].getAttribute('d') || '');
      for (var q = 0; q < polys.length; q++) {
        var pts = polys[q];
        var cum = [0];
        for (var i = 0; i < pts.length; i++) {
          var a = pts[i], b = pts[(i + 1) % pts.length];
          cum.push(cum[i] + Math.hypot(b[0] - a[0], b[1] - a[1]));
          fig.caixa[0] = Math.min(fig.caixa[0], a[0]); fig.caixa[1] = Math.min(fig.caixa[1], a[1]);
          fig.caixa[2] = Math.max(fig.caixa[2], a[0]); fig.caixa[3] = Math.max(fig.caixa[3], a[1]);
        }
        var per = cum[pts.length];
        fig.polys.push({
          pts: pts, cum: cum, per: per,
          vel: (vel * (0.75 + rnd() * 0.5)) / per,
          fase: rnd(),
          brilho: 0.55 + rnd() * 0.45,
          atraso: Math.min(0.32, n * 0.045)
        });
        n++;
      }
    }
    this.figuras.push(fig);
    this._construir();
    return fig;
  };

  Luz.prototype._construir = function () {
    var gl = this.gl;
    var vert = [], ind = [], v = 0;
    var cantos = [[0, -1], [0, 1], [1, -1], [1, 1]];
    this.figuras.forEach(function (fig) {
      fig.polys.forEach(function (poly) {
        var pts = poly.pts;
        for (var i = 0; i < pts.length; i++) {
          var a = pts[i], b = pts[(i + 1) % pts.length];
          for (var k = 0; k < 4; k++) {
            vert.push(a[0], a[1], b[0], b[1], cantos[k][0], cantos[k][1],
              poly.cum[i], poly.cum[i + 1], poly.per, fig.indice,
              poly.vel, poly.fase, poly.brilho, poly.atraso);
          }
          ind.push(v, v + 1, v + 2, v + 2, v + 1, v + 3);
          v += 4;
        }
      });
    });
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vert), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(ind), gl.STATIC_DRAW);
    this.nIndices = ind.length;
  };

  // Lê a posição de cada figura na tela (chamar depois de mudanças de layout)
  Luz.prototype.medir = function () {
    var sy = window.scrollY || window.pageYOffset || 0;
    this.figuras.forEach(function (f) {
      var m = null;
      try { m = f.grupo.getScreenCTM(); } catch (e) { m = null; }
      if (!m) { f.base = null; return; }
      f.base = { a: m.a, b: m.b, c: m.c, d: m.d, e: m.e, f: m.f, sy: sy };
      f.k = Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)) || 1;
      if (f.recorte) {
        var r = f.recorte.getBoundingClientRect();
        f.recorteBase = { top: r.top + sy, bottom: r.bottom + sy };
      }
    });
  };

  Luz.prototype.redimensionar = function () {
    var c = this.canvas;
    var w = c.clientWidth || window.innerWidth;
    var h = c.clientHeight || window.innerHeight;
    var dpr = Math.max(0.5, Math.min(window.devicePixelRatio || 1, this.dprMax) * this.qualidade);
    var W = Math.max(1, Math.round(w * dpr));
    var H = Math.max(1, Math.round(h * dpr));
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    this.vw = w;
    this.vh = h;
  };

  // Atualiza a posição das figuras para o quadro e prepara os pontos de luz do campo
  Luz.prototype.preparar = function (e) {
    var sy = e.scrollY, vw = this.vw, vh = this.vh;
    var pts = this._pontos, np = 0, segs = this._segs;
    segs.length = 0;

    for (var fi = 0; fi < this.figuras.length; fi++) {
      var f = this.figuras[fi];
      if (!f.base) { f.alpha = 0; continue; }
      var b = f.base;
      var tx = b.e + f.ox, ty = b.f + (b.sy - sy) + f.oy;
      f.M[0] = b.a; f.M[1] = b.b; f.M[2] = b.c; f.M[3] = b.d;
      f.T[0] = tx; f.T[1] = ty;

      var topo = -SEM_LIMITE, pe = SEM_LIMITE, desb = 1;
      if (f.recorteBase) {
        topo = f.recorteBase.top - sy;
        pe = f.recorteBase.bottom - sy;
        desb = Math.max(1, (pe - topo) * f.desbotar);
      }
      f.C[0] = topo; f.C[1] = pe; f.C[2] = desb;

      // caixa da figura na tela
      var cx = f.caixa;
      var x0 = Math.min(b.a * cx[0] + b.c * cx[1], b.a * cx[2] + b.c * cx[3]) + tx;
      var x1 = Math.max(b.a * cx[0] + b.c * cx[1], b.a * cx[2] + b.c * cx[3]) + tx;
      var y0 = Math.min(b.b * cx[0] + b.d * cx[1], b.b * cx[2] + b.d * cx[3]) + ty;
      var y1 = Math.max(b.b * cx[0] + b.d * cx[1], b.b * cx[2] + b.d * cx[3]) + ty;
      y0 = Math.max(y0, topo); y1 = Math.min(y1, pe);
      var visivel = x1 > -RAIO && x0 < vw + RAIO && y1 > -RAIO && y0 < vh + RAIO && y1 > y0;
      f.alpha = visivel ? f.alvoAlpha : 0;
      if (!f.alpha) continue;

      // segmentos e pontos de luz para o campo das letras
      for (var pi = 0; pi < f.polys.length; pi++) {
        var poly = f.polys[pi];
        var P = poly.pts, n = P.length;
        for (var i = 0; i < n; i++) {
          var A = P[i], B = P[(i + 1) % n];
          segs.push(
            b.a * A[0] + b.c * A[1] + tx, b.b * A[0] + b.d * A[1] + ty,
            b.a * B[0] + b.c * B[1] + tx, b.b * B[0] + b.d * B[1] + ty,
            f.alpha, topo, pe, desb
          );
        }
        // enquanto o contorno é traçado, a luz está na ponta do traço;
        // depois, em dois pulsos por contorno, cada um com um rastro
        var prog = Math.min(1, Math.max(0, (e.desenho - poly.atraso) / (1 - poly.atraso)));
        var cabecas = this._cabecas || (this._cabecas = []);
        cabecas.length = 0;
        if (prog > 0 && prog < 1) {
          cabecas.push(prog * poly.per, 1.25, 1);
        } else if (prog >= 1 && e.pulso > 0.01) {
          var h = frac(e.fase * poly.vel + poly.fase) * poly.per;
          cabecas.push(h, poly.brilho * e.pulso, 4, h + poly.per * 0.5, poly.brilho * e.pulso, 4);
        }
        for (var c = 0; c < cabecas.length && np < 250; c += 3) {
          for (var j = 0; j < cabecas[c + 2] && np < 250; j++) {
            var s = cabecas[c] - j * (SIGMA_PULSO / f.k);
            s = ((s % poly.per) + poly.per) % poly.per;
            var k = 0;
            while (k < n - 1 && poly.cum[k + 1] < s) k++;
            var L = poly.cum[k + 1] - poly.cum[k] || 1;
            var t = (s - poly.cum[k]) / L;
            var A2 = P[k], B2 = P[(k + 1) % n];
            var ux = A2[0] + (B2[0] - A2[0]) * t, uy = A2[1] + (B2[1] - A2[1]) * t;
            var px = b.a * ux + b.c * uy + tx, py = b.b * ux + b.d * uy + ty;
            if (py < topo || py > pe) continue;
            var fade = py > pe - desb ? (pe - py) / desb : 1;
            pts[np * 3] = px; pts[np * 3 + 1] = py; pts[np * 3 + 2] = RASTRO[j] * cabecas[c + 1] * f.alpha * fade;
            np++;
          }
        }
      }
    }
    this._nPontos = np;
    this._e = e;
  };

  // Luz que chega a (x, y): pulsos, linhas, cursor e o fundo de cada seção
  Luz.prototype.campo = function (x, y) {
    var e = this._e;
    if (!e) return 0;
    var soma = 0, i, dx, dy, d2;
    var pts = this._pontos, inv = 1 / (2 * SIGMA_PULSO * SIGMA_PULSO);
    for (i = 0; i < this._nPontos; i++) {
      dx = x - pts[i * 3]; dy = y - pts[i * 3 + 1];
      d2 = dx * dx + dy * dy;
      if (d2 < 52000) soma += pts[i * 3 + 2] * Math.exp(-d2 * inv);
    }

    // as próprias linhas, de leve
    var segs = this._segs, melhor = 1e9, peso = 0;
    for (i = 0; i < segs.length; i += 8) {
      var ax = segs[i], ay = segs[i + 1], bx = segs[i + 2], by = segs[i + 3];
      var abx = bx - ax, aby = by - ay;
      var t = ((x - ax) * abx + (y - ay) * aby) / (abx * abx + aby * aby || 1);
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      dx = x - ax - abx * t; dy = y - ay - aby * t;
      d2 = dx * dx + dy * dy;
      if (d2 < melhor) {
        var cy = ay + aby * t;
        if (cy < segs[i + 5] || cy > segs[i + 6]) continue;
        melhor = d2;
        peso = segs[i + 4] * (cy > segs[i + 6] - segs[i + 7] ? (segs[i + 6] - cy) / segs[i + 7] : 1);
      }
    }
    if (melhor < 3600) soma += 0.24 * peso * Math.exp(-melhor / (2 * 20 * 20));

    // cursor
    if (e.mouse[2] > 0.001) {
      dx = x - e.mouse[0]; dy = y - e.mouse[1];
      soma += e.mouse[2] * Math.exp(-(dx * dx + dy * dy) / (2 * 120 * 120));
    }

    // fundo de cada seção
    var S = e.secoes, bd = e.borda;
    var wS = faixa(S[1], y, bd), wP = faixa(S[2], y, bd), wC = faixa(S[4], y, bd);
    if (wS > 0.002) soma += wS * fontes(e.fontes, 0, x, y) * 1.1;
    if (wP > 0.002) {
      var A = e.anel;
      dx = x - A[0]; dy = y - A[1];
      var r = Math.sqrt(dx * dx + dy * dy);
      var d1 = (r - A[2]) / 58, d2b = (r - A[2] * 0.8) / 44;
      soma += wP * (Math.exp(-d1 * d1) * 1.05 + Math.exp(-d2b * d2b) * 0.6);
    }
    if (wC > 0.002) soma += wC * fontes(e.fontes, 3, x, y) * 1.1;
    return soma;
  };

  // três fontes do brilho líquido, a partir de "ini"
  function fontes(F, ini, x, y) {
    var s = 0;
    for (var i = ini; i < ini + 3; i++) {
      var dx = x - F[i][0], dy = y - F[i][1];
      s += F[i][3] * Math.exp(-(dx * dx + dy * dy) / (2 * F[i][2] * F[i][2]));
    }
    return s;
  }

  function faixa(s, y, b) {
    return passo(s[0] - b, s[0] + b, y) * (1 - passo(s[1] - b, s[1] + b, y));
  }
  function passo(a, b, x) {
    var t = (x - a) / (b - a);
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    return t * t * (3 - 2 * t);
  }

  Luz.prototype.desenhar = function (e) {
    var gl = this.gl;
    if (!gl || this.perdido) return;
    var W = this.canvas.width, H = this.canvas.height;
    gl.viewport(0, 0, W, H);

    // 1. fundo
    var pf = this.pf, u = pf.u;
    gl.disable(gl.BLEND);
    gl.useProgram(pf.prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.triangulo);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.uniform2f(u.uRes, W, H);
    gl.uniform2f(u.uEscala, W / this.vw, H / this.vh);
    gl.uniform2f(u.uVp, this.vw, this.vh);
    gl.uniform1f(u.uTempo, e.tempo % 1000);
    var sec = this._sec || (this._sec = new Float32Array(10));
    for (var i = 0; i < 5; i++) { sec[i * 2] = e.secoes[i][0]; sec[i * 2 + 1] = e.secoes[i][1]; }
    gl.uniform2fv(u.uSec, sec);
    gl.uniform1f(u.uBorda, e.borda);
    gl.uniform3f(u.uMouse, e.mouse[0], e.mouse[1], e.mouse[2]);
    gl.uniform4f(u.uAnel, e.anel[0], e.anel[1], e.anel[2], e.anel[3]);
    var fon = this._fon || (this._fon = new Float32Array(24));
    for (i = 0; i < 6; i++) for (var j = 0; j < 4; j++) fon[i * 4 + j] = e.fontes[i][j];
    gl.uniform4fv(u.uFontes, fon);
    gl.uniform3f(u.uSobre, e.sobre[0], e.sobre[1], e.sobre[2]);
    gl.uniform1f(u.uGrao, e.grao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // 2. linhas (somadas por cima)
    if (!this.nIndices) return;
    var pl = this.pl;
    u = pl.u;
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.useProgram(pl.prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ibo);
    var bytes = 14 * 4;
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, bytes, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, bytes, 16);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, bytes, 24);
    gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 4, gl.FLOAT, false, bytes, 40);
    gl.uniform2f(u.uVp, this.vw, this.vh);
    gl.uniform1f(u.uR, RAIO);
    gl.uniform1f(u.uFase, e.fase % 3600);
    gl.uniform1f(u.uDesenho, e.desenho);
    gl.uniform1f(u.uPulso, e.pulso);
    var FM = this._fm || (this._fm = new Float32Array(12));
    var FT = this._ft || (this._ft = new Float32Array(12));
    var FC = this._fc || (this._fc = new Float32Array(12));
    for (i = 0; i < 3; i++) {
      var f = this.figuras[i];
      if (f && f.base) {
        FM[i * 4] = f.M[0]; FM[i * 4 + 1] = f.M[1]; FM[i * 4 + 2] = f.M[2]; FM[i * 4 + 3] = f.M[3];
        FT[i * 4] = f.T[0]; FT[i * 4 + 1] = f.T[1]; FT[i * 4 + 2] = f.alpha; FT[i * 4 + 3] = f.k;
        FC[i * 4] = f.C[0]; FC[i * 4 + 1] = f.C[1]; FC[i * 4 + 2] = f.C[2]; FC[i * 4 + 3] = 0;
      } else {
        FT[i * 4 + 2] = 0;
      }
    }
    gl.uniform4fv(u.uFigM, FM);
    gl.uniform4fv(u.uFigT, FT);
    gl.uniform4fv(u.uFigC, FC);
    gl.uniform3f(u.uMouse, e.mouse[0], e.mouse[1], e.mouse[2]);
    gl.drawElements(gl.TRIANGLES, this.nIndices, gl.UNSIGNED_SHORT, 0);
    gl.disableVertexAttribArray(1);
    gl.disableVertexAttribArray(2);
    gl.disableVertexAttribArray(3);
  };

  // Média do tempo entre quadros; se ficar pesado por um tempo, baixa a resolução
  Luz.prototype.medirQuadro = function (ms, limite) {
    if (ms <= 0 || ms > 250) return;
    this._media = this._media ? this._media * 0.95 + ms * 0.05 : ms;
    if (++this._contagem < 90) return;
    if (this._media > limite && this.qualidade > 0.55) {
      this.qualidade = Math.max(0.55, this.qualidade - 0.15);
      this._contagem = 0;
      this._media = 0;
      this.redimensionar();
    }
  };

  window.Luz = Luz;
})();
