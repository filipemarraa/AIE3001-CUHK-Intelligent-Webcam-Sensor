# Changelog

Formato baseado em [Keep a Changelog](https://keepachangelog.com/), versionamento [SemVer](https://semver.org/). A versão descrita aqui é a do pacote `packages/vitals-web`.

## [1.0.0] - não publicada

Primeira versão com a interface congelada para uso por um produto.

### Interface

- `createVitals({ assetsBaseUrl, method })` devolve `start({ video })`, `stop()`, `on(evento, handler)` e `summary()`. Nada é carregado antes de `start`: sem worker, sem câmera, sem requisição de asset.
- Eventos: `estimate` (1 por segundo), `state`, `error` e `diagnostics`.
- Erros: `camera_denied`, `camera_unavailable`, `wasm_failed`, `vision_failed`, `unsupported_browser`.
- `Estimate`: `tMs`, `hrBpm` e `rrRpm` (`null` quando não há medida, nunca um valor inventado), `breathPhase`, `quality` de 0 a 1, `confidence` (`high`, `medium`, `low`, `invalid`), `reason` (`no_face`, `too_much_motion`, `low_light`, `talking`, `warming_up`, `weak_pulse`) e `method`.
- `summary()` informa o método usado pelo motor nas estimativas da sessão.

### Entrega

- `npm run release --workspace packages/vitals-web` monta `packages/vitals-web/dist/` com o módulo compilado, o sensor worker e `dist/assets/` (`engine.wasm`, `wasm_exec.js`, modelos e runtime do MediaPipe, conferidos contra `assets.sha256`). O consumidor copia a pasta para `public/` e passa o diretório de `assets/` em `assetsBaseUrl`. Nenhum recurso vem de CDN.

### Licença

- Apache-2.0 (`LICENSE`, `NOTICE`).
