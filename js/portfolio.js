// Gestión de estado del portafolio. Persiste en localStorage.

const Portfolio = (() => {
  const STORAGE_KEY = "sim_portfolio_v1";

  // Estructura:
  // {
  //   positions: { "VT": { quantity: 10.5, avgCostMXN: 250 }, ... },
  //   history: [{ date, type, symbol, quantity, priceMXN, totalMXN }],
  //   initialInvested: 0,
  //   createdAt: iso,
  // }

  function empty() {
    return { positions: {}, history: [], initialInvested: 0, createdAt: null };
  }

  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return empty();
      return JSON.parse(raw);
    } catch (e) {
      console.error("Error cargando portafolio:", e);
      return empty();
    }
  }

  function save(state) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  function reset() {
    localStorage.removeItem(STORAGE_KEY);
  }

  function isEmpty(state) {
    return Object.keys(state.positions).length === 0 && state.history.length === 0;
  }

  // Registrar compra
  function buy(state, asset, quantity, priceMXN) {
    const sym = asset.symbol;
    const totalMXN = quantity * priceMXN;
    const existing = state.positions[sym];
    if (existing) {
      const newQty = existing.quantity + quantity;
      const newCost = (existing.quantity * existing.avgCostMXN + totalMXN) / newQty;
      state.positions[sym] = { quantity: newQty, avgCostMXN: newCost };
    } else {
      state.positions[sym] = { quantity, avgCostMXN: priceMXN };
    }
    state.history.push({
      date: new Date().toISOString(),
      type: "buy",
      symbol: sym,
      quantity,
      priceMXN,
      totalMXN,
    });
    state.initialInvested += totalMXN;
    if (!state.createdAt) state.createdAt = new Date().toISOString();
    return totalMXN;
  }

  // Registrar venta
  function sell(state, asset, quantity, priceMXN) {
    const sym = asset.symbol;
    const pos = state.positions[sym];
    if (!pos || pos.quantity < quantity) {
      throw new Error("No tienes suficiente " + sym + " para vender");
    }
    const totalMXN = quantity * priceMXN;
    pos.quantity -= quantity;
    if (pos.quantity < 0.00000001) delete state.positions[sym];
    state.history.push({
      date: new Date().toISOString(),
      type: "sell",
      symbol: sym,
      quantity,
      priceMXN,
      totalMXN,
    });
    return totalMXN;
  }

  // Aplicar perfil balanceado: compra cada activo según su weight usando el monto dado
  async function applyProfile(state, totalMXN, onProgress) {
    const log = [];
    const assetsToPrice = ASSETS.filter(a => a.source !== "cash");

    if (onProgress) onProgress("Obteniendo precios del mercado...");
    const { prices, errors } = await API.getAllPricesMXN(assetsToPrice, onProgress);

    for (const err of errors) {
      log.push(`⚠️ No se pudo obtener precio de ${err.symbol}: ${err.error}`);
    }

    let spent = 0;
    for (const asset of ASSETS) {
      const allocation = totalMXN * asset.weight;
      if (asset.source === "cash") {
        // Efectivo: se "compra" como MXN a precio 1
        Portfolio.buy(state, asset, allocation, 1);
        log.push(`💵 Efectivo: $${fmt(allocation)} MXN`);
        spent += allocation;
        continue;
      }
      const priceMXN = prices[asset.symbol];
      if (!priceMXN) {
        log.push(`❌ ${asset.symbol}: omitido (sin precio)`);
        continue;
      }
      const quantity = allocation / priceMXN;
      Portfolio.buy(state, asset, quantity, priceMXN);
      log.push(`✅ ${asset.symbol}: ${quantity.toFixed(6)} @ $${fmt(priceMXN)} = $${fmt(allocation)} MXN`);
      spent += allocation;
    }
    log.push(`━━━━━━━━━━━━━━━━━━━━━━━`);
    log.push(`Total invertido: $${fmt(spent)} MXN`);
    save(state);
    return log;
  }

  // Calcula valores actuales dados precios actuales.
  // Si un activo no tiene precio actual, se usa el costo promedio como fallback
  // (para que los totales siempre cuadren).
  function valuate(state, prices) {
    const positions = [];
    let totalValue = 0;
    let totalCost = 0;
    let stalePositions = 0;
    for (const [sym, pos] of Object.entries(state.positions)) {
      const asset = ASSETS.find(a => a.symbol === sym);
      const livePrice = asset?.source === "cash" ? 1 : prices[sym];
      const costMXN = pos.avgCostMXN * pos.quantity;
      let valueMXN, pnl, pnlPct, priceStale = false, priceMXN;

      if (livePrice == null) {
        // Sin precio actual: usamos costo como valor, P&L = 0
        priceMXN = pos.avgCostMXN;
        valueMXN = costMXN;
        pnl = 0;
        pnlPct = 0;
        priceStale = true;
        stalePositions++;
      } else {
        priceMXN = livePrice;
        valueMXN = pos.quantity * livePrice;
        pnl = valueMXN - costMXN;
        pnlPct = costMXN > 0 ? (pnl / costMXN) * 100 : 0;
      }

      positions.push({
        symbol: sym, asset, quantity: pos.quantity, priceMXN,
        valueMXN, costMXN, pnl, pnlPct, priceStale
      });
      totalValue += valueMXN;
      totalCost += costMXN;
    }
    return {
      positions,
      totalValue,
      totalCost,
      totalPnl: totalValue - totalCost,
      totalPnlPct: totalCost > 0 ? ((totalValue - totalCost) / totalCost) * 100 : 0,
      stalePositions,
    };
  }

  function fmt(n) {
    return n.toLocaleString("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  return { load, save, reset, isEmpty, buy, sell, applyProfile, valuate, empty };
})();
