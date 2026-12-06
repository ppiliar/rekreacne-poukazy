# Rekreačné poukazy

Tauri v2 desktopová aplikácia na evidenciu rekreačných a športových poukazov pre zamestnancov.

## Technológie

- **Frontend:** Vue 3 + TypeScript + PrimeVue (Aura theme)
- **Backend:** Rust + Tauri v2
- **Databáza:** SQLite (lokálna databáza)
- **Testovanie & kvalita:** Vitest + Playwright + Oxlint + vue-tsc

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

### Testy a kontrola kódu

```bash
bun run lint           # Oxlint kontrola
bun run typecheck      # vue-tsc kontrola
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

Portable build vždy používa databázu `rekredb.db` vedľa spustiteľného súboru a automatické zálohy ukladá do priečinka `backups/` hneď vedľa nej (takže pri prenesení priečinka alebo USB kľúča zostávajú zálohy spolu s aplikáciou).

### Zálohovanie a obnova databázy

Aplikácia chráni dáta troma nezávislými vrstvami zálohovania do podpriečinka `backups/` vedľa súboru `rekredb.db`:

1. **Denné automatické zálohy:** pri prvom spustení v daný deň (ak databáza obsahuje dáta) sa vytvorí konzistentná záloha `backups/rekredb-auto-YYYY-MM-DD.db` (uchováva sa posledných 5 denných záloh).
2. **Automatické zálohy pred migráciou:** pred aktualizáciou schémy databázy na novšiu verziu sa vytvorí záloha `backups/rekredb-pre-v*-from-v*-*.db` (uchovávajú sa posledné 3 zálohy).
3. **Manuálny export a obnova:** v hlavnom prehľade zamestnancov cez menu **Záloha** je možné:
   - **Exportovať zálohu** do ľubovoľného umiestnenia (napr. na externý disk alebo sieťový priečinok) pomocou `VACUUM INTO`,
   - **Obnoviť zo zálohy** po overení integrity SQLite súboru a prítomnosti tabuliek (`Zamestnanci`, `Doklady`, `SportDoklady`). Pred prepísaním aktuálnej databázy sa automaticky vytvorí bezpečnostná záloha `backups/rekredb-pre-restore-*.db` (uchovávajú sa posledné 3 zálohy).

See [RELEASING.md](RELEASING.md) for version bumping and publishing releases.

## Support logs (release debugging)

The app writes rotating support logs in release builds.

- **Windows (installed build):** `%LOCALAPPDATA%\\app.rekreacne-poukazy\\logs\\support*.log`
- **Portable build:** `support*.log` is written next to the portable `.exe`.

For troubleshooting from a user machine:

1. Ask the user to reproduce the issue.
2. Collect files from the app `logs` folder (`support.log` and rotated files).
3. Also include app version and whether they use installer or portable build.

## License

[MIT](LICENSE)
