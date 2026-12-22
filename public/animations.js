(function () {
  'use strict';

  function animateCounter(el, targetVal, prefix, tl, position) {
    const counter = { val: 0 };
    tl.to(
      counter,
      {
        val: targetVal,
        duration: 1.15,
        ease: 'power2.out',
        onUpdate: () => {
          el.textContent = prefix + Math.round(counter.val).toLocaleString('pt-BR');
        }
      },
      position
    );
  }

  function initAnimations() {
    const prefersReduced =
      window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced || typeof window.gsap === 'undefined') return;

    const gsap = window.gsap;
    const ScrollTrigger = window.ScrollTrigger;
    if (ScrollTrigger) gsap.registerPlugin(ScrollTrigger);

    // 1. Barra de progresso de rolagem no topo
    const progressBar = document.querySelector('.scroll-progress');
    if (progressBar && ScrollTrigger) {
      gsap.to(progressBar, {
        scaleX: 1,
        ease: 'none',
        scrollTrigger: {
          trigger: document.body,
          start: 'top top',
          end: 'bottom bottom',
          scrub: 0.25
        }
      });
    }

    // 2. Navbar escurece suavemente ao rolar
    const nav = document.getElementById('site-nav');
    if (nav && ScrollTrigger) {
      ScrollTrigger.create({
        start: 'top -40',
        onEnter: () => nav.classList.add('is-scrolled'),
        onLeaveBack: () => nav.classList.remove('is-scrolled')
      });
    }

    // 3. Hero Intro cinematográfico + pílula colorida de ancoragem (R$ 4.500 + R$ 500 = R$ 5.000 -> R$ 11,99/h)
    const heroTl = gsap.timeline({ defaults: { ease: 'power4.out' } });
    heroTl
      .from('.hero-video-wrap', { scale: 1.1, duration: 1.45 }, 0)
      .from('.vi-emblem', { scale: 0.85, y: 16, opacity: 0, duration: 0.5 }, 0)
      .from(
        ['.eyebrow-hero', '.hero-copy h1', '.hero-sub'],
        {
          y: 14,
          opacity: 0,
          duration: 0.4,
          stagger: 0.04,
          clearProps: 'transform,opacity'
        },
        0
      )
      .from(
        '.hero-anchor-pill',
        {
          y: 22,
          scale: 0.95,
          opacity: 0,
          duration: 0.45,
          clearProps: 'transform,opacity'
        },
        0.12
      )
      .from(
        '.hero-actions .btn',
        {
          // Botão visível desde o 1º quadro (só um leve deslize, sem sumir)
          y: 10,
          duration: 0.4,
          stagger: 0.05,
          clearProps: 'transform'
        },
        0
      )
      .from(
        '.hero-scroll-cue',
        {
          y: 12,
          opacity: 0,
          duration: 0.65,
          clearProps: 'transform,opacity'
        },
        0.78
      );

    // Contadores coloridos imediatos na pílula do Hero
    const heroNums = document.querySelectorAll('.hero-anchor-pill .hap-num[data-count-to]');
    if (heroNums.length) {
      const countTl = gsap.timeline({ delay: 0.52 });
      heroNums.forEach((el, idx) => {
        animateCounter(el, Number(el.dataset.countTo) || 0, el.dataset.prefix || '', countTl, idx * 0.22);
      });
      countTl
        .to('.hero-anchor-pill .slash-bar', { scaleX: 1, duration: 0.4, ease: 'power4.inOut' }, 1.55)
        .fromTo('.hero-anchor-pill .hap-total', { x: -5 }, { x: 0, duration: 0.35, ease: 'elastic.out(1.4, 0.35)' }, 1.58)
        .fromTo('.hero-anchor-pill .hap-deal', { scale: 0.86 }, { scale: 1, duration: 0.5, ease: 'back.out(2.2)' }, 1.65);

      // Pulso colorido contínuo no destaque "A partir de R$ 11,99/h"
      gsap.to('.hero-anchor-pill .hap-deal', {
        scale: 1.04,
        duration: 1.8,
        delay: 2.3,
        repeat: -1,
        yoyo: true,
        ease: 'sine.inOut'
      });
    }

    // Orbs neon Vice City flutuando suavemente em segundo plano
    gsap.to('.vice-orb-1', { x: 60, y: 40, scale: 1.12, duration: 8, repeat: -1, yoyo: true, ease: 'sine.inOut' });
    gsap.to('.vice-orb-2', { x: -70, y: -50, scale: 1.15, duration: 9.5, repeat: -1, yoyo: true, ease: 'sine.inOut' });
    gsap.to('.vice-orb-3', { x: 50, y: -40, scale: 1.1, duration: 11, repeat: -1, yoyo: true, ease: 'sine.inOut' });

    // Brilho suave contínuo no emblema VI
    gsap.to('.vi-emblem', {
      y: -6,
      duration: 2.8,
      repeat: -1,
      yoyo: true,
      ease: 'sine.inOut'
    });

    // Flutuação suave na linha do indicador de rolagem
    if (document.querySelector('.scroll-line')) {
      gsap.to('.scroll-line', {
        scaleY: 0.4,
        opacity: 0.35,
        transformOrigin: 'top center',
        duration: 1.4,
        repeat: -1,
        yoyo: true,
        ease: 'sine.inOut'
      });
    }

    // 4. Parallax + ScrollTrigger em todas as seções
    if (ScrollTrigger) {
      gsap.to('.hero-video-wrap', {
        yPercent: 14,
        scale: 1.08,
        ease: 'none',
        scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom top', scrub: 0.8 }
      });

      gsap.to('.hero-content', {
        y: -52,
        opacity: 0.14,
        ease: 'none',
        scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom top', scrub: 0.8 }
      });

      gsap.utils.toArray('.sec-head').forEach((head) => {
        gsap.from(head, {
          y: 28,
          opacity: 0,
          duration: 0.72,
          ease: 'power3.out',
          clearProps: 'transform,opacity',
          scrollTrigger: { trigger: head, start: 'top 86%', once: true }
        });
      });

      // Comparativo #economia + contadores e risco vermelho animados no scroll
      if (document.querySelector('.compare-grid')) {
        const cmpTl = gsap.timeline({
          scrollTrigger: { trigger: '.compare-grid', start: 'top 82%', once: true }
        });
        cmpTl.from('.compare-card', {
          y: 42,
          opacity: 0,
          duration: 0.75,
          stagger: 0.14,
          ease: 'power3.out',
          clearProps: 'transform,opacity'
        });
        document.querySelectorAll('[data-scroll-count]').forEach((el, idx) => {
          animateCounter(el, Number(el.dataset.scrollCount) || 0, el.dataset.prefix || '', cmpTl, 0.18 + idx * 0.2);
        });
        cmpTl.to('.compare-slash', { scaleX: 1, duration: 0.45, ease: 'power4.inOut' }, 1.25);
      }

      if (document.querySelector('.compat-grid')) {
        gsap.from('.compat-card', {
          y: 30,
          scale: 0.92,
          opacity: 0,
          duration: 0.6,
          stagger: 0.08,
          ease: 'back.out(1.4)',
          clearProps: 'transform,opacity',
          scrollTrigger: { trigger: '.compat-grid', start: 'top 86%', once: true }
        });
      }

      if (document.querySelector('.trust-strip')) {
        gsap.from('.trust-pill', {
          y: 22,
          opacity: 0,
          duration: 0.55,
          stagger: 0.07,
          ease: 'power3.out',
          clearProps: 'transform,opacity',
          scrollTrigger: { trigger: '.trust-strip', start: 'top 88%', once: true }
        });
      }

      // Mural de Provas Sociais (prints inclinados entram com stagger suave)
      if (document.querySelector('.proof-deck')) {
        gsap.from('.proof-card', {
          y: 48,
          opacity: 0,
          scale: 0.94,
          duration: 0.72,
          stagger: 0.09,
          ease: 'power3.out',
          clearProps: 'opacity,scale',
          scrollTrigger: { trigger: '.proof-deck', start: 'top 84%', once: true }
        });
      }

      // 5 Planos + risco vermelho animado nos preços "De R$ ..."
      gsap.from('.plans .plan', {
        y: 52,
        scale: 0.96,
        opacity: 0,
        duration: 0.76,
        stagger: 0.085,
        ease: 'power3.out',
        clearProps: 'transform,opacity',
        scrollTrigger: { trigger: '.plans', start: 'top 84%', once: true }
      });

      gsap.to('.plans .price-slash', {
        scaleX: 1,
        duration: 0.45,
        stagger: 0.09,
        delay: 0.32,
        ease: 'power3.out',
        scrollTrigger: { trigger: '.plans', start: 'top 82%', once: true }
      });

      // Linha de progresso conectando "Como Funciona" + cards
      if (document.querySelector('.steps-line-fill')) {
        gsap.to('.steps-line-fill', {
          scaleX: 1,
          ease: 'none',
          scrollTrigger: { trigger: '.steps-wrap', start: 'top 82%', end: 'bottom 68%', scrub: 0.6 }
        });
      }

      gsap.from('.steps .step', {
        y: 38,
        opacity: 0,
        duration: 0.72,
        stagger: 0.12,
        ease: 'power3.out',
        clearProps: 'transform,opacity',
        scrollTrigger: { trigger: '.steps', start: 'top 86%', once: true }
      });

      if (document.querySelector('.faq-grid')) {
        gsap.from('.faq-item', {
          y: 28,
          opacity: 0,
          duration: 0.65,
          stagger: 0.09,
          ease: 'power3.out',
          clearProps: 'transform,opacity',
          scrollTrigger: { trigger: '.faq-grid', start: 'top 86%', once: true }
        });
      }

      if (document.querySelector('.policy-card')) {
        gsap.from('.policy-card', {
          y: 34,
          opacity: 0,
          duration: 0.75,
          ease: 'power3.out',
          clearProps: 'transform,opacity',
          scrollTrigger: { trigger: '.policy-card', start: 'top 86%', once: true }
        });
        gsap.from('.policy-item', {
          y: 22,
          opacity: 0,
          duration: 0.6,
          stagger: 0.09,
          ease: 'power3.out',
          clearProps: 'transform,opacity',
          scrollTrigger: { trigger: '.policy-grid', start: 'top 86%', once: true }
        });
      }

      gsap.from('.cta-banner', {
        y: 38,
        scale: 0.97,
        opacity: 0,
        duration: 0.82,
        ease: 'power3.out',
        clearProps: 'transform,opacity',
        scrollTrigger: { trigger: '.cta-banner', start: 'top 88%', once: true }
      });
    }

    // 5. Micro-interações fluidas em desktop (botões magnéticos + spotlight nos cards + elevação)
    const canHover = window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    if (canHover) {
      document.querySelectorAll('.btn-magnetic').forEach((btn) => {
        const xTo = gsap.quickTo(btn, 'x', { duration: 0.35, ease: 'power3.out' });
        const yTo = gsap.quickTo(btn, 'y', { duration: 0.35, ease: 'power3.out' });
        btn.addEventListener('mousemove', (e) => {
          const rect = btn.getBoundingClientRect();
          xTo((e.clientX - rect.left - rect.width / 2) * 0.18);
          yTo((e.clientY - rect.top - rect.height / 2) * 0.18);
        });
        btn.addEventListener('mouseleave', () => {
          gsap.to(btn, { x: 0, y: 0, duration: 0.55, ease: 'elastic.out(1, 0.45)' });
        });
      });

      document.querySelectorAll('.spotlight-card').forEach((card) => {
        card.addEventListener('mousemove', (e) => {
          const rect = card.getBoundingClientRect();
          card.style.setProperty('--mx', `${e.clientX - rect.left}px`);
          card.style.setProperty('--my', `${e.clientY - rect.top}px`);
        });
      });

      document.querySelectorAll('.plans .plan').forEach((card) => {
        card.addEventListener('mouseenter', () => {
          gsap.to(card, { y: -8, scale: 1.012, duration: 0.28, ease: 'power2.out' });
        });
        card.addEventListener('mouseleave', () => {
          gsap.to(card, { y: 0, scale: 1, duration: 0.36, ease: 'power3.out' });
        });
      });

      // Cards de prints endireitam suavemente (0deg) e sobem ao passar o mouse
      document.querySelectorAll('.proof-card').forEach((card) => {
        const restRot = card.classList.contains('proof-tilt-l') ? -1.6 : card.classList.contains('proof-tilt-r') ? 1.6 : 0;
        card.addEventListener('mouseenter', () => {
          gsap.to(card, { rotation: 0, y: -10, scale: 1.02, duration: 0.32, ease: 'power2.out' });
        });
        card.addEventListener('mouseleave', () => {
          gsap.to(card, { rotation: restRot, y: 0, scale: 1, duration: 0.4, ease: 'power3.out' });
        });
      });
    }

    // 6. Animação suave ao abrir modais
    const modals = document.querySelectorAll('.modal');
    if (modals.length && typeof MutationObserver !== 'undefined') {
      const mo = new MutationObserver((mutations) => {
        for (const m of mutations) {
          if (m.attributeName !== 'class') continue;
          const modal = m.target;
          if (!modal.classList.contains('hidden')) {
            const card = modal.querySelector('.modal-card');
            if (card) {
              gsap.fromTo(
                card,
                { y: 22, scale: 0.94, opacity: 0 },
                { y: 0, scale: 1, opacity: 1, duration: 0.32, ease: 'power3.out', clearProps: 'transform,opacity' }
              );
            }
          }
        }
      });
      modals.forEach((m) => mo.observe(m, { attributes: true, attributeFilter: ['class'] }));
    }
  }

  // Controle de visibilidade do vídeo de fundo + prevenção do erro 153 do YouTube
  function initHeroVideoShield() {
    const iframe = document.getElementById('hero-yt-video');
    if (!iframe) return;

    // Garante parâmetro origin dinâmico para evitar Erro 153 do YouTube em produção/localhost
    try {
      if (window.location.origin && window.location.origin.startsWith('http')) {
        const u = new URL(iframe.src);
        if (u.searchParams.get('origin') !== window.location.origin) {
          u.searchParams.set('origin', window.location.origin);
          iframe.src = u.toString();
        }
      }
    } catch {}

    let ytOrigin = 'https://www.youtube.com';
    try {
      ytOrigin = new URL(iframe.src).origin;
    } catch {}

    let showTimer = null;
    let revealed = false;

    const revealVideo = () => {
      if (revealed) return;
      revealed = true;
      if (window.gsap) window.gsap.to(iframe, { opacity: 0.92, duration: 1.2, ease: 'power2.out', overwrite: 'auto' });
      else iframe.style.opacity = '0.92';
    };

    const hideVideo = () => {
      clearTimeout(showTimer);
      showTimer = null;
      revealed = false;
      if (window.gsap) window.gsap.to(iframe, { opacity: 0, duration: 0.35, overwrite: 'auto' });
      else iframe.style.opacity = '0';
    };

    const showVideoDelayed = () => {
      if (showTimer || revealed) return;
      showTimer = setTimeout(revealVideo, 1400);
    };

    // Fallback garantido: revela o vídeo após 1.8s mesmo se o navegador bloquear postMessage
    setTimeout(revealVideo, 1800);

    const subscribe = () => {
      try {
        iframe.contentWindow.postMessage(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), ytOrigin);
        iframe.contentWindow.postMessage(
          JSON.stringify({ event: 'command', func: 'addEventListener', args: ['onStateChange'] }),
          ytOrigin
        );
      } catch {}
    };

    iframe.addEventListener('load', () => {
      subscribe();
      setTimeout(subscribe, 600);
    });
    setTimeout(subscribe, 500);

    window.addEventListener('message', (e) => {
      if (e.source !== iframe.contentWindow || e.origin !== ytOrigin || typeof e.data !== 'string') return;
      let payload;
      try {
        payload = JSON.parse(e.data);
      } catch {
        return;
      }
      const state =
        payload && payload.event === 'onStateChange'
          ? payload.info
          : payload && payload.event === 'infoDelivery' && payload.info && typeof payload.info.playerState === 'number'
          ? payload.info.playerState
          : null;
      if (state === 1) {
        showVideoDelayed();
      } else if (state !== null && state !== 1) {
        hideVideo();
      }
    });
  }

  // Mural de Provas Sociais: carrossel infinito contínuo (GSAP) + pausa suave no hover + Lightbox
  function initProofGallery() {
    const track = document.getElementById('proof-track');
    const viewport = document.getElementById('proof-viewport');
    const origCards = track ? [...track.querySelectorAll('.proof-card')] : [];
    if (!track || !origCards.length) return;

    const prefersReduced =
      window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // Clona os cards uma vez para loop contínuo perfeito sem salto
    if (!prefersReduced && typeof window.gsap !== 'undefined') {
      origCards.forEach((card) => {
        const clone = card.cloneNode(true);
        clone.setAttribute('aria-hidden', 'true');
        clone.tabIndex = -1;
        track.appendChild(clone);
      });
    }

    const allCards = [...track.querySelectorAll('.proof-card')];

    // Carrossel girando sozinho com GSAP + pausa suave no hover + setas prev/next
    let marqueeTween = null;
    if (!prefersReduced && typeof window.gsap !== 'undefined') {
      const gsap = window.gsap;
      marqueeTween = gsap.to(track, {
        xPercent: -50,
        duration: 34,
        ease: 'none',
        repeat: -1
      });

      if (viewport) {
        viewport.addEventListener('mouseenter', () => {
          gsap.to(marqueeTween, { timeScale: 0, duration: 0.45, ease: 'power2.out' });
        });
        viewport.addEventListener('mouseleave', () => {
          gsap.to(marqueeTween, { timeScale: 1, duration: 0.6, ease: 'power2.out' });
        });
      }

      const nudge = (deltaProgress) => {
        if (!marqueeTween) return;
        const nextP = (marqueeTween.progress() + deltaProgress + 1) % 1;
        marqueeTween.progress(nextP);
      };
      document.getElementById('proof-prev')?.addEventListener('click', () => nudge(-1 / origCards.length));
      document.getElementById('proof-next')?.addEventListener('click', () => nudge(1 / origCards.length));

      // Slide do meio maior que os outros para facilitar a leitura
      if (viewport) {
        gsap.ticker.add(() => {
          const vpRect = viewport.getBoundingClientRect();
          if (!vpRect.width) return;
          const vpCenter = vpRect.left + vpRect.width / 2;
          const halfSpan = vpRect.width * 0.48;
          allCards.forEach((card) => {
            const rect = card.getBoundingClientRect();
            const cardCenter = rect.left + rect.width / 2;
            const dist = Math.min(1, Math.abs(cardCenter - vpCenter) / halfSpan);
            const scale = 1.12 - dist * 0.24;
            const opacity = 1 - dist * 0.34;
            gsap.set(card, { scale, opacity, zIndex: dist < 0.28 ? 5 : 1 });
            card.classList.toggle('is-center', dist < 0.28);
          });
        });
      }
    }

    // Lightbox em tela cheia (navega pelos 6 prints únicos)
    const lb = document.getElementById('proof-lightbox');
    if (!lb) return;
    const lbImg = document.getElementById('lb-img');
    const lbEmpty = document.getElementById('lb-empty');
    const lbBadge = document.getElementById('lb-badge');
    const lbTitle = document.getElementById('lb-caption-title');
    const lbSub = document.getElementById('lb-caption-sub');
    let currentIdx = 0;

    const renderLightbox = (idx) => {
      currentIdx = ((idx % origCards.length) + origCards.length) % origCards.length;
      const card = origCards[currentIdx];
      const img = card.querySelector('.proof-img');
      if (img) {
        lbImg.src = img.getAttribute('src');
        lbImg.alt = img.alt || 'Print ampliado';
        lbImg.classList.remove('hidden');
        if (lbEmpty) lbEmpty.classList.add('hidden');
      }
      const badgeEl = card.querySelector('.proof-verified');
      const titleEl = card.querySelector('.proof-caption strong');
      const subEl = card.querySelector('.proof-caption small');
      if (lbBadge) lbBadge.textContent = badgeEl ? badgeEl.textContent : '✓ Verificado';
      if (lbTitle) lbTitle.textContent = titleEl ? titleEl.textContent : 'Jogador Verificado';
      if (lbSub) lbSub.textContent = subEl ? subEl.textContent : '';
    };

    const openLightbox = (idx) => {
      renderLightbox(idx);
      lb.classList.remove('hidden');
      document.body.classList.add('modal-open');
      if (marqueeTween) marqueeTween.pause();
      if (window.gsap) {
        window.gsap.fromTo('.lightbox-body', { scale: 0.92, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.28, ease: 'power3.out', clearProps: 'transform,opacity' });
      }
    };

    const closeLightbox = () => {
      lb.classList.add('hidden');
      if (!document.querySelector('.modal:not(.hidden)')) document.body.classList.remove('modal-open');
      if (marqueeTween) marqueeTween.play();
    };

    allCards.forEach((card) => {
      const idx = Number(card.dataset.proofIdx) || 0;
      card.addEventListener('click', () => openLightbox(idx));
      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          openLightbox(idx);
        }
      });
    });

    document.getElementById('lb-close')?.addEventListener('click', closeLightbox);
    document.getElementById('lb-prev')?.addEventListener('click', () => renderLightbox(currentIdx - 1));
    document.getElementById('lb-next')?.addEventListener('click', () => renderLightbox(currentIdx + 1));
    lb.addEventListener('mousedown', (e) => {
      if (e.target === lb) closeLightbox();
    });
    document.addEventListener('keydown', (e) => {
      if (lb.classList.contains('hidden')) return;
      if (e.key === 'Escape') closeLightbox();
      if (e.key === 'ArrowLeft') renderLightbox(currentIdx - 1);
      if (e.key === 'ArrowRight') renderLightbox(currentIdx + 1);
    });
  }

  // Popup de compras reais do teste de 5 min (1º após 20s, depois a cada 90s)
  function initFomoPopup() {
    const popup = document.getElementById('fomo-popup');
    const titleEl = document.getElementById('fomo-title');
    const descEl = document.getElementById('fomo-desc');
    const closeBtn = document.getElementById('fomo-close');
    if (!popup || !titleEl || !descEl) return;

    // Só vendas REAIS (pagas no site ou registradas no /admin).
    // Sem venda recente, mostra o convite do teste com frases reais dos prints.
    const FALLBACK = [
      'Gostei bastante, rodou sem delay nenhum praticamente',
      'foi literalmente plug and play, bom d+',
      'Mano, paguei sem convicção nenhuma de que era real'
    ].map((q) => ({ title: '🎮 Teste GTA 6 por 5 minutos · R$ 1', desc: `Quem jogou: “${q}”` }));

    const timeAgo = (min) => {
      if (min < 1) return 'agora mesmo';
      if (min < 60) return `há ${min} min`;
      if (min < 1440) return `há ${Math.floor(min / 60)} h`;
      const d = Math.floor(min / 1440);
      return `há ${d} ${d === 1 ? 'dia' : 'dias'}`;
    };

    const loadEntries = async () => {
      try {
        const r = await fetch('/api/trial-sales', { credentials: 'same-origin' });
        const data = r.ok ? await r.json() : null;
        if (data?.minutesAgo?.length) {
          return data.minutesAgo.map((min) => ({ title: '🎮 Alguém comprou o teste de 5 minutos', desc: `Compra feita ${timeAgo(min)}` }));
        }
      } catch {}
      return FALLBACK;
    };

    const FIRST_DELAY_MS = 20_000;  // 1º popup: 20s após abrir o site
    const REPEAT_DELAY_MS = 90_000; // próximos: a cada 1min30

    let idx = 0;
    let dismissed = false;
    let hideTimer = null;
    let nextTimer = null;

    const hidePopup = () => {
      clearTimeout(hideTimer);
      if (window.gsap) {
        window.gsap.to(popup, {
          y: 16,
          opacity: 0,
          duration: 0.35,
          ease: 'power2.in',
          onComplete: () => popup.classList.add('hidden')
        });
      } else {
        popup.classList.add('hidden');
      }
    };

    const showNext = async () => {
      if (dismissed) return;
      if (document.hidden) {
        // Aba em segundo plano: mostra 20s depois que o usuário voltar
        document.addEventListener('visibilitychange', () => {
          clearTimeout(nextTimer);
          nextTimer = setTimeout(showNext, FIRST_DELAY_MS);
        }, { once: true });
        return;
      }
      const entries = await loadEntries();
      if (dismissed) return;
      const item = entries[idx % entries.length];
      idx += 1;
      titleEl.textContent = item.title;
      descEl.textContent = item.desc;
      popup.classList.remove('hidden');

      if (window.gsap) {
        window.gsap.fromTo(
          popup,
          { y: 20, opacity: 0, scale: 0.95 },
          { y: 0, opacity: 1, scale: 1, duration: 0.42, ease: 'back.out(1.6)', clearProps: 'transform,opacity' }
        );
      }

      clearTimeout(hideTimer);
      hideTimer = setTimeout(hidePopup, 6000);
      nextTimer = setTimeout(showNext, REPEAT_DELAY_MS);
    };

    closeBtn?.addEventListener('click', () => {
      dismissed = true;
      clearTimeout(nextTimer);
      hidePopup();
    });

    nextTimer = setTimeout(showNext, FIRST_DELAY_MS);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      initHeroVideoShield();
      initProofGallery();
      initFomoPopup();
      initAnimations();
    });
  } else {
    initHeroVideoShield();
    initProofGallery();
    initFomoPopup();
    initAnimations();
  }
})();
