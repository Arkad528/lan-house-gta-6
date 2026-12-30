'use strict';
/**
 * playgta6 — Lan House Digital PS5 (GTA VI)
 * - Login real via OAuth2 (Discord e Google), sessão em cookie HttpOnly assinado (HMAC-SHA256)
 * - Fila FIFO em tempo real, preços validados 100% no servidor
 * - PIX (Mercado Pago + BR Code) e Crypto (NOWPayments)
 * - Painel /admin com proteção contra força bruta e desligamento de emergência
 * Sem dependências externas (Node 18+).
 */

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
let QRCode = null;
try {
  QRCode = require('qrcode');
} catch {}

async function generateQrBase64(text) {
  if (!QRCode || !text) return null;
  try {
    const dataUrl = await QRCode.toDataURL(String(text), { width: 256, margin: 2, errorCorrectionLevel: 'M' });
    return dataUrl.replace(/^data:image\/png;base64,/, '');
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// .env (carregador simples, sem dependência)
// ---------------------------------------------------------------------------
(function loadEnv() {
  const envPath = path.join(__dirname, '.env');
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (!m || process.env[m[1]] !== undefined) continue;
    let v = m[2];
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    process.env[m[1]] = v;
  }
})();

const DEFAULT_ADMIN_HASHES = new Set([
  'cce496487612c8b23f719bdbe8c5b1169c390dd9490b0b638e88199c8f96655d',
  'eb88313feda4f7618e42265f6b0b2ecd7a7800e0d5a43c2089f727885a6e3b89'
]);

const ENV = {
  PORT: Number(process.env.PORT) || 3000,
  BASE_URL: (process.env.BASE_URL || '').replace(/\/+$/, ''),
  ADMIN_DISCORD_IDS: new Set(
    (process.env.ADMIN_DISCORD_IDS || '')
      .split(',')
      .map((s) => s.trim())
      .filter((s) => /^\d{15,25}$/.test(s))
  ),
  DISCORD_CLIENT_ID: process.env.DISCORD_CLIENT_ID || '',
  DISCORD_CLIENT_SECRET: process.env.DISCORD_CLIENT_SECRET || '',
  DISCORD_BOT_TOKEN: (process.env.DISCORD_BOT_TOKEN || '').trim(),
  DISCORD_CHANNEL_ID: /^\d{15,25}$/.test(String(process.env.DISCORD_CHANNEL_ID || '').trim())
    ? String(process.env.DISCORD_CHANNEL_ID).trim()
    : '',
  GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID || '',
  GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET || '',
  MP_ACCESS_TOKEN: process.env.MP_ACCESS_TOKEN || '',
  MP_PUBLIC_KEY: process.env.MP_PUBLIC_KEY || '',
  MP_WEBHOOK_SECRET: process.env.MP_WEBHOOK_SECRET || '',
  NOWPAYMENTS_API_KEY: process.env.NOWPAYMENTS_API_KEY || '',
  NOWPAYMENTS_IPN_SECRET: process.env.NOWPAYMENTS_IPN_SECRET || '',
  KV_REST_API_URL: (process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '').replace(/\/+$/, ''),
  KV_REST_API_TOKEN: process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '',
  UMAMI_URL: /^https?:\/\/[a-zA-Z0-9.-]+(:\d+)?$/.test(String(process.env.UMAMI_URL || '').replace(/\/+$/, ''))
    ? String(process.env.UMAMI_URL).replace(/\/+$/, '')
    : '',
  // Consulta de links de parceiros (infra/partners do remote-gta), só na rede interna.
  PARTNER_LINKS_URL: /^http:\/\/[a-zA-Z0-9.-]+(:\d+)?$/.test(String(process.env.PARTNER_LINKS_URL || '').replace(/\/+$/, ''))
    ? String(process.env.PARTNER_LINKS_URL).replace(/\/+$/, '')
    : '',
  // Quem pode mostrar o site embutido: o mapa de calor do Umami (infra/umami).
  METRICS_ORIGIN: /^https?:\/\/[a-zA-Z0-9.-]+(:\d+)?$/.test(String(process.env.METRICS_ORIGIN || '').trim())
    ? String(process.env.METRICS_ORIGIN).trim().toLowerCase()
    : '',
  UMAMI_WEBSITE_ID: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(process.env.UMAMI_WEBSITE_ID || '').trim())
    ? String(process.env.UMAMI_WEBSITE_ID).trim().toLowerCase()
    : '',
  PUBLIC_STATS_FILE: (process.env.PUBLIC_STATS_FILE || '').trim(),
  CONTACT_DISCORD_URL: /^https:\/\/(?:discord\.gg|discord\.com\/invite)\/[a-zA-Z0-9_-]{2,64}$/.test(String(process.env.CONTACT_DISCORD_URL || '').trim())
    ? String(process.env.CONTACT_DISCORD_URL).trim()
    : 'https://discord.gg/77vjDeMbT',
  CONTACT_WHATSAPP_NUMBER: (process.env.CONTACT_WHATSAPP_NUMBER || '555195605366').replace(/\D/g, ''),
  DEMO_MODE_RAW: process.env.DEMO_MODE,
  TRUST_PROXY: process.env.TRUST_PROXY === 'true' || !!process.env.RENDER
};

const CRYPTO_ENABLED = false;
const kvEnabled = () => !!(ENV.KV_REST_API_URL && ENV.KV_REST_API_TOKEN);
const mpEnabled = () => !!ENV.MP_ACCESS_TOKEN;
const mpMode = () => {
  if (!ENV.MP_ACCESS_TOKEN) return 'none';
  if (ENV.MP_ACCESS_TOKEN.startsWith('TEST-')) return 'sandbox';
  return 'prod';
};
const npEnabled = () => !!ENV.NOWPAYMENTS_API_KEY;
// Modo de teste fica DESLIGADO automaticamente se Mercado Pago ou NOWPayments estiverem ativos (a menos que DEMO_MODE=true explícito)
const isDemoMode = () => {
  // Nunca permite "simular pagamento" com token de produção do Mercado Pago ou em produção,
  // mesmo que DEMO_MODE=true esteja configurado por engano.
  if (mpMode() === 'prod' || process.env.NODE_ENV === 'production') return false;
  if (ENV.DEMO_MODE_RAW === 'false') return false;
  if (ENV.DEMO_MODE_RAW === 'true') return true;
  if (mpEnabled() || npEnabled()) return false;
  return !process.env.RENDER && process.env.NODE_ENV !== 'production';
};

const WEAK_SECRETS = new Set(['troque-por-uma-chave-secreta-longa-e-aleatoria', 'changeme', 'secret', 'default']);
let SECRET = (process.env.SESSION_SECRET || '').trim();
if (!SECRET || SECRET.length < 32 || WEAK_SECRETS.has(SECRET.toLowerCase())) {
  if (SECRET) {
    console.error('[playgta6] SESSION_SECRET fraco ou padrão detectado! Ignorado e substituído por segredo aleatório forte.');
  } else {
    console.warn('[playgta6] SESSION_SECRET não definido: usando segredo temporário (logins caem ao reiniciar).');
  }
  SECRET = crypto.randomBytes(32).toString('hex');
}

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const ADMIN_SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const PUBLIC_DIR = path.join(__dirname, 'public');

// ---------------------------------------------------------------------------
// Estado do PS5, fila e preços (em memória)
// ---------------------------------------------------------------------------
const ps5Config = {
  consoleStatus: 'online', // online | busy | maintenance
  emergencyOffline: false,
  ps5LocalIp: '192.168.1.150',
  remotePlayPin: '48291033',
  pinRotationNeeded: false, // true quando uma sessão terminou e o PIN/link ainda não foi trocado
  connectionMode: 'parsec_chiaki',
  parsecInviteUrl: 'https://parsec.gg/g/playgta6-ps5',
  streamMode: 'youtube',
  streamSourceUrl: 'https://www.youtube.com/embed/QdBZY2fkU-0?autoplay=1&mute=1&loop=1&playlist=QdBZY2fkU-0&controls=1&rel=0',
  streamTitle: 'Sessão GTA VI • PS5 #01',
  activePlayer: null, // { orderId, uid, name, totalMinutes, remainingSeconds, startedAt }
  queue: [], // [{ orderId, uid, name, totalMinutes, joinedAt }]
  trialSales: [] // timestamps (ms) de testes de 5 min realmente vendidos, para o popup do site
};

function logTrialSale() {
  ps5Config.trialSales = [...ps5Config.trialSales, Date.now()].slice(-10);
}

const packagesConfig = {
  bumpPriceBRL: 7.9,
  bumpMinutes: 30,
  cryptoDiscountRate: 0.15,
  mpFeeRate: 0,      // Preços finais fechados (atendimento direto via Discord/Telegram/WhatsApp)
  npFeeRate: 0.005,  // 0,5% taxa NOWPayments embutida no preço Crypto
  usdtRateBRL: 5.0,
  packages: {
    trial_5m: { id: 'trial_5m', name: 'Teste 5 min — Jogue por R$ 1', minutes: 5, bonusMinutes: 0, priceBRL: 1.0 },
    hour_1h: { id: 'hour_1h', name: 'Sessão 1 Hora', minutes: 60, bonusMinutes: 0, priceBRL: 16.65 },
    combo_2h: { id: 'combo_2h', name: 'Combo 2h15', minutes: 120, bonusMinutes: 15, priceBRL: 32.85 },
    pass_4h: { id: 'pass_4h', name: 'Passaporte 4h45', minutes: 240, bonusMinutes: 45, priceBRL: 63.65 },
    pass_8h: { id: 'pass_8h', name: 'Maratona 10h + Save Próprio', minutes: 480, bonusMinutes: 120, priceBRL: 119.9 }
  }
};

function grossUp(amount, feeRate) {
  return Math.round((amount / (1 - feeRate)) * 100) / 100;
}

const orders = new Map(); // orderId -> order
const viewers = new Map(); // clientId -> lastSeen
const freeTrialUsedUids = new Set();
const freeTrialUsedIps = new Set();
// Pedidos que já viraram sessão ou foram cancelados: não podem ser rehidratados pelo token
const consumedOrderIds = new Set();
function markOrderConsumed(id) {
  if (!id) return;
  consumedOrderIds.add(String(id));
  if (consumedOrderIds.size > 2000) consumedOrderIds.delete(consumedOrderIds.values().next().value);
}

// ---------------------------------------------------------------------------
// Estado compartilhado opcional (Upstash Redis via REST, 0 deps)
// ---------------------------------------------------------------------------
const KV_STATE_KEY = 'playgta6:state:v1';
let lastKvSync = 0;

async function syncStateFromKv(force) {
  if (!kvEnabled()) return;
  const now = Date.now();
  if (!force && now - lastKvSync < 2000) return;
  lastKvSync = now;
  try {
    const r = await fetch(ENV.KV_REST_API_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${ENV.KV_REST_API_TOKEN}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(['GET', KV_STATE_KEY]),
      signal: AbortSignal.timeout(4000)
    });
    if (!r.ok) return;
    const data = await r.json();
    if (!data || typeof data.result !== 'string') return;
    const snap = JSON.parse(data.result);
    if (snap.ps5Config) {
      Object.assign(ps5Config, snap.ps5Config);
      if (ps5Config.activePlayer && Number.isFinite(snap.savedAt)) {
        const elapsedSec = Math.max(0, Math.floor((now - snap.savedAt) / 1000));
        ps5Config.activePlayer.remainingSeconds = Math.max(0, ps5Config.activePlayer.remainingSeconds - elapsedSec);
        if (ps5Config.activePlayer.remainingSeconds <= 0) finishActive();
      }
    }
    if (snap.packagesConfig && snap.packagesConfig.packages) {
      if (typeof snap.packagesConfig.bumpPriceBRL === 'number') packagesConfig.bumpPriceBRL = snap.packagesConfig.bumpPriceBRL;
      for (const id of Object.keys(packagesConfig.packages)) {
        const savedPkg = snap.packagesConfig.packages[id];
        if (savedPkg && typeof savedPkg.priceBRL === 'number') packagesConfig.packages[id].priceBRL = savedPkg.priceBRL;
      }
    }
    if (Array.isArray(snap.orders)) {
      for (const so of snap.orders) {
        if (!so || !so.orderId) continue;
        const local = orders.get(so.orderId);
        orders.set(so.orderId, local ? { ...so, pixQrBase64: local.pixQrBase64 || null } : so);
      }
    }
    if (Array.isArray(snap.freeTrialUsedUids)) snap.freeTrialUsedUids.forEach((u) => freeTrialUsedUids.add(u));
    if (Array.isArray(snap.freeTrialUsedIps)) snap.freeTrialUsedIps.forEach((i) => freeTrialUsedIps.add(i));
    if (Array.isArray(snap.consumedOrderIds)) snap.consumedOrderIds.forEach((id) => markOrderConsumed(id));
  } catch (err) {
    console.error('[playgta6] KV load erro:', err.message);
  }
}

