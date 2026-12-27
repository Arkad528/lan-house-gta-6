/*
 * Teste A/B da página. Roda no <head>, antes de qualquer coisa aparecer: sorteia
 * a versão deste navegador, guarda, e marca o <html> e o script do Umami.
 *
 *  - O que muda entre as versões está no index.html (data-ab="a" | "b") e no
 *    styles.css ("Teste A/B"). Sem JavaScript, vale a versão A.
 *  - O data-tag vai em toda visita e todo clique (website_event.tag). O painel
 *    copia para rgta.web_variants, e o Grafana mostra "Teste A/B da landing".
 *  - Para ver uma versão sem entrar na conta: /?ver=a ou /?ver=b.
 *  - Outro teste: troque TEST (letras minúsculas e números). Para encerrar, deixe
 *    TEST vazio e DEFAULT com a versão que ganhou.
 *
 * Regras, datas e como decidir: tasks/gargalo-de-vendas.md, no remote-gta.
 */
(function () {
  'use strict';

  var TEST = 'oferta1';
  var DEFAULT = 'a';

  var root = document.documentElement;
  var seen = /[?&]ver=([ab])(?:&|$)/.exec(window.location.search);
  if (seen || !TEST) {
    root.dataset.ab = seen ? seen[1] : DEFAULT;
    return;
  }

  var key = 'pg6_ab_' + TEST;
  var version = '';
  try {
    version = localStorage.getItem(key) || '';
    if (version !== 'a' && version !== 'b') {
      version = Math.random() < 0.5 ? 'a' : 'b';
      localStorage.setItem(key, version);
    }
  } catch (e) {
    version = ''; // não dá para guardar: a pessoa veria uma versão por visita
  }
  root.dataset.ab = version || DEFAULT;
  if (!version) return;

  // Os scripts do Umami são "defer" e vêm depois no HTML: ainda não rodaram quando
  // o documento termina de ser lido.
  document.addEventListener('readystatechange', function mark() {
    var s = document.querySelector('script[src^="/stats/script.js"]');
    if (!s) return;
    s.setAttribute('data-tag', TEST + '-' + version);
    document.removeEventListener('readystatechange', mark);
  });
})();
