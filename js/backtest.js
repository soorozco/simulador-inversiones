// Motor de backtest: aplica el perfil balanceado a precios históricos reales.

const Backtest = (() => {

  // Dada una fecha y una serie {date: price}, obtiene el precio más reciente <= fecha
  function priceOnOrBefore(series, date) {
    const dates = Object.keys(series).sort();
    let last = null;
    for (const d of dates) {
      if (d <= date) last = series[d];
      else break;
    }
    return last;
  }

  // Serie de FX con forward-fill (para fines de semana / días sin cotización)
  function buildFxDaily(fxMap, allDates) {
    const out = {};
    let last = null;
    for (const d of allDates) {
      if (fxMap[d] != null) last = fxMap[d];
      out[d] = last;
    }
    return out;
  }

  // Ejecuta backtest. Devuelve timeline diaria del portafolio.
  async function run(initialMXN, startDate, endDate, onStatus) {
    onStatus?.("Descargando precios históricos…");

    const assetsToPrice = ASSETS.filter(a => a.source !== "cash");

    // 1) Descargar todas las series (secuencial para no saturar proxies CORS)
    const seriesMap = {};
    const errors = [];
    const sleep = (ms) => new Promise(r => setTimeout(r, ms));

    for (let i = 0; i < assetsToPrice.length; i++) {
      const asset = assetsToPrice[i];
      onStatus?.(`Descargando ${asset.symbol} (${i + 1}/${assetsToPrice.length})…`);
      try {
        if (asset.source === "yahoo") {
          const data = await API.getYahooHistorical(asset.symbol, startDate, endDate);
          seriesMap[asset.symbol] = { series: data.series, currency: data.currency };
        } else if (asset.source === "coingecko") {
          const data = await API.getCoinGeckoHistorical(asset.coingeckoId, startDate, endDate);
          seriesMap[asset.symbol] = { series: data.series, currency: "USD" };
        }
      } catch (e) {
        errors.push({ symbol: asset.symbol, error: e.message });
      }
      await sleep(300);
    }

    // Reintento para los que fallaron
    if (errors.length) {
      const retryList = [...errors];
      errors.length = 0;
      for (const err of retryList) {
        const asset = assetsToPrice.find(a => a.symbol === err.symbol);
        onStatus?.(`Reintentando ${asset.symbol}…`);
        try {
          if (asset.source === "yahoo") {
            const data = await API.getYahooHistorical(asset.symbol, startDate, endDate);
            seriesMap[asset.symbol] = { series: data.series, currency: data.currency };
          } else if (asset.source === "coingecko") {
            const data = await API.getCoinGeckoHistorical(asset.coingeckoId, startDate, endDate);
            seriesMap[asset.symbol] = { series: data.series, currency: "USD" };
          }
        } catch (e) { errors.push({ symbol: asset.symbol, error: e.message }); }
        await sleep(500);
      }
    }

    if (errors.length) {
      onStatus?.(`⚠️ Algunos activos no disponibles: ${errors.map(e => e.symbol).join(", ")}`);
    }

    // 2) Descargar FX USD/MXN histórico
    onStatus?.("Descargando tipo de cambio histórico…");
    const fxMap = await API.getUsdMxnHistorical(startDate, endDate);

    // 3) Construir lista de fechas (días hábiles) del rango
    const allDates = [];
    const start = new Date(startDate);
    const end = new Date(endDate);
    for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
      allDates.push(d.toISOString().slice(0, 10));
    }

    const fxDaily = buildFxDaily(fxMap, allDates);

    // 4) Obtener precios iniciales y calcular cantidades compradas
    onStatus?.("Calculando compra inicial…");
    const startFx = fxDaily[startDate] || Object.values(fxDaily).find(v => v != null) || 20;

    const positions = {}; // symbol -> quantity (MXN)
    let usedCash = 0;

    for (const asset of ASSETS) {
      const allocMXN = initialMXN * asset.weight;
      if (asset.source === "cash") {
        positions[asset.symbol] = allocMXN; // cantidad = MXN, precio = 1
        usedCash += allocMXN;
        continue;
      }
      const s = seriesMap[asset.symbol];
      if (!s) continue;
      const startPrice = priceOnOrBefore(s.series, startDate);
      if (startPrice == null) continue;
      // Precio en MXN al día inicial
      const priceMXN = (s.currency === "MXN") ? startPrice : startPrice * startFx;
      positions[asset.symbol] = allocMXN / priceMXN;
      usedCash += allocMXN;
    }

    // 5) Timeline diaria: valor del portafolio cada día
    onStatus?.("Calculando evolución diaria…");
    const timeline = [];
    for (const date of allDates) {
      const fx = fxDaily[date];
      if (fx == null) continue;
      let totalValue = 0;
      for (const asset of ASSETS) {
        const qty = positions[asset.symbol];
        if (qty == null) continue;
        if (asset.source === "cash") { totalValue += qty; continue; }
        const s = seriesMap[asset.symbol];
        if (!s) continue;
        const p = priceOnOrBefore(s.series, date);
        if (p == null) continue;
        const priceMXN = (s.currency === "MXN") ? p : p * fx;
        totalValue += qty * priceMXN;
      }
      if (totalValue > 0) timeline.push({ date, value: totalValue });
    }

    // 6) Métricas
    if (timeline.length === 0) {
      throw new Error("No se pudo construir la evolución. Verifica fechas y disponibilidad de datos.");
    }

    const final = timeline[timeline.length - 1].value;
    const totalReturn = (final - initialMXN) / initialMXN;
    const years = (new Date(endDate) - new Date(startDate)) / (365.25 * 86400 * 1000);
    const cagr = years > 0 ? Math.pow(final / initialMXN, 1 / years) - 1 : 0;

    // Max drawdown
    let peak = timeline[0].value;
    let maxDD = 0;
    for (const p of timeline) {
      if (p.value > peak) peak = p.value;
      const dd = (p.value - peak) / peak;
      if (dd < maxDD) maxDD = dd;
    }

    // Volatilidad (stddev de retornos diarios, anualizada)
    const returns = [];
    for (let i = 1; i < timeline.length; i++) {
      returns.push((timeline[i].value - timeline[i - 1].value) / timeline[i - 1].value);
    }
    const mean = returns.reduce((a, b) => a + b, 0) / returns.length;
    const variance = returns.reduce((a, b) => a + (b - mean) ** 2, 0) / returns.length;
    const dailyVol = Math.sqrt(variance);
    const annualVol = dailyVol * Math.sqrt(252);

    return {
      timeline,
      initialMXN,
      finalMXN: final,
      totalReturn,
      cagr,
      maxDrawdown: maxDD,
      annualVolatility: annualVol,
      errors,
    };
  }

  return { run };
})();
