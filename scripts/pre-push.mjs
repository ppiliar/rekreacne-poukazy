import { existsSync } from 'node:fs'
import { spawnSync } from 'node:child_process'

const FORBIDDEN_LOCKFILES = ['package-lock.json', 'yarn.lock', 'pnpm-lock.yaml']

function fail(message) {
  console.error(`\n[pre-push] ${message}`)
  process.exit(1)
}

function run(command, args, label) {
  console.log(`\n[pre-push] ${label}...`)
  const quoteArg = arg => (/[\s"&|<>^()]/.test(arg) ? `"${arg.replace(/"/g, '\\"')}"` : arg)
  const result =
    process.platform === 'win32'
      ? spawnSync([command, ...args].map(quoteArg).join(' '), {
          stdio: 'inherit',
          shell: true
        })
      : spawnSync(command, args, {
          stdio: 'inherit'
        })

  if (result.error) {
    fail(`Failed to run "${command} ${args.join(' ')}": ${result.error.message}`)
  }
  if (result.status !== 0) {
    fail(`${label} failed (exit code ${result.status ?? 1}).`)
  }
}

for (const lockfile of FORBIDDEN_LOCKFILES) {
  if (existsSync(lockfile)) {
    fail(`Unexpected ${lockfile} found. This project uses bun.lock (run "bun install" and remove ${lockfile}).`)
  }
}

run('bun', ['install', '--frozen-lockfile'], 'Verifying bun.lock matches package.json')
run('bun', ['run', 'typecheck'], 'TypeScript typecheck')
run('bun', ['run', 'lint'], 'Oxlint')
run('bun', ['run', 'test:unit'], 'Vitest unit tests')
run(
  'cargo',
  ['clippy', '--locked', '--all-targets', '--manifest-path', 'src-tauri/Cargo.toml', '--', '-D', 'warnings'],
  'Cargo clippy'
)
run('cargo', ['test', '--locked', '--manifest-path', 'src-tauri/Cargo.toml'], 'Cargo unit tests')

if (process.env.PRE_PUSH_E2E === '1') {
  run('bun', ['run', 'test:e2e'], 'Playwright E2E tests')
}

console.log('\n[pre-push] All checks passed.')