async function persistStateToKv() {
  if (!kvEnabled()) return;
  try {
    const snap = {
      savedAt: Date.now(),
      ps5Config,
      packagesConfig: {
        bumpPriceBRL: packagesConfig.bumpPriceBRL,
        packages: Object.fromEntries(
          Object.entries(packagesConfig.packages).map(([k, v]) => [k, { priceBRL: v.priceBRL }])
        )
      },
      orders: [...orders.values()]
        .slice(-150)
        .map(({ pixQrBase64, ...rest }) => rest),
      freeTrialUsedUids: [...freeTrialUsedUids].slice(-500),
      freeTrialUsedIps: [...freeTrialUsedIps].slice(-500),
      consumedOrderIds: [...consumedOrderIds].slice(-1000)
    };
    await fetch(ENV.KV_REST_API_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${ENV.KV_REST_API_TOKEN}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(['SET', KV_STATE_KEY, JSON.stringify(snap)]),
      signal: AbortSignal.timeout(4000)
    });
    lastKvSync = Date.now();
  } catch (err) {
    console.error('[playgta6] KV save erro:', err.message);
  }
}

// ---------------------------------------------------------------------------
// Utilitários
// ---------------------------------------------------------------------------
const hmac = (data) => crypto.createHmac('sha256', SECRET).update(data).digest('base64url');

