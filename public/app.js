(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const $$ = (sel) => document.querySelectorAll(sel);

  const PKG = {
    trial_5m: { name: 'Teste 5 min — Jogue por R$ 1', short: '5 min · R$ 1', minutes: 5, bonus: 0, price: 1.0 },
    hour_1h: { name: 'Sessão 1 Hora', short: '1 hora', minutes: 60, bonus: 0, price: 16.65 },
    combo_2h: { name: 'Combo 2h15', short: '2h15', minutes: 120, bonus: 15, price: 32.85 },
    pass_4h: { name: 'Passaporte 4h45', short: '4h45', minutes: 240, bonus: 45, price: 63.65 },
    pass_8h: { name: 'Maratona 10h + Save Próprio', short: '10h + Save', minutes: 480, bonus: 120, price: 119.9 }
  };

  // Hora a mais de quem compra, ou já comprou, o pacote de 10h (mínimo de 5h).
  const EXTRA_HOUR = 9.9;

  const BUTTON_LABELS = {
    trial_5m: 'Testar agora por R$ 1',
    hour_1h: 'Jogar 1 hora',
    combo_2h: 'Jogar 2h15',
    pass_4h: 'Jogar 4h45',
    pass_8h: 'Jogar 10 horas'
  };

  const AUTH_ERRORS = {
    discord_not_configured: 'Login com Discord ainda não foi configurado no servidor.',
    google_not_configured: 'Login com Google ainda não foi configurado no servidor.',
    cancelled: 'Login cancelado.',
    state: 'Sessão de login expirou. Tente novamente.',
    failed: 'Não foi possível concluir o login. Tente novamente.'
  };

  const STORAGE_PENDING = 'pg6_after_login';

  const state = {
    csrf: null,
    user: null,
    isAdmin: false,
    providers: { discord: false, google: false },
    demoMode: false,
    pkg: 'combo_2h',
    bump: false,
    method: 'pix',
    coin: 'usdttrc20',
    cryptoOptions: [
      { id: 'usdttrc20', label: 'USDT', network: 'TRC20 (Tron)', group: 'Stablecoins' },
      { id: 'usdtbsc', label: 'USDT', network: 'BEP20 (BSC)', group: 'Stablecoins' },
      { id: 'usdtmatic', label: 'USDT', network: 'Polygon', group: 'Stablecoins' },
      { id: 'usdtarb', label: 'USDT', network: 'Arbitrum', group: 'Stablecoins' },
      { id: 'usdtop', label: 'USDT', network: 'Optimism', group: 'Stablecoins' },
      { id: 'usdtton', label: 'USDT', network: 'TON', group: 'Stablecoins' },
      { id: 'usdterc20', label: 'USDT', network: 'ERC20 (Ethereum)', group: 'Stablecoins' },
      { id: 'usdtavaxc', label: 'USDT', network: 'AVAX C-Chain', group: 'Stablecoins' },
      { id: 'usdcsol', label: 'USDC', network: 'Solana', group: 'Stablecoins' },
      { id: 'usdcmatic', label: 'USDC', network: 'Polygon', group: 'Stablecoins' },
      { id: 'usdcbsc', label: 'USDC', network: 'BEP20 (BSC)', group: 'Stablecoins' },
      { id: 'usdcarb', label: 'USDC', network: 'Arbitrum', group: 'Stablecoins' },
      { id: 'usdcop', label: 'USDC', network: 'Optimism', group: 'Stablecoins' },
      { id: 'usdc', label: 'USDC', network: 'ERC20 (Ethereum)', group: 'Stablecoins' },
      { id: 'btc', label: 'BTC', network: 'Bitcoin', group: 'Populares' },
      { id: 'eth', label: 'ETH', network: 'Ethereum', group: 'Populares' },
      { id: 'ltc', label: 'LTC', network: 'Litecoin', group: 'Populares' },
      { id: 'trx', label: 'TRX', network: 'Tron (TRC20)', group: 'Populares' },
      { id: 'bnbbsc', label: 'BNB', network: 'BSC (BEP20)', group: 'Populares' },
      { id: 'ton', label: 'TON', network: 'TON Network', group: 'Populares' }
    ],
    bumpPrice: 7.9,
    cryptoRate: 0.15,
    mpFeeRate: 0,
    npFeeRate: 0.005,
    usdtRate: 5,
    contacts: {
      discordUrl: 'https://discord.gg/77vjDeMbT',
      whatsappNumber: '555195605366'
    },
    pub: null,
    order: null,
    pollTimer: null,
    countdownTimer: null,
    countdownDeadline: 0,
    promoTimer: null,
    soundAlertEnabled: false,
    soundPromptDismissed: false,
    audioCtx: null,
    titleAlertTimer: null
  };

  const clientId = (() => {
    let id = sessionStorage.getItem('pg6_cid');
    if (!id || !/^[a-z0-9]{8,32}$/.test(id)) {
      id = (Math.random().toString(36).slice(2, 12) + Date.now().toString(36)).slice(0, 24);
      sessionStorage.setItem('pg6_cid', id);
    }
    return id;
  })();

  // ---------------------------------------------------------------- utils
  const money = (v) => 'R$ ' + Number(v).toFixed(2).replace('.', ',');

  function duration(mins) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    if (!h) return `${m} min`;
    return m ? `${h}h ${String(m).padStart(2, '0')}min` : `${h}h`;
  }

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  let toastTimer = null;
  function toast(msg, type) {
    const t = $('toast');
    t.textContent = msg;
    t.className = `toast ${type || ''}`;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.add('hidden'), 4200);
  }

  async function api(url, options) {
    let res;
    try {
      res = await fetch(url, { credentials: 'same-origin', ...options });
    } catch {
      return { ok: false, status: 0, data: {} }; // sem conexão: não trava o resto da página
    }
    let data = {};
    try {
      data = await res.json();
    } catch {}
    return { ok: res.ok, status: res.status, data };
  }

  // ---------------------------------------------------------------- modais
  function stopPromoTimer() {
    clearInterval(state.promoTimer);
    state.promoTimer = null;
  }

  function startPromoTimer() {
    const box = $('checkout-promo-timer');
    const clockEl = $('checkout-promo-clock');
    if (!box || !clockEl) return;
    stopPromoTimer();

    // Status e fila do /admin deste site. Ele não vê os PS5, então nunca afirma que há console livre.
    const titleEl = $('avail-title');
    const subEl = $('avail-sub');
    const render = () => {
      const pub = state.pub || {};
      const status = pub.emergencyOffline ? 'maintenance' : pub.consoleStatus || 'online';
      const wait = pub.queueSummary ? pub.queueSummary.estimatedWaitMinutesForNewPlayer || 0 : 0;
      const ahead = pub.queueSummary ? pub.queueSummary.peopleAheadCount || 0 : 0;
      box.classList.remove('is-busy', 'is-off');
      if (status === 'maintenance') {
        box.classList.add('is-off');
        titleEl.textContent = 'Console em manutenção';
        subEl.textContent = 'Chame no atendimento para reservar o próximo horário';
        clockEl.textContent = 'Pausa';
      } else if (status === 'busy' || ahead > 0) {
        box.classList.add('is-busy');
        titleEl.textContent = ahead > 0 ? `${ahead} ${ahead === 1 ? 'pessoa' : 'pessoas'} na sua frente` : 'Console em uso agora';
        subEl.textContent = 'Garanta seu lugar na fila chamando agora';
        clockEl.textContent = wait > 0 ? `~${wait} min` : 'Em breve';
      } else {
        titleEl.textContent = 'Veja o próximo horário livre';
        subEl.textContent = 'Chame no WhatsApp e confirmamos com você';
        clockEl.textContent = 'WhatsApp';
      }
    };

    render();
    state.promoTimer = setInterval(render, 5000);
  }

  function openModal(id) {
    $(id).classList.remove('hidden');
    document.body.classList.add('modal-open');
    if (id === 'checkout-modal') startPromoTimer();
  }

  function closeModal(id) {
    $(id).classList.add('hidden');
    if (!document.querySelector('.modal:not(.hidden)')) document.body.classList.remove('modal-open');
    if (id === 'checkout-modal') stopPromoTimer();
    if (id === 'order-modal') {
      stopCountdown();
      // Mantém o polling rodando em segundo plano se o jogador ativou o aviso sonoro na fila!
      if (!(state.order && state.order.status === 'queued' && state.soundAlertEnabled)) {
        stopPolling();
      }
    }
  }

  function stopCountdown() {
    clearInterval(state.countdownTimer);
    state.countdownTimer = null;
    state.countdownDeadline = 0;
  }

  function startCountdown(expiresAt) {
    const box = $('o-countdown');
    const timeEl = $('o-countdown-time');
    if (!box || !timeEl) return;
    const deadline = Number(expiresAt) || Date.now() + 30 * 60_000;
    if (state.countdownTimer && Math.abs(state.countdownDeadline - deadline) < 2000) return;
    stopCountdown();
    state.countdownDeadline = deadline;

    const tick = () => {
      const leftSec = Math.max(0, Math.floor((deadline - Date.now()) / 1000));
      const m = Math.floor(leftSec / 60);
      const s = leftSec % 60;
      timeEl.textContent = `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
      box.classList.toggle('is-warn', leftSec > 60 && leftSec <= 300);
      box.classList.toggle('is-urgent', leftSec <= 60);

      if (leftSec <= 0) {
        stopCountdown();
        if (state.order && state.order.status === 'pending') {
          updateOrderStatus({ status: 'expired' });
        }
      }
    };

    tick();
    state.countdownTimer = setInterval(tick, 1000);
  }

  // ---------------------------------------------------------------- som de alerta (Web Audio API)
  function unlockAudio() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!state.audioCtx) state.audioCtx = new AudioCtx();
    if (state.audioCtx.state === 'suspended') state.audioCtx.resume().catch(() => {});
    return state.audioCtx;
  }

  function playChime(type) {
    const ctx = unlockAudio();
    if (!ctx) return;
    const now = ctx.currentTime;
    // 'confirm' = 1 toque suave de teste | 'ready' = 3 notas claras chamando para jogar
    const notes =
      type === 'confirm'
        ? [{ f: 660, t: 0, d: 0.14 }]
        : [
            { f: 523.25, t: 0, d: 0.18 },
            { f: 659.25, t: 0.19, d: 0.18 },
            { f: 783.99, t: 0.38, d: 0.22 },
            { f: 1046.5, t: 0.62, d: 0.42 }
          ];

    notes.forEach((n) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(n.f, now + n.t);
      gain.gain.setValueAtTime(0.001, now + n.t);
      gain.gain.exponentialRampToValueAtTime(type === 'confirm' ? 0.14 : 0.28, now + n.t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + n.t + n.d);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + n.t);
      osc.stop(now + n.t + n.d + 0.03);
    });
  }

  function notifyTurnReady() {
    if (state.soundAlertEnabled) {
      playChime('ready');
      setTimeout(() => playChime('ready'), 1400);
    }
    toast('É a sua vez! O controle do console está liberado!', 'success');
    openModal('order-modal');

    // Pisca o título da aba caso o jogador esteja em outra aba
    const origTitle = 'playgta6 — Jogue GTA 6 direto no console';
    clearInterval(state.titleAlertTimer);
    let toggle = false;
    state.titleAlertTimer = setInterval(() => {
      if (!document.hidden) {
        document.title = origTitle;
        clearInterval(state.titleAlertTimer);
        return;
      }
      toggle = !toggle;
      document.title = toggle ? '🔔 SUA VEZ NO CONSOLE! — playgta6' : origTitle;
    }, 900);

    // Notificação nativa do navegador se o usuário permitiu
    if ('Notification' in window && Notification.permission === 'granted') {
      try {
        new Notification('playgta6 — É a sua vez!', {
          body: 'O console foi liberado. Volte para a aba para pegar seu PIN e jogar GTA VI.'
        });
      } catch {}
    }
  }

  function renderSoundPrompt(status) {
    const box = $('o-sound-prompt');
    if (status !== 'queued' || state.soundPromptDismissed) {
      box.classList.add('hidden');
      return;
    }
    box.classList.remove('hidden');
    if (state.soundAlertEnabled) {
      $('o-sound-prompt-text').textContent = 'Aviso sonoro ativado! Pode deixar esta aba aberta tranquilo — vamos tocar um alerta quando for a sua vez.';
      $('btn-sound-enable').textContent = '🔔 Testar som';
      $('btn-sound-dismiss').textContent = 'Desativar';
    } else {
      $('o-sound-prompt-text').replaceChildren(
        document.createTextNode('Quer receber um '),
        el('strong', '', 'aviso sonoro'),
        document.createTextNode(' assim que o console ficar livre para você?')
      );
      $('btn-sound-enable').textContent = '🔔 Sim, me avise com som';
      $('btn-sound-dismiss').textContent = 'Agora não';
    }
  }

  // ---------------------------------------------------------------- dados
  async function loadMe() {
    const { ok, data } = await api('/api/me');
    if (!ok) return;
    state.user = data.user;
    state.isAdmin = !!data.isAdmin;
    if (data.csrfToken) state.csrf = data.csrfToken;
    state.providers = data.providers || state.providers;
    state.demoMode = !!data.demoMode;
    renderAuth();
  }

  async function loadConfig() {
    const { ok, data } = await api(`/api/config?cid=${clientId}`);
    if (!ok) return;
    state.csrf = data.csrfToken;
    if (data.packages) {
      Object.keys(PKG).forEach((k) => {
        if (data.packages[k]) PKG[k].price = data.packages[k].priceBRL;
      });
    }
    if (typeof data.bumpPriceBRL === 'number') state.bumpPrice = data.bumpPriceBRL;
    if (typeof data.cryptoDiscountRate === 'number') state.cryptoRate = data.cryptoDiscountRate;
    if (typeof data.mpFeeRate === 'number') state.mpFeeRate = data.mpFeeRate;
    if (typeof data.npFeeRate === 'number') state.npFeeRate = data.npFeeRate;
    if (typeof data.usdtRateBRL === 'number') state.usdtRate = data.usdtRateBRL;
    if (data.contacts) {
      state.contacts = { ...state.contacts, ...data.contacts };
    }
    if (Array.isArray(data.cryptoOptions) && data.cryptoOptions.length > 0) {
      state.cryptoOptions = data.cryptoOptions;
      if (!state.cryptoOptions.some((c) => c.id === state.coin)) {
        state.coin = state.cryptoOptions[0].id;
      }
      renderCryptoCoins();
    }
    state.pub = data.ps5Public || null;
    renderStage();
    renderPlans();
    renderCheckout();
  }

  async function loadDiscordFeedbacks() {
    const sec = $('depoimentos');
    const track = $('discord-fb-track');
    if (!sec || !track) return;
    try {
      const { ok, data } = await api('/api/discord-feedbacks');
      if (!ok || !data || !Array.isArray(data.items) || data.items.length === 0) {
        sec.classList.add('hidden');
        return;
      }
      // Prova social com número real: quantas avaliações verificadas existem no Discord
      const trust = $('hero-trust-link');
      if (trust) {
        const n = data.items.length;
        trust.textContent = `★ ${n} ${n === 1 ? 'feedback real' : 'feedbacks reais'} no Discord`;
        trust.setAttribute('href', '#depoimentos');
      }
      const head = sec.querySelector('.sec-sub');
      if (head) head.textContent = `${data.items.length} feedbacks reais do nosso canal no Discord. Arraste para ver todos.`;
      data.items.forEach((item) => {
        const card = el('article', 'fb-card');
        const head = el('div', 'fb-head');
        const img = document.createElement('img');
        img.className = 'fb-avatar';
        img.alt = '';
        img.loading = 'lazy';
        img.referrerPolicy = 'no-referrer';
        img.src = item.avatarUrl || 'https://cdn.discordapp.com/embed/avatars/0.png';
        img.onerror = () => {
          img.onerror = null;
          img.src = 'https://cdn.discordapp.com/embed/avatars/0.png';
        };
        const meta = el('div', 'fb-meta');
        meta.append(el('strong', '', item.author || 'Jogador'), el('span', '', '✓ Feedback no Discord'));
        head.append(img, meta);

        const text = el('p', 'fb-text', item.content || '');
        card.append(head, text);
        if (item.timestamp) {
          const d = new Date(item.timestamp);
          if (!Number.isNaN(d.getTime())) {
            card.append(el('small', 'fb-date', d.toLocaleDateString('pt-BR')));
          }
        }
        track.append(card);
      });
      initFeedbackCarousel(track);
    } catch {
      sec.classList.add('hidden');
    }
  }

  // Anda um card por vez, sozinho a cada 5s; pausa com mouse, toque ou foco
  function initFeedbackCarousel(track) {
    const move = (dir) => {
      const step = track.firstElementChild.offsetWidth + parseFloat(getComputedStyle(track).columnGap);
      const max = track.scrollWidth - track.clientWidth;
      let left = track.scrollLeft + dir * step;
      if (dir > 0 && track.scrollLeft >= max - 4) left = 0;
      if (dir < 0 && track.scrollLeft <= 4) left = max;
      track.scrollTo({ left, behavior: 'smooth' });
    };
    let pausedUntil = 0;
    const pause = () => { pausedUntil = Date.now() + 10_000; };
    $('fb-prev').addEventListener('click', () => { pause(); move(-1); });
    $('fb-next').addEventListener('click', () => { pause(); move(1); });
    track.addEventListener('touchstart', pause, { passive: true });
    track.addEventListener('wheel', pause, { passive: true });
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    setInterval(() => {
      if (document.hidden || Date.now() < pausedUntil || track.matches(':hover, :focus')) return;
      move(1);
    }, 5000);
  }

  // ---------------------------------------------------------------- render
  function setAvatar(imgId, fallbackId, user) {
    const img = $(imgId);
    const fb = $(fallbackId);
    fb.textContent = (user.name || 'J').trim().charAt(0).toUpperCase();
    if (user.avatar) {
      img.src = user.avatar;
      img.classList.remove('hidden');
      fb.classList.add('hidden');
      img.onerror = () => {
        img.classList.add('hidden');
        fb.classList.remove('hidden');
      };
    } else {
      img.classList.add('hidden');
      fb.classList.remove('hidden');
    }
  }

  function renderAuth() {
    const u = state.user;
    const openLoginBtn = $('btn-open-login');
    if (openLoginBtn) openLoginBtn.classList.toggle('hidden', !!u);
    $('user-chip').classList.toggle('hidden', !u);
    const existingAdminLink = $('btn-admin-shortcut');
    if (u && state.isAdmin) {
      if (!existingAdminLink) {
        const a = el('a', 'btn-link', 'Admin');
        a.id = 'btn-admin-shortcut';
        a.href = '/admin';
        $('user-chip').insertBefore(a, $('btn-logout'));
      }
    } else if (existingAdminLink) {
      existingAdminLink.remove();
    }
    $('checkout-login').classList.toggle('hidden', !!u);
    $('checkout-user').classList.toggle('hidden', !u);
    if (!u) return;
    const providerLabel = u.provider === 'google' ? 'Google' : 'Discord';
    $('user-name').textContent = u.name;
    $('user-provider').textContent = providerLabel;
    $('checkout-user-name').textContent = u.name;
    $('checkout-user-provider').textContent = `Conectado via ${providerLabel}`;
    setAvatar('user-avatar-img', 'user-avatar-fallback', u);
    setAvatar('checkout-avatar-img', 'checkout-avatar-fallback', u);
  }

  function renderStage() {
    const pub = state.pub;
    if (!pub) return;

    const liveTitle = $('live-stream-title');
    if (liveTitle) liveTitle.textContent = pub.streamTitle || 'Sessão GTA VI';
    const iframe = $('ps5-live-iframe');
    if (iframe && pub.streamSourceUrl && iframe.getAttribute('src') !== pub.streamSourceUrl) {
      iframe.setAttribute('src', pub.streamSourceUrl);
    }
    const viewersEl = $('stat-viewers');
    if (viewersEl) viewersEl.textContent = pub.viewersCount || 1;

    const q = pub.queueSummary || { peopleAheadCount: 0, queueOnlyCount: 0, estimatedWaitMinutesForNewPlayer: 0, items: [] };
    const statPlayer = $('stat-player');
    const badge = $('queue-badge');
    const headline = $('queue-headline');
    const sub = $('queue-sub');
    const waitEl = $('queue-wait');
    const list = $('queue-list');
    const note = $('checkout-queue-note');

    if (pub.emergencyOffline) {
      if (statPlayer) statPlayer.textContent = 'Sistema desligado';
      if (badge) { badge.textContent = 'Fora do ar'; badge.className = 'pill pill-red'; }
      if (headline) headline.textContent = 'Sistema temporariamente desligado.';
      if (sub) sub.textContent = 'Novos acessos e pagamentos estão pausados no momento.';
      if (waitEl) waitEl.textContent = 'Pausado';
      if (note) note.textContent = 'Sistema temporariamente desligado.';
      if (list) list.classList.add('hidden');
      return;
    }

    if (pub.consoleStatus === 'maintenance') {
      if (statPlayer) statPlayer.textContent = 'Em manutenção';
      if (badge) { badge.textContent = 'Manutenção'; badge.className = 'pill pill-red'; }
      if (headline) headline.textContent = 'Console em manutenção rápida.';
      if (sub) sub.textContent = 'Você pode contratar agora e entrar na fila; o tempo só conta quando liberar.';
      if (waitEl) waitEl.textContent = 'Pausado';
      if (note) note.textContent = 'Console em manutenção. Seu pedido entra na fila.';
      if (list) list.classList.add('hidden');
      return;
    }

    if (!pub.activePlayer) {
      if (statPlayer) statPlayer.textContent = 'Console livre';
      if (badge) { badge.textContent = 'Fila zero'; badge.className = 'pill pill-green'; }
      if (headline) headline.textContent = 'Ninguém na frente. Pagou, jogou.';
      if (sub) sub.textContent = 'Seu tempo só começa a contar quando o controle for liberado para você.';
      if (waitEl) waitEl.textContent = 'Imediato';
      if (note) note.textContent = 'Escolha o tempo e chame no WhatsApp para liberar seu acesso.';
      if (list) list.classList.add('hidden');
      return;
    }

    const minsLeft = Math.max(1, Math.ceil(pub.activePlayer.remainingSeconds / 60));
    if (statPlayer) statPlayer.textContent = `Jogando: ${pub.activePlayer.name}`;
    if (badge) { badge.textContent = `${q.peopleAheadCount} na frente`; badge.className = 'pill pill-amber'; }
    if (headline) {
      headline.textContent =
        q.queueOnlyCount > 0
          ? `1 jogando e ${q.queueOnlyCount} na fila. Garanta o próximo lugar.`
          : `1 jogador em sessão, termina em ~${minsLeft} min.`;
    }
    if (sub) sub.textContent = 'Ordem de chegada. Seu tempo só começa quando chegar a sua vez.';
    if (waitEl) waitEl.textContent = `~${q.estimatedWaitMinutesForNewPlayer} min`;
    if (note) note.textContent = `Você entra na fila na posição #${q.peopleAheadCount}. Espera estimada: ~${q.estimatedWaitMinutesForNewPlayer} min.`;

    if (list) {
      list.replaceChildren();
      const playing = el('div', 'queue-item is-playing');
      playing.append(el('b', '', 'JOGANDO'), el('strong', '', pub.activePlayer.name), el('span', '', `libera em ~${minsLeft} min`));
      list.append(playing);
      (q.items || []).forEach((item) => {
        const chip = el('div', 'queue-item');
        chip.append(el('b', '', `#${item.position}`), el('strong', '', item.name), el('span', '', `${item.totalMinutes} min · entra em ~${item.estimatedWaitMinutes} min`));
        list.append(chip);
      });
      list.classList.remove('hidden');
    }
  }

  function isCrypto() {
    return state.method === 'crypto';
  }

  function grossUp(amount, feeRate) {
    return Math.round((amount / (1 - feeRate)) * 100) / 100;
  }

  function isCryptoAllowed() {
    return false;
  }

  function renderPlans() {
    $$('[data-price]').forEach((node) => {
      const id = node.dataset.price;
      const p = PKG[id].price;
      if (p === 0) {
        node.textContent = 'Grátis';
        return;
      }
      const useCrypto = isCrypto() && id !== 'trial_5m';
      const shown = useCrypto ? grossUp(p * (1 - state.cryptoRate), state.npFeeRate) : grossUp(p, state.mpFeeRate);
      node.textContent = money(shown);
    });
    $$('[data-total-hours]').forEach((node) => {
      node.textContent = money(PKG.pass_8h.price + (Number(node.dataset.totalHours) - 10) * EXTRA_HOUR);
    });
    const trialRate = document.querySelector('.plan[data-pkg="trial_5m"] .plan-rate');
    if (trialRate) {
      trialRate.textContent = PKG.trial_5m.price <= 1 ? '1 teste por pessoa' : `${money(grossUp(PKG.trial_5m.price, state.mpFeeRate) * 12)}/h`;
    }
    $('toggle-pix').classList.toggle('active', !isCrypto());
    $('toggle-crypto').classList.toggle('active', isCrypto());

    $$('.plan[data-pkg]').forEach((card) => {
      card.classList.toggle('is-selected', card.dataset.pkg === state.pkg);
    });
    const waNum = String(state.contacts.whatsappNumber || '555195605366').replace(/\D/g, '');
    $$('[data-select-pkg]').forEach((a) => {
      if (!a.hasAttribute('data-keep-label')) a.textContent = BUTTON_LABELS[a.dataset.selectPkg];
      a.href = waLink(waNum, contactMessage(a.dataset.selectPkg));
    });
  }

  // Mensagem pronta de cada plano. O texto é lido por whatsapp/internal/inbox/leads.go,
  // no remote-gta: mude os dois juntos.
  function contactMessage(id, bump) {
    if (id === 'over_10h') {
      return `Olá! Quero comprar mais de 10 horas de GTA VI direto no console (playgta6), com save próprio e hora extra por ${money(EXTRA_HOUR)}. Pode montar meu pacote?`;
    }
    if (id === 'recarga') {
      return `Olá! Já tenho o pacote de 10h e quero recarregar por ${money(EXTRA_HOUR)} a hora (playgta6, mínimo de 5h). Como faço para pagar?`;
    }
    const pkg = PKG[id];
    const price = money(grossUp(pkg.price, state.mpFeeRate));
    const bumpNote = bump
      ? ` + adicional de 30 min extras (total ${duration(pkg.minutes + pkg.bonus + 30)} por ${money(grossUp(pkg.price + state.bumpPrice, state.mpFeeRate))})`
      : '';
    if (id === 'trial_5m') {
      return `Olá! Quero jogar GTA 6 por ${price} (Teste de 5 minutos direto no console — playgta6)${bumpNote}. Como faço para pagar e começar?`;
    }
    const what = {
      hour_1h: 'a Sessão de 1 Hora (60 min)',
      combo_2h: 'o Combo 2h15 (2h + 15 min grátis)',
      pass_4h: 'o Passaporte 4h45 (4h + 45 min grátis)',
      pass_8h: 'a Maratona 10h — Edição VIP (8h + 2h grátis + Save Próprio incluso)'
    }[id];
    return `Olá! Quero comprar ${what} de GTA VI direto no console (playgta6) por ${price}${bumpNote}. Como faço para pagar e liberar o acesso?`;
  }

  function calc() {
    const pkg = PKG[state.pkg];
    const bumpBase = state.bump ? state.bumpPrice : 0;
    const baseSubtotal = Math.round((pkg.price + bumpBase) * 100) / 100;
    const pkgPix = grossUp(pkg.price, state.mpFeeRate);
    const bumpPix = grossUp(state.bumpPrice, state.mpFeeRate);
    const pixSubtotal = grossUp(baseSubtotal, state.mpFeeRate);

    let total;
    let discount;
    if (isCrypto()) {
      total = grossUp(baseSubtotal * (1 - state.cryptoRate), state.npFeeRate);
      discount = Math.round((pixSubtotal - total) * 100) / 100;
    } else {
      total = pixSubtotal;
      discount = 0;
    }

    return {
      pkg,
      pkgPix,
      bumpPix,
      discount,
      total,
      minutes: pkg.minutes + pkg.bonus + (state.bump ? 30 : 0)
    };
  }

  function renderCryptoCoins() {
    const quickWrap = $('coins-quick');
    const select = $('crypto-select');
    if (!quickWrap || !select) return;

    const quickIds = ['usdttrc20', 'usdtbsc', 'usdtmatic', 'btc'];
    quickWrap.replaceChildren();
    quickIds.forEach((id) => {
      const opt = state.cryptoOptions.find((c) => c.id === id);
      if (!opt) return;
      const btn = el('button', `coin ${opt.id === state.coin ? 'is-active' : ''}`);
      btn.type = 'button';
      btn.dataset.coin = opt.id;
      btn.append(document.createTextNode(opt.label + ' '), el('small', '', opt.network.split(' ')[0]));
      btn.addEventListener('click', () => {
        state.coin = opt.id;
        renderCheckout();
      });
      quickWrap.append(btn);
    });

    select.replaceChildren();
    const groups = {};
    state.cryptoOptions.forEach((opt) => {
      const g = opt.group || 'Moedas';
      if (!groups[g]) groups[g] = [];
      groups[g].push(opt);
    });
    Object.keys(groups).forEach((gName) => {
      const og = document.createElement('optgroup');
      og.label = gName;
      groups[gName].forEach((opt) => {
        const o = document.createElement('option');
        o.value = opt.id;
        o.textContent = `${opt.label} — Rede ${opt.network}`;
        og.append(o);
      });
      select.append(og);
    });
    select.value = state.coin;
  }

  function renderCheckout() {
    const cryptoAllowed = isCryptoAllowed();
    if (!cryptoAllowed && state.method === 'crypto') {
      state.method = 'pix';
    }
    const c = calc();

    $$('[data-pick]').forEach((b) => {
      b.classList.toggle('is-active', b.dataset.pick === state.pkg);
      b.setAttribute('aria-pressed', String(b.dataset.pick === state.pkg));
    });
    $$('[data-rate]').forEach((node) => {
      const p = PKG[node.dataset.rate];
      node.textContent = `${money((p.price * 60) / (p.minutes + p.bonus))}/hora`;
    });
    $$('[data-method-choice]').forEach((l) => {
      const isCryChoice = l.dataset.methodChoice === 'crypto';
      l.classList.toggle('is-active', l.dataset.methodChoice === state.method);
      l.classList.toggle('is-disabled', isCryChoice && !cryptoAllowed);
      const input = l.querySelector('input');
      if (input) input.disabled = isCryChoice && !cryptoAllowed;
      if (isCryChoice) {
        const sm = l.querySelector('small');
        if (sm) sm.textContent = cryptoAllowed ? 'USDT, USDC, BTC, ETH, LTC, TRX, BNB, TON' : 'Em breve';
      }
    });
    $$('input[name="pay"]').forEach((r) => (r.checked = r.value === state.method));
    $('coins').classList.toggle('hidden', !isCrypto());
    $$('[data-coin]').forEach((b) => b.classList.toggle('is-active', b.dataset.coin === state.coin));
    const selEl = $('crypto-select');
    if (selEl && selEl.value !== state.coin) selEl.value = state.coin;

    const selCoin = state.cryptoOptions.find((x) => x.id === state.coin) || { label: state.coin.toUpperCase(), network: '' };
    const warnEl = $('crypto-network-warn');
    if (warnEl) {
      warnEl.textContent = `⚠️ Envie ${selCoin.label} apenas na rede ${selCoin.network} para evitar perda de fundos.`;
    }

    $('bump-price').textContent = '+ ' + money(c.bumpPix);
    $('r-name').textContent = c.pkg.name;
    $('r-price').textContent = c.pkgPix === 0 ? 'Grátis' : money(c.pkgPix);
    $('r-bonus-row').classList.toggle('hidden', !c.pkg.bonus);
    $('r-bonus').textContent = c.pkg.bonus >= 60 ? `Bônus +${duration(c.pkg.bonus)}` : `Bônus +${c.pkg.bonus} min`;
    $('r-bump-row').classList.toggle('hidden', !state.bump);
    $('r-bump').textContent = '+ ' + money(c.bumpPix);
    $('r-crypto-row').classList.toggle('hidden', !isCrypto());
    $('r-crypto').textContent = '- ' + money(c.discount);
    $('r-time').textContent = duration(c.minutes);
    $('checkout-flex').classList.toggle('hidden', state.pkg === 'trial_5m');
    $('checkout-trial-note').classList.toggle('hidden', state.pkg !== 'trial_5m');
    $('checkout-flex-time').textContent = duration(c.minutes);
    $('r-total').textContent = c.total === 0 ? 'Grátis' : money(c.total);
    const selCoin2 = state.cryptoOptions.find((x) => x.id === state.coin) || { label: state.coin.toUpperCase(), network: '' };
    $('r-usdt').classList.toggle('hidden', !isCrypto() || c.total === 0);
    $('r-usdt').textContent = `≈ ${(c.total / state.usdtRate).toFixed(2)} USDT (${selCoin2.label} · ${selCoin2.network})`;

    const offline = !!(state.pub && state.pub.emergencyOffline);
    const queued = state.pub && (state.pub.activePlayer || state.pub.consoleStatus === 'maintenance');
    const submitBtn = $('btn-submit-order');
    submitBtn.disabled = offline;
    submitBtn.textContent = offline
      ? 'Sistema desligado (emergência)'
      : state.user
      ? c.total === 0
        ? queued
          ? 'Entrar na fila grátis'
          : 'Jogar 5 min grátis'
        : `${queued ? 'Garantir vaga na fila' : 'Gerar pagamento'} · ${money(c.total)}`
      : 'Entrar para continuar';

    // O banner final vende horas: ignora o teste e mantém o último pacote mostrado
    if (state.pkg !== 'trial_5m') $('cta-title').textContent = `${c.pkg.name} por ${money(c.total)}`;

    const waBtn = $('btn-contact-whatsapp');
    if (waBtn) {
      const waNum = String(state.contacts.whatsappNumber || '555195605366').replace(/\D/g, '');
      waBtn.href = waLink(waNum, contactMessage(state.pkg, state.bump));
    }

    // Discord: só comunidade e feedbacks, nunca compra
    const rawDc = String(state.contacts.discordUrl || '').trim();
    if (/^https:\/\/(?:discord\.gg|discord\.com\/invite)\/[a-zA-Z0-9_-]{2,64}$/.test(rawDc)) {
      $$('[data-community]').forEach((a) => (a.href = rawDc));
    }
  }

  function renderAll() {
    renderPlans();
    renderCheckout();
  }

  // ---------------------------------------------------------------- login
  function startLogin(provider) {
    if (!state.providers[provider]) {
      toast(AUTH_ERRORS[`${provider}_not_configured`], 'error');
      return;
    }
    const resumeCheckout = !$('checkout-modal').classList.contains('hidden') || !$('login-modal').classList.contains('hidden');
    sessionStorage.setItem(
      STORAGE_PENDING,
      JSON.stringify({ pkg: state.pkg, bump: state.bump, method: state.method, coin: state.coin, resume: resumeCheckout })
    );
    window.location.href = `/auth/${provider}`;
  }

  async function logout() {
    await api('/auth/logout', { method: 'POST' });
    state.user = null;
    state.isAdmin = false;
    renderAuth();
    renderCheckout();
    toast('Você saiu da conta.');
  }

  function handleReturnFromLogin() {
    const params = new URLSearchParams(window.location.search);
    const err = params.get('auth_error');
    const loginOk = params.get('login') === 'ok';
    if (err || loginOk) history.replaceState(null, '', window.location.pathname + window.location.hash);
    if (err) {
      toast(AUTH_ERRORS[err] || 'Falha no login.', 'error');
      sessionStorage.removeItem(STORAGE_PENDING);
      return;
    }
    if (!loginOk || !state.user) return;

    toast(`Conectado como ${state.user.name}.`, 'success');
    let pending = null;
    try {
      pending = JSON.parse(sessionStorage.getItem(STORAGE_PENDING) || 'null');
    } catch {}
    sessionStorage.removeItem(STORAGE_PENDING);
    if (pending) {
      if (PKG[pending.pkg]) state.pkg = pending.pkg;
      state.bump = !!pending.bump;
      state.method = pending.method === 'crypto' && isCryptoAllowed() ? 'crypto' : 'pix';
      if (state.cryptoOptions.some((c) => c.id === pending.coin)) state.coin = pending.coin;
      $('chk-bump').checked = state.bump;
      renderAll();
      if (pending.resume) openModal('checkout-modal');
    }
  }

  // ---------------------------------------------------------------- checkout
  function openCheckout(pkg) {
    if (pkg && PKG[pkg]) state.pkg = pkg;
    renderAll();
    openModal('checkout-modal');
  }

  async function submitOrder(retried) {
    if (!state.user) {
      openModal('login-modal');
      return;
    }
    const btn = $('btn-submit-order');
    btn.disabled = true;
    btn.textContent = 'Gerando pagamento...';

    const { ok, status, data } = await api('/api/checkout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': state.csrf || '' },
      body: JSON.stringify({
        packageId: state.pkg,
        includeBump: state.bump,
        paymentMethod: isCrypto() ? state.coin : 'pix'
      })
    }).catch(() => ({ ok: false, status: 0, data: {} }));

    btn.disabled = false;
    renderCheckout();

    if (ok && data.order) {
      closeModal('checkout-modal');
      showOrder(data.order);
      return;
    }
    if (status === 403 && data.error === 'csrf' && !retried) {
      await loadConfig();
      return submitOrder(true);
    }
    if (status === 401) {
      state.user = null;
      renderAuth();
      openModal('login-modal');
      return;
    }
    toast(data.message || data.error || 'Não foi possível gerar o pedido.', 'error');
  }

  function showOrder(order) {
    state.order = order;
    state.soundPromptDismissed = false;
    $('order-title').textContent = `Pedido #${order.orderId}`;
    $('o-plan').textContent = order.packageName;
    $('o-time').textContent = duration(order.totalMinutes);
    $('o-total').textContent =
      order.finalPriceBRL === 0
        ? 'Grátis'
        : order.isCrypto
        ? order.cryptoPayAmount
          ? `${order.cryptoPayAmount} ${order.cryptoPayCurrency}`
          : `${money(order.finalPriceBRL)} · ${order.finalUSDT} USDT`
        : money(order.finalPriceBRL);
    const netSuffix = order.cryptoNetwork ? ` (Rede ${order.cryptoNetwork})` : '';
    $('order-method-label').textContent =
      order.finalPriceBRL === 0
        ? 'Teste grátis · Liberação automática'
        : order.isCrypto
        ? order.cryptoPayAmount
          ? `Envie exatamente ${order.cryptoPayAmount} ${order.cryptoPayCurrency}${netSuffix}`
          : `Envie ${order.finalUSDT} USDT equivalentes em ${order.paymentMethod.toUpperCase()}${netSuffix}`
        : order.mpMode === 'sandbox'
        ? 'PIX Mercado Pago (MODO TESTE — use Access Token APP_USR- para banco real)'
        : 'PIX Mercado Pago · Escaneie o QR Code ou use Copia e Cola';
    $('o-code-label').textContent = order.isCrypto
      ? `Endereço ${order.cryptoPayCurrency || order.paymentMethod.toUpperCase()}${netSuffix}`
      : 'PIX copia e cola';
    $('o-code').value = order.paymentCode || '';
    const amountBox = $('o-amount-box');
    const amountInput = $('o-crypto-amount');
    if (order.isCrypto) {
      const exactVal = order.cryptoPayAmount || order.finalUSDT;
      const exactCur = order.cryptoPayCurrency || order.paymentMethod.toUpperCase();
      $('o-amount-label').textContent = `Valor exato a enviar (${exactCur})`;
      amountInput.value = exactVal;
      $('o-exact-warn').textContent = `⚠️ Envie exatamente ${exactVal} ${exactCur}${netSuffix} (sem descontar a taxa da corretora). Valores menores não confirmam automaticamente.`;
      amountBox.classList.remove('hidden');
    } else {
      amountBox.classList.add('hidden');
      amountInput.value = '';
    }
    const extraBox = $('o-extra-box');
    const extraInput = $('o-extra-id');
    if (order.isCrypto && order.cryptoExtraId) {
      extraInput.value = order.cryptoExtraId;
      extraBox.classList.remove('hidden');
    } else {
      extraBox.classList.add('hidden');
      extraInput.value = '';
    }
    const qrBox = $('o-qr-box');
    const qrImg = $('o-qr-img');
    if (order.pixQrBase64) {
      qrImg.src = `data:image/png;base64,${order.pixQrBase64}`;
      qrBox.classList.remove('hidden');
    } else {
      qrBox.classList.add('hidden');
      qrImg.removeAttribute('src');
    }
    $('btn-demo-pay').classList.toggle('hidden', !state.demoMode);
    updateOrderStatus(order);
    if (order.status === 'active' || order.status === 'queued') loadConfig();
    openModal('order-modal');
    startPolling();
  }

  function updateOrderStatus(o) {
    state.order = { ...state.order, ...o };
    const pill = $('o-status-pill');
    const spinner = $('o-spinner');
    const title = $('o-status-title');
    const text = $('o-status-text');
    const pin = $('o-pin');
    const parsec = $('o-parsec');
    const payBlock = $('o-pay-block');
    const demo = $('btn-demo-pay');

    pin.classList.add('hidden');
    parsec.classList.add('hidden');
    spinner.classList.add('hidden');
    payBlock.classList.toggle('hidden', o.status !== 'pending');
    demo.classList.toggle('hidden', !(state.demoMode && o.status === 'pending'));
    renderSoundPrompt(o.status);

    switch (o.status) {
      case 'pending':
        pill.className = 'pill pill-amber';
        pill.textContent = 'Aguardando pagamento';
        spinner.classList.remove('hidden');
        title.textContent = 'Aguardando confirmação';
        text.textContent = 'Assim que o pagamento for confirmado, seu acesso aparece aqui automaticamente.';
        startCountdown(state.order.expiresAt);
        break;
      case 'queued':
        stopCountdown();
        pill.className = 'pill pill-cyan';
        pill.textContent = `Na fila · #${o.queuePosition}`;
        spinner.classList.remove('hidden');
        title.textContent = 'Pagamento confirmado';
        text.textContent = `Você é o #${o.queuePosition} da fila. Previsão: ~${o.estimatedWaitMinutes} min. Seu tempo só começa quando o controle for liberado.`;
        break;
      case 'active':
        stopCountdown();
        pill.className = 'pill pill-green';
        pill.textContent = 'Controle liberado';
        title.textContent = 'É a sua vez!';
        text.textContent = `Tempo restante: ${duration(Math.ceil((o.remainingSeconds || 0) / 60))}. Use o PIN abaixo no PS Remote Play.`;
        if (o.accessPin) {
          pin.textContent = o.accessPin;
          pin.classList.remove('hidden');
        }
        if (o.parsecInviteUrl) {
          parsec.href = o.parsecInviteUrl;
          parsec.classList.remove('hidden');
        }
        break;
      case 'completed':
        stopCountdown();
        pill.className = 'pill';
        pill.textContent = 'Sessão encerrada';
        title.textContent = 'Obrigado por jogar!';
        text.textContent = 'Seu tempo terminou. Quer continuar? Escolha um novo plano.';
        stopPolling();
        break;
      case 'expired':
      case 'cancelled':
        stopCountdown();
        pill.className = 'pill pill-red';
        pill.textContent = o.status === 'expired' ? 'Expirado' : 'Cancelado';
        title.textContent = o.status === 'expired' ? 'Pagamento não identificado' : 'Pedido cancelado';
        text.textContent = 'Gere um novo pedido para jogar.';
        stopPolling();
        break;
      default:
        break;
    }
  }

  async function pollOrder() {
    if (!state.order) return;
    const qs = new URLSearchParams({ id: state.order.orderId });
    if (state.order.orderToken) qs.set('ot', state.order.orderToken);
    const { ok, data } = await api(`/api/order?${qs.toString()}`).catch(() => ({ ok: false }));
    if (ok && data.order) {
      const prevStatus = state.order.status;
      updateOrderStatus(data.order);
      if (prevStatus !== 'active' && data.order.status === 'active') {
        loadConfig();
        if (prevStatus === 'queued' || state.soundAlertEnabled) notifyTurnReady();
      }
    }
  }

  function startPolling() {
    stopPolling();
    state.pollTimer = setInterval(pollOrder, 4000);
  }

  function stopPolling() {
    clearInterval(state.pollTimer);
    state.pollTimer = null;
  }

  async function demoPay() {
    if (!state.order) return;
    const btn = $('btn-demo-pay');
    btn.disabled = true;
    const { ok, data } = await api('/api/demo/confirm', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': state.csrf || '' },
      body: JSON.stringify({ orderId: state.order.orderId })
    });
    btn.disabled = false;
    if (ok && data.order) {
      updateOrderStatus(data.order);
      loadConfig();
    } else {
      toast(data.error || 'Falha ao simular pagamento.', 'error');
    }
  }

  async function copyCode() {
    const input = $('o-code');
    try {
      await navigator.clipboard.writeText(input.value);
    } catch {
      input.select();
      document.execCommand('copy');
    }
    const btn = $('btn-copy');
    btn.textContent = 'Copiado';
    setTimeout(() => (btn.textContent = 'Copiar'), 1800);
  }

  // ---------------------------------------------------------------- eventos
  // ---------------------------------------------------------------- analytics
  // Umami servido pelo próprio site (/stats); silencioso se o script não carregou.
  function track(name, data) {
    try {
      if (window.umami && typeof window.umami.track === 'function') window.umami.track(name, data);
    } catch {}
  }

  // Código curto desta visita. Vai no fim da mensagem do WhatsApp e no evento do
  // clique: é ele que liga a conversa (e a venda) ao anúncio de onde veio.
  // O formato é lido por whatsapp/internal/inbox/leads.go, no remote-gta.
  const REF = (() => {
    const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // sem I, O, 0 e 1
    try {
      return Array.from(crypto.getRandomValues(new Uint32Array(5)), (n) => abc[n % abc.length]).join('');
    } catch {
      return '';
    }
  })();

  // Quem indicou a pessoa: o parceiro do link curto que ela abriu (server.js).
  // Vai escrito na mensagem, à vista dela, e também é lido por leads.go.
  let partner = (document.cookie.match(/(?:^|; )pg6_ref=([a-z0-9][a-z0-9-]{1,18}[a-z0-9])(?:;|$)/) || [])[1] || '';
  const partnerMark = () => (partner ? ` (indicação: ${partner})` : '');

  function waLink(number, text) {
    return `https://wa.me/${number}?text=${encodeURIComponent((REF ? `${text} (cód. ${REF})` : text) + partnerMark())}`;
  }

  function dropPartner() {
    const mark = encodeURIComponent(partnerMark());
    partner = '';
    document.cookie = 'pg6_ref=; Path=/; Max-Age=0; SameSite=Lax';
    $$('a[href^="https://wa.me/"]').forEach((a) => { a.href = a.href.replace(mark, ''); });
    $$('.partner-note').forEach((n) => n.remove());
  }

  // Aviso de indicação: um no alto, que a pessoa fecha, e outro que fica junto dos planos.
  async function showPartner() {
    if (!partner) return;
    let name = '';
    try {
      const ref = await (await fetch('/api/ref')).json();
      if (!ref.slug) return dropPartner(); // o link foi desligado
      name = ref.name;
    } catch {}
    if (!partner) return;
    const note = (cls, close) => {
      const box = el('div', `partner-note ${cls}`);
      box.setAttribute('role', 'region');
      box.setAttribute('aria-label', 'Indicação de parceiro');
      const txt = el('p');
      txt.append('Você chegou por indicação de ', el('strong', '', name || partner), '. Essa pessoa ganha uma recompensa se você comprar. O preço para você é o mesmo.');
      const remove = el('button', 'partner-note-link', 'Remover indicação');
      remove.type = 'button';
      remove.addEventListener('click', dropPartner);
      box.append(txt, remove);
      if (close) {
        const ok = el('button', 'btn btn-outline btn-sm', 'Entendi');
        ok.type = 'button';
        ok.addEventListener('click', () => {
          try { sessionStorage.setItem('pg6_ref_seen', partner); } catch {}
          box.remove();
        });
        box.append(ok);
      }
      return box;
    };
    const head = document.querySelector('#planos .sec-head');
    if (head) head.after(note('partner-note-plans', false));
    let seen = '';
    try { seen = sessionStorage.getItem('pg6_ref_seen') || ''; } catch {}
    if (seen !== partner) document.body.append(note('partner-note-top', true));
  }

  // Botões de WhatsApp sem pacote escolhido (flutuante, rodapé, CTA).
  function tagWhatsAppLinks() {
    $$('a[href^="https://wa.me/"]').forEach((a) => {
      if (a.id === 'btn-contact-whatsapp' || a.dataset.selectPkg || a.href.includes('?')) return;
      a.href = waLink(a.pathname.replace(/\D/g, ''), 'Olá! Vim pelo site e quero jogar GTA 6.');
    });
  }

  // Quais seções a pessoa chegou a ver, uma vez cada.
  function bindSectionViews() {
    if (!('IntersectionObserver' in window)) return;
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          if (!e.isIntersecting) return;
          io.unobserve(e.target);
          track('section_view', { section: e.target.id });
        });
      },
      { rootMargin: '-35% 0px -35% 0px' }
    );
    $$('section[id]').forEach((s) => io.observe(s));
  }

  function placeOf(el) {
    const box = el.closest('.float-btn, .modal[id], section, header, footer');
    if (!box) return 'other';
    if (box.classList.contains('float-btn')) return 'float';
    if (box.classList.contains('modal')) return box.id.replace(/-modal$/, '');
    if (box.id) return box.id;
    if (box.classList.contains('hero')) return 'hero';
    return box.tagName === 'SECTION' ? 'cta' : box.tagName.toLowerCase();
  }

  // Um só listener (fase de captura) para todos os CTAs, sem mexer nos handlers existentes.
  function bindAnalytics() {
    document.addEventListener(
      'click',
      (e) => {
        const el = e.target instanceof Element ? e.target.closest('a, button') : null;
        if (!el) return;
        const where = placeOf(el);
        // O botão do plano já é o link do WhatsApp: conta a escolha e, abaixo, o contato.
        if (el.dataset.selectPkg) track('select_package', { package: el.dataset.selectPkg, where });
        if (el.hasAttribute('data-open-checkout')) return track('open_checkout', { where });
        if (el.dataset.pick) return track('pick_package', { package: el.dataset.pick });
        if (el.dataset.login) return track('login_click', { provider: el.dataset.login });
        const href = el.getAttribute('href') || '';
        const channel = /^https:\/\/wa\.me\//.test(href)
          ? 'whatsapp'
          : /^https:\/\/discord\.(?:gg|com)\//.test(href)
          ? 'discord'
          : '';
        if (!channel) return;
        const data = { channel, where };
        if (channel === 'whatsapp' && REF) data.ref = REF;
        if (el.dataset.selectPkg) {
          data.package = el.dataset.selectPkg;
        } else if (where === 'checkout') {
          data.package = state.pkg;
          data.bump = state.bump ? 'sim' : 'nao';
        } else if (el.closest('.trial-upsell')) {
          data.where = 'upsell';
          data.package = 'combo_2h';
        }
        track('contact', data);
      },
      true
    );
  }

  function contacted(pkg) {
    if (pkg === 'trial_5m') {
      try { localStorage.setItem('pg6_trial_contact', String(Date.now())); } catch {}
    }
    toast('Abrindo o WhatsApp… sua mensagem já está pronta, é só apertar enviar ✓', 'success');
  }

  function bindEvents() {
    const openLoginBtn = $('btn-open-login');
    if (openLoginBtn) openLoginBtn.addEventListener('click', () => openModal('login-modal'));
    $('btn-logout').addEventListener('click', logout);

    $$('[data-login]').forEach((b) => b.addEventListener('click', () => startLogin(b.dataset.login)));
    $$('[data-open-checkout]').forEach((b) => b.addEventListener('click', () => openCheckout(state.pkg === 'trial_5m' ? 'combo_2h' : state.pkg)));
    $$('[data-select-pkg]').forEach((a) => a.addEventListener('click', () => contacted(a.dataset.selectPkg)));
    $$('[data-pick]').forEach((b) =>
      b.addEventListener('click', () => {
        state.pkg = b.dataset.pick;
        renderAll();
      })
    );

    $('toggle-pix').addEventListener('click', () => {
      state.method = 'pix';
      renderAll();
    });
    $('toggle-crypto').addEventListener('click', () => {
      if (!isCryptoAllowed()) return;
      state.method = 'crypto';
      renderAll();
    });

    $$('input[name="pay"]').forEach((r) =>
      r.addEventListener('change', () => {
        state.method = r.value === 'crypto' && isCryptoAllowed() ? 'crypto' : 'pix';
        renderAll();
      })
    );
    $$('[data-coin]').forEach((b) =>
      b.addEventListener('click', () => {
        state.coin = b.dataset.coin;
        renderCheckout();
      })
    );
    $('chk-bump').addEventListener('change', (e) => {
      state.bump = e.target.checked;
      track('bump_toggle', { on: state.bump ? 'sim' : 'nao', package: state.pkg });
      renderCheckout();
    });

    $('crypto-select').addEventListener('change', (e) => {
      state.coin = e.target.value;
      renderCheckout();
    });

    $('btn-copy-amount').addEventListener('click', async () => {
      const input = $('o-crypto-amount');
      try {
        await navigator.clipboard.writeText(input.value);
      } catch {
        input.select();
        document.execCommand('copy');
      }
      const btn = $('btn-copy-amount');
      btn.textContent = 'Copiado';
      setTimeout(() => (btn.textContent = 'Copiar'), 1800);
    });

    $('btn-copy-extra').addEventListener('click', async () => {
      const input = $('o-extra-id');
      try {
        await navigator.clipboard.writeText(input.value);
      } catch {
        input.select();
        document.execCommand('copy');
      }
      const btn = $('btn-copy-extra');
      btn.textContent = 'Copiado';
      setTimeout(() => (btn.textContent = 'Copiar'), 1800);
    });

    $('btn-submit-order').addEventListener('click', () => submitOrder(false));
    const waContactBtn = $('btn-contact-whatsapp');
    if (waContactBtn) {
      waContactBtn.addEventListener('click', () => contacted(state.pkg));
    }
    $('btn-copy').addEventListener('click', copyCode);
    $('btn-demo-pay').addEventListener('click', demoPay);

    $('btn-sound-enable').addEventListener('click', () => {
      state.soundAlertEnabled = true;
      playChime('confirm');
      if ('Notification' in window && Notification.permission === 'default') {
        Notification.requestPermission().catch(() => {});
      }
      renderSoundPrompt(state.order?.status);
      toast('Aviso sonoro ativado! Vamos tocar um alerta quando for sua vez.', 'success');
    });

    $('btn-sound-dismiss').addEventListener('click', () => {
      if (state.soundAlertEnabled) {
        state.soundAlertEnabled = false;
        renderSoundPrompt(state.order?.status);
        toast('Aviso sonoro desativado.');
      } else {
        state.soundPromptDismissed = true;
        renderSoundPrompt(state.order?.status);
      }
    });

    // Fechar modais: botão, clique fora e tecla Esc
    $$('[data-close-modal]').forEach((b) => b.addEventListener('click', () => closeModal(b.closest('.modal').id)));
    $$('.modal').forEach((m) =>
      m.addEventListener('mousedown', (e) => {
        if (e.target === m) closeModal(m.id);
      })
    );
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      const open = [...$$('.modal:not(.hidden)')].pop();
      if (open) closeModal(open.id);
    });
  }

  // Números de uso acima dos planos; sem resposta, ficam os do HTML.
  async function loadPlayStats() {
    const { ok, data } = await api('/api/public-stats');
    if (!ok || !data.stats) return;
    $$('[data-play-stat]').forEach((node) => {
      const n = data.stats[node.dataset.playStat];
      if (Number.isSafeInteger(n)) node.textContent = `+${n.toLocaleString('pt-BR')}`;
    });
  }

  function setupReveal() {
    const items = $$('.reveal');
    if (!('IntersectionObserver' in window)) {
      items.forEach((i) => i.classList.add('in'));
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('in');
            io.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12 }
    );
    items.forEach((i, idx) => {
      i.style.transitionDelay = `${Math.min(idx % 4, 3) * 70}ms`;
      io.observe(i);
    });
  }

  // Oferta para quem já pediu o teste de R$ 1 e voltou ao site:
  // o R$ 1 do teste vira desconto no Combo 2h15 (a equipe aplica pelo WhatsApp).
  function showTrialUpsell() {
    let since = 0;
    try {
      if (localStorage.getItem('pg6_trial_offer_off')) return;
      since = Number(localStorage.getItem('pg6_trial_contact') || 0);
    } catch {
      return;
    }
    const age = Date.now() - since;
    if (!since || age < 10 * 60_000 || age > 7 * 24 * 60 * 60_000) return;

    const combo = PKG.combo_2h;
    const price = money(Math.max(0, (combo.price || 32.85) - 1));
    const waNum = String(state.contacts.whatsappNumber || '555195605366').replace(/\D/g, '');
    const msg = `Olá! Já fiz o teste de 5 minutos e curti. Quero o Combo 2h15 com o desconto do teste (R$ 1 abatido) por ${price}. Como faço para pagar?`;

    if (document.querySelector('.partner-note-top')) return; // mesmo lugar da tela: fica para a próxima visita
    const bar = el('div', 'trial-upsell');
    bar.setAttribute('role', 'region');
    bar.setAttribute('aria-label', 'Oferta para quem já testou');
    const txt = el('div', 'trial-upsell-text');
    txt.append(el('strong', '', 'Curtiu o teste? Seu R$ 1 vira desconto 🎮'), el('small', '', `Combo 2h15 por ${price} — é só chamar.`));
    const cta = el('a', 'btn btn-whatsapp btn-sm', 'Quero o Combo');
    cta.href = waLink(waNum, msg);
    cta.target = '_blank';
    cta.rel = 'noopener noreferrer';
    cta.addEventListener('click', () => track('trial_upsell_click', {}));
    const close = el('button', 'trial-upsell-close', '✕');
    close.type = 'button';
    close.setAttribute('aria-label', 'Fechar oferta');
    close.addEventListener('click', () => {
      try { localStorage.setItem('pg6_trial_offer_off', '1'); } catch {}
      bar.remove();
    });
    bar.append(txt, cta, close);
    document.body.append(bar);
    track('trial_upsell_view', {});
  }

  document.addEventListener('DOMContentLoaded', async () => {
    bindEvents();
    bindAnalytics();
    tagWhatsAppLinks();
    bindSectionViews();
    renderCryptoCoins();
    setupReveal();
    renderAll();
    await Promise.all([loadMe(), loadConfig(), loadDiscordFeedbacks(), loadPlayStats(), showPartner()]);
    handleReturnFromLogin();
    showTrialUpsell();

    setInterval(() => {
      if (!document.hidden) loadConfig();
    }, 8000);

    const stickyBar = $('mobile-sticky-cta');
    if (stickyBar) {
      const updateSticky = () => {
        const show = window.scrollY > 420;
        stickyBar.classList.toggle('is-visible', show);
        document.body.classList.toggle('has-sticky-cta', show);
      };
      window.addEventListener('scroll', updateSticky, { passive: true });
      updateSticky();
    }
  });
})();
