(function () {
  'use strict';

  function initAnimations() {
    const prefersReduced =
      window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // Garante que nenhum elemento fique preso invisível caso GSAP não carregue ou reduced-motion esteja ativo
    document.querySelectorAll('.reveal').forEach((el) => el.classList.add('in'));

    if (prefersReduced || typeof window.gsap === 'undefined') return;

    const gsap = window.gsap;
    const ScrollTrigger = window.ScrollTrigger;
    if (ScrollTrigger) {
      gsap.registerPlugin(ScrollTrigger);
    }

    // 1. Navbar: transição suave de transparente para barra escura ao rolar
    const nav = document.querySelector('.rk-nav');
    if (nav && ScrollTrigger) {
      ScrollTrigger.create({
        start: 'top -40',
        onEnter: () => nav.classList.add('is-scrolled'),
        onLeaveBack: () => nav.classList.remove('is-scrolled')
      });
    }

    // 2. Hero Intro cinematográfico (estilo Rockstar Games / GTA VI)
    const heroTl = gsap.timeline({ defaults: { ease: 'power3.out' } });
    heroTl
      .from('.rk-hero-sun', { scale: 0.78, opacity: 0, duration: 1.2 }, 0)
      .from('.rk-hero-svg', { y: 28, opacity: 0.4, duration: 1.1 }, 0)
      .from('.rk-vi-emblem', { scale: 0.84, y: 24, opacity: 0, duration: 0.85 }, 0.12)
      .from(
        ['.rk-eyebrow', '.rk-hero-copy h1', '.rk-hero-sub', '.rk-hero-cta .btn'],
        {
          y: 26,
          opacity: 0,
          duration: 0.72,
          stagger: 0.08,
          clearProps: 'transform,opacity'
        },
        0.22
      )
      .from(
        '.rk-hero-status',
        {
          y: 16,
          opacity: 0,
          duration: 0.65,
          clearProps: 'transform,opacity'
        },
        0.48
      );

    // Pulso ambiente suave no sol de Vice City
    gsap.to('.rk-hero-sun', {
      scale: 1.07,
      opacity: 0.92,
      duration: 4.5,
      repeat: -1,
      yoyo: true,
      ease: 'sine.inOut'
    });

    // 3. Parallax multicamada no Hero com ScrollTrigger
    if (ScrollTrigger) {
      gsap.to('.rk-hero-sun', {
        yPercent: -26,
        ease: 'none',
        scrollTrigger: {
          trigger: '.rk-hero',
          start: 'top top',
          end: 'bottom top',
          scrub: 1
        }
      });

      gsap.to('.rk-hero-svg', {
        yPercent: 12,
        scale: 1.05,
        ease: 'none',
        scrollTrigger: {
          trigger: '.rk-hero',
          start: 'top top',
          end: 'bottom top',
          scrub: 1
        }
      });

      gsap.to('.rk-hero-content', {
        y: -48,
        opacity: 0.2,
        ease: 'none',
        scrollTrigger: {
          trigger: '.rk-hero',
          start: 'top top',
          end: 'bottom top',
          scrub: 1
        }
      });

      // 4. Palco ao Vivo (#ao-vivo)
      gsap.from('.rk-stage', {
        y: 44,
        scale: 0.98,
        opacity: 0,
        duration: 0.85,
        ease: 'power3.out',
        clearProps: 'transform,opacity',
        scrollTrigger: {
          trigger: '#ao-vivo',
          start: 'top 82%',
          once: true
        }
      });

      // 5. Grade dos 5 Planos (#planos) com stagger cinematográfico
      gsap.from('.rk-plans .rk-card', {
        y: 48,
        opacity: 0,
        duration: 0.72,
        stagger: 0.085,
        ease: 'power3.out',
        clearProps: 'transform,opacity',
        scrollTrigger: {
          trigger: '.rk-plans',
          start: 'top 84%',
          once: true
        }
      });

      // 6. Passos "Como Funciona"
      gsap.from('.rk-steps .rk-step', {
        y: 36,
        opacity: 0,
        duration: 0.7,
        stagger: 0.12,
        ease: 'power3.out',
        clearProps: 'transform,opacity',
        scrollTrigger: {
          trigger: '.rk-steps',
          start: 'top 85%',
          once: true
        }
      });

      // 7. Banner CTA final
      gsap.from('.rk-banner', {
        y: 36,
        scale: 0.98,
        opacity: 0,
        duration: 0.8,
        ease: 'power3.out',
        clearProps: 'transform,opacity',
        scrollTrigger: {
          trigger: '.rk-banner',
          start: 'top 88%',
          once: true
        }
      });
    }

    // 8. Animação suave ao abrir qualquer modal (observa remoção da classe .hidden)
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
                { y: 18, scale: 0.95, opacity: 0 },
                { y: 0, scale: 1, opacity: 1, duration: 0.28, ease: 'power2.out', clearProps: 'transform,opacity' }
              );
            }
          }
        }
      });
      modals.forEach((m) => mo.observe(m, { attributes: true, attributeFilter: ['class'] }));
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initAnimations);
  } else {
    initAnimations();
  }
})();