function safeEqual(a, b) {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

function sign(obj) {
  const body = Buffer.from(JSON.stringify(obj)).toString('base64url');
  return `${body}.${hmac(body)}`;
}

function unsign(token, type) {
  if (typeof token !== 'string') return null;
  const i = token.lastIndexOf('.');
  if (i < 1) return null;
  const body = token.slice(0, i);
  const sig = token.slice(i + 1);
  if (!safeEqual(sig, hmac(body))) return null;
  try {
    const obj = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (!obj || obj.t !== type || !obj.exp || Date.now() > obj.exp) return null;
    return obj;
  } catch {
    return null;
  }
}

function clip(str, max) {
  return String(str || '').replace(/[\u0000-\u001f<>`]/g, '').trim().slice(0, max);
}

function maskName(name) {
  const n = String(name || 'Jogador');
  return n.length <= 3 ? `${n[0]}**` : `${n.slice(0, 3)}***`;
}

function parseCookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || '').split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0) {
      const k = part.slice(0, idx).trim();
      const raw = part.slice(idx + 1).trim();
      try {
        out[k] = decodeURIComponent(raw);
      } catch {
        out[k] = raw;
      }
    }
  }
  return out;
}

function getBaseUrl(req) {
  if (ENV.BASE_URL) return ENV.BASE_URL;
  const fwd = ENV.TRUST_PROXY && req.headers['x-forwarded-proto'];
  const proto = fwd ? String(fwd).split(',')[0].trim() : 'http';
  const rawHost = String(req.headers.host || '').trim();
  const safeHost = /^[a-zA-Z0-9.-]+(:\d+)?$/.test(rawHost) ? rawHost : `localhost:${ENV.PORT}`;
  return `${proto === 'https' ? 'https' : 'http'}://${safeHost}`;
}

function isSameOrigin(req) {
  const sfs = String(req.headers['sec-fetch-site'] || '').toLowerCase();
  if (sfs === 'cross-site') return false;
  const base = getBaseUrl(req);
  const origin = req.headers.origin;
  if (origin) {
    if (origin === 'null') return false;
    return origin === base;
  }
  const referer = req.headers.referer;
  if (referer) {
    return referer === base || referer.startsWith(base + '/');
  }
  return true;
}

function setCookie(req, res, name, value, maxAgeSec) {
  const parts = [`${name}=${encodeURIComponent(value)}`, 'Path=/', 'HttpOnly', 'SameSite=Lax', `Max-Age=${maxAgeSec}`];
  if (getBaseUrl(req).startsWith('https://')) parts.push('Secure');
  const prev = res.getHeader('Set-Cookie');
  const list = prev ? (Array.isArray(prev) ? prev : [prev]) : [];
  list.push(parts.join('; '));
  res.setHeader('Set-Cookie', list);
}

const LOOPBACK_IPS = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

function getIp(req) {
  // Conexão vinda da própria máquina = túnel/proxy local (ex.: cloudflared). Sem isto,
  // todos os visitantes dividiriam o mesmo IP e o mesmo limite de requisições.
  if (ENV.TRUST_PROXY || LOOPBACK_IPS.has(req.socket?.remoteAddress)) {
    // Atrás do Cloudflare, o CF sobrescreve cf-connecting-ip: o cliente não consegue forjar.
    // (Defina TRUST_CF_HEADER=false se o domínio NÃO passa pelo proxy do Cloudflare.)
    const cfIp = req.headers['cf-connecting-ip'];
    if (cfIp && process.env.TRUST_CF_HEADER !== 'false') return String(cfIp).trim();
    // X-Real-IP e a 1ª entrada do X-Forwarded-For vêm do cliente; a última é a que o proxy anexou.
    if (req.headers['x-forwarded-for']) {
      const hops = String(req.headers['x-forwarded-for']).split(',').map((s) => s.trim()).filter(Boolean);
      if (hops.length) return hops[hops.length - 1];
    }
  }
  return req.socket?.remoteAddress || 'unknown';
}

function sendJson(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}

function redirect(res, location) {
  res.writeHead(302, { Location: location, 'Cache-Control': 'no-store' });
  res.end();
}

function readJson(req, maxBytes = 32 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let totalBytes = 0;
    let aborted = false;
    req.on('data', (chunk) => {
      if (aborted) return;
      totalBytes += chunk.length;
      if (totalBytes > maxBytes) {
        aborted = true;
        reject(new Error('Payload muito grande'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (aborted) return;
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error('JSON inválido'));
      }
    });
    req.on('error', (err) => {
      if (!aborted) reject(err);
    });
  });
}

function makeLimiter(windowMs, max) {
  const hits = new Map();
  setInterval(() => {
    const now = Date.now();
    for (const [k, v] of hits) if (now - v.start > windowMs) hits.delete(k);
  }, windowMs).unref();
  return (key) => {
    const now = Date.now();
    if (hits.size > 10000) {
      for (const [k, v] of hits) if (now - v.start > windowMs) hits.delete(k);
      if (hits.size > 10000) {
        let removed = 0;
        for (const k of hits.keys()) {
          hits.delete(k);
          if (++removed >= 2000) break;
        }
      }
    }
    const rec = hits.get(key);
    if (!rec || now - rec.start > windowMs) {
      hits.set(key, { start: now, count: 1 });
      return true;
    }
    rec.count += 1;
    return rec.count <= max;
  };
}

const globalLimiter = makeLimiter(60_000, 150);
const authLimiter = makeLimiter(60_000, 20);
const checkoutLimiter = makeLimiter(60_000, 10);
const checkoutIpLimiter = makeLimiter(60_000, 15);
const adminActionLimiter = makeLimiter(60_000, 60);
const webhookLimiter = makeLimiter(60_000, 30);
const partnerLimiter = makeLimiter(60_000, 10);

// ---------------------------------------------------------------------------
// Links de parceiros: playgta6.com.br/<nome> leva à página inicial e guarda no
// navegador quem indicou (cookie pg6_ref). O site avisa a pessoa (public/app.js)
// e a mensagem do WhatsApp leva "(indicação: <nome>)". Este servidor só sabe o
// nome público do parceiro: comissões e clientes ficam no remote-gta.
// ---------------------------------------------------------------------------
const PARTNER_SLUG = /^[a-z0-9][a-z0-9-]{1,18}[a-z0-9]$/;
const PARTNER_COOKIE = 'pg6_ref';
const PARTNER_DAYS = 30; // dito em public/privacidade.html e nas regras do parceiro
const PARTNER_BOTS = /bot|crawl|spider|preview|whatsapp|facebookexternalhit|telegram|discord|slack/i;

// Nome público do parceiro, '' se o link não é de ninguém, null se não deu para saber.
async function partnerName(slug, click) {
  try {
    const r = await fetch(`${ENV.PARTNER_LINKS_URL}/visit?slug=${encodeURIComponent(slug)}`, {
      method: click ? 'POST' : 'GET',
      signal: AbortSignal.timeout(1500)
    });
    if (r.status === 404) return '';
    if (!r.ok) throw new Error(`status ${r.status}`);
    return String((await r.json()).name || '').slice(0, 40);
  } catch (err) {
    console.error('[playgta6] Link de parceiro:', err.message);
    return null;
  }
}

async function openPartnerLink(req, res, slug, ip) {
  // Prévias de link e acessos repetidos não contam como clique.
  const click = req.method === 'GET' && !PARTNER_BOTS.test(String(req.headers['user-agent'] || '')) && partnerLimiter(ip);
  // Sem resposta também não vale: qualquer palavra viraria um "parceiro" no aviso.
  if (!(await partnerName(slug, click))) return redirect(res, '/');
  // Lido por public/app.js, por isso sem HttpOnly: não é segredo. O último link vale.
  const secure = getBaseUrl(req).startsWith('https://') ? '; Secure' : '';
  res.setHeader('Set-Cookie', `${PARTNER_COOKIE}=${slug}; Path=/; SameSite=Lax; Max-Age=${PARTNER_DAYS * 86400}${secure}`);
  redirect(res, `/?utm_source=${slug}&utm_medium=parceiro`);
}

// ---------------------------------------------------------------------------
// Analytics (Umami, opcional): o navegador fala só com este servidor, que
// repassa o script e os eventos ao Umami na rede interna. Eventos de negócio
// (login, checkout, compra) saem apenas daqui, nunca do navegador.
// ---------------------------------------------------------------------------
const umamiEnabled = () => !!(ENV.UMAMI_URL && ENV.UMAMI_WEBSITE_ID);
const UMAMI_FORWARD_HEADERS = ['user-agent', 'accept-language', 'cf-connecting-ip', 'cf-ipcountry', 'cf-region-code', 'cf-ipcity'];
const UMAMI_SERVER_EVENTS = new Set(['login', 'checkout', 'trial', 'purchase']);
const umamiScripts = new Map(); // nome do arquivo -> { body, at }

// Gravação de visitas e mapa de calor. A rota é pública e grava em disco, então
// tem limites próprios (fora do limite geral, que é o da navegação do cliente):
// requisições e bytes por IP, e um teto diário para o site todo.
const RECORD_MAX_BODY = 1_000_000; // o mesmo limite do Umami
const RECORD_IP_HOUR_BYTES = 60 * 1024 * 1024;
const RECORD_DAY_BYTES = Number(process.env.UMAMI_RECORD_DAY_MB || 4096) * 1024 * 1024;
const recordLimiter = makeLimiter(60_000, 600);
const recordBytes = { day: '', total: 0, warned: false, hour: 0, ips: new Map() };

// Contexto do visitante (mesmo IP e navegador = mesma sessão no Umami).
function trackContext(req) {
  const headers = {};
  for (const k of UMAMI_FORWARD_HEADERS) {
    if (req.headers[k]) headers[k] = String(req.headers[k]).slice(0, 512);
  }
  const rawHost = String(req.headers.host || '').trim();
  const hostname = /^[a-zA-Z0-9.-]+$/.test(rawHost) ? rawHost : '';
  return { headers, hostname };
}

// Pseudônimo estável do lead: conta leads únicos sem guardar nome ou email.
function leadId(uid) {
  return crypto.createHmac('sha256', SECRET).update(`lead:${uid}`).digest('hex').slice(0, 16);
}

function umamiPost(body, headers) {
  return fetch(`${ENV.UMAMI_URL}/api/send`, {
    method: 'POST',
    headers: { ...headers, 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(3000)
  });
}

// Fire-and-forget: analytics nunca atrasa nem derruba o fluxo do cliente.
function trackEvent(ctx, name, data, urlPath = '/') {
  if (!umamiEnabled() || !ctx) return;
  const payload = { website: ENV.UMAMI_WEBSITE_ID, url: urlPath, name, data };
  if (ctx.hostname) payload.hostname = ctx.hostname;
  umamiPost({ type: 'event', payload }, ctx.headers)
    .then((r) => r.body?.cancel())
    .catch((err) => console.error('[playgta6] Umami:', err.message));
}

function trackPaid(order) {
  if (!order || order.finalPriceBRL <= 0 || order._tracked) return;
  Object.defineProperty(order, '_tracked', { value: true, enumerable: false });
  trackEvent(order._track, 'purchase', {
    package: order.packageId,
    method: order.paymentMethod,
    revenue: order.finalPriceBRL,
    currency: 'BRL',
    lead: leadId(order.uid)
  });
}

async function serveUmamiScript(res, file) {
  const headers = { 'Content-Type': 'application/javascript; charset=utf-8' };
  if (!umamiEnabled()) {
    res.writeHead(200, { ...headers, 'Cache-Control': 'no-store' });
    return res.end('');
  }
  let script = umamiScripts.get(file);
  if (!script || Date.now() - script.at > 60 * 60_000) {
    try {
      const r = await fetch(`${ENV.UMAMI_URL}/${file}`, { signal: AbortSignal.timeout(3000) });
      if (!r.ok) throw new Error(`script ${r.status}`);
      script = { body: Buffer.from(await r.arrayBuffer()), at: Date.now() };
      umamiScripts.set(file, script);
    } catch (err) {
      console.error('[playgta6] Umami script:', err.message);
      if (!script) {
        res.writeHead(200, { ...headers, 'Cache-Control': 'no-store' });
        return res.end('');
      }
    }
  }
  res.writeHead(200, { ...headers, 'Cache-Control': 'public, max-age=3600' });
  res.end(script.body);
}

// Configuração da gravação (ligada e ajustada no Umami, infra/umami/setup.sh).
// Quem pede ao navegador para não ser rastreado não é gravado.
async function relayRecorderConfig(req, res) {
  const off = () => sendJson(res, 200, { enabled: false });
  if (!umamiEnabled() || req.headers.dnt === '1' || req.headers['sec-gpc'] === '1') return off();
  try {
    const r = await fetch(`${ENV.UMAMI_URL}/api/websites/${ENV.UMAMI_WEBSITE_ID}/recorder`, { signal: AbortSignal.timeout(3000) });
    return r.ok ? sendJson(res, 200, await r.json()) : off();
  } catch (err) {
    console.error('[playgta6] Umami recorder:', err.message);
    return off();
  }
}

// Conta os bytes contra os tetos; false quando algum deles acabou.
function recordAllowed(ip, bytes) {
  const now = Date.now();
  const day = new Date(now).toISOString().slice(0, 10);
  if (recordBytes.day !== day) Object.assign(recordBytes, { day, total: 0, warned: false });
  const hour = Math.floor(now / 3_600_000);
  if (recordBytes.hour !== hour) {
    recordBytes.hour = hour;
    recordBytes.ips.clear();
  }
  const mine = (recordBytes.ips.get(ip) || 0) + bytes;
  if (mine > RECORD_IP_HOUR_BYTES) return false;
  if (recordBytes.total + bytes > RECORD_DAY_BYTES) {
    if (!recordBytes.warned) console.error('[playgta6] Umami record: teto diário de gravação atingido');
    recordBytes.warned = true;
    return false;
  }
  recordBytes.ips.set(ip, mine);
  recordBytes.total += bytes;
  return true;
}

// Endereços do site vão sem parâmetros (podem trazer dados do login ou do
// cliente): na página, nos links e formulários copiados e no mapa de calor.
function withoutQueries(json, base) {
  const origin = base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return json.replace(new RegExp(`(${origin}[^"\\\\\\s?#]*)\\?[^"\\\\\\s#]*`, 'g'), '$1');
}

async function relayRecording(req, res, ip) {
  const done = (code) => {
    res.writeHead(code, { 'Cache-Control': 'no-store' });
    res.end();
  };
  if (!umamiEnabled()) return done(204);
  if (!isSameOrigin(req)) return done(403);
  const cache = req.headers['x-umami-cache'];
  if (typeof cache !== 'string' || cache.length >= 2048) return done(400);
  let body;
  try {
    body = await readJson(req, RECORD_MAX_BODY);
  } catch {
    return done(400);
  }
  const events = body?.payload?.events;
  if (!['record', 'heatmap'].includes(body?.type) || !Array.isArray(events) || events.length > 200) return done(400);
  const payload = { website: ENV.UMAMI_WEBSITE_ID, events };
  if (Number.isFinite(body.payload.timestamp)) payload.timestamp = body.payload.timestamp;
  const out = withoutQueries(JSON.stringify({ type: body.type, payload }), getBaseUrl(req));
  if (!recordAllowed(ip, Buffer.byteLength(out))) return done(429);
  try {
    const r = await fetch(`${ENV.UMAMI_URL}/api/record`, {
      method: 'POST',
      headers: { ...trackContext(req).headers, 'content-type': 'application/json', 'x-umami-cache': cache },
      body: out,
      signal: AbortSignal.timeout(5000)
    });
    await r.body?.cancel();
    return done(r.ok ? 204 : 502);
  } catch (err) {
    console.error('[playgta6] Umami record:', err.message);
    return done(502);
  }
}

async function relayUmamiEvent(req, res) {
  if (!umamiEnabled()) {
    res.writeHead(204);
    return res.end();
  }
  let body;
  try {
    body = await readJson(req);
  } catch {
    return sendJson(res, 400, { error: 'invalid' });
  }
  const p = body && body.payload;
  if (!p || typeof p !== 'object' || !['event', 'identify'].includes(body.type)) return sendJson(res, 400, { error: 'invalid' });
  if (typeof p.name === 'string' && UMAMI_SERVER_EVENTS.has(p.name)) return sendJson(res, 400, { error: 'invalid' });
  // O site é sempre o nosso; IP, navegador e horário vêm da requisição, não do corpo.
  const payload = { ...p, website: ENV.UMAMI_WEBSITE_ID };
  for (const k of ['ip', 'userAgent', 'timestamp', 'pixel', 'link', 'id', 'salt']) delete payload[k];
  if (payload.data && typeof payload.data === 'object') {
    payload.data = { ...payload.data };
    delete payload.data.revenue;
    delete payload.data.currency;
  }
  const ctx = trackContext(req);
  const headers = { ...ctx.headers };
  const cache = req.headers['x-umami-cache'];
  if (typeof cache === 'string' && cache.length < 2048) headers['x-umami-cache'] = cache;
  try {
    const r = await umamiPost({ type: body.type, payload }, headers);
    const text = (await r.text()).slice(0, 4096);
    res.writeHead(r.ok ? 200 : 502, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    return res.end(r.ok ? text : '{}');
  } catch (err) {
    console.error('[playgta6] Umami send:', err.message);
    return sendJson(res, 502, {});
  }
}

function getSessionUser(req) {
  const data = unsign(parseCookies(req).pg6_session, 'sess');
  return data ? data.u : null;
}

function isAdminUser(user) {
  if (!user || user.provider !== 'discord' || typeof user.uid !== 'string') return false;
  if (!user.uid.startsWith('discord:')) return false;
  const discordId = user.uid.slice('discord:'.length);
  if (ENV.ADMIN_DISCORD_IDS.size > 0) return ENV.ADMIN_DISCORD_IDS.has(discordId);
  const digest = crypto.createHash('sha256').update(discordId).digest('hex');
  return DEFAULT_ADMIN_HASHES.has(digest);
}

function issueCsrf(uid) {
  return sign({ t: 'csrf', u: uid || 'anon', n: crypto.randomBytes(8).toString('hex'), exp: Date.now() + 2 * 60 * 60 * 1000 });
}

function verifyCsrf(token, uid, strictUid) {
  const data = unsign(token, 'csrf');
  if (!data) return false;
  if (strictUid) return !!uid && data.u === uid;
  return data.u === (uid || 'anon') || data.u === 'anon';
}

// ---------------------------------------------------------------------------
// Mercado Pago API v1 (PIX Automático + QR Code + Webhook / Verificação)
// ---------------------------------------------------------------------------
async function createMercadoPagoPix(req, order, user) {
  const payerEmail =
    user.handle && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(user.handle)
      ? user.handle
      : `player.${order.orderId.toLowerCase()}@playgta6.com`;

  const expires = new Date(Date.now() + 30 * 60_000).toISOString().replace('Z', '-00:00');
  const baseUrl = getBaseUrl(req);
  const body = {
    transaction_amount: Number(order.finalPriceBRL.toFixed(2)),
    description: `playgta6 - ${order.packageName}`,
    payment_method_id: 'pix',
    external_reference: order.orderId,
    date_of_expiration: expires,
    payer: {
      email: payerEmail,
      first_name: (user.name || 'Jogador').split(' ')[0].slice(0, 40)
    }
  };

  if (baseUrl.startsWith('https://') && !baseUrl.includes('localhost')) {
    body.notification_url = `${baseUrl}/api/webhooks/mercadopago`;
  }

  const r = await fetch('https://api.mercadopago.com/v1/payments', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${ENV.MP_ACCESS_TOKEN}`,
      'Content-Type': 'application/json',
      'X-Idempotency-Key': order.orderId
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10_000)
  });

  const data = await r.json().catch(() => ({}));
  if (!r.ok) {
    console.error('[playgta6] Mercado Pago erro:', r.status, JSON.stringify(data));
    throw new Error('Erro ao gerar PIX no Mercado Pago. Verifique seu Access Token.');
  }

  const tx = data.point_of_interaction?.transaction_data || {};
  if (!tx.qr_code) {
    console.error('[playgta6] Mercado Pago sem qr_code:', JSON.stringify(data));
    throw new Error('Mercado Pago não retornou o código PIX. Verifique se sua conta tem chave PIX ativa.');
  }
  const pixPayload = String(tx.qr_code).trim();
  const cleanMpQr = typeof tx.qr_code_base64 === 'string' && tx.qr_code_base64.trim()
    ? tx.qr_code_base64.replace(/\s+/g, '')
    : null;
  const pixQrBase64 = cleanMpQr || (await generateQrBase64(pixPayload));

  return {
    mpPaymentId: String(data.id),
    pixPayload,
    pixQrBase64,
    ticketUrl: typeof tx.ticket_url === 'string' && /^https:\/\//.test(tx.ticket_url) ? tx.ticket_url : null
  };
}

async function syncMercadoPagoPayment(order) {
  if (!mpEnabled() || !order || !order.mpPaymentId || order.status !== 'pending') return;
  const now = Date.now();
  if (order.lastMpCheck && now - order.lastMpCheck < 3500) return;
  order.lastMpCheck = now;

  try {
    const r = await fetch(`https://api.mercadopago.com/v1/payments/${encodeURIComponent(order.mpPaymentId)}`, {
      headers: { Authorization: `Bearer ${ENV.MP_ACCESS_TOKEN}` },
      signal: AbortSignal.timeout(8000)
    });
    if (!r.ok) return;
    const data = await r.json();
    const amountOk = Number(data.transaction_amount) >= order.finalPriceBRL - 0.01;
    const refOk = Boolean(data.external_reference) && String(data.external_reference) === order.orderId;
    if (data.status === 'approved' && amountOk && refOk) {
      const approvedAt = Date.parse(data.date_approved || data.date_last_updated || '');
      const sessionMs = order.totalMinutes * 60_000;
      if (Number.isFinite(approvedAt) && Date.now() - approvedAt > sessionMs) {
        trackPaid(order);
        order.status = 'completed';
      } else {
        // Pedido reconstruído pelo token: dá só o tempo que resta desde a aprovação
        if (order.rehydrated && Number.isFinite(approvedAt)) {
          order.totalMinutes = Math.max(1, Math.floor((sessionMs - (Date.now() - approvedAt)) / 60_000));
        }
        enqueueOrActivate(order);
      }
    } else if (data.status === 'cancelled' || data.status === 'rejected') {
      order.status = 'cancelled';
    }
  } catch (err) {
    console.error('[playgta6] Falha ao consultar Mercado Pago:', err.message);
  }
}

function verifyMercadoPagoSignature(req, dataId) {
  if (!ENV.MP_WEBHOOK_SECRET) return true;
  const sigHeader = String(req.headers['x-signature'] || '');
  if (!sigHeader) return false;
  const parts = {};
  for (const seg of sigHeader.split(',')) {
    const idx = seg.indexOf('=');
    if (idx > 0) parts[seg.slice(0, idx).trim()] = seg.slice(idx + 1).trim();
  }
  const ts = parts.ts;
  const v1 = parts.v1;
  if (!ts || !v1 || !/^\d{9,14}$/.test(ts)) return false;
  const tsSec = ts.length > 11 ? Math.floor(Number(ts) / 1000) : Number(ts);
  if (Math.abs(Math.floor(Date.now() / 1000) - tsSec) > 300) return false;

  const requestId = String(req.headers['x-request-id'] || '').trim();
  let manifest = '';
  if (dataId) manifest += `id:${String(dataId).toLowerCase()};`;
  if (requestId) manifest += `request-id:${requestId};`;
  manifest += `ts:${ts};`;
  const expected = crypto.createHmac('sha256', ENV.MP_WEBHOOK_SECRET).update(manifest).digest('hex');
  return safeEqual(v1, expected);
}

// ---------------------------------------------------------------------------
// NOWPayments API v1 (Moedas e redes exatamente habilitadas na loja + /v1/merchant/coins)
// ---------------------------------------------------------------------------
const CRYPTO_CATALOG = [
  // Stablecoins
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
  // Popular Coins
  { id: 'btc', label: 'BTC', network: 'Bitcoin', group: 'Populares' },
  { id: 'eth', label: 'ETH', network: 'Ethereum', group: 'Populares' },
  { id: 'ltc', label: 'LTC', network: 'Litecoin', group: 'Populares' },
  { id: 'trx', label: 'TRX', network: 'Tron (TRC20)', group: 'Populares' },
  { id: 'bnbbsc', label: 'BNB', network: 'BSC (BEP20)', group: 'Populares' },
  { id: 'ton', label: 'TON', network: 'TON Network', group: 'Populares' }
];

const CRYPTO_BY_ID = Object.fromEntries(CRYPTO_CATALOG.map((c) => [c.id, c]));
const CRYPTO_ALIASES = { usdt: 'usdttrc20', btc: 'btc', ltc: 'ltc', eth: 'eth', trx: 'trx', ton: 'ton', bnb: 'bnbbsc' };

function resolveCryptoOption(method) {
  const key = CRYPTO_ALIASES[method] || method;
  return CRYPTO_BY_ID[key] || null;
}

let npCoinsCache = { fetchedAt: 0, coins: null };

async function getNowPaymentsAvailableOptions() {
  if (!npEnabled()) return CRYPTO_CATALOG;
  const now = Date.now();
  if (npCoinsCache.coins && now - npCoinsCache.fetchedAt < 10 * 60_000) {
    return npCoinsCache.coins;
  }
  try {
    const r = await fetch('https://api.nowpayments.io/v1/merchant/coins', {
      headers: { 'x-api-key': ENV.NOWPAYMENTS_API_KEY },
      signal: AbortSignal.timeout(6000)
    });
    if (r.ok) {
      const data = await r.json();
      const enabledSet = new Set((data.selectedCurrencies || []).map((c) => String(c).toLowerCase()));
      if (enabledSet.size > 0) {
        const filtered = CRYPTO_CATALOG.filter((c) => enabledSet.has(c.id));
        const result = filtered.length > 0 ? filtered : CRYPTO_CATALOG;
        npCoinsCache = { fetchedAt: now, coins: result, rawCount: enabledSet.size };
        return result;
      }
    }
  } catch (err) {
    console.error('[playgta6] Falha ao listar moedas NOWPayments:', err.message);
  }
  return CRYPTO_CATALOG;
}

async function createNowPaymentsCrypto(req, order) {
  const opt = resolveCryptoOption(order.paymentMethod) || CRYPTO_CATALOG[0];
  const payCurrency = opt.id;
  const baseUrl = getBaseUrl(req);
  const body = {
    price_amount: Number(order.finalPriceBRL.toFixed(2)),
    price_currency: 'brl',
    pay_currency: payCurrency,
    order_id: order.orderId,
    order_description: `playgta6 - ${order.packageName}`
  };

  if (baseUrl.startsWith('https://') && !baseUrl.includes('localhost')) {
    body.ipn_callback_url = `${baseUrl}/api/webhooks/nowpayments`;
  }

  const r = await fetch('https://api.nowpayments.io/v1/payment', {
    method: 'POST',
    headers: {
      'x-api-key': ENV.NOWPAYMENTS_API_KEY,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10_000)
  });

  const data = await r.json().catch(() => ({}));
  if (!r.ok || !data.pay_address) {
    console.error('[playgta6] NOWPayments erro:', r.status, JSON.stringify(data));
    const rawMsg = String(data.message || '').toLowerCase();
    let userMsg = 'Erro ao gerar pagamento Crypto na NOWPayments.';
    if (r.status === 401 || r.status === 403 || rawMsg.includes('api key')) {
      userMsg = 'Chave da NOWPayments inválida. Verifique NOWPAYMENTS_API_KEY no servidor.';
    } else if (rawMsg.includes('minimal') || rawMsg.includes('less than') || rawMsg.includes('minimum')) {
      userMsg = 'Valor abaixo do mínimo aceito por esta rede Crypto. Tente USDT (Polygon/BEP20), LTC, TRX, TON ou pague via PIX.';
    } else if (rawMsg.includes('payout') || rawMsg.includes('wallet') || rawMsg.includes('address')) {
      userMsg = 'Configure sua carteira de recebimento (Outcome Wallet) no painel da NOWPayments.';
    } else if (rawMsg.includes('currency') || rawMsg.includes('estimate') || rawMsg.includes('unavailable')) {
      userMsg = 'Esta rede/moeda não está habilitada na sua conta NOWPayments. Tente outra rede ou pague via PIX.';
    }
    const err = new Error(userMsg);
    err.isSafeUserError = true;
    throw err;
  }

  return {
    npPaymentId: String(data.payment_id),
    cryptoWallet: String(data.pay_address),
    cryptoPayAmount: data.pay_amount !== undefined ? String(data.pay_amount) : null,
    cryptoPayCurrency: String(data.pay_currency || payCurrency).toUpperCase(),
    cryptoNetwork: data.network ? String(data.network).toUpperCase() : opt.network,
    cryptoExtraId: data.payin_extra_id ? String(data.payin_extra_id) : null
  };
}

async function syncNowPaymentsPayment(order) {
  if (!npEnabled() || !order || !order.npPaymentId || order.status !== 'pending') return;
  const now = Date.now();
  if (order.lastNpCheck && now - order.lastNpCheck < 4000) return;
  order.lastNpCheck = now;

  try {
    const r = await fetch(`https://api.nowpayments.io/v1/payment/${encodeURIComponent(order.npPaymentId)}`, {
      headers: { 'x-api-key': ENV.NOWPAYMENTS_API_KEY },
      signal: AbortSignal.timeout(8000)
    });
    if (!r.ok) return;
    const data = await r.json();
    const refOk = Boolean(data.order_id) && String(data.order_id) === order.orderId;
    const amountOk = Number(data.price_amount || 0) >= order.finalPriceBRL - 0.05;
    if ((data.payment_status === 'finished' || data.payment_status === 'confirmed') && refOk && amountOk) {
      const paidAt = Date.parse(data.updated_at || data.created_at || '');
      const sessionMs = order.totalMinutes * 60_000;
      if (Number.isFinite(paidAt) && Date.now() - paidAt > sessionMs) {
        trackPaid(order);
        order.status = 'completed';
      } else {
        enqueueOrActivate(order);
      }
    } else if (['failed', 'refunded', 'expired'].includes(data.payment_status)) {
      order.status = 'expired';
    }
  } catch (err) {
    console.error('[playgta6] Falha ao consultar NOWPayments:', err.message);
  }
}

// ---------------------------------------------------------------------------
// Discord Feedbacks (Bot API + Cache 5 min + Sem menções brutas)
// feedbacks.json: cópia usada enquanto o Discord não responde (ex.: token inválido)
// ---------------------------------------------------------------------------
let discordFeedbackCache = { fetchedAt: 0, items: require('./feedbacks.json') };
const DISCORD_FEEDBACK_TTL_MS = 5 * 60_000;
// Reação que esconde uma mensagem do site
const DISCORD_HIDE_EMOJI = '❌';

function cleanDiscordText(raw) {
  const text = String(raw || '')
    .replace(/<@!?\d+>/g, '')
    .replace(/<@&\d+>/g, '')
    .replace(/<#\d+>/g, '')
    .replace(/<a?:([a-zA-Z0-9_]+):\d+>/g, ':$1:')
    .replace(/@(everyone|here)/gi, '')
    .replace(/[\u0000-\u001f<>`]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return text.length > 900 ? text.slice(0, 897).trimEnd() + '…' : text;
}

function buildDiscordAvatarUrl(author) {
  const id = String(author?.id || '');
  if (author?.avatar && /^[a-zA-Z0-9_]+$/.test(author.avatar) && /^\d{15,25}$/.test(id)) {
    return `https://cdn.discordapp.com/avatars/${id}/${author.avatar}.png?size=96`;
  }
  let idx = 0;
  try {
    if (/^\d{15,25}$/.test(id)) idx = Number((BigInt(id) >> 22n) % 6n);
  } catch {}
  return `https://cdn.discordapp.com/embed/avatars/${idx}.png`;
}

async function getDiscordFeedbacks() {
  if (!ENV.DISCORD_BOT_TOKEN || !ENV.DISCORD_CHANNEL_ID) {
    return { configured: false, items: discordFeedbackCache.items };
  }
  const now = Date.now();
  if (discordFeedbackCache.fetchedAt && now - discordFeedbackCache.fetchedAt < DISCORD_FEEDBACK_TTL_MS) {
    return { configured: true, items: discordFeedbackCache.items };
  }
  // Reserva 1 min antes de tentar de novo: evita uma chamada por visita quando o Discord falha
  discordFeedbackCache.fetchedAt = now - DISCORD_FEEDBACK_TTL_MS + 60_000;
  try {
    const r = await fetch(`https://discord.com/api/v10/channels/${ENV.DISCORD_CHANNEL_ID}/messages?limit=100`, {
      headers: { Authorization: `Bot ${ENV.DISCORD_BOT_TOKEN}` },
      signal: AbortSignal.timeout(8000)
    });
    if (!r.ok) {
      return { configured: true, items: discordFeedbackCache.items };
    }
    const msgs = await r.json();
    if (!Array.isArray(msgs)) {
      return { configured: true, items: discordFeedbackCache.items };
    }
    const items = [];
    for (const m of msgs) {
      // Só mensagens normais de clientes: sem bots, respostas (type 19) ou admins
      if (!m || !m.author || m.author.bot || m.type !== 0) continue;
      if (isAdminUser({ provider: 'discord', uid: `discord:${m.author.id}` })) continue;
      if (Array.isArray(m.reactions) && m.reactions.some((rx) => rx?.emoji?.name === DISCORD_HIDE_EMOJI)) continue;
      const text = cleanDiscordText(m.content);
      if (!text) continue;
      items.push({
        id: String(m.id || ''),
        author: clip(m.author.global_name || m.author.username, 40) || 'Jogador',
        avatarUrl: buildDiscordAvatarUrl(m.author),
        content: text,
        timestamp: m.timestamp || null
      });
    }
    discordFeedbackCache = { fetchedAt: now, items };
    return { configured: true, items };
  } catch (err) {
    console.error('[playgta6] Falha ao buscar feedbacks do Discord:', err.message);
    return { configured: true, items: discordFeedbackCache.items };
  }
}

// Totais de uso (horas, sessões, pessoas) gravados num arquivo pelo coletor do
// remote-gta (infra/landing): o site não tem acesso ao banco. Sem arquivo, com
// arquivo inválido ou parado há mais de 2 dias, a página mantém os números do HTML.
const PUBLIC_STATS_TTL_MS = 5 * 60_000;
const PUBLIC_STATS_MAX_AGE_MS = 48 * 60 * 60_000;
let publicStatsCache = { readAt: 0, stats: null };

async function getPublicStats() {
  if (!ENV.PUBLIC_STATS_FILE) return null;
  const now = Date.now();
  if (now - publicStatsCache.readAt < PUBLIC_STATS_TTL_MS) return publicStatsCache.stats;
  let stats = null;
  try {
    const d = JSON.parse(await fs.promises.readFile(ENV.PUBLIC_STATS_FILE, 'utf8'));
    const valid = [d.hours, d.sessions, d.people].every((n) => Number.isSafeInteger(n) && n > 0);
    if (valid && now - d.at * 1000 < PUBLIC_STATS_MAX_AGE_MS) {
      stats = { hours: d.hours, sessions: d.sessions, people: d.people };
    }
  } catch (err) {
    console.error('[playgta6] Falha ao ler os números de uso:', err.message);
  }
  publicStatsCache = { readAt: now, stats };
  return stats;
}

function sortKeysRecursive(val) {
  if (Array.isArray(val)) return val.map(sortKeysRecursive);
  if (val && typeof val === 'object') {
    return Object.keys(val)
      .sort()
      .reduce((acc, k) => {
        acc[k] = sortKeysRecursive(val[k]);
        return acc;
      }, {});
  }
  return val;
}

function verifyNowPaymentsIpn(bodyObj, sigHeader) {
  if (!ENV.NOWPAYMENTS_IPN_SECRET) return true;
  if (!sigHeader) return false;
  const sorted = sortKeysRecursive(bodyObj || {});
  const expected = crypto.createHmac('sha512', ENV.NOWPAYMENTS_IPN_SECRET).update(JSON.stringify(sorted)).digest('hex');
  return safeEqual(sigHeader, expected);
}

// ---------------------------------------------------------------------------
// Fila
// ---------------------------------------------------------------------------
function startSession(order) {
  order.status = 'active';
  markOrderConsumed(order.orderId);
  ps5Config.activePlayer = {
    orderId: order.orderId,
    uid: order.uid,
    name: order.userName,
    totalMinutes: order.totalMinutes,
    remainingSeconds: order.totalMinutes * 60,
    startedAt: new Date().toISOString()
  };
  ps5Config.consoleStatus = 'busy';
}

function enqueueOrActivate(order) {
  if (!order || !['pending'].includes(order.status)) return;
  order.paidAt = new Date().toISOString();
  trackPaid(order);
  if (order.packageId === 'trial_5m' && order.finalPriceBRL > 0 && !order.rehydrated && !isDemoMode()) logTrialSale();
  if (!ps5Config.activePlayer && ps5Config.consoleStatus === 'online') {
    startSession(order);
  } else {
    order.status = 'queued';
    ps5Config.queue.push({
      orderId: order.orderId,
      uid: order.uid,
      name: order.userName,
      totalMinutes: order.totalMinutes,
      joinedAt: new Date().toISOString()
    });
  }
}

function finishActive() {
  if (ps5Config.activePlayer) {
    const done = orders.get(ps5Config.activePlayer.orderId);
    if (done) done.status = 'completed';
    markOrderConsumed(ps5Config.activePlayer.orderId);
    // O jogador que saiu conhece o PIN/link atual: o admin precisa trocá-los no console/Parsec
    ps5Config.pinRotationNeeded = true;
    console.warn('[playgta6] Sessão encerrada: troque o PIN do Remote Play / link do Parsec antes do próximo jogador.');
  }
  ps5Config.activePlayer = null;
  if (ps5Config.consoleStatus === 'busy') ps5Config.consoleStatus = 'online';
  advanceQueue();
}

function advanceQueue() {
  // 'busy' sem jogador ativo = operador marcou Ocupado no /admin (venda pelo WhatsApp/Discord)
  if (ps5Config.activePlayer || ps5Config.consoleStatus !== 'online' || ps5Config.emergencyOffline) return;
  while (ps5Config.queue.length > 0) {
    const next = ps5Config.queue.shift();
    const order = next && orders.get(next.orderId);
    if (order && order.status === 'queued') {
      startSession(order);
      return;
    }
  }
}

function queueSummary(publicView) {
  const activeSeconds = ps5Config.activePlayer ? ps5Config.activePlayer.remainingSeconds : 0;
  let cumulative = activeSeconds;
  const items = ps5Config.queue.map((q, idx) => {
    const wait = Math.ceil(cumulative / 60);
    cumulative += q.totalMinutes * 60;
    return {
      position: idx + 1,
      orderId: publicView ? undefined : q.orderId,
      name: publicView ? maskName(q.name) : q.name,
      totalMinutes: q.totalMinutes,
      estimatedWaitMinutes: wait
    };
  });
  return {
    peopleAheadCount: (ps5Config.activePlayer ? 1 : 0) + ps5Config.queue.length,
    queueOnlyCount: ps5Config.queue.length,
    estimatedWaitMinutesForNewPlayer: Math.ceil(cumulative / 60),
    items
  };
}

setInterval(() => {
  // Cronômetro da sessão ativa
  if (ps5Config.activePlayer) {
    ps5Config.activePlayer.remainingSeconds -= 1;
    if (ps5Config.activePlayer.remainingSeconds <= 0) finishActive();
  } else {
    advanceQueue();
  }
}, 1000).unref();

setInterval(() => {
  const now = Date.now();
  // Pedidos não pagos expiram em 30 min
  for (const o of orders.values()) {
    if (o.status === 'pending' && now - Date.parse(o.createdAt) > 30 * 60_000) o.status = 'expired';
  }
  // Mantém no máximo 300 pedidos
  if (orders.size > 300) {
    const removable = [...orders.values()].filter((o) => !['active', 'queued'].includes(o.status));
    removable.slice(0, orders.size - 300).forEach((o) => orders.delete(o.orderId));
  }
  // Espectadores ativos nos últimos 30s
  for (const [id, ts] of viewers) if (now - ts > 30_000) viewers.delete(id);
}, 15_000).unref();

// ---------------------------------------------------------------------------
// Pedidos
// ---------------------------------------------------------------------------
function calculateOrder(packageId, includeBump, paymentMethod) {
  const pkg = packagesConfig.packages[packageId];
  if (!pkg) throw new Error('Selecione um pacote válido.');
  const bumpBase = includeBump ? packagesConfig.bumpPriceBRL : 0;
  const bumpMinutes = includeBump ? packagesConfig.bumpMinutes : 0;
  const baseSubtotal = Math.round((pkg.priceBRL + bumpBase) * 100) / 100;
  const cryptoOpt = resolveCryptoOption(paymentMethod);
  const isCrypto = !!cryptoOpt;

  if (baseSubtotal === 0) {
    return {
      packageId: pkg.id,
      packageName: pkg.name,
      baseMinutes: pkg.minutes,
      bonusMinutes: pkg.bonusMinutes,
      bumpMinutes,
      totalMinutes: pkg.minutes + pkg.bonusMinutes + bumpMinutes,
      subtotalBRL: 0,
      discountBRL: 0,
      finalPriceBRL: 0,
      finalUSDT: '0.00',
      paymentMethod: 'free',
      cryptoNetwork: null,
      isCrypto: false
    };
  }

  if (isCrypto && !CRYPTO_ENABLED) {
    const err = new Error('Pagamento em Crypto disponível em breve. Utilize PIX.');
    err.isSafeUserError = true;
    throw err;
  }

  if (isCrypto && pkg.id === 'trial_5m' && !includeBump) {
    const err = new Error('Pagamento em Crypto disponível a partir do plano de 1 hora.');
    err.isSafeUserError = true;
    throw err;
  }

  const pixSubtotal = grossUp(baseSubtotal, packagesConfig.mpFeeRate);
  let finalPriceBRL;
  let discount;

  if (isCrypto) {
    const cryptoNet = baseSubtotal * (1 - packagesConfig.cryptoDiscountRate);
    finalPriceBRL = grossUp(cryptoNet, packagesConfig.npFeeRate);
    discount = Math.round((pixSubtotal - finalPriceBRL) * 100) / 100;
  } else {
    finalPriceBRL = pixSubtotal;
    discount = 0;
  }

  return {
    packageId: pkg.id,
    packageName: pkg.name,
    baseMinutes: pkg.minutes,
    bonusMinutes: pkg.bonusMinutes,
    bumpMinutes,
    totalMinutes: pkg.minutes + pkg.bonusMinutes + bumpMinutes,
    subtotalBRL: pixSubtotal,
    discountBRL: discount,
    finalPriceBRL,
    finalUSDT: (finalPriceBRL / packagesConfig.usdtRateBRL).toFixed(2),
    paymentMethod: isCrypto ? cryptoOpt.id : 'pix',
    cryptoNetwork: isCrypto ? cryptoOpt.network : null,
    isCrypto
  };
}

function issueOrderToken(o) {
  return sign({
    t: 'ord',
    id: o.orderId,
    ca: Date.parse(o.createdAt) || Date.now(),
    uid: o.uid,
    un: o.userName,
    uh: o.userHandle,
    up: o.userProvider,
    mpId: o.mpPaymentId || null,
    npId: o.npPaymentId || null,
    pkg: o.packageId,
    pn: o.packageName,
    tm: o.totalMinutes,
    brl: o.finalPriceBRL,
    usdt: o.finalUSDT,
    pm: o.paymentMethod,
    cr: o.isCrypto,
    ps: o.pixSource || null,
    exp: Date.now() + 2 * 60 * 60 * 1000
  });
}

function publicOrder(o) {
  const queueIdx = ps5Config.queue.findIndex((q) => q.orderId === o.orderId);
  const summary = queueSummary(true);
  const isActive = o.status === 'active' && ps5Config.activePlayer?.orderId === o.orderId;
  return {
    orderId: o.orderId,
    orderToken: issueOrderToken(o),
    status: o.status,
    expiresAt: Date.parse(o.createdAt) + 30 * 60_000,
    packageName: o.packageName,
    totalMinutes: o.totalMinutes,
    finalPriceBRL: o.finalPriceBRL,
    finalUSDT: o.finalUSDT,
    paymentMethod: o.paymentMethod,
    isCrypto: o.isCrypto,
    paymentCode: o.isCrypto ? o.cryptoWallet : o.pixPayload,
    pixQrBase64: o.pixQrBase64 || null,
    pixSource: o.pixSource || null,
    mpMode: o.pixSource === 'mercadopago' ? mpMode() : 'none',
    ticketUrl: o.ticketUrl || null,
    cryptoPayAmount: o.isCrypto ? o.cryptoPayAmount || null : null,
    cryptoPayCurrency: o.isCrypto ? o.cryptoPayCurrency || o.paymentMethod.toUpperCase() : null,
    cryptoNetwork: o.isCrypto ? o.cryptoNetwork || null : null,
    cryptoExtraId: o.isCrypto ? o.cryptoExtraId || null : null,
    queuePosition: queueIdx >= 0 ? queueIdx + 1 : null,
    estimatedWaitMinutes: queueIdx >= 0 ? summary.items[queueIdx].estimatedWaitMinutes : null,
    remainingSeconds: isActive ? ps5Config.activePlayer.remainingSeconds : null,
    // PIN e link só são revelados quando é a vez do jogador
    accessPin: isActive ? ps5Config.remotePlayPin : null,
    parsecInviteUrl: isActive ? ps5Config.parsecInviteUrl : null
  };
}

// ---------------------------------------------------------------------------
// OAuth2 (Discord / Google)
// ---------------------------------------------------------------------------
const OAUTH = {
  discord: {
    label: 'Discord',
    clientId: () => ENV.DISCORD_CLIENT_ID,
    clientSecret: () => ENV.DISCORD_CLIENT_SECRET,
    authUrl: 'https://discord.com/oauth2/authorize',
    tokenUrl: 'https://discord.com/api/oauth2/token',
    scope: 'identify',
    extra: {},
    async profile(accessToken) {
      const r = await fetch('https://discord.com/api/users/@me', {
        headers: { Authorization: `Bearer ${accessToken}` },
        signal: AbortSignal.timeout(8000)
      });
      if (!r.ok) throw new Error(`discord profile ${r.status}`);
      const u = await r.json();
      return {
        id: String(u.id),
        name: u.global_name || u.username,
        handle: u.username,
        avatar: u.avatar ? `https://cdn.discordapp.com/avatars/${u.id}/${u.avatar}.png?size=64` : null
      };
    }
  },
  google: {
    label: 'Google',
    clientId: () => ENV.GOOGLE_CLIENT_ID,
    clientSecret: () => ENV.GOOGLE_CLIENT_SECRET,
    authUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
    tokenUrl: 'https://oauth2.googleapis.com/token',
    scope: 'openid profile email',
    extra: { prompt: 'select_account' },
    async profile(accessToken) {
      const r = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
        headers: { Authorization: `Bearer ${accessToken}` },
        signal: AbortSignal.timeout(8000)
      });
      if (!r.ok) throw new Error(`google profile ${r.status}`);
      const u = await r.json();
      return { id: String(u.sub), name: u.name || u.email, handle: u.email, avatar: u.picture || null };
    }
  }
};

const providerEnabled = (p) => !!(OAUTH[p] && OAUTH[p].clientId() && OAUTH[p].clientSecret());

function oauthStart(req, res, provider, nextPath) {
  const safeNext = nextPath === '/admin' ? '/admin' : '/';
  if (!providerEnabled(provider)) return redirect(res, `${safeNext}?auth_error=${provider}_not_configured`);
  const cfg = OAUTH[provider];
  const state = crypto.randomBytes(16).toString('hex');
  setCookie(req, res, 'pg6_oauth', sign({ t: 'oauth', s: state, p: provider, next: safeNext, exp: Date.now() + 10 * 60_000 }), 600);
  const params = new URLSearchParams({
    client_id: cfg.clientId(),
    redirect_uri: `${getBaseUrl(req)}/auth/${provider}/callback`,
    response_type: 'code',
    scope: cfg.scope,
    state,
    ...cfg.extra
  });
  redirect(res, `${cfg.authUrl}?${params}`);
}

async function oauthCallback(req, res, provider, query) {
  const cfg = OAUTH[provider];
  const saved = unsign(parseCookies(req).pg6_oauth, 'oauth');
  setCookie(req, res, 'pg6_oauth', '', 0);
  const safeNext = saved && saved.next === '/admin' ? '/admin' : '/';

  if (query.get('error')) return redirect(res, `${safeNext}?auth_error=cancelled`);
  if (!providerEnabled(provider)) return redirect(res, `${safeNext}?auth_error=${provider}_not_configured`);
  if (!saved || saved.p !== provider || !query.get('state') || !safeEqual(query.get('state'), saved.s)) {
    return redirect(res, `${safeNext}?auth_error=state`);
  }

  try {
    const tokenRes = await fetch(cfg.tokenUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: new URLSearchParams({
        client_id: cfg.clientId(),
        client_secret: cfg.clientSecret(),
        grant_type: 'authorization_code',
        code: query.get('code') || '',
        redirect_uri: `${getBaseUrl(req)}/auth/${provider}/callback`
      }),
      signal: AbortSignal.timeout(8000)
    });
    if (!tokenRes.ok) throw new Error(`${provider} token ${tokenRes.status}: ${await tokenRes.text()}`);
    const token = await tokenRes.json();
    const profile = await cfg.profile(token.access_token);

    const user = {
      uid: `${provider}:${profile.id}`,
      provider,
      name: clip(profile.name, 60) || 'Jogador',
      handle: clip(profile.handle, 80),
      avatar: profile.avatar && /^https:\/\//.test(profile.avatar) ? profile.avatar : null
    };
    const ttlMs = isAdminUser(user) ? ADMIN_SESSION_TTL_MS : SESSION_TTL_MS;
    setCookie(req, res, 'pg6_session', sign({ t: 'sess', u: user, exp: Date.now() + ttlMs }), ttlMs / 1000);
    if (safeNext === '/') trackEvent(trackContext(req), 'login', { provider, lead: leadId(user.uid) });
    redirect(res, `${safeNext}?login=ok`);
  } catch (err) {
    console.error('[playgta6] Falha no OAuth:', err.message);
    redirect(res, `${safeNext}?auth_error=failed`);
  }
}

// ---------------------------------------------------------------------------
// HTTP
// ---------------------------------------------------------------------------
function securityHeaders(req, res) {
  const pathOnly = String(req.url).split('?')[0];
  // Só as páginas públicas, e só para o mapa de calor; o resto não é embutido por ninguém.
  const framed = ENV.METRICS_ORIGIN && ['/', '/index.html', '/privacidade.html'].includes(pathOnly);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (!framed) res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader(
    'Content-Security-Policy',
    [
      "default-src 'self'",
      "style-src 'self' https://fonts.googleapis.com",
      // O gravador de visitas (rrweb) compara estilos com setAttribute('style'),
      // que a CSP recusaria a cada quadro. Só atributos: <style> e scripts seguem fechados.
      ...(umamiEnabled() && (pathOnly === '/' || pathOnly === '/index.html') ? ["style-src-attr 'unsafe-inline'"] : []),
      "font-src 'self' https://fonts.gstatic.com",
      "img-src 'self' data: https://cdn.discordapp.com https://*.googleusercontent.com",
      // Cloudflare Web Analytics: beacon injetado pelo Cloudflare na borda.
      "script-src 'self' https://static.cloudflareinsights.com",
      "object-src 'none'",
      "connect-src 'self' https://cloudflareinsights.com",
      'frame-src https://www.youtube.com https://www.youtube-nocookie.com https://player.twitch.tv https://vdo.ninja',
      `frame-ancestors ${framed ? ENV.METRICS_ORIGIN : "'none'"}`,
      "base-uri 'self'",
      "form-action 'self'"
    ].join('; ')
  );
  if (getBaseUrl(req).startsWith('https://')) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon'
};

function serveStatic(req, res, pathname, user) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    res.writeHead(400);
    return res.end('Bad request');
  }
  // Normaliza barras duplicadas e segmentos '.' / '..' antes de qualquer checagem
  const normalizedUrlPath = path.posix.normalize(decoded.replace(/\\/g, '/'));
  const isAdminShortcut = normalizedUrlPath.toLowerCase() === '/admin' || normalizedUrlPath.toLowerCase() === '/admin/';
  let rel = normalizedUrlPath === '/' ? '/index.html' : normalizedUrlPath;
  if (isAdminShortcut) rel = '/admin.html';

  // Bloqueia NTFS Alternate Data Streams (::$DATA), null bytes, espaços/pontos finais e caracteres especiais
  if (!/^\/[a-zA-Z0-9/_-]+(?:\.[a-zA-Z0-9_-]+)+$/.test(rel)) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end(req.method === 'HEAD' ? '' : '404 - Página não encontrada');
  }

  const abs = path.normalize(path.join(PUBLIC_DIR, rel));
  if (!abs.startsWith(PUBLIC_DIR + path.sep)) {
    res.writeHead(403);
    return res.end('Forbidden');
  }

  // Proteção server-side infalível contra bypass por URL-encoding, case-sensitivity ou barras extras
  const relFromPublic = path.relative(PUBLIC_DIR, abs).replace(/\\/g, '/').toLowerCase();
  const isAdminAsset = relFromPublic === 'admin.html' || relFromPublic === 'admin.js';
  if (isAdminAsset) {
    if (!user) {
      if (isAdminShortcut && req.method === 'GET') return redirect(res, '/auth/discord?next=/admin');
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end(req.method === 'HEAD' ? '' : '404 - Página não encontrada');
    }
    if (!isAdminUser(user)) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end(req.method === 'HEAD' ? '' : '404 - Página não encontrada');
    }
  }

  fs.readFile(abs, (err, content) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end(req.method === 'HEAD' ? '' : '404 - Página não encontrada');
    }
    const headers = {
      'Content-Type': MIME[path.extname(abs).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': isAdminAsset ? 'no-store' : 'no-cache'
    };
    if (isAdminAsset) headers['X-Robots-Tag'] = 'noindex, nofollow';
    // Embutida no mapa de calor, a página não conta visita nem é gravada.
    if (rel.endsWith('.html') && req.headers['sec-fetch-dest'] === 'iframe') {
      content = String(content).replace(/<script defer src="\/stats\/[^>]*><\/script>/g, '');
    }
    res.writeHead(200, headers);
    res.end(req.method === 'HEAD' ? '' : content);
  });
}

