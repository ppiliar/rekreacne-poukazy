# Rekreačné poukazy

Tauri v2 desktopová aplikácia na evidenciu rekreačných a športových poukazov pre zamestnancov.

## Technológie

- **Frontend:** React 19 + TypeScript + Radix UI
- **Backend:** Rust + Tauri v2
- **Databáza:** SQLite (lokálna databáza)
- **Testovanie & kvalita:** Vitest + Playwright + Oxlint + TypeScript (`tsc --noEmit`) + Cargo test & Clippy

## Funkcie

- Evidencia zamestnancov (vrátane podpory kratšieho úväzku a hromadného importu z Excelu/CSV)
- Správa rekreačných dokladov (§ 152a ZP) a príspevkov na športovú činnosť dieťaťa (§ 152b ZP)
- Automatický výpočet 55 % preplatenia a sledovanie ročných limitov (275 € / pomerne krátený limit pri kratšom úväzku)
- Prehľad čerpania podľa roka, rýchle schvaľovanie a filtrovanie čakajúcich dokladov
- Ročné a mesačné reporty s tlačou a exportom do Excelu (`.xlsx`)
- Automatické a manuálne zálohovanie a obnova databázy
- Tmavý/svetlý režim

## Screenshots

![Zamestnanci](docs/zamestnanci.png)
![Rekreačné doklady](docs/doklady-rekreacne.png)

## Vývoj

### Požiadavky

- [Bun](https://bun.sh/) alebo Node.js
- [Rust](https://rustup.rs/)
- Tauri CLI je súčasťou `devDependencies` (`@tauri-apps/cli`)

### Spustenie (development)

```bash
bun install
bun run tauri:dev
```

### Testy a kontrola kódu

```bash
bun run lint                                           # Oxlint kontrola
bun run typecheck                                      # TypeScript kontrola (tsc --noEmit)
bun run test:unit                                      # Vitest unit testy
bun run test:e2e                                       # Playwright E2E testy
cargo test --locked --manifest-path src-tauri/Cargo.toml
cargo clippy --locked --all-targets --manifest-path src-tauri/Cargo.toml -- -D warnings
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

Portable build vždy používa databázu `rekredb.db` vedľa spustiteľného súboru a automatické zálohy ukladá do priečinka `backups/` hneď vedľa nej (takže pri prenesení priečinka alebo USB kľúča zostávajú zálohy spolu s aplikáciou).

Informácie o verzovaní a vydávaní nových verzií nájdete v [RELEASING.md](RELEASING.md).

## Denníky podpory (ladenie vydaných verzií)

Vydané (release) verzie aplikácie zapisujú rotované denníky podpory.

- **Windows (inštalovaná verzia):** `%LOCALAPPDATA%\app.rekreacne-poukazy\logs\support*.log`
- **Portable verzia:** súbory `support*.log` sa ukladajú priamo vedľa portable `.exe`.

Pri riešení problému na počítači používateľa:

1. Požiadajte používateľa, aby problém zopakoval.
2. Pozbierajte súbory z priečinka `logs` aplikácie (`support.log` a staršie rotované súbory).
3. Uveďte aj verziu aplikácie a informáciu, či ide o inštalovanú alebo portable verziu.

## Licencia

[MIT](LICENSE)
