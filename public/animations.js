(function () {
  'use strict';

  function initAnimations() {
    const prefersReduced =
      window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced || typeof window.gsap === 'undefined') return;

    const gsap = window.gsap;
    const ScrollTrigger = window.ScrollTrigger;
    if (ScrollTrigger) gsap.registerPlugin(ScrollTrigger);

    // 1. Barra de progresso de rolagem no topo (GSAP ScrollTrigger scrub)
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

    // 3. Hero Intro cinematográfico (emblema VI centralizado + título + CTAs)
    const heroTl = gsap.timeline({ defaults: { ease: 'power4.out' } });
    heroTl
      .from('.hero-video-wrap', { scale: 1.08, duration: 1.4 }, 0)
      .from('.vi-emblem', { scale: 0.78, y: 28, opacity: 0, duration: 0.95 }, 0.12)
      .from(
        ['.eyebrow-hero', '.hero-copy h1', '.hero-sub', '.hero-actions .btn'],
        {
          y: 30,
          opacity: 0,
          duration: 0.8,
          stagger: 0.085,
          clearProps: 'transform,opacity'
        },
        0.24
      )
      .from(
        '.hero-scroll-cue',
        {
          y: 12,
          opacity: 0,
          duration: 0.7,
          clearProps: 'transform,opacity'
        },
        0.65
      );

    // 3b. Animação colorida dos números (PS5 R$ 4.500 + GTA VI R$ 500 = R$ 5.000 -> R$ 11,99/h) logo na entrada
    const anchorShowcase = document.querySelector('.anchor-showcase');
    if (anchorShowcase) {
      const anchorTl = gsap.timeline({ delay: 0.45 });
      anchorTl
        .from(anchorShowcase, { y: 28, opacity: 0, scale: 0.96, duration: 0.7, ease: 'power3.out', clearProps: 'transform,opacity' }, 0)
        .from('.anchor-chip, .anchor-op', { y: 14, opacity: 0, duration: 0.45, stagger: 0.08, ease: 'back.out(1.6)', clearProps: 'transform,opacity' }, 0.12);

      // Contadores animados subindo em tempo real (4500, 500, 5000)
      document.querySelectorAll('.anchor-num[data-count-to]').forEach((el, idx) => {
        const targetVal = Number(el.dataset.countTo) || 0;
        const prefix = el.dataset.prefix || '';
        const slash = el.querySelector('.slash-bar');
        const counter = { val: 0 };
        const textNode = el.firstChild;
        anchorTl.to(
          counter,
          {
            val: targetVal,
            duration: 1.15,
            ease: 'power2.out',
            onUpdate: () => {
              const formatted = prefix + Math.round(counter.val).toLocaleString('pt-BR');
              if (textNode && textNode.nodeType === 3) textNode.nodeValue = formatted;
              else el.textContent = formatted;
            }
          },
          0.25 + idx * 0.22
        );
        if (slash) {
          anchorTl
            .to(slash, { scaleX: 1, duration: 0.42, ease: 'power4.inOut' }, 1.65)
            .fromTo('.anchor-total', { x: -4 }, { x: 0, duration: 0.35, ease: 'elastic.out(1.4, 0.35)' }, 1.68);
        }
      });

      anchorTl
        .from('.anchor-vs', { scale: 0.5, opacity: 0, duration: 0.45, ease: 'back.out(2)', clearProps: 'transform,opacity' }, 1.78)
        .from(
          ['.anchor-save-badge', '.anchor-deal-price', '.anchor-deal-sub'],
          { y: 14, opacity: 0, duration: 0.5, stagger: 0.08, ease: 'power3.out', clearProps: 'transform,opacity' },
          1.85
        );
    }

    // Flutuação suave na linha do indicador de rolagem
    if (document.querySelector('.scroll-line')) {
      gsap.to('.scroll-line', {
        scaleY: 0.45,
        opacity: 0.35,
        transformOrigin: 'top center',
        duration: 1.4,
        repeat: -1,
        yoyo: true,
        ease: 'sine.inOut'
      });
    }

    // 4. Parallax fluido no vídeo e conteúdo do Hero com ScrollTrigger
    if (ScrollTrigger) {
      gsap.to('.hero-video-wrap', {
        yPercent: 14,
        scale: 1.08,
        ease: 'none',
        scrollTrigger: {
          trigger: '.hero',
          start: 'top top',
          end: 'bottom top',
          scrub: 0.8
        }
      });

      gsap.to('.hero-content', {
        y: -56,
        opacity: 0.12,
        ease: 'none',
        scrollTrigger: {
          trigger: '.hero',
          start: 'top top',
          end: 'bottom top',
          scrub: 0.8
        }
      });

      // Cabeçalhos de seção entram com suavidade
      gsap.utils.toArray('.sec-head').forEach((head) => {
        gsap.from(head, {
          y: 28,
          opacity: 0,
          duration: 0.75,
          ease: 'power3.out',
          clearProps: 'transform,opacity',
          scrollTrigger: {
            trigger: head,
            start: 'top 86%',
            once: true
          }
        });
      });

      // Grade dos 5 Planos (#planos) com stagger fluido + risco animado nos preços "De R$ ..."
      gsap.from('.plans .plan', {
        y: 52,
        scale: 0.96,
        opacity: 0,
        duration: 0.78,
        stagger: 0.09,
        ease: 'power3.out',
        clearProps: 'transform,opacity',
        scrollTrigger: {
          trigger: '.plans',
          start: 'top 84%',
          once: true
        }
      });

      gsap.to('.plans .price-slash', {
        scaleX: 1,
        duration: 0.48,
        stagger: 0.1,
        delay: 0.35,
        ease: 'power3.out',
        scrollTrigger: {
          trigger: '.plans',
          start: 'top 82%',
          once: true
        }
      });

      // Comparativo Comprar vs Alugar + Trust strip + FAQ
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
      if (document.querySelector('.compare-grid')) {
        gsap.from('.compare-card', {
          y: 36,
          opacity: 0,
          duration: 0.72,
          stagger: 0.14,
          ease: 'power3.out',
          clearProps: 'transform,opacity',
          scrollTrigger: { trigger: '.compare-grid', start: 'top 85%', once: true }
        });
      }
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

      // Passos "Como Funciona"
      gsap.from('.steps .step', {
        y: 40,
        opacity: 0,
        duration: 0.75,
        stagger: 0.12,
        ease: 'power3.out',
        clearProps: 'transform,opacity',
        scrollTrigger: {
          trigger: '.steps',
          start: 'top 86%',
          once: true
        }
      });

      // Política de Reembolso
      if (document.querySelector('.policy-card')) {
        gsap.from('.policy-card', {
          y: 36,
          opacity: 0,
          duration: 0.78,
          ease: 'power3.out',
          clearProps: 'transform,opacity',
          scrollTrigger: {
            trigger: '.policy-card',
            start: 'top 86%',
            once: true
          }
        });
        gsap.from('.policy-item', {
          y: 24,
          opacity: 0,
          duration: 0.65,
          stagger: 0.1,
          ease: 'power3.out',
          clearProps: 'transform,opacity',
          scrollTrigger: {
            trigger: '.policy-grid',
            start: 'top 86%',
            once: true
          }
        });
      }

      // Banner CTA final
      gsap.from('.cta-banner', {
        y: 40,
        scale: 0.97,
        opacity: 0,
        duration: 0.85,
        ease: 'power3.out',
        clearProps: 'transform,opacity',
        scrollTrigger: {
          trigger: '.cta-banner',
          start: 'top 88%',
          once: true
        }
      });
    }

    // 5. Micro-interação magnética suave nos botões principais (somente desktop com mouse)
    const canHover = window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    if (canHover) {
      document.querySelectorAll('.btn-magnetic').forEach((btn) => {
        const xTo = gsap.quickTo(btn, 'x', { duration: 0.35, ease: 'power3.out' });
        const yTo = gsap.quickTo(btn, 'y', { duration: 0.35, ease: 'power3.out' });
        btn.addEventListener('mousemove', (e) => {
          const rect = btn.getBoundingClientRect();
          const relX = (e.clientX - rect.left - rect.width / 2) * 0.18;
          const relY = (e.clientY - rect.top - rect.height / 2) * 0.18;
          xTo(relX);
          yTo(relY);
        });
        btn.addEventListener('mouseleave', () => {
          gsap.to(btn, { x: 0, y: 0, duration: 0.55, ease: 'elastic.out(1, 0.45)' });
        });
      });

      // Elevação fluida nos cards de planos
      document.querySelectorAll('.plans .plan').forEach((card) => {
        card.addEventListener('mouseenter', () => {
          gsap.to(card, { y: -8, duration: 0.28, ease: 'power2.out' });
        });
        card.addEventListener('mouseleave', () => {
          gsap.to(card, { y: 0, duration: 0.35, ease: 'power3.out' });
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

  // Controle de visibilidade do vídeo de fundo: só revela quando o YouTube já está tocando (sem botões |< || >|)
  function initHeroVideoShield() {
    const iframe = document.getElementById('hero-yt-video');
    if (!iframe) return;
    const ytOrigin = 'https://www.youtube-nocookie.com';
    let showTimer = null;

    const hideVideo = () => {
      clearTimeout(showTimer);
      showTimer = null;
      if (window.gsap) window.gsap.to(iframe, { opacity: 0, duration: 0.35, overwrite: 'auto' });
      else iframe.style.opacity = '0';
    };

    const showVideoDelayed = () => {
      if (showTimer) return;
      // Aguarda 1.6s após o estado PLAYING para garantir que o HUD do YouTube já sumiu
      showTimer = setTimeout(() => {
        if (window.gsap) window.gsap.to(iframe, { opacity: 1, duration: 1.2, ease: 'power2.out', overwrite: 'auto' });
        else iframe.style.opacity = '1';
      }, 1600);
    };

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
      if (e.origin !== ytOrigin || typeof e.data !== 'string') return;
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

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      initHeroVideoShield();
      initAnimations();
    });
  } else {
    initHeroVideoShield();
    initAnimations();
  }
})();