const ALLOWED_STREAM_HOSTS = new Set(['www.youtube.com', 'www.youtube-nocookie.com', 'player.twitch.tv', 'vdo.ninja']);

function isValidHttpsUrl(raw, allowedHosts) {
  try {
    const u = new URL(String(raw || '').trim());
    if (u.protocol !== 'https:') return false;
    if (allowedHosts && !allowedHosts.has(u.hostname)) return false;
    return true;
  } catch {
    return false;
  }
}

async function handler(req, res) {
  securityHeaders(req, res);
  const ip = getIp(req);
  if (req.method === 'POST' && req.url === '/stats/api/record') {
    if (!recordLimiter(ip)) {
      res.writeHead(429);
      return res.end();
    }
    return relayRecording(req, res, ip);
  }
  if (!globalLimiter(ip)) return sendJson(res, 429, { error: 'Muitas requisições. Aguarde 1 minuto.' });

  const rawUrl = String(req.url || '/');
  let url;
  try {
    url = new URL(rawUrl.startsWith('//') ? '/' + rawUrl.replace(/^\/+/, '') : rawUrl, 'http://local');
  } catch {
    return sendJson(res, 400, { error: 'URL inválida.' });
  }
  const p = url.pathname;
  const user = getSessionUser(req);

  try {
    // ---------------- Analytics ----------------
    if ((req.method === 'GET' || req.method === 'HEAD') && p === '/stats/script.js') return serveUmamiScript(res, 'script.js');
    if ((req.method === 'GET' || req.method === 'HEAD') && p === '/stats/recorder.js') return serveUmamiScript(res, 'recorder.js');
    if (req.method === 'GET' && p === '/stats/api/websites/playgta6/recorder') return relayRecorderConfig(req, res);
    if (req.method === 'POST' && p === '/stats/api/send') return relayUmamiEvent(req, res);

    // ---------------- Auth ----------------
    const authMatch = p.match(/^\/auth\/(discord|google)(\/callback)?$/);
    if (req.method === 'GET' && authMatch) {
      if (!authLimiter(ip)) return sendJson(res, 429, { error: 'Muitas tentativas de login. Aguarde 1 minuto.' });
      return authMatch[2]
        ? oauthCallback(req, res, authMatch[1], url.searchParams)
        : oauthStart(req, res, authMatch[1], url.searchParams.get('next'));
    }

    // ---------------- Parceiros ----------------
    if (req.method === 'GET' && p === '/api/ref') {
      const slug = parseCookies(req)[PARTNER_COOKIE] || '';
      if (!ENV.PARTNER_LINKS_URL || !PARTNER_SLUG.test(slug)) return sendJson(res, 200, { slug: '', name: '' });
      const name = await partnerName(slug, false);
      return sendJson(res, 200, name === '' ? { slug: '', name: '' } : { slug, name: name || '' });
    }

    if (req.method === 'POST' && p === '/auth/logout') {
      if (!isSameOrigin(req)) return sendJson(res, 403, { error: 'Origem inválida.' });
      setCookie(req, res, 'pg6_session', '', 0);
      return sendJson(res, 200, { ok: true });
    }

    if (req.method === 'GET' && p === '/api/me') {
      return sendJson(res, 200, {
        user: user ? { name: user.name, handle: user.handle, avatar: user.avatar, provider: user.provider } : null,
        isAdmin: isAdminUser(user),
        csrfToken: issueCsrf(user?.uid),
        providers: { discord: providerEnabled('discord'), google: providerEnabled('google') },
        demoMode: isDemoMode()
      });
    }

    // ---------------- Público ----------------
    if (req.method === 'GET' && p === '/api/discord-feedbacks') {
      const data = await getDiscordFeedbacks();
      return sendJson(res, 200, { ok: true, ...data });
    }

    if (req.method === 'GET' && p === '/api/public-stats') {
      return sendJson(res, 200, { ok: true, stats: await getPublicStats() });
    }

    if (req.method === 'GET' && p === '/api/trial-sales') {
      await syncStateFromKv(false);
      const now = Date.now();
      const minutesAgo = ps5Config.trialSales
        .filter((t) => now - t < 7 * 24 * 60 * 60_000)
        .map((t) => Math.floor((now - t) / 60_000))
        .reverse();
      return sendJson(res, 200, { ok: true, minutesAgo });
    }

    if (req.method === 'GET' && p === '/api/config') {
      await syncStateFromKv(false);
      const cid = url.searchParams.get('cid');
      if (cid && /^[a-z0-9]{8,32}$/.test(cid) && viewers.size < 5000) viewers.set(cid, Date.now());
      const ap = ps5Config.activePlayer;
      const cryptoOptions = CRYPTO_ENABLED ? await getNowPaymentsAvailableOptions() : CRYPTO_CATALOG;
      return sendJson(res, 200, {
        csrfToken: issueCsrf(user?.uid),
        packages: packagesConfig.packages,
        bumpPriceBRL: packagesConfig.bumpPriceBRL,
        cryptoDiscountRate: packagesConfig.cryptoDiscountRate,
        mpFeeRate: packagesConfig.mpFeeRate,
        npFeeRate: packagesConfig.npFeeRate,
        usdtRateBRL: packagesConfig.usdtRateBRL,
        cryptoOptions: cryptoOptions.map((c) => ({ id: c.id, label: c.label, network: c.network, group: c.group })),
        contacts: {
          discordUrl: ENV.CONTACT_DISCORD_URL,
          whatsappNumber: ENV.CONTACT_WHATSAPP_NUMBER
        },
        ps5Public: {
          consoleStatus: ps5Config.emergencyOffline ? 'maintenance' : ps5Config.consoleStatus,
          emergencyOffline: ps5Config.emergencyOffline,
          streamSourceUrl: ps5Config.streamSourceUrl,
          streamTitle: ps5Config.streamTitle,
          viewersCount: Math.max(1, viewers.size),
          activePlayer: ap ? { name: maskName(ap.name), remainingSeconds: ap.remainingSeconds } : null,
          queueSummary: queueSummary(true)
        }
      });
    }

    if (req.method === 'POST' && p === '/api/checkout') {
      if (!isSameOrigin(req)) return sendJson(res, 403, { error: 'Origem inválida.' });
      await syncStateFromKv(true);
      if (ps5Config.emergencyOffline) return sendJson(res, 503, { error: 'Sistema desligado em modo de emergência. Tente mais tarde.' });
      if (!user) return sendJson(res, 401, { error: 'login', message: 'Entre com Discord ou Google para continuar.' });
      if (!verifyCsrf(req.headers['x-csrf-token'], user.uid, true)) return sendJson(res, 403, { error: 'csrf', message: 'Sessão expirada. Tente novamente.' });
      if (!checkoutLimiter(user.uid) || !checkoutIpLimiter(ip)) return sendJson(res, 429, { error: 'Muitos pedidos seguidos. Aguarde um pouco.' });

      const pendingCount = [...orders.values()].filter((o) => o.uid === user.uid && o.status === 'pending').length;
      if (pendingCount >= 3) return sendJson(res, 429, { error: 'Você já tem pedidos aguardando pagamento.' });

      const body = await readJson(req);
      const calc = calculateOrder(String(body.packageId || ''), body.includeBump === true, String(body.paymentMethod || 'pix'));
      const orderId = `PG6${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
      const order = {
        orderId,
        createdAt: new Date().toISOString(),
        uid: user.uid,
        userName: user.name,
        userHandle: user.handle,
        userProvider: user.provider,
        status: 'pending',
        ...calc,
        mpPaymentId: null,
        npPaymentId: null,
        pixPayload: '',
        pixQrBase64: null,
        pixSource: null,
        ticketUrl: null,
        cryptoPayAmount: null,
        cryptoPayCurrency: null,
        cryptoExtraId: null,
        cryptoWallet: ''
      };
      // Fora de toda serialização (KV, painel admin): só para o evento de compra.
      Object.defineProperty(order, '_track', { value: trackContext(req), enumerable: false });

      if (order.finalPriceBRL === 0) {
        if (!isAdminUser(user) && (freeTrialUsedUids.has(user.uid) || freeTrialUsedIps.has(ip))) {
          return sendJson(res, 403, { error: 'Você já usou seu teste grátis de 5 minutos. Escolha um plano para continuar jogando!' });
        }
        const alreadyInSession =
          ps5Config.activePlayer?.uid === user.uid || ps5Config.queue.some((q) => q.uid === user.uid);
        if (alreadyInSession) {
          return sendJson(res, 429, { error: 'Você já tem uma sessão ativa ou na fila.' });
        }
        freeTrialUsedUids.add(user.uid);
        freeTrialUsedIps.add(ip);
        order.pixSource = 'free';
        orders.set(orderId, order);
        enqueueOrActivate(order);
        trackEvent(order._track, 'trial', { package: order.packageId, lead: leadId(user.uid) });
        await persistStateToKv();
        return sendJson(res, 200, { ok: true, order: publicOrder(order) });
      }

      if (!order.isCrypto) {
        if (!mpEnabled()) {
          return sendJson(res, 503, { error: 'PIX (Mercado Pago) não está configurado no servidor. Adicione MP_ACCESS_TOKEN no .env.' });
        }
        const mp = await createMercadoPagoPix(req, order, user);
        order.mpPaymentId = mp.mpPaymentId;
        order.pixPayload = mp.pixPayload;
        order.pixQrBase64 = mp.pixQrBase64;
        order.ticketUrl = mp.ticketUrl;
        order.pixSource = 'mercadopago';
      } else {
        if (!npEnabled()) {
          return sendJson(res, 503, { error: 'Crypto (NOWPayments) não está configurado no servidor. Adicione NOWPAYMENTS_API_KEY no .env.' });
        }
        const np = await createNowPaymentsCrypto(req, order);
        order.npPaymentId = np.npPaymentId;
        order.cryptoWallet = np.cryptoWallet;
        order.cryptoPayAmount = np.cryptoPayAmount;
        order.cryptoPayCurrency = np.cryptoPayCurrency;
        order.cryptoNetwork = np.cryptoNetwork;
        order.cryptoExtraId = np.cryptoExtraId;
        order.pixQrBase64 = await generateQrBase64(order.cryptoWallet);
      }

      orders.set(orderId, order);
      trackEvent(order._track, 'checkout', {
        package: order.packageId,
        method: order.paymentMethod,
        value: order.finalPriceBRL,
        lead: leadId(user.uid)
      });
      await persistStateToKv();
      return sendJson(res, 200, { ok: true, order: publicOrder(order) });
    }

    if (req.method === 'GET' && p === '/api/order') {
      if (!user) return sendJson(res, 401, { error: 'login' });
      await syncStateFromKv(false);
      const id = String(url.searchParams.get('id') || '');
      let o = orders.get(id);

      // Rehidrata pedido a partir do token assinado HMAC em caso de reinicialização do servidor
      if (!o) {
        const tok = unsign(url.searchParams.get('ot') || '', 'ord');
        if (tok && tok.id === id && tok.uid === user.uid && consumedOrderIds.has(id)) {
          // Pedido já jogado ou cancelado: não volta a ser "pendente"
          return sendJson(res, 410, { error: 'Este pedido já foi utilizado ou cancelado.' });
        }
        if (tok && tok.id === id && tok.uid === user.uid) {
          const createdMs = Number.isFinite(tok.ca) ? tok.ca : Date.now();
          o = {
            orderId: tok.id,
            createdAt: new Date(createdMs).toISOString(),
            uid: tok.uid,
            userName: tok.un || user.name,
            userHandle: tok.uh || user.handle,
            userProvider: tok.up || user.provider,
            status: 'pending',
            packageId: tok.pkg,
            packageName: tok.pn,
            totalMinutes: tok.tm,
            finalPriceBRL: tok.brl,
            finalUSDT: tok.usdt,
            paymentMethod: tok.pm,
            isCrypto: !!tok.cr,
            pixSource: tok.ps || null,
            mpPaymentId: tok.mpId || null,
            npPaymentId: tok.npId || null,
            pixPayload: '',
            pixQrBase64: null,
            cryptoWallet: '',
            rehydrated: true
          };
          orders.set(id, o);
          if (o.pixSource === 'free') {
            // Concede só o tempo que ainda resta desde a criação, nunca o pacote inteiro de novo
            const leftMin = Math.floor((o.totalMinutes * 60_000 - (Date.now() - createdMs)) / 60_000);
            if (leftMin < 1) o.status = 'completed';
            else {
              o.totalMinutes = leftMin;
              enqueueOrActivate(o);
            }
          }
        }
      }

      if (!o || o.uid !== user.uid) return sendJson(res, 404, { error: 'Pedido não encontrado.' });
      const prevStatus = o.status;
      if (o.isCrypto) await syncNowPaymentsPayment(o);
      else await syncMercadoPagoPayment(o);
      if (o.status === 'pending' && Date.now() - Date.parse(o.createdAt) > 30 * 60_000) {
        o.status = 'expired';
      }
      if (o.status !== prevStatus) await persistStateToKv();
      return sendJson(res, 200, { ok: true, order: publicOrder(o) });
    }

    // Webhook IPN oficial da NOWPayments (confirma Crypto automaticamente)
    if (req.method === 'POST' && p === '/api/webhooks/nowpayments') {
      if (!webhookLimiter(ip)) return sendJson(res, 429, { error: 'rate_limit' });
      if (!CRYPTO_ENABLED || !npEnabled()) return sendJson(res, 200, { ok: true });
      await syncStateFromKv(true);
      const body = await readJson(req).catch(() => ({}));
      if (!verifyNowPaymentsIpn(body, req.headers['x-nowpayments-sig'])) {
        return sendJson(res, 403, { error: 'Assinatura IPN inválida.' });
      }
      const rawNpId = String(body.payment_id || '').trim();
      const npId = /^[a-zA-Z0-9_-]{4,40}$/.test(rawNpId) ? rawNpId : '';
      const target =
        orders.get(String(body.order_id || '')) ||
        (npId ? [...orders.values()].find((o) => o.npPaymentId === npId) : null);
      if (target && target.status === 'pending') {
        if (!target.npPaymentId && npId) target.npPaymentId = npId;
        if (!target.lastNpCheck || Date.now() - target.lastNpCheck >= 2000) {
          target.lastNpCheck = 0;
          await syncNowPaymentsPayment(target);
          await persistStateToKv();
        }
      }
      return sendJson(res, 200, { ok: true });
    }

    // Webhook oficial do Mercado Pago (confirma pagamento instantaneamente)
    if (req.method === 'POST' && p === '/api/webhooks/mercadopago') {
      if (!webhookLimiter(ip)) return sendJson(res, 429, { error: 'rate_limit' });
      if (!mpEnabled()) return sendJson(res, 200, { ok: true });
      const body = await readJson(req).catch(() => ({}));
      const rawMpId = String(body?.data?.id || url.searchParams.get('data.id') || url.searchParams.get('id') || '').trim();
      const mpId = /^\d{4,25}$/.test(rawMpId) ? rawMpId : '';
      if (!verifyMercadoPagoSignature(req, mpId)) {
        return sendJson(res, 403, { error: 'Assinatura Mercado Pago inválida.' });
      }
      await syncStateFromKv(true);
      const hasPending = [...orders.values()].some((o) => o.status === 'pending' && !o.isCrypto);
      if (!hasPending) return sendJson(res, 200, { ok: true });
      if (mpId) {
        let target = [...orders.values()].find((o) => o.mpPaymentId === mpId);
        if (!target) {
          // Consulta na API do MP para pegar external_reference
          try {
            const r = await fetch(`https://api.mercadopago.com/v1/payments/${encodeURIComponent(mpId)}`, {
              headers: { Authorization: `Bearer ${ENV.MP_ACCESS_TOKEN}` },
              signal: AbortSignal.timeout(8000)
            });
            if (r.ok) {
              const mpData = await r.json();
              target = orders.get(String(mpData.external_reference || ''));
              if (target && target.status === 'pending') {
                if (!target.mpPaymentId) target.mpPaymentId = mpId;
                target.lastMpCheck = 0;
                await syncMercadoPagoPayment(target);
                await persistStateToKv();
              }
            }
          } catch (err) {
            console.error('[playgta6] Webhook MP erro:', err.message);
          }
        } else if (target.status === 'pending' && (!target.lastMpCheck || Date.now() - target.lastMpCheck >= 2000)) {
          target.lastMpCheck = 0;
          await syncMercadoPagoPayment(target);
          await persistStateToKv();
        }
      }
      return sendJson(res, 200, { ok: true });
    }

    // Simulação de pagamento: só em modo de teste e só para o dono do pedido
    if (req.method === 'POST' && p === '/api/demo/confirm') {
      if (!isSameOrigin(req)) return sendJson(res, 403, { error: 'Origem inválida.' });
      if (!isDemoMode()) return sendJson(res, 403, { error: 'Modo de teste desativado.' });
      if (!user) return sendJson(res, 401, { error: 'login' });
      if (!verifyCsrf(req.headers['x-csrf-token'], user.uid, true)) return sendJson(res, 403, { error: 'csrf' });
      const body = await readJson(req);
      const o = orders.get(String(body.orderId || ''));
      if (!o || o.uid !== user.uid) return sendJson(res, 404, { error: 'Pedido não encontrado.' });
      enqueueOrActivate(o);
      return sendJson(res, 200, { ok: true, order: publicOrder(o) });
    }

    // ---------------- Admin (exclusivo para os IDs Discord autorizados) ----------------
    if (p.startsWith('/api/admin/')) {
      if (!user) return sendJson(res, 401, { error: 'not_logged_in', message: 'Entre com uma conta Discord autorizada.' });
      if (!isAdminUser(user)) return sendJson(res, 403, { error: 'forbidden', message: 'Sua conta não tem permissão de administrador.' });

      if (req.method === 'GET' && p === '/api/admin/state') {
        await syncStateFromKv(true);
        return sendJson(res, 200, {
          ok: true,
          csrfToken: issueCsrf(user.uid),
          adminUser: { name: user.name, handle: user.handle, avatar: user.avatar },
          ps5Config,
          packagesConfig,
          queueSummary: queueSummary(false),
          orders: [...orders.values()]
            .reverse()
            .slice(0, 60)
            .map(({ pixQrBase64, ...rest }) => rest),
          providers: { discord: providerEnabled('discord'), google: providerEnabled('google') },
          mercadoPago: mpEnabled(),
          mpMode: mpMode(),
          mpPublicKey: ENV.MP_PUBLIC_KEY,
          nowPayments: npEnabled(),
          nowPaymentsIpnConfigured: !!ENV.NOWPAYMENTS_IPN_SECRET,
          demoMode: isDemoMode()
        });
      }

      if (req.method === 'POST') {
        if (!isSameOrigin(req)) return sendJson(res, 403, { error: 'Origem inválida.' });
        if (!adminActionLimiter(user.uid)) return sendJson(res, 429, { error: 'Muitas ações seguidas. Aguarde 1 minuto.' });
        if (!verifyCsrf(req.headers['x-csrf-token'], user.uid, true)) return sendJson(res, 403, { error: 'csrf', message: 'Sessão expirada. Recarregue a página.' });
      }

      if (req.method === 'POST' && p === '/api/admin/save') {
        await syncStateFromKv(true);
        const body = await readJson(req);
        const c = body.ps5Config || {};
        const str = (k, max) => {
          if (typeof c[k] === 'string' && c[k].trim()) ps5Config[k] = clip(c[k], max);
        };
        if (['online', 'busy', 'maintenance'].includes(c.consoleStatus)) ps5Config.consoleStatus = c.consoleStatus;
        if (['youtube', 'twitch', 'hls_webrtc'].includes(c.streamMode)) ps5Config.streamMode = c.streamMode;
        if (['parsec_chiaki', 'webrtc_capture', 'ps_remote_direct'].includes(c.connectionMode)) ps5Config.connectionMode = c.connectionMode;
        if (typeof c.streamSourceUrl === 'string' && c.streamSourceUrl.trim()) {
          if (!isValidHttpsUrl(c.streamSourceUrl, ALLOWED_STREAM_HOSTS)) {
            return sendJson(res, 400, { error: 'URL de stream deve ser HTTPS do YouTube, Twitch ou VDO.Ninja.' });
          }
          ps5Config.streamSourceUrl = clip(c.streamSourceUrl, 400);
        }
        str('streamTitle', 100);
        str('ps5LocalIp', 45);
        const prevPin = ps5Config.remotePlayPin;
        const prevParsec = ps5Config.parsecInviteUrl;
        str('remotePlayPin', 20);
        if (typeof c.parsecInviteUrl === 'string' && c.parsecInviteUrl.trim()) {
          if (!isValidHttpsUrl(c.parsecInviteUrl)) {
            return sendJson(res, 400, { error: 'Link Parsec/WebRTC deve começar com https:// válido.' });
          }
          ps5Config.parsecInviteUrl = clip(c.parsecInviteUrl, 300);
        }
        if (ps5Config.remotePlayPin !== prevPin || ps5Config.parsecInviteUrl !== prevParsec) {
          ps5Config.pinRotationNeeded = false;
        }

        // Mercado Pago & NOWPayments (salvos em memória e persistidos no .env local quando possível)
        const mp = body.mercadoPago || {};
        const np = body.nowPayments || {};
        let envUpdated = false;
        if (typeof mp.publicKey === 'string' && mp.publicKey.trim()) {
          ENV.MP_PUBLIC_KEY = clip(mp.publicKey, 160);
          envUpdated = true;
        }
        if (typeof mp.accessToken === 'string' && mp.accessToken.trim()) {
          ENV.MP_ACCESS_TOKEN = clip(mp.accessToken, 200);
          envUpdated = true;
        }
        if (typeof np.apiKey === 'string' && np.apiKey.trim()) {
          ENV.NOWPAYMENTS_API_KEY = clip(np.apiKey, 200);
          envUpdated = true;
        }
        if (typeof np.ipnSecret === 'string' && np.ipnSecret.trim()) {
          ENV.NOWPAYMENTS_IPN_SECRET = clip(np.ipnSecret, 200);
          envUpdated = true;
        }
        if (envUpdated) {
          try {
            const envPath = path.join(__dirname, '.env');
            let lines = fs.existsSync(envPath) ? fs.readFileSync(envPath, 'utf8').split(/\r?\n/) : [];
            const upsert = (key, val) => {
              const idx = lines.findIndex((l) => l.startsWith(`${key}=`));
              if (idx >= 0) lines[idx] = `${key}=${val}`;
              else lines.push(`${key}=${val}`);
            };
            if (ENV.MP_PUBLIC_KEY) upsert('MP_PUBLIC_KEY', ENV.MP_PUBLIC_KEY);
            if (ENV.MP_ACCESS_TOKEN) upsert('MP_ACCESS_TOKEN', ENV.MP_ACCESS_TOKEN);
            if (ENV.NOWPAYMENTS_API_KEY) upsert('NOWPAYMENTS_API_KEY', ENV.NOWPAYMENTS_API_KEY);
            if (ENV.NOWPAYMENTS_IPN_SECRET) upsert('NOWPAYMENTS_IPN_SECRET', ENV.NOWPAYMENTS_IPN_SECRET);
            fs.writeFileSync(envPath, lines.filter(Boolean).join('\n') + '\n', { encoding: 'utf8', mode: 0o600 });
          } catch {}
        }

        const prices = body.prices || {};
        for (const id of Object.keys(packagesConfig.packages)) {
          const v = prices[id]; // campo vazio chega como null e é ignorado
          const minAllowed = id === 'trial_5m' ? 0 : 0.01;
          if (Number.isFinite(v) && v >= minAllowed && v < 10000) packagesConfig.packages[id].priceBRL = Math.round(v * 100) / 100;
        }
        const bump = prices.bumpPriceBRL;
        if (Number.isFinite(bump) && bump >= 0 && bump < 10000) packagesConfig.bumpPriceBRL = Math.round(bump * 100) / 100;

        if (!ps5Config.emergencyOffline) {
          if (ps5Config.consoleStatus === 'online' && ps5Config.activePlayer) ps5Config.consoleStatus = 'busy';
          advanceQueue();
        }
        await persistStateToKv();
        return sendJson(res, 200, { ok: true });
      }

      if (req.method === 'POST' && p === '/api/admin/action') {
        await syncStateFromKv(true);
        const body = await readJson(req);
        const o = body.orderId ? orders.get(String(body.orderId)) : null;
        switch (body.action) {
          case 'confirm_order':
            if (!o) return sendJson(res, 404, { error: 'Pedido não encontrado.' });
            enqueueOrActivate(o);
            break;
          case 'cancel_order':
            if (!o) return sendJson(res, 404, { error: 'Pedido não encontrado.' });
            if (o.status === 'active') finishActive();
            ps5Config.queue = ps5Config.queue.filter((q) => q.orderId !== o.orderId);
            o.status = 'cancelled';
            markOrderConsumed(o.orderId);
            break;
          case 'kick_player':
            finishActive();
            break;
          case 'add_15m':
            if (ps5Config.activePlayer) ps5Config.activePlayer.remainingSeconds += 15 * 60;
            break;
          case 'log_trial_sale':
            logTrialSale();
            break;
          case 'clear_queue':
            ps5Config.queue.forEach((q) => {
              const qo = orders.get(q.orderId);
              if (qo) qo.status = 'cancelled';
              markOrderConsumed(q.orderId);
            });
            ps5Config.queue = [];
            break;
          case 'emergency_shutdown':
            ps5Config.emergencyOffline = true;
            ps5Config.consoleStatus = 'maintenance';
            if (ps5Config.activePlayer) {
              const ao = orders.get(ps5Config.activePlayer.orderId);
              if (ao) ao.status = 'cancelled';
              ps5Config.activePlayer = null;
            }
            ps5Config.queue.forEach((q) => {
              const qo = orders.get(q.orderId);
              if (qo) qo.status = 'cancelled';
              markOrderConsumed(q.orderId);
            });
            ps5Config.queue = [];
            if (body.stopProcess === true) {
              sendJson(res, 200, { ok: true, stoppingProcess: true });
              setTimeout(() => {
                console.warn('[playgta6] Desligamento de emergência acionado pelo /admin.');
                process.exit(0);
              }, 350);
              return;
            }
            break;
          case 'emergency_restore':
            ps5Config.emergencyOffline = false;
            ps5Config.consoleStatus = 'online';
            break;
          default:
            return sendJson(res, 400, { error: 'Ação inválida.' });
        }
        await persistStateToKv();
        return sendJson(res, 200, { ok: true });
      }

      return sendJson(res, 404, { error: 'Rota não encontrada.' });
    }

    // Depois de todas as rotas do site: um link de parceiro nunca toma o lugar de uma página.
    const partnerSlug = p.replace(/^\/|\/$/g, '').toLowerCase();
    if (ENV.PARTNER_LINKS_URL && (req.method === 'GET' || req.method === 'HEAD') && partnerSlug !== 'admin' && PARTNER_SLUG.test(partnerSlug)) {
      return openPartnerLink(req, res, partnerSlug, ip);
    }

    if (req.method === 'GET' || req.method === 'HEAD') return serveStatic(req, res, p, user);
    return sendJson(res, 405, { error: 'Método não permitido.' });
  } catch (err) {
    console.error('[playgta6] Erro:', err.message);
    const safeErrors = [
      'Payload muito grande',
      'JSON inválido',
      'Selecione um pacote válido.',
      'Erro ao gerar PIX no Mercado Pago. Verifique seu Access Token.',
      'Mercado Pago não retornou o código PIX. Verifique se sua conta tem chave PIX ativa.',
      'Erro ao gerar pagamento Crypto na NOWPayments.'
    ];
    const msg = err.isSafeUserError || safeErrors.includes(err.message) ? err.message : 'Erro ao processar requisição.';
    return sendJson(res, 400, { error: msg });
  }
}

