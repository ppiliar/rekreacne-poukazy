# Rekreačné poukazy

Tauri v2 desktopová aplikácia na evidenciu rekreačných a športových poukazov pre zamestnancov.

## Technológie

- **Frontend:** Vue 3 + PrimeVue (Aura theme)
- **Backend:** Rust + Tauri v2
- **Databáza:** SQLite (šifrovaná pomocou ChaCha20-Poly1305 + Argon2)
- **Testovanie:** Vitest + Playwright

## Funkcie

- Evidencia zamestnancov
- Správa rekreačných dokladov (zájazdov)
- Správa športových dokladov (pre deti)
- Sledovanie limitov preplatenia (275 €)
- Reporty (ročné/mesačné, podľa typu dokladu)
- Tlač výpisov
- Tmavý/svetlý režim

## Screenshots

![Zamestnanci](docs/zamestnanci.png)
![Rekreačné doklady](docs/doklady-rekreacne.png)

## Vývoj

### Požiadavky

- [Bun](https://bun.sh/) alebo Node.js
- [Rust](https://rustup.rs/)
- Tauri CLI: `cargo install tauri-cli`

### Spustenie (development)

```bash
bun install
bun run tauri:dev
```

### Testy

```bash
bun run test:unit      # Vitest unit testy
bun run test:e2e       # Playwright E2E testy
```

## Build (Windows release)

```bash
bun install
bun run tauri:build
```

Výstupy:

- `src-tauri/target/release/bundle/nsis/*-setup.exe` (installer)
- `src-tauri/target/release/rekreacne-poukazy.exe` (samotná aplikácia)

### Portable režim databázy

Sú dostupné 2 buildy:

- **Inštalátor / štandardný build** (DB v per-user app data):
  - `bun run tauri:build`
- **Portable build** (DB vedľa `.exe`):
  - `bun run tauri:build:portable` (bez inštalátorov)

Portable build vždy používa databázu `rekredb.db` vedľa spustiteľného súboru.
