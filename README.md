# Simulador de Inversiones · Perfil Balanceado · MXN

Simulador **100% local** para practicar estrategias de inversión diversificadas sin arriesgar dinero real. Todos los datos se guardan en tu navegador (localStorage). No se envían a ningún servidor.

## Cómo correrlo

### Opción A — Doble clic (más simple)
Abre `index.html` con Chrome, Edge, Firefox o Safari.
> Algunas APIs funcionan mejor desde un servidor local. Si ves errores de "CORS" al cargar precios, usa la Opción B.

### Opción B — Servidor local (recomendado)
Abre la terminal en esta carpeta y ejecuta **uno** de estos:

```bash
# Si tienes Python 3 (Mac ya lo trae)
python3 -m http.server 8000

# Si tienes Node.js
npx serve .
```

Luego abre http://localhost:8000 en tu navegador.

### Opción C — GitHub Pages (público)
1. Sube esta carpeta a un repo de GitHub.
2. En el repo: Settings → Pages → Source: `main` / root.
3. Tu simulador estará en `https://<tu-usuario>.github.io/<repo>/`.

## Cómo usar

1. **Operar** → "Aplicar perfil balanceado" con $50,000 MXN.
2. **Resumen** → ve tu portafolio y el valor en tiempo real.
3. **Backtest** → prueba qué habría pasado en los últimos 3–5 años.
4. **Configuración** → exporta/importa tu portafolio como backup.

## Perfil Balanceado

| Clase | Activos | % |
|---|---|---|
| ETFs globales | VT, VOO | 45% |
| Emergentes / Latam | EEM, ILF | 15% |
| Bonos | AGG, BNDX | 15% |
| Acciones individuales | WALMEX, FEMSA, GFNORTE, MSFT, AAPL | 15% |
| Crypto | BTC, ETH | 8% |
| Efectivo | MXN | 2% |

**Objetivo:** 8–10% anual. **Drawdown esperado máx:** ~25%.

## Fuentes de datos

- **Crypto:** CoinGecko (gratis, sin API key)
- **Acciones/ETFs:** Yahoo Finance vía proxy CORS público
- **FX USD/MXN:** Frankfurter.app (Banco Central Europeo)

## Seguridad

- No hay conexión con bancos ni brokers reales.
- No se guardan contraseñas ni credenciales.
- Todo el estado vive en `localStorage` de tu navegador.
- Puedes exportar/importar el portafolio como backup JSON.

## Disclaimer

Simulador educativo. No constituye asesoría financiera. Los resultados simulados no garantizan resultados reales. Las asignaciones propuestas son de referencia — consulta a un asesor certificado antes de invertir dinero real.