if (require.main === module) {
  const server = http.createServer(handler);
  server.headersTimeout = 10_000;
  server.requestTimeout = 15_000;
  server.keepAliveTimeout = 5_000;
  server.listen(ENV.PORT, () => {
    console.log(`[playgta6] Rodando em http://localhost:${ENV.PORT}`);
    console.log(`  Discord login: ${providerEnabled('discord') ? 'ativo' : 'não configurado'}`);
    console.log(`  Google login:  ${providerEnabled('google') ? 'ativo' : 'não configurado'}`);
    console.log(`  Mercado Pago:  ${mpEnabled() ? 'ativo (PIX automático)' : 'não configurado'}`);
    console.log(`  MP Webhook:    ${ENV.MP_WEBHOOK_SECRET ? 'assinatura verificada' : 'sem segredo (configure MP_WEBHOOK_SECRET)'}`);
    console.log(`  Estado KV:     ${kvEnabled() ? 'Redis/KV compartilhado ativo' : 'memória local'}`);
    console.log(`  NOWPayments:   ${npEnabled() ? 'ativo (Crypto automático)' : 'não configurado'}`);
    console.log(`  Modo de teste: ${isDemoMode() ? 'ligado (botão "simular pagamento")' : 'desligado'}`);
  });
}

module.exports = handler;
