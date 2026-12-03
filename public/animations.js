(function () {
  'use strict';

  function initAnimations() {
    const prefersReduced =
      window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced || typeof window.gsap === 'undefined') return;

    const gsap = window.gsap;
    const ScrollTrigger = window.ScrollTrigger;
    if (ScrollTrigger) gsap.registerPlugin(ScrollTrigger);

    // 1. Navbar escurece suavemente ao rolar
    const nav = document.getElementById('site-nav');
    if (nav && ScrollTrigger) {
      ScrollTrigger.create({
        start: 'top -40',
        onEnter: () => nav.classList.add('is-scrolled'),
        onLeaveBack: () => nav.classList.remove('is-scrolled')
      });
    }

    // 2. Hero Intro cinematográfico
    const heroTl = gsap.timeline({ defaults: { ease: 'power3.out' } });
    heroTl
      .from('.hero-sun', { scale: 0.78, opacity: 0, duration: 1.2 }, 0)
      .from('.hero-art', { y: 28, opacity: 0.35, duration: 1.1 }, 0)
      .from('.vi-emblem', { scale: 0.84, y: 24, opacity: 0, duration: 0.85 }, 0.12)
      .from(
        ['.eyebrow-hero', '.hero-copy h1', '.hero-sub', '.hero-actions .btn'],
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
        '.hero-meta',
        {
          y: 14,
          opacity: 0,
          duration: 0.65,
          clearProps: 'transform,opacity'
        },
        0.48
      );

    // Pulso ambiente contínuo no sol
    gsap.to('.hero-sun', {
      scale: 1.07,
      opacity: 0.9,
      duration: 4.5,
      repeat: -1,
      yoyo: true,
      ease: 'sine.inOut'
    });

    // 3. Parallax multicamada no Hero + entradas no ScrollTrigger
    if (ScrollTrigger) {
      gsap.to('.hero-sun', {
        yPercent: -26,
        ease: 'none',
        scrollTrigger: {
          trigger: '.hero',
          start: 'top top',
          end: 'bottom top',
          scrub: 1
        }
      });

      gsap.to('.hero-art', {
        yPercent: 12,
        scale: 1.05,
        ease: 'none',
        scrollTrigger: {
          trigger: '.hero',
          start: 'top top',
          end: 'bottom top',
          scrub: 1
        }
      });

      gsap.to('.hero-content', {
        y: -48,
        opacity: 0.2,
        ease: 'none',
        scrollTrigger: {
          trigger: '.hero',
          start: 'top top',
          end: 'bottom top',
          scrub: 1
        }
      });

      gsap.from('.queue-panel', {
        y: 32,
        opacity: 0,
        duration: 0.75,
        ease: 'power3.out',
        clearProps: 'transform,opacity',
        scrollTrigger: {
          trigger: '.queue-panel',
          start: 'top 88%',
          once: true
        }
      });

      gsap.from('.plans .plan', {
        y: 48,
        opacity: 0,
        duration: 0.72,
        stagger: 0.085,
        ease: 'power3.out',
        clearProps: 'transform,opacity',
        scrollTrigger: {
          trigger: '.plans',
          start: 'top 84%',
          once: true
        }
      });

      gsap.from('.steps .step', {
        y: 36,
        opacity: 0,
        duration: 0.7,
        stagger: 0.12,
        ease: 'power3.out',
        clearProps: 'transform,opacity',
        scrollTrigger: {
          trigger: '.steps',
          start: 'top 86%',
          once: true
        }
      });

      gsap.from('.cta-banner', {
        y: 36,
        scale: 0.98,
        opacity: 0,
        duration: 0.8,
        ease: 'power3.out',
        clearProps: 'transform,opacity',
        scrollTrigger: {
          trigger: '.cta-banner',
          start: 'top 88%',
          once: true
        }
      });
    }

    // 4. Animação suave ao abrir modais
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
