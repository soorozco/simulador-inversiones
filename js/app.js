// Lógica principal de UI.

const App = (() => {
  let state = Portfolio.load();
  let currentPrices = {};
  let allocationChart = null;
  let classChart = null;
  let backtestChart = null;

  // ---------- Helpers ----------
  const fmtMXN = (n) => "$" + Number(n).toLocaleString("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const fmtPct = (n) => (n >= 0 ? "+" : "") + n.toFixed(2) + "%";
  const qs = (s) => document.querySelector(s);
  const qsa = (s) => document.querySelectorAll(s);

  function pnlClass(n) { return n > 0 ? "positive" : n < 0 ? "negative" : "neutral"; }

  // ---------- Tabs ----------
  function initTabs() {
    qsa(".tab-btn").forEach(btn => {
      btn.addEventListener("click", () => switchTab(btn.dataset.tab));
    });
  }
  function switchTab(tab) {
    qsa(".tab-btn").forEach(b => b.classList.toggle("active", b.dataset.tab === tab));
    qsa(".tab-content").forEach(c => c.classList.add("hidden"));
    qs("#tab-" + tab).classList.remove("hidden");
    if (tab === "resumen") renderDashboard();
    if (tab === "config") renderConfigAssets();
  }

  // ---------- Dashboard ----------
  async function renderDashboard() {
    state = Portfolio.load();

    if (Portfolio.isEmpty(state)) {
      qs("#empty-state").classList.remove("hidden");
      qs("#dashboard").classList.add("hidden");
      qs("#header-value").textContent = "—";
      qs("#header-pnl").textContent = "—";
      return;
    }

    qs("#empty-state").classList.add("hidden");
    qs("#dashboard").classList.remove("hidden");

    // Si no tenemos precios aún, obtenerlos
    if (Object.keys(currentPrices).length === 0) {
      await refreshPrices();
    } else {
      renderPositions();
    }
  }

  async function refreshPrices() {
    const btn = qs("#btn-refresh");
    btn.disabled = true;
    const origText = "↻ Actualizar precios";
    // Solo pedir precios para los activos que realmente tenemos en el portafolio
    const ownedSymbols = new Set(Object.keys(state.positions));
    const assetsToPrice = ASSETS.filter(a => ownedSymbols.has(a.symbol));
    const { prices, errors } = await API.getAllPricesMXN(assetsToPrice, (msg) => {
      btn.textContent = msg;
    });
    currentPrices = prices;
    btn.disabled = false;
    btn.textContent = origText;
    renderPositions();

    // El aviso lo actualiza renderPositions según stalePositions reales
    const v = Portfolio.valuate(state, currentPrices);
    if (v.stalePositions > 0) {
      qs("#last-update").textContent = `⚠️ ${v.stalePositions} activo(s) sin precio actual — ${new Date().toLocaleTimeString("es-MX")}`;
    } else {
      qs("#last-update").textContent = "Actualizado " + new Date().toLocaleTimeString("es-MX");
    }
  }

  function renderPositions() {
    const v = Portfolio.valuate(state, currentPrices);

    // Header + stats
    qs("#header-value").textContent = fmtMXN(v.totalValue);
    const pnlText = `${v.totalPnl >= 0 ? "▲" : "▼"} ${fmtMXN(Math.abs(v.totalPnl))} (${fmtPct(v.totalPnlPct)})`;
    qs("#header-pnl").textContent = pnlText;
    qs("#header-pnl").className = "text-sm " + pnlClass(v.totalPnl);

    qs("#stat-invested").textContent = fmtMXN(v.totalCost);
    qs("#stat-current").textContent = fmtMXN(v.totalValue);
    qs("#stat-pnl").textContent = fmtMXN(v.totalPnl);
    qs("#stat-pnl").className = "text-lg font-bold " + pnlClass(v.totalPnl);
    qs("#stat-return").textContent = fmtPct(v.totalPnlPct);
    qs("#stat-return").className = "text-lg font-bold " + pnlClass(v.totalPnl);

    // Tabla de posiciones
    const tbody = qs("#positions-body");
    tbody.innerHTML = "";
    const sorted = [...v.positions].sort((a, b) => (b.valueMXN || 0) - (a.valueMXN || 0));
    for (const p of sorted) {
      const pct = v.totalValue > 0 ? p.valueMXN / v.totalValue * 100 : 0;
      const staleBadge = p.priceStale ? ' <span title="Sin precio actual — usando costo" class="text-amber-500">⚠</span>' : '';
      const tr = document.createElement("tr");
      if (p.priceStale) tr.classList.add("bg-amber-50");
      tr.innerHTML = `
        <td class="p-2 font-semibold">${p.symbol}${staleBadge}<div class="text-xs text-slate-500 font-normal">${p.asset?.name || ""}</div></td>
        <td class="p-2"><span class="text-xs px-2 py-0.5 rounded" style="background:${CLASS_COLORS[p.asset?.assetClass] || "#ccc"}22;color:${CLASS_COLORS[p.asset?.assetClass] || "#333"}">${p.asset?.assetClass || "?"}</span></td>
        <td class="p-2 text-right">${p.quantity.toFixed(6)}</td>
        <td class="p-2 text-right ${p.priceStale ? 'text-slate-400 italic' : ''}">${fmtMXN(p.priceMXN)}</td>
        <td class="p-2 text-right font-medium ${p.priceStale ? 'text-slate-400 italic' : ''}">${fmtMXN(p.valueMXN)}</td>
        <td class="p-2 text-right ${pnlClass(p.pnl)}">${p.priceStale ? '<span class="text-slate-400">—</span>' : fmtMXN(p.pnl) + " (" + fmtPct(p.pnlPct) + ")"}</td>
        <td class="p-2 text-right">${pct.toFixed(1)}%</td>
      `;
      tbody.appendChild(tr);
    }

    renderCharts(v);
    renderHistory();
  }

  function renderCharts(v) {
    // Allocation por símbolo
    const symbolData = v.positions.filter(p => p.valueMXN > 0);
    const symbolLabels = symbolData.map(p => p.symbol);
    const symbolValues = symbolData.map(p => p.valueMXN);
    const symbolColors = symbolData.map(p => CLASS_COLORS[p.asset?.assetClass] || "#999");

    if (allocationChart) allocationChart.destroy();
    allocationChart = new Chart(qs("#chart-allocation"), {
      type: "doughnut",
      data: { labels: symbolLabels, datasets: [{ data: symbolValues, backgroundColor: symbolColors }] },
      options: { plugins: { legend: { position: "right", labels: { font: { size: 11 } } } } }
    });

    // Por clase
    const byClass = {};
    for (const p of symbolData) {
      const c = p.asset?.assetClass || "?";
      byClass[c] = (byClass[c] || 0) + p.valueMXN;
    }
    const classLabels = Object.keys(byClass);
    const classValues = Object.values(byClass);
    const classColors = classLabels.map(c => CLASS_COLORS[c] || "#999");

    if (classChart) classChart.destroy();
    classChart = new Chart(qs("#chart-class"), {
      type: "doughnut",
      data: { labels: classLabels, datasets: [{ data: classValues, backgroundColor: classColors }] },
      options: { plugins: { legend: { position: "right", labels: { font: { size: 11 } } } } }
    });
  }

  function renderHistory() {
    const tbody = qs("#history-body");
    tbody.innerHTML = "";
    const history = [...state.history].reverse();
    for (const h of history.slice(0, 100)) {
      const tr = document.createElement("tr");
      const typeLabel = h.type === "buy" ? "Compra" : "Venta";
      const typeColor = h.type === "buy" ? "text-emerald-600" : "text-red-600";
      tr.innerHTML = `
        <td class="p-2 text-xs">${new Date(h.date).toLocaleString("es-MX")}</td>
        <td class="p-2 ${typeColor} font-medium">${typeLabel}</td>
        <td class="p-2">${h.symbol}</td>
        <td class="p-2 text-right">${h.quantity.toFixed(6)}</td>
        <td class="p-2 text-right">${fmtMXN(h.priceMXN)}</td>
        <td class="p-2 text-right font-medium">${fmtMXN(h.totalMXN)}</td>
      `;
      tbody.appendChild(tr);
    }
  }

  // ---------- Operar ----------
  function initOperar() {
    // Poblar dropdown de activos
    const sel = qs("#manual-asset");
    for (const a of ASSETS) {
      const opt = document.createElement("option");
      opt.value = a.symbol;
      opt.textContent = `${a.symbol} — ${a.name}`;
      sel.appendChild(opt);
    }

    qs("#btn-apply-profile").addEventListener("click", async () => {
      const amount = parseFloat(qs("#initial-amount").value);
      if (!amount || amount < 100) { alert("Monto inválido"); return; }
      if (!Portfolio.isEmpty(state) && !confirm("Ya tienes posiciones. ¿Sumar otra ronda de compras?")) return;

      const logEl = qs("#apply-log");
      logEl.classList.remove("hidden");
      logEl.innerHTML = "Ejecutando…";
      qs("#btn-apply-profile").disabled = true;

      try {
        const logs = await Portfolio.applyProfile(state, amount, (msg) => {
          logEl.innerHTML = msg;
        });
        logEl.innerHTML = logs.map(l => `<div>${l}</div>`).join("");
        state = Portfolio.load();
        currentPrices = {};
        await refreshPrices();
        alert("✅ Perfil balanceado aplicado. Ve a la pestaña Resumen.");
      } catch (e) {
        logEl.innerHTML += `<div class="text-red-600">❌ Error: ${e.message}</div>`;
      } finally {
        qs("#btn-apply-profile").disabled = false;
      }
    });

    qs("#btn-reset").addEventListener("click", () => {
      if (!confirm("¿Borrar todas las posiciones y empezar de cero?")) return;
      Portfolio.reset();
      state = Portfolio.empty();
      currentPrices = {};
      renderDashboard();
      qs("#apply-log").classList.add("hidden");
      alert("Portafolio reiniciado.");
    });

    qs("#btn-manual-execute").addEventListener("click", async () => {
      const sym = qs("#manual-asset").value;
      const action = qs("#manual-action").value;
      const amountMXN = parseFloat(qs("#manual-amount").value);
      if (!amountMXN || amountMXN <= 0) { alert("Monto inválido"); return; }
      const asset = ASSETS.find(a => a.symbol === sym);
      if (!asset) return;

      const logEl = qs("#manual-log");
      logEl.classList.remove("hidden");
      logEl.innerHTML = "Obteniendo precio…";

      try {
        const price = await API.getPriceMXN(asset);
        const quantity = amountMXN / price;
        state = Portfolio.load();
        if (action === "buy") {
          Portfolio.buy(state, asset, quantity, price);
          logEl.innerHTML = `✅ Compra: ${quantity.toFixed(6)} ${sym} @ ${fmtMXN(price)} = ${fmtMXN(amountMXN)}`;
        } else {
          Portfolio.sell(state, asset, quantity, price);
          logEl.innerHTML = `✅ Venta: ${quantity.toFixed(6)} ${sym} @ ${fmtMXN(price)} = ${fmtMXN(amountMXN)}`;
        }
        Portfolio.save(state);
        currentPrices = {};
        await refreshPrices();
      } catch (e) {
        logEl.innerHTML = `❌ ${e.message}`;
      }
    });

    qs("#btn-go-operar").addEventListener("click", () => switchTab("operar"));
    qs("#btn-refresh").addEventListener("click", refreshPrices);
  }

  // ---------- Backtest ----------
  function initBacktest() {
    // Default: 3 años atrás hasta hoy
    const today = new Date().toISOString().slice(0, 10);
    const threeYearsAgo = new Date();
    threeYearsAgo.setFullYear(threeYearsAgo.getFullYear() - 3);
    qs("#bt-start").value = threeYearsAgo.toISOString().slice(0, 10);
    qs("#bt-end").value = today;

    qs("#btn-run-backtest").addEventListener("click", async () => {
      const amount = parseFloat(qs("#bt-amount").value);
      const start = qs("#bt-start").value;
      const end = qs("#bt-end").value;
      if (!amount || !start || !end) { alert("Datos incompletos"); return; }
      if (new Date(start) >= new Date(end)) { alert("La fecha inicial debe ser antes de la final"); return; }

      const statusEl = qs("#bt-status");
      qs("#btn-run-backtest").disabled = true;
      qs("#bt-results").classList.add("hidden");

      try {
        const result = await Backtest.run(amount, start, end, (msg) => {
          statusEl.textContent = msg;
        });
        statusEl.textContent = result.errors.length
          ? `Completado. Activos omitidos: ${result.errors.map(e => e.symbol).join(", ")}`
          : "✅ Backtest completado.";
        renderBacktestResults(result);
      } catch (e) {
        statusEl.textContent = "❌ Error: " + e.message;
      } finally {
        qs("#btn-run-backtest").disabled = false;
      }
    });
  }

  function renderBacktestResults(r) {
    qs("#bt-results").classList.remove("hidden");
    qs("#bt-final").textContent = fmtMXN(r.finalMXN);
    qs("#bt-return").textContent = fmtPct(r.totalReturn * 100);
    qs("#bt-return").className = "text-lg font-bold " + pnlClass(r.totalReturn);
    qs("#bt-cagr").textContent = fmtPct(r.cagr * 100);
    qs("#bt-cagr").className = "text-lg font-bold " + pnlClass(r.cagr);
    qs("#bt-drawdown").textContent = fmtPct(r.maxDrawdown * 100);
    qs("#bt-drawdown").className = "text-lg font-bold negative";
    qs("#bt-vol").textContent = (r.annualVolatility * 100).toFixed(2) + "%";

    const labels = r.timeline.map(p => p.date);
    const values = r.timeline.map(p => p.value);

    if (backtestChart) backtestChart.destroy();
    backtestChart = new Chart(qs("#chart-backtest"), {
      type: "line",
      data: {
        labels,
        datasets: [{
          label: "Valor del portafolio (MXN)",
          data: values,
          borderColor: "#4f46e5",
          backgroundColor: "rgba(79,70,229,0.1)",
          fill: true,
          tension: 0.1,
          pointRadius: 0,
        }]
      },
      options: {
        scales: {
          x: { ticks: { maxTicksLimit: 10, font: { size: 10 } } },
          y: { ticks: { callback: v => "$" + (v / 1000).toFixed(0) + "k" } }
        },
        plugins: { legend: { display: false } }
      }
    });
  }

  // ---------- Config ----------
  function renderConfigAssets() {
    const tbody = qs("#config-assets-body");
    tbody.innerHTML = "";
    for (const a of ASSETS) {
      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td class="p-2 font-semibold">${a.symbol}</td>
        <td class="p-2">${a.name}</td>
        <td class="p-2">${a.assetClass}</td>
        <td class="p-2">${a.currency}</td>
        <td class="p-2 text-right">${(a.weight * 100).toFixed(1)}%</td>
      `;
      tbody.appendChild(tr);
    }
  }

  function initConfig() {
    qs("#btn-export").addEventListener("click", () => {
      const data = JSON.stringify(Portfolio.load(), null, 2);
      const blob = new Blob([data], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `portafolio-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
    });

    qs("#file-import").addEventListener("change", (e) => {
      const f = e.target.files[0];
      if (!f) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const data = JSON.parse(reader.result);
          if (!data.positions || !data.history) throw new Error("Formato inválido");
          Portfolio.save(data);
          state = data;
          currentPrices = {};
          alert("✅ Portafolio importado.");
          renderDashboard();
        } catch (err) {
          alert("❌ Error importando: " + err.message);
        }
      };
      reader.readAsText(f);
    });

    qs("#btn-reset-all").addEventListener("click", () => {
      if (!confirm("⚠️ ¿Borrar TODO? Esto elimina el portafolio del navegador permanentemente.")) return;
      Portfolio.reset();
      state = Portfolio.empty();
      currentPrices = {};
      alert("Todo borrado.");
      renderDashboard();
    });
  }

  // ---------- Init ----------
  function init() {
    initTabs();
    initOperar();
    initBacktest();
    initConfig();
    renderDashboard();
  }

  document.addEventListener("DOMContentLoaded", init);

  return { refreshPrices };
})();
