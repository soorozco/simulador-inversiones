// Capa de API. Todas las llamadas devuelven precios en USD o MXN según la moneda del activo.
// Las conversiones a MXN se hacen en portfolio.js usando el tipo de cambio actual.

const API = (() => {
  // Proxies CORS públicos (en orden de preferencia). Se rotan hasta que uno responda.
  const CORS_PROXIES = [
    (url) => `https://corsproxy.io/?${encodeURIComponent(url)}`,
    (url) => `https://api.allorigins.win/raw?url=${encodeURIComponent(url)}`,
    (url) => `https://api.codetabs.com/v1/proxy/?quest=${encodeURIComponent(url)}`,
    (url) => `https://proxy.cors.sh/${url}`,
    (url) => `https://thingproxy.freeboard.io/fetch/${url}`,
  ];

  const sleep = (ms) => new Promise(r => setTimeout(r, ms));

  async function fetchWithProxy(url, { retries = 2, timeoutMs = 8000 } = {}) {
    const tryFetch = async (u) => {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), timeoutMs);
      try {
        const r = await fetch(u, { signal: ctrl.signal });
        if (r.ok) return r;
        throw new Error("HTTP " + r.status);
      } finally { clearTimeout(timer); }
    };

    // Intento directo
    try { return await tryFetch(url); } catch (e) { /* cae a proxies */ }

    // Rotar proxies con reintentos
    let lastErr = null;
    for (let attempt = 0; attempt < retries; attempt++) {
      for (const proxy of CORS_PROXIES) {
        try { return await tryFetch(proxy(url)); }
        catch (e) { lastErr = e; }
      }
      if (attempt < retries - 1) await sleep(500 * (attempt + 1));
    }
    throw new Error("No se pudo obtener datos de " + url + (lastErr ? " ("+lastErr.message+")" : ""));
  }

  // ---------- Tipo de cambio USD/MXN ----------
  let fxCache = { rate: null, ts: 0 };
  async function getUsdMxn() {
    const now = Date.now();
    if (fxCache.rate && now - fxCache.ts < 5 * 60 * 1000) return fxCache.rate;
    try {
      const r = await fetch("https://api.frankfurter.app/latest?from=USD&to=MXN");
      const j = await r.json();
      const rate = j.rates.MXN;
      fxCache = { rate, ts: now };
      return rate;
    } catch (e) {
      // fallback: exchangerate-api
      try {
        const r = await fetch("https://open.er-api.com/v6/latest/USD");
        const j = await r.json();
        const rate = j.rates.MXN;
        fxCache = { rate, ts: now };
        return rate;
      } catch (e2) {
        console.error("No se pudo obtener USD/MXN:", e2);
        return 20; // fallback estimado
      }
    }
  }

  async function getUsdMxnHistorical(startDate, endDate) {
    // Retorna {date: rate} para cada día
    const url = `https://api.frankfurter.app/${startDate}..${endDate}?from=USD&to=MXN`;
    const r = await fetch(url);
    const j = await r.json();
    const out = {};
    for (const [d, rates] of Object.entries(j.rates)) out[d] = rates.MXN;
    return out;
  }

  // ---------- Yahoo Finance (acciones / ETFs) ----------
  async function getYahooQuote(symbol) {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=5d`;
    const r = await fetchWithProxy(url);
    const j = await r.json();
    const result = j?.chart?.result?.[0];
    if (!result) throw new Error("Sin datos para " + symbol);
    const price = result.meta.regularMarketPrice;
    const currency = result.meta.currency;
    return { symbol, price, currency, timestamp: Date.now() };
  }

  async function getYahooHistorical(symbol, startDate, endDate) {
    const p1 = Math.floor(new Date(startDate).getTime() / 1000);
    const p2 = Math.floor(new Date(endDate).getTime() / 1000) + 86400;
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?period1=${p1}&period2=${p2}&interval=1d`;
    const r = await fetchWithProxy(url);
    const j = await r.json();
    const result = j?.chart?.result?.[0];
    if (!result) throw new Error("Sin datos históricos para " + symbol);
    const timestamps = result.timestamp || [];
    const closes = result.indicators?.quote?.[0]?.close || [];
    const series = {};
    for (let i = 0; i < timestamps.length; i++) {
      if (closes[i] == null) continue;
      const date = new Date(timestamps[i] * 1000).toISOString().slice(0, 10);
      series[date] = closes[i];
    }
    return { symbol, series, currency: result.meta.currency };
  }

  // ---------- CoinGecko (crypto) ----------
  async function getCoinGeckoPrice(ids) {
    // ids: array de coingecko ids
    const url = `https://api.coingecko.com/api/v3/simple/price?ids=${ids.join(",")}&vs_currencies=usd`;
    const r = await fetch(url);
    const j = await r.json();
    return j; // {bitcoin:{usd:XXX}, ...}
  }

  async function getCoinGeckoHistorical(id, startDate, endDate) {
    const from = Math.floor(new Date(startDate).getTime() / 1000);
    const to = Math.floor(new Date(endDate).getTime() / 1000);
    const url = `https://api.coingecko.com/api/v3/coins/${id}/market_chart/range?vs_currency=usd&from=${from}&to=${to}`;
    const r = await fetch(url);
    if (!r.ok) throw new Error("CoinGecko error: " + r.status);
    const j = await r.json();
    const series = {};
    for (const [ts, price] of (j.prices || [])) {
      const date = new Date(ts).toISOString().slice(0, 10);
      series[date] = price; // queda el último precio del día
    }
    return { id, series };
  }

  // ---------- Función unificada ----------
  // Devuelve precio en MXN para un activo
  async function getPriceMXN(asset) {
    if (asset.source === "cash") return 1; // 1 MXN = 1 MXN
    const fx = await getUsdMxn();
    if (asset.source === "coingecko") {
      const data = await getCoinGeckoPrice([asset.coingeckoId]);
      const usd = data[asset.coingeckoId]?.usd;
      if (!usd) throw new Error("Sin precio para " + asset.symbol);
      return usd * fx;
    }
    if (asset.source === "yahoo") {
      const q = await getYahooQuote(asset.symbol);
      if (q.currency === "MXN" || asset.currency === "MXN") return q.price;
      return q.price * fx;
    }
    throw new Error("Fuente desconocida: " + asset.source);
  }

  // Obtiene todos los precios. Crypto en paralelo (1 sola petición) + acciones secuenciales para no saturar proxies.
  async function getAllPricesMXN(assets, onProgress) {
    const results = {};
    const errors = [];
    const fx = await getUsdMxn();

    // 1) Crypto: una sola llamada multi-moneda
    const cryptoAssets = assets.filter(a => a.source === "coingecko");
    if (cryptoAssets.length) {
      try {
        onProgress?.("Obteniendo precios de crypto…");
        const ids = cryptoAssets.map(a => a.coingeckoId);
        const data = await getCoinGeckoPrice(ids);
        for (const a of cryptoAssets) {
          const usd = data[a.coingeckoId]?.usd;
          if (usd) results[a.symbol] = usd * fx;
          else errors.push({ symbol: a.symbol, error: "sin precio en CoinGecko" });
        }
      } catch (e) {
        for (const a of cryptoAssets) errors.push({ symbol: a.symbol, error: e.message });
      }
    }

    // 2) Efectivo
    for (const a of assets.filter(a => a.source === "cash")) results[a.symbol] = 1;

    // 3) Acciones/ETFs: secuencial con delay (reduce rate-limit de proxies)
    const stockAssets = assets.filter(a => a.source === "yahoo");
    for (let i = 0; i < stockAssets.length; i++) {
      const a = stockAssets[i];
      onProgress?.(`Obteniendo ${a.symbol} (${i + 1}/${stockAssets.length})…`);
      try {
        const q = await getYahooQuote(a.symbol);
        results[a.symbol] = (q.currency === "MXN" || a.currency === "MXN") ? q.price : q.price * fx;
      } catch (e) {
        errors.push({ symbol: a.symbol, error: e.message });
      }
      await sleep(250); // pausa entre peticiones
    }

    // 4) Reintento de los que fallaron (una vez más)
    if (errors.length) {
      onProgress?.(`Reintentando ${errors.length} activos…`);
      const retryList = [...errors];
      errors.length = 0;
      for (const err of retryList) {
        const a = assets.find(x => x.symbol === err.symbol);
        if (!a || a.source !== "yahoo") { errors.push(err); continue; }
        try {
          const q = await getYahooQuote(a.symbol);
          results[a.symbol] = (q.currency === "MXN" || a.currency === "MXN") ? q.price : q.price * fx;
        } catch (e) {
          errors.push({ symbol: a.symbol, error: e.message });
        }
        await sleep(400);
      }
    }

    return { prices: results, errors };
  }

  return {
    getUsdMxn,
    getUsdMxnHistorical,
    getYahooQuote,
    getYahooHistorical,
    getCoinGeckoPrice,
    getCoinGeckoHistorical,
    getPriceMXN,
    getAllPricesMXN,
  };
})();
