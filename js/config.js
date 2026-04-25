// Definición del perfil balanceado.
// Cada activo tiene: símbolo, nombre, clase, moneda de cotización, % objetivo, y tipo de fuente.
// Suma de weights debe dar 1.00

const ASSETS = [
  // ETFs globales (45%)
  { symbol: "VT",   name: "Vanguard Total World Stock ETF", assetClass: "ETF Global",   currency: "USD", weight: 0.25, source: "yahoo" },
  { symbol: "VOO",  name: "Vanguard S&P 500 ETF",           assetClass: "ETF Global",   currency: "USD", weight: 0.20, source: "yahoo" },

  // Emergentes / Latam (15%)
  { symbol: "EEM",  name: "iShares MSCI Emerging Markets",  assetClass: "ETF Emergentes", currency: "USD", weight: 0.08, source: "yahoo" },
  { symbol: "ILF",  name: "iShares Latin America 40",       assetClass: "ETF Latam",      currency: "USD", weight: 0.07, source: "yahoo" },

  // Bonos (15%)
  { symbol: "AGG",  name: "iShares Core US Aggregate Bond", assetClass: "Bonos",        currency: "USD", weight: 0.10, source: "yahoo" },
  { symbol: "BNDX", name: "Vanguard Total Intl Bond ETF",   assetClass: "Bonos",        currency: "USD", weight: 0.05, source: "yahoo" },

  // Acciones individuales (15%)
  { symbol: "WALMEX.MX",   name: "Walmart de México",       assetClass: "Acciones MX",  currency: "MXN", weight: 0.04, source: "yahoo" },
  { symbol: "FEMSAUBD.MX", name: "FEMSA",                   assetClass: "Acciones MX",  currency: "MXN", weight: 0.03, source: "yahoo" },
  { symbol: "GFNORTEO.MX", name: "Grupo Financiero Banorte", assetClass: "Acciones MX", currency: "MXN", weight: 0.03, source: "yahoo" },
  { symbol: "MSFT", name: "Microsoft",                      assetClass: "Acciones US",  currency: "USD", weight: 0.03, source: "yahoo" },
  { symbol: "AAPL", name: "Apple",                          assetClass: "Acciones US",  currency: "USD", weight: 0.02, source: "yahoo" },

  // Crypto (8%)
  { symbol: "BTC",  name: "Bitcoin",   assetClass: "Crypto",   currency: "USD", weight: 0.05, source: "coingecko", coingeckoId: "bitcoin" },
  { symbol: "ETH",  name: "Ethereum",  assetClass: "Crypto",   currency: "USD", weight: 0.03, source: "coingecko", coingeckoId: "ethereum" },

  // Efectivo (2%)
  { symbol: "MXN",  name: "Efectivo (MXN)", assetClass: "Efectivo", currency: "MXN", weight: 0.02, source: "cash" },
];

// Colores para gráficos (mismos por clase)
const CLASS_COLORS = {
  "ETF Global":    "#3b82f6",
  "ETF Emergentes":"#8b5cf6",
  "ETF Latam":     "#a855f7",
  "Bonos":         "#10b981",
  "Acciones MX":   "#f59e0b",
  "Acciones US":   "#f97316",
  "Crypto":        "#ef4444",
  "Efectivo":      "#64748b",
};

// Validar suma = 1
(function validate() {
  const sum = ASSETS.reduce((a, x) => a + x.weight, 0);
  if (Math.abs(sum - 1) > 0.0001) console.warn("⚠️ Suma de weights ≠ 1:", sum);
})();
