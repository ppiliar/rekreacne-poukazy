# Project Analysis & Tauri Migration Plan

## Project Overview

**Name:** Rekreačné poukazy (Recreation Vouchers Management)

**Current Stack:**
- Frontend: Vue.js 2.6 + Element UI
- Desktop Framework: Electron
- Database: SQLite (better-sqlite3)
- Build Tool: Vue CLI with electron-builder

---

## Current Features

### Core Functionality
1. **Employee Management** (Zamestnanci)
   - Add/Edit/Delete employees
   - Store name and surname
   - Search and sort functionality

2. **Document Management** (Doklady)
   - Track recreation voucher expenses
   - Record amounts, dates, and approval status
   - Calculate prepaid amounts (55% limit)
   - Annual limit tracking (€275 per year)
   - Support for multiple years
   - Export to PDF printing

3. **Data Persistence**
   - SQLite database with two main tables: `Zamestnanci` and `Doklady`
   - Foreign key relationships with cascade deletion
   - User data stored in system app data folder

4. **UI/UX**
   - Form validation
   - Alert notifications (auto-dismissing)
   - Table sorting and filtering
   - Progress indicators
   - Responsive layout

5. **File Operations**
   - Save dialog for file export
   - PDF generation and printing
   - Portable app data folder support

---

## Tauri Migration Plan

### Phase 1: Project Setup

```bash
npm install -g @tauri-apps/cli
npm install -D @tauri-apps/cli @tauri-apps/api
npm run tauri init
```

**Key Configuration:**
- Update tauri.conf.json with app metadata
- Set window dimensions to match current Electron config (900x600)
- Configure build settings

### Phase 2: Backend Refactoring

#### 2.1 Database Migration
**Current:** `src/scripts/db.js` uses better-sqlite3

**Action Items:**
- Move to **Tauri's built-in SQLite** or use [tauri-plugin-sql](https://github.com/tauri-apps/plugins-workspace/tree/v2/plugins/sql)
- Rewrite `src/scripts/db.js` to use Tauri's SQL API
- Create Rust backend module for database operations

**Example Structure:**
```rust
// src-tauri/src/db.rs
use tauri_plugin_sql::{Migration, MigrationBuilder};
```

#### 2.2 File Operations Refactoring
**Current:** `src/scripts/fileUtil.js` uses Node.js fs

**Action Items:**
- Replace Electron `dialog.showSaveDialog()` with `@tauri-apps/api/dialog`
- Replace `fs` operations with `@tauri-apps/api/fs`
- Remove `electron.remote` references

**Example:**
```javascript
import { save } from '@tauri-apps/api/dialog';
import { writeTextFile } from '@tauri-apps/api/fs';
```

#### 2.3 Backend Commands
**Create Rust commands** in `src-tauri/src/main.rs`:

```rust
#[tauri::command]
fn add_employee(name: String, surname: String) -> Result<(), String> {
  // Database operation
}

#[tauri::command]
async fn print_to_pdf(content: String) -> Result<String, String> {
  // PDF generation
}
```

### Phase 3: Frontend Migration

#### 3.1 Remove Electron Dependencies
- Remove `electron` from `package.json`
- Remove `vue-cli-plugin-electron-builder`
- Remove Electron-specific code from:
  - `src/background.js` (entire file)
  - `src/scripts/controller.js` (electron imports)
  - `src/scripts/fileUtil.js` (electron remote)
  - All Vue components (electron ipc calls)

#### 3.2 Add Tauri Dependencies
```json
{
  "dependencies": {
    "@tauri-apps/api": "^1.x.x",
    "@tauri-apps/plugin-sql": "^1.x.x"
  }
}
```

#### 3.3 Update Components

**`src/components/Doklady.vue` - Line with print:**
```javascript
// OLD: const ipc = require('electron').ipcRenderer; ipc.send('print-to-pdf');
// NEW: import { invoke } from '@tauri-apps/api/tauri'; await invoke('print_to_pdf');
```

**`src/components/Zamestnanci.vue` - Delete dialog:**
```javascript
// OLD: const {remote} = require('electron'); remote.dialog.showMessageBox(...)
// NEW: import { ask } from '@tauri-apps/api/dialog'; const result = await ask(...);
```

#### 3.4 Initialize Database
Update `src/main.js`:
```javascript
import { invoke } from '@tauri-apps/api/tauri';

// Initialize DB on app startup
await invoke('init_database');
```

### Phase 4: Build Configuration

#### 4.1 Update `vue.config.js`
```javascript
module.exports = {
  configureWebpack: {
    target: 'web' // Not electron
  }
}
```

#### 4.2 Create/Update tauri.conf.json
```json
{
  "build": {
    "devPath": "http://localhost:8080",
    "frontendDist": "../dist"
  },
  "app": {
    "windows": [{
      "title": "Rekreačné poukazy",
      "width": 900,
      "height": 600
    }]
  }
}
```

#### 4.3 Update Build Scripts in `package.json`
```json
{
  "scripts": {
    "serve": "vue-cli-service serve",
    "build": "vue-cli-service build",
    "tauri": "tauri",
    "tauri:dev": "tauri dev",
    "tauri:build": "tauri build"
  }
}
```

### Phase 5: Testing & Refinement

#### 5.1 Functionality Testing
- [ ] Employee CRUD operations
- [ ] Document CRUD operations
- [ ] Calculations (55% limit, €275 annual limit)
- [ ] Year filtering
- [ ] PDF generation and printing
- [ ] Form validation
- [ ] Search and sorting

#### 5.2 IPC Replacements Checklist
- [ ] Print dialog → Tauri API
- [ ] File save dialog → Tauri API
- [ ] File operations → Tauri API
- [ ] Delete confirmation dialog → Tauri API

### Phase 6: Deployment

#### 6.1 Update CI/CD
- Update `appveyor.yml` for Tauri build process
- Update build artifacts path from `dist_electron` to Tauri output

#### 6.2 Installer Configuration
- Move `build/installer.nsh` logic to Tauri MSI configuration
- Update tauri.conf.json with bundler settings

---

## Migration Benefits

✅ **Smaller bundle size** (~50% reduction)
✅ **Better security** (Tauri uses IPC by default)
✅ **Native Rust backend** (better performance)
✅ **Reduced dependencies** (lighter maintenance)
✅ **Cross-platform** (easier multi-OS support)

---

## File-by-File Action Items

| File | Action |
|------|--------|
| `src/background.js` | **DELETE** - Move logic to Rust |
| `src/scripts/db.js` | **REWRITE** - Use Tauri SQL API |
| `src/scripts/controller.js` | **REFACTOR** - Remove Electron |
| `src/scripts/fileUtil.js` | **REFACTOR** - Use Tauri APIs |
| `src/main.js` | **UPDATE** - Add Tauri initialization |
| All `.vue` components | **REFACTOR** - Remove IPC calls |
| `package.json` | **UPDATE** - Remove Electron deps |
| `vue.config.js` | **SIMPLIFY** - Remove electron-builder |
| `appveyor.yml` | **UPDATE** - Adjust for Tauri |

---

## Estimated Effort

- **Phase 1-2:** 2-3 days (Setup + DB refactoring)
- **Phase 3:** 2-3 days (Frontend migration)
- **Phase 4-5:** 2 days (Build & testing)
- **Phase 6:** 1 day (Deployment setup)

**Total: ~1-1.5 weeks** for experienced developers
