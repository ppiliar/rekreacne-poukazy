[![Build status](https://ci.appveyor.com/api/projects/status/uhy8hmr1a01rgd08?svg=true)](https://ci.appveyor.com/project/ppiliar/rekreacne-poukazy)
[![Quality Gate Status](https://sonarcloud.io/api/project_badges/measure?project=ppiliar_rekreacne-poukazy&metric=alert_status)](https://sonarcloud.io/dashboard?id=ppiliar_rekreacne-poukazy)

# Rekreačné-poukazy

Electron aplikácia na evidenciu preplatených rekreačných poukazov 

## Tauri (aktuálna verzia)

### Build (Windows release)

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

Portable build vždy používa databázu `rekredb.db` vedľa spustiteľného súboru (v priečinku, kde je `.exe`).

Portable build zámerne preskakuje generovanie `msi/nsis` bundle (výstup je iba `src-tauri/target/release/rekreacne-poukazy.exe`).

## Screenshots

![Zamestnanci](docs/rekre.png)
![Doklady](docs/rekre1.png)
## Project setup
```
npm install
```

### Compiles and hot-reloads for development
```
npm run electron:serve
```

### Compiles and minifies for production
```
npm run electron:build
```

## Pre-built binary for windows
You can download pre-build binary [here](https://github.com/ppiliar/rekreacne-poukazy/releases/tag/v0.1.2)

### Customize configuration
See [Configuration Reference](https://cli.vuejs.org/config/).
