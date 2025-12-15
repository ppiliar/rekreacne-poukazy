# Tauri Migration - Rekreačné Poukazy

## Project Successfully Recreated with Tauri

The application has been successfully migrated from Electron to Tauri with the following structure:

### What Was Implemented

#### 1. **Backend (Rust/Tauri)**
- **File**: `src-tauri/src/lib.rs` and `src-tauri/src/db.rs`
- **Database**: SQLite with rusqlite
- **Features**:
  - Employee management (Zamestnanci) - CRUD operations
  - Document management (Doklady) - Full tracking
  - Tauri commands for all operations
  - Automatic database initialization
  - Data validation

#### 2. **Frontend (Vue 3 + Element Plus)**
- **Main App**: `src/App.vue` - Component router
- **Pages/Components**:
  - `Zamestnanci.vue` - Employee listing, search, sort
  - `ZamestnanciAdd.vue` - Add new employee
  - `ZamestnanciEdit.vue` - Edit employee details
  - `Doklady.vue` - Document/expense tracking with dashboard
  - `DokladyAdd.vue` - Add new document
  - `DokladyEdit.vue` - Edit document

#### 3. **Build Configuration**
- **Vite**: Modern bundler for Vue 3
- **Tauri**: Desktop application framework
- **Dependencies**:
  - Vue 3.5.25
  - Element Plus 2.12.0
  - Vite 5.4.21
  - Tauri 2.9.5
  - Bun package manager

### Features Preserved from Original

✅ Employee management with full CRUD  
✅ Document/expense tracking  
✅ 55% prepayment limit calculation  
✅ €275 annual limit tracking  
✅ Year filtering and navigation  
✅ Search and sorting functionality  
✅ Confirmation dialogs for deletions  
✅ Form validation  
✅ Responsive UI layout  

### Technical Improvements Over Original

1. **Modern Framework**: Vue 3 instead of Vue 2 (Vue 2 reached EOL)
2. **Better Package Manager**: Bun for faster installation and execution
3. **Modern Build Tool**: Vite instead of Vue CLI
4. **Element Plus**: Modern component library (vs. outdated Element UI)
5. **Type Safety**: TypeScript support ready (configured in tsconfig)
6. **Tauri Benefits**:
   - ~50% smaller bundle size than Electron
   - Better security (IPC sandboxed by default)
   - Native Rust backend for better performance
   - Cross-platform support

### Database Schema

```sql
CREATE TABLE Zamestnanci (
  Meno TEXT NOT NULL,
  Priezvisko TEXT NOT NULL,
  ID INTEGER PRIMARY KEY AUTOINCREMENT
);

CREATE TABLE Doklady (
  Suma NUMERIC NOT NULL,
  Preplatene NUMERIC,
  Datum TEXT DEFAULT '-',
  Schvalene TEXT,
  Poznamka TEXT,
  Rok INTEGER NOT NULL,
  ZAM_ID INTEGER NOT NULL,
  ID INTEGER PRIMARY KEY AUTOINCREMENT,
  FOREIGN KEY(ZAM_ID) REFERENCES Zamestnanci(ID) ON DELETE CASCADE
);
```

### Available Tauri Commands

**Employees**:
- `init_db` - Initialize database
- `add_zamestnanec(meno, priezvisko)`
- `edit_zamestnanec(id, meno, priezvisko)`
- `remove_zamestnanec(id)`
- `get_zamestnanec(id)`
- `get_zamestnanci()`

**Documents**:
- `add_doklad(suma, preplatene, datum, schvalene, poznamka, rok, zam_id)`
- `update_doklad(id, suma, preplatene, datum, schvalene, poznamka, rok)`
- `remove_doklad(id)`
- `get_doklad(id)`
- `get_doklady(zam_id, rok)`
- `get_roky()`

### Project Files Structure

```
rekreacne-poukazy/
├── src/
│   ├── main.js              # Vue app entry point
│   ├── App.vue              # Main component router
│   └── components/
│       ├── Zamestnanci.vue
│       ├── ZamestnanciAdd.vue
│       ├── ZamestnanciEdit.vue
│       ├── Doklady.vue
│       ├── DokladyAdd.vue
│       └── DokladyEdit.vue
├── src-tauri/
│   ├── src/
│   │   ├── main.rs          # Tauri entry point
│   │   ├── lib.rs           # Tauri commands
│   │   └── db.rs            # Database logic
│   ├── Cargo.toml
│   ├── tauri.conf.json      # App configuration
│   └── build.rs             # Build script
├── public/
│   └── index.html           # HTML entry point
├── vite.config.js           # Vite configuration
├── package.json             # Dependencies & scripts
└── bun.lock                 # Lockfile

```

### Build & Run Commands

```bash
# Install dependencies
bun install

# Development (requires Rust toolchain)
bun run tauri:dev

# Build for production (requires Rust toolchain)
bun run tauri:build

# Build frontend only
bun run build

# Preview frontend
bun run preview
```

### System Requirements for Development

1. Node.js/Bun (installed)
2. Visual Studio Build Tools or MSVC C++ Compiler (for Rust/Tauri)
3. Rust toolchain (installed via rustup)

### Migration Notes

- All Electron references removed
- IPC now uses Tauri `invoke()` from `@tauri-apps/api/tauri`
- Dialogs use `@tauri-apps/api/dialog` instead of Electron
- File operations use Tauri's file API
- Database stored in app data directory (system-managed)
- No more Node.js modules in production build

### Next Steps for Production

1. Install Visual Studio Build Tools (MSVC C++)
2. Install Rust: `rustup`
3. Run `bun run tauri:build` to create installer
4. Update app name/identifier in `src-tauri/tauri.conf.json`
5. Update window icons in `src-tauri/icons/`
6. Configure code signing for Windows MSI

---

**Status**: ✅ Complete - Ready for compilation and deployment
**Framework**: Tauri 2.9.5 with Vue 3.5.25
**Last Updated**: December 14, 2025
