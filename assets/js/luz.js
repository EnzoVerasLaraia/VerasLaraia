/*!
 * Veras Laraia Design · linhas de luz (WebGL)
 *  - o contorno do VL desenhado como luz, com pulsos que percorrem as linhas
 *  - o fundo: brilho na abertura e brilho líquido (sobre, serviços, projetos e
 *    contato), com passagens longas entre eles. No sobre e nos serviços o líquido
 *    é mais torcido e tem mais manchas: as anomalias azuis
 *  - tinta: um fluido azul que o cursor mexe, somado de leve ao fundo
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

  // seções com fundo próprio, na ordem: abertura, serviços, projetos, contato, sobre
  // fontes do brilho líquido: 0-2 e 9-10 serviços, 3-5 contato, 6-8 projetos, 11-14 sobre
  var FS_FUNDO = [
    'uniform vec2 uRes;',
    'uniform vec2 uEscala;',
    'uniform vec2 uVp;',
    'uniform float uMargem;',
    'uniform float uTempo;',
    'uniform vec2 uSec[5];',
    'uniform float uBorda;',
    'uniform vec3 uMouse;',
    'uniform vec4 uFontes[15];',
    'uniform vec4 uFoco;',
    'uniform float uGrao;',
    '#ifdef TINTA',
    'uniform sampler2D uTinta;',
    'uniform float uFluido;',
    '#endif',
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
    // brilho líquido: gaussianas com o espaço torcido por ruído (k: quanto torce).
    // Uma fonte vazia é vec4(0, 0, 1, 0).
    'const vec4 VAZIA = vec4(0.0, 0.0, 1.0, 0.0);',
    'float liquido(vec2 p, vec4 a, vec4 b, vec4 c, vec4 d, vec4 f, float k) {',
    '  vec2 w = vec2(ruido(p / 360.0 + vec2(uTempo * 0.04, 1.7)), ruido(p / 360.0 + vec2(4.1, uTempo * 0.035))) - 0.5;',
    '  vec2 q = p + w * k;',
    '  float e = a.w * gauss(q - a.xy, a.z) + b.w * gauss(q - b.xy, b.z) + c.w * gauss(q - c.xy, c.z);',
    '  e += d.w * gauss(q - d.xy, d.z) + f.w * gauss(q - f.xy, f.z);',
    '  return smoothstep(0.04, 1.0, e) * 1.55;',
    '}',
    'void main() {',
    '  vec2 p = vec2(gl_FragCoord.x / uEscala.x, (uRes.y - gl_FragCoord.y) / uEscala.y - uMargem);',
    '  float wH = faixa(uSec[0], p.y);',
    '  float wS = faixa(uSec[1], p.y);',
    '  float wP = faixa(uSec[2], p.y);',
    '  float wC = faixa(uSec[3], p.y);',
    '  float wA = faixa(uSec[4], p.y);',
    '  float E = 0.08 + 0.05 * p.y / uVp.y;',
    '  if (wH > 0.002) E += wH * heroLuz(p);',
    '  if (wS > 0.002) E += wS * liquido(p, uFontes[0], uFontes[1], uFontes[2], uFontes[9], uFontes[10], 300.0);',
    '  if (wP > 0.002) E += wP * liquido(p, uFontes[6], uFontes[7], uFontes[8], VAZIA, VAZIA, 230.0);',
    '  if (wC > 0.002) E += wC * liquido(p, uFontes[3], uFontes[4], uFontes[5], VAZIA, VAZIA, 230.0);',
    '  if (wA > 0.002) E += wA * liquido(p, uFontes[11], uFontes[12], uFontes[13], uFontes[14], VAZIA, 320.0);',
    // sobre: a luz que passa atrás da palavra que está acendendo
    '  if (uFoco.w > 0.001) E += uFoco.w * 0.3 * gauss(p - uFoco.xy, uFoco.z);',
    '  vec2 dm = p - uMouse.xy;',
    '  E += uMouse.z * 0.2 * exp(-dot(dm, dm) / (2.0 * 240.0 * 240.0));',
    '  vec3 col = rampa(E);',
    '#ifdef TINTA',
    '  if (uFluido > 0.001) {',
    '    vec3 t = max(texture2D(uTinta, gl_FragCoord.xy / uRes).rgb, 0.0);',
    '    col += (1.0 - exp(-t * 1.6)) * 0.42 * uFluido;',
    '  }',
    '#endif',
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
    'uniform float uMargem;',
    'uniform float uAlto;',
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
    '  gl_Position = T.z < 0.002 ? vec4(2.0, 2.0, 2.0, 1.0) : vec4(p.x / uVp.x * 2.0 - 1.0, 1.0 - (p.y + uMargem) / uAlto * 2.0, 0.0, 1.0);',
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
     Tinta: um fluido que o cursor mexe, somado de leve ao fundo.
     Simulação de fluido estável na GPU, pelo mesmo caminho do
     WebGL-Fluid-Simulation de Pavel Dobryakov (licença MIT):
     respingos → vórtices → divergência → pressão → gradiente → advecção.
     A tinta é azul, fica atrás do conteúdo e some em um a dois segundos.
     --------------------------------------------------------- */

  var TINTA = {
    sim: 72,           // resolução da velocidade (lado menor da tela)
    cor: 320,          // resolução da tinta
    iteracoes: 14,     // passos da pressão
    pressao: 0.8,      // quanto da pressão anterior fica (começo mais rápido)
    vortice: 16,       // redemoinhos
    dissVel: 1.1,      // o movimento acalma em cerca de 1 s
    dissCor: 1.9,      // a cor apaga um pouco depois
    raio: 0.3,         // tamanho do respingo (% da tela)
    forca: 5200,       // empurrão do cursor
    vida: 4            // s sem mexer até a simulação parar
  };

  var VS_TINTA = [
    'attribute vec2 aPos;',
    'uniform vec2 uTexel;',
    'varying vec2 vUv; varying vec2 vL; varying vec2 vR; varying vec2 vT; varying vec2 vB;',
    'void main() {',
    '  vUv = aPos * 0.5 + 0.5;',
    '  vL = vUv - vec2(uTexel.x, 0.0); vR = vUv + vec2(uTexel.x, 0.0);',
    '  vT = vUv + vec2(0.0, uTexel.y); vB = vUv - vec2(0.0, uTexel.y);',
    '  gl_Position = vec4(aPos, 0.0, 1.0);',
    '}'
  ].join('\n');

  var VARY = 'varying vec2 vUv; varying vec2 vL; varying vec2 vR; varying vec2 vT; varying vec2 vB;\n';

  var FS_RESPINGO = VARY + [
    'uniform sampler2D uAlvo;',
    'uniform float uAspecto;',
    'uniform vec2 uPonto;',
    'uniform vec3 uCor;',
    'uniform float uRaio;',
    'void main() {',
    '  vec2 p = vUv - uPonto;',
    '  p.x *= uAspecto;',
    '  gl_FragColor = vec4(texture2D(uAlvo, vUv).xyz + exp(-dot(p, p) / uRaio) * uCor, 1.0);',
    '}'
  ].join('\n');

  // uDesloc: a rolagem da página leva a tinta junto com o conteúdo
  var FS_ADVECCAO = VARY + [
    'uniform sampler2D uVel;',
    'uniform sampler2D uFonte;',
    'uniform vec2 uTexelVel;',
    'uniform vec2 uDesloc;',
    'uniform float uDt;',
    'uniform float uDiss;',
    'void main() {',
    '  vec2 c = vUv - uDt * texture2D(uVel, vUv).xy * uTexelVel - uDesloc;',
    '  float dentro = step(0.0, c.y) * step(c.y, 1.0);',
    '  gl_FragColor = dentro * texture2D(uFonte, c) / (1.0 + uDiss * uDt);',
    '}'
  ].join('\n');

  var FS_DIVERGENCIA = VARY + [
    'uniform sampler2D uVel;',
    'void main() {',
    '  float L = texture2D(uVel, vL).x;',
    '  float R = texture2D(uVel, vR).x;',
    '  float T = texture2D(uVel, vT).y;',
    '  float B = texture2D(uVel, vB).y;',
    '  vec2 C = texture2D(uVel, vUv).xy;',
    '  if (vL.x < 0.0) L = -C.x;',
    '  if (vR.x > 1.0) R = -C.x;',
    '  if (vT.y > 1.0) T = -C.y;',
    '  if (vB.y < 0.0) B = -C.y;',
    '  gl_FragColor = vec4(0.5 * (R - L + T - B), 0.0, 0.0, 1.0);',
    '}'
  ].join('\n');

  var FS_ROTACIONAL = VARY + [
    'uniform sampler2D uVel;',
    'void main() {',
    '  float L = texture2D(uVel, vL).y;',
    '  float R = texture2D(uVel, vR).y;',
    '  float T = texture2D(uVel, vT).x;',
    '  float B = texture2D(uVel, vB).x;',
    '  gl_FragColor = vec4(0.5 * (R - L - T + B), 0.0, 0.0, 1.0);',
    '}'
  ].join('\n');

  var FS_VORTICE = VARY + [
    'uniform sampler2D uVel;',
    'uniform sampler2D uRot;',
    'uniform float uForca;',
    'uniform float uDt;',
    'void main() {',
    '  float L = texture2D(uRot, vL).x;',
    '  float R = texture2D(uRot, vR).x;',
    '  float T = texture2D(uRot, vT).x;',
    '  float B = texture2D(uRot, vB).x;',
    '  float C = texture2D(uRot, vUv).x;',
    '  vec2 f = 0.5 * vec2(abs(T) - abs(B), abs(R) - abs(L));',
    '  f /= length(f) + 0.0001;',
    '  f *= uForca * C;',
    '  f.y *= -1.0;',
    '  vec2 v = texture2D(uVel, vUv).xy + f * uDt;',
    '  gl_FragColor = vec4(clamp(v, -1000.0, 1000.0), 0.0, 1.0);',
    '}'
  ].join('\n');

  var FS_PRESSAO = VARY + [
    'uniform sampler2D uPressao;',
    'uniform sampler2D uDiv;',
    'void main() {',
    '  float L = texture2D(uPressao, vL).x;',
    '  float R = texture2D(uPressao, vR).x;',
    '  float T = texture2D(uPressao, vT).x;',
    '  float B = texture2D(uPressao, vB).x;',
    '  float d = texture2D(uDiv, vUv).x;',
    '  gl_FragColor = vec4((L + R + B + T - d) * 0.25, 0.0, 0.0, 1.0);',
    '}'
  ].join('\n');

  var FS_GRADIENTE = VARY + [
    'uniform sampler2D uPressao;',
    'uniform sampler2D uVel;',
    'void main() {',
    '  float L = texture2D(uPressao, vL).x;',
    '  float R = texture2D(uPressao, vR).x;',
    '  float T = texture2D(uPressao, vT).x;',
    '  float B = texture2D(uPressao, vB).x;',
    '  gl_FragColor = vec4(texture2D(uVel, vUv).xy - vec2(R - L, T - B), 0.0, 1.0);',
    '}'
  ].join('\n');

  var FS_ESCALA = VARY + [
    'uniform sampler2D uTex;',
    'uniform float uValor;',
    'void main() { gl_FragColor = uValor * texture2D(uTex, vUv); }'
  ].join('\n');

  // Textura de meia precisão que aceita ser alvo de desenho (ou null)
  function formatoTinta(gl, gl2) {
    var f;
    if (gl2) {
      if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) return null;
      f = { interno: gl.RGBA16F, formato: gl.RGBA, tipo: gl.HALF_FLOAT };
    } else {
      var meia = gl.getExtension('OES_texture_half_float');
      if (!meia || !gl.getExtension('OES_texture_half_float_linear')) return null;
      gl.getExtension('EXT_color_buffer_half_float');
      f = { interno: gl.RGBA, formato: gl.RGBA, tipo: meia.HALF_FLOAT_OES };
    }
    var teste = criarAlvo(gl, f, 4, 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, teste.fbo);
    var ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    apagarAlvo(gl, teste);
    return ok ? f : null;
  }

  function criarAlvo(gl, f, w, h) {
    var tex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, f.interno, w, h, 0, f.formato, f.tipo, null);
    var fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    return { tex: tex, fbo: fbo, w: w, h: h, tx: 1 / w, ty: 1 / h };
  }

  function apagarAlvo(gl, a) {
    if (!a) return;
    gl.deleteTexture(a.tex);
    gl.deleteFramebuffer(a.fbo);
  }

  function alvoDuplo(gl, f, w, h) {
    return {
      ler: criarAlvo(gl, f, w, h),
      escrever: criarAlvo(gl, f, w, h),
      trocar: function () { var t = this.ler; this.ler = this.escrever; this.escrever = t; }
    };
  }

  function ligar(gl, alvo, unidade) {
    gl.activeTexture(gl.TEXTURE0 + unidade);
    gl.bindTexture(gl.TEXTURE_2D, alvo.tex);
    return unidade;
  }

  function desenharEm(gl, alvo) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, alvo.fbo);
    gl.viewport(0, 0, alvo.w, alvo.h);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function Tinta(luz, gl2, prec) {
    var gl = luz.gl;
    this.gl = gl;
    this.ok = false;
    this.forca = 0;    // quanto a tinta aparece no fundo (0 com a simulação parada)
    this.relogio = 0;
    this.vivo = -99;
    this.fase = Math.random() * 6.28;
    this.giro = 0;
    this.fmt = formatoTinta(gl, gl2);
    if (!this.fmt) return;
    function prog(fs, unis) {
      return luz._programa(VS_TINTA, prec + fs, ['aPos'], ['uTexel'].concat(unis));
    }
    this.pRespingo = prog(FS_RESPINGO, ['uAlvo', 'uAspecto', 'uPonto', 'uCor', 'uRaio']);
    this.pAdv = prog(FS_ADVECCAO, ['uVel', 'uFonte', 'uTexelVel', 'uDesloc', 'uDt', 'uDiss']);
    this.pDiv = prog(FS_DIVERGENCIA, ['uVel']);
    this.pRot = prog(FS_ROTACIONAL, ['uVel']);
    this.pVort = prog(FS_VORTICE, ['uVel', 'uRot', 'uForca', 'uDt']);
    this.pPress = prog(FS_PRESSAO, ['uPressao', 'uDiv']);
    this.pGrad = prog(FS_GRADIENTE, ['uPressao', 'uVel']);
    this.pEsc = prog(FS_ESCALA, ['uTex', 'uValor']);
    if (!this.pRespingo || !this.pAdv || !this.pDiv || !this.pRot || !this.pVort ||
        !this.pPress || !this.pGrad || !this.pEsc) return;
    this.ok = true;
  }

  // As texturas acompanham a proporção da tela (a tinta é recriada, vazia)
  Tinta.prototype.dimensionar = function (vw, vh) {
    var gl = this.gl, f = this.fmt;
    var asp = vw / Math.max(1, vh);
    function res(r) { return asp >= 1 ? [Math.round(r * asp), r] : [r, Math.round(r / asp)]; }
    var s = res(TINTA.sim), c = res(TINTA.cor);
    if (this.vel && this.vel.ler.w === s[0] && this.vel.ler.h === s[1] &&
        this.cor.ler.w === c[0] && this.cor.ler.h === c[1]) return;
    this.liberar();
    this.vel = alvoDuplo(gl, f, s[0], s[1]);
    this.pressao = alvoDuplo(gl, f, s[0], s[1]);
    this.div = criarAlvo(gl, f, s[0], s[1]);
    this.rot = criarAlvo(gl, f, s[0], s[1]);
    this.cor = alvoDuplo(gl, f, c[0], c[1]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  };

  Tinta.prototype.liberar = function () {
    var gl = this.gl;
    if (!this.vel) return;
    [this.vel, this.pressao, this.cor].forEach(function (d) { apagarAlvo(gl, d.ler); apagarAlvo(gl, d.escrever); });
    apagarAlvo(gl, this.div);
    apagarAlvo(gl, this.rot);
    this.vel = null;
  };

  // Azul que passeia entre o cobalto e o elétrico, com um toque de gelo
  Tinta.prototype._cor = function (k) {
    this.fase += 0.021;
    var f = 0.5 + 0.5 * Math.sin(this.fase);
    var a = 0.075 * k;
    return [(0.12 + 0.2 * f) * a, (0.31 + 0.26 * f) * a, a];
  };

  Tinta.prototype._splat = function (alvo, u, v, cor, raio, asp) {
    var gl = this.gl, p = this.pRespingo;
    gl.useProgram(p.prog);
    gl.uniform2f(p.u.uTexel, alvo.ler.tx, alvo.ler.ty);
    gl.uniform1i(p.u.uAlvo, ligar(gl, alvo.ler, 0));
    gl.uniform1f(p.u.uAspecto, asp);
    gl.uniform2f(p.u.uPonto, u, v);
    gl.uniform3f(p.u.uCor, cor[0], cor[1], cor[2]);
    gl.uniform1f(p.u.uRaio, raio);
    desenharEm(gl, alvo.escrever);
    alvo.trocar();
  };

  // tipo 1: o cursor passou (dx, dy em px); tipo 2: clique (um respingo que se abre)
  Tinta.prototype._respingo = function (x, y, dx, dy, tipo, vw, vh) {
    var asp = vw / vh;
    var u = x / vw, v = 1 - y / vh;
    var raio = TINTA.raio / 100 * (asp > 1 ? asp : 1);
    if (tipo === 2) {
      this._splat(this.cor, u, v, this._cor(3.2), raio * 2.4, asp);
      this.giro += 0.7;
      for (var k = 0; k < 6; k++) {
        var a = this.giro + k / 6 * Math.PI * 2;
        var cx = Math.cos(a), cy = Math.sin(a);
        this._splat(this.vel, u + cx * 0.012 / asp, v + cy * 0.012, [cx * 420, cy * 420, 0], raio * 1.3, asp);
      }
      return;
    }
    this._splat(this.vel, u, v, [dx / vw * TINTA.forca, -dy / vh * TINTA.forca, 0], raio, asp);
    this._splat(this.cor, u, v, this._cor(1), raio, asp);
  };

  Tinta.prototype._simular = function (dt, desloc) {
    var gl = this.gl, vel = this.vel, pr = this.pressao, s, i;

    s = this.pRot;
    gl.useProgram(s.prog);
    gl.uniform2f(s.u.uTexel, vel.ler.tx, vel.ler.ty);
    gl.uniform1i(s.u.uVel, ligar(gl, vel.ler, 0));
    desenharEm(gl, this.rot);

    s = this.pVort;
    gl.useProgram(s.prog);
    gl.uniform2f(s.u.uTexel, vel.ler.tx, vel.ler.ty);
    gl.uniform1i(s.u.uVel, ligar(gl, vel.ler, 0));
    gl.uniform1i(s.u.uRot, ligar(gl, this.rot, 1));
    gl.uniform1f(s.u.uForca, TINTA.vortice);
    gl.uniform1f(s.u.uDt, dt);
    desenharEm(gl, vel.escrever);
    vel.trocar();

    s = this.pDiv;
    gl.useProgram(s.prog);
    gl.uniform2f(s.u.uTexel, vel.ler.tx, vel.ler.ty);
    gl.uniform1i(s.u.uVel, ligar(gl, vel.ler, 0));
    desenharEm(gl, this.div);

    s = this.pEsc;
    gl.useProgram(s.prog);
    gl.uniform2f(s.u.uTexel, pr.ler.tx, pr.ler.ty);
    gl.uniform1i(s.u.uTex, ligar(gl, pr.ler, 0));
    gl.uniform1f(s.u.uValor, TINTA.pressao);
    desenharEm(gl, pr.escrever);
    pr.trocar();

    s = this.pPress;
    gl.useProgram(s.prog);
    gl.uniform2f(s.u.uTexel, vel.ler.tx, vel.ler.ty);
    gl.uniform1i(s.u.uDiv, ligar(gl, this.div, 1));
    for (i = 0; i < TINTA.iteracoes; i++) {
      gl.uniform1i(s.u.uPressao, ligar(gl, pr.ler, 0));
      desenharEm(gl, pr.escrever);
      pr.trocar();
    }

    s = this.pGrad;
    gl.useProgram(s.prog);
    gl.uniform2f(s.u.uTexel, vel.ler.tx, vel.ler.ty);
    gl.uniform1i(s.u.uPressao, ligar(gl, pr.ler, 0));
    gl.uniform1i(s.u.uVel, ligar(gl, vel.ler, 1));
    desenharEm(gl, vel.escrever);
    vel.trocar();

    s = this.pAdv;
    gl.useProgram(s.prog);
    gl.uniform2f(s.u.uTexel, vel.ler.tx, vel.ler.ty);
    gl.uniform2f(s.u.uTexelVel, vel.ler.tx, vel.ler.ty);
    gl.uniform2f(s.u.uDesloc, 0, desloc);
    gl.uniform1f(s.u.uDt, dt);
    gl.uniform1i(s.u.uVel, ligar(gl, vel.ler, 0));
    gl.uniform1i(s.u.uFonte, 0);
    gl.uniform1f(s.u.uDiss, TINTA.dissVel);
    desenharEm(gl, vel.escrever);
    vel.trocar();

    gl.uniform2f(s.u.uTexel, this.cor.ler.tx, this.cor.ler.ty);
    gl.uniform1i(s.u.uVel, ligar(gl, vel.ler, 0));
    gl.uniform1i(s.u.uFonte, ligar(gl, this.cor.ler, 1));
    gl.uniform1f(s.u.uDiss, TINTA.dissCor);
    desenharEm(gl, this.cor.escrever);
    this.cor.trocar();
  };

  // t: { ligado, respingos: [x, y, dx, dy, tipo, ...], rolagem (px) }
  Tinta.prototype.passo = function (t, dt, vw, vh, triangulo) {
    var gl = this.gl;
    this.relogio += dt;
    var R = t.respingos, n = R.length;
    if (!t.ligado) { this.forca = 0; this.vivo = -99; return; }
    if (n) this.vivo = this.relogio;
    if (this.relogio - this.vivo > TINTA.vida || !this.vel) { this.forca = 0; return; }

    gl.disable(gl.BLEND);
    gl.bindBuffer(gl.ARRAY_BUFFER, triangulo);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    for (var i = 0; i + 4 < n; i += 5) this._respingo(R[i], R[i + 1], R[i + 2], R[i + 3], R[i + 4], vw, vh);
    this._simular(Math.max(dt, 1 / 240), t.rolagem / vh);
    // nos últimos instantes a tinta some de vez (sem degrau quando a simulação para)
    this.forca = Math.min(1, (TINTA.vida - (this.relogio - this.vivo)) / 0.6);
  };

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
    // Toque: o canvas rola junto com a página (position absolute) e, a cada
    // quadro, volta para o ponto da rolagem em que foi desenhado. Fixo, ele
    // ficava um quadro atrás da rolagem (que no celular anda noutra thread) e
    // o fundo tremia. A margem acima e abaixo cobre o quanto a página anda
    // entre um quadro e outro.
    this.seguir = !!opcoes.seguir;
    this.margem = 0;      // px de cada lado (só com seguir)
    this.alto = 1;        // altura do canvas em px CSS (vh + 2 margens)
    this.margemTopo = 0;  // margem de cima neste quadro
    this.docH = 0;
    this._pontos = new Float32Array(3 * 256);
    this._nPontos = 0;
    this._segs = [];
    this._media = 0;
    this._contagem = 0;
    this.tinta = null;

    var attrs = {
      alpha: false, antialias: false, depth: false, stencil: false,
      premultipliedAlpha: false, preserveDrawingBuffer: false, powerPreference: 'high-performance'
    };
    // WebGL 2 quando houver (a tinta precisa de texturas de meia precisão); os shaders
    // são GLSL ES 1.0, que funcionam nos dois
    var gl = null, gl2 = false;
    try {
      if (opcoes.tinta) gl = canvas.getContext('webgl2', attrs);
      if (gl) gl2 = true;
      else gl = canvas.getContext('webgl', attrs) || canvas.getContext('experimental-webgl', attrs);
    } catch (e) { gl = null; }
    if (!gl) return;
    this.gl = gl;

    var alta = gl.getShaderPrecisionFormat &&
      gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT).precision > 0;
    var prec = 'precision ' + (alta ? 'highp' : 'mediump') + ' float;\n';

    if (opcoes.tinta && alta) {
      var tinta = new Tinta(this, gl2, prec);
      if (tinta.ok) this.tinta = tinta;
    }

    this.pf = this._programa(VS_FUNDO, prec + (this.tinta ? '#define TINTA\n' : '') + FS_FUNDO, ['aPos'], [
      'uRes', 'uEscala', 'uVp', 'uMargem', 'uTempo', 'uSec', 'uBorda', 'uMouse', 'uFontes', 'uFoco', 'uGrao', 'uTinta', 'uFluido'
    ]);
    this.pl = this._programa('precision highp float;\n' + VS_LINHAS, prec + FS_LINHAS, ['aAB', 'aCanto', 'aS', 'aPulso'], [
      'uVp', 'uMargem', 'uAlto', 'uR', 'uFase', 'uDesenho', 'uPulso', 'uFigM', 'uFigT', 'uFigC', 'uMouse'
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
    var alto = c.clientHeight || window.innerHeight;
    var h = alto - 2 * this.margem; // a tela (100lvh), sem as margens
    var dpr = Math.max(0.5, Math.min(window.devicePixelRatio || 1, this.dprMax) * this.qualidade);
    var W = Math.max(1, Math.round(w * dpr));
    var H = Math.max(1, Math.round(alto * dpr));
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    this.vw = w;
    this.vh = h;
    this.alto = alto;
    this.margemTopo = this.margem;
    this.docH = 0; // lido a cada quadro (fimDaPagina)
    if (this.tinta && !this.perdido) this.tinta.dimensionar(w, h);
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
      var mg = this.margem;
      var visivel = x1 > -RAIO && x0 < vw + RAIO && y1 > -RAIO - mg && y0 < vh + RAIO + mg && y1 > y0;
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

    // luzes que só as letras sentem (main.js): [x, y, raio, força]
    var LZ = e.luzes;
    if (LZ) {
      for (i = 0; i < LZ.length; i++) {
        var lz = LZ[i];
        if (lz[3] < 0.001) continue;
        dx = x - lz[0]; dy = y - lz[1];
        soma += lz[3] * Math.exp(-(dx * dx + dy * dy) / (2 * lz[2] * lz[2]));
      }
    }

    // fundo: serviços, projetos, contato e (mais de leve) o sobre
    var S = e.secoes, bd = e.borda, F = e.fontes;
    var wS = faixa(S[1], y, bd), wP = faixa(S[2], y, bd), wC = faixa(S[3], y, bd);
    var wA = S[4] ? faixa(S[4], y, bd) : 0;
    if (wS > 0.002) soma += wS * (fontes(F, 0, 3, x, y) + fontes(F, 9, 2, x, y)) * 1.1;
    if (wP > 0.002) soma += wP * fontes(F, 6, 3, x, y) * 1.1;
    if (wC > 0.002) soma += wC * fontes(F, 3, 3, x, y) * 1.1;
    if (wA > 0.002) soma += wA * fontes(F, 11, 4, x, y) * 0.55;
    return soma;
  };

  // n fontes do brilho líquido, a partir de "ini"
  function fontes(F, ini, n, x, y) {
    var s = 0;
    for (var i = ini; i < ini + n && i < F.length; i++) {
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
    // a resolução muda logo antes de desenhar: mudar depois apagaria o quadro (piscada preta)
    if (this._novaQualidade) {
      this._novaQualidade = false;
      this.redimensionar();
    }

    // 0. a tinta anda um passo (desenha nas próprias texturas)
    var tinta = this.tinta;
    if (tinta && e.tinta) tinta.passo(e.tinta, e.dt || 1 / 60, this.vw, this.vh, this.triangulo);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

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
    // com seguir: o canvas desce junto com a página; ele começa "margemTopo"
    // acima da tela no ponto de rolagem deste quadro (sem passar do fim da página)
    if (this.seguir) {
      var sy = e.scrollY;
      // o fim do conteúdo: a altura do body, que não conta o canvas (a altura de
      // rolagem contaria, e um canvas que passasse do fim esticaria a página)
      var fim = document.body.offsetHeight;
      var ty = Math.max(-this.margem, Math.min(sy - this.margem, fim - this.alto));
      this.margemTopo = sy - ty;
      if (ty !== this._ty) {
        this._ty = ty;
        this.canvas.style.transform = 'translate3d(0,' + ty.toFixed(1) + 'px,0)';
      }
    }
    gl.uniform2f(u.uEscala, W / this.vw, H / this.alto);
    gl.uniform2f(u.uVp, this.vw, this.vh);
    gl.uniform1f(u.uMargem, this.margemTopo);
    gl.uniform1f(u.uTempo, e.tempo % 1000);
    var sec = this._sec || (this._sec = new Float32Array(10));
    for (var i = 0; i < 5; i++) {
      var si = e.secoes[i] || [-SEM_LIMITE, -SEM_LIMITE];
      sec[i * 2] = si[0]; sec[i * 2 + 1] = si[1];
    }
    gl.uniform2fv(u.uSec, sec);
    gl.uniform1f(u.uBorda, e.borda);
    gl.uniform3f(u.uMouse, e.mouse[0], e.mouse[1], e.mouse[2]);
    var fon = this._fon || (this._fon = new Float32Array(60));
    for (i = 0; i < 15; i++) {
      var fi = e.fontes[i];
      for (var j = 0; j < 4; j++) fon[i * 4 + j] = fi ? fi[j] : (j === 2 ? 1 : 0);
    }
    gl.uniform4fv(u.uFontes, fon);
    var fo = e.foco || [0, 0, 1, 0];
    gl.uniform4f(u.uFoco, fo[0], fo[1], fo[2], fo[3]);
    gl.uniform1f(u.uGrao, e.grao);
    if (tinta && tinta.cor) {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tinta.cor.ler.tex);
      gl.uniform1i(u.uTinta, 0);
      gl.uniform1f(u.uFluido, tinta.forca);
    }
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
    gl.uniform1f(u.uMargem, this.margemTopo);
    gl.uniform1f(u.uAlto, this.alto);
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
      this._novaQualidade = true;
    }
  };

  window.Luz = Luz;
})();
