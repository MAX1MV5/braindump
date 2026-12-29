import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll } from 'vitest'
import { assertOutsideProjectData } from './support/data-dir'

// Vitest runs this before each test file, so every file gets its own data directory.
const dataDir = mkdtempSync(path.join(tmpdir(), 'braindump-test-'))
assertOutsideProjectData(dataDir)
process.env.BRAINDUMP_DATA_DIR = dataDir

afterAll(() => {
  try {
    rmSync(dataDir, { recursive: true, force: true })
  } catch {
    // Windows cannot delete a database that a test left open; it stays in the temp folder.
  }
})
