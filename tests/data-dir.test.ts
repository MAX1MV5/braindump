import { existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { expect, test } from 'vitest'
import { assertOutsideProjectData } from './support/data-dir'

test('21.5 the shared setup points BRAINDUMP_DATA_DIR at a temporary directory', () => {
  const dir = process.env.BRAINDUMP_DATA_DIR!
  expect(path.dirname(dir)).toBe(path.resolve(tmpdir()))
  expect(existsSync(dir)).toBe(true)
})

test('21.5 the project data directory and paths inside it are rejected', () => {
  const root = path.resolve(import.meta.dirname, '..')
  for (const dir of [path.join(root, 'data'), './data', 'data/backups', 'src/../data']) {
    expect(() => assertOutsideProjectData(dir), dir).toThrow()
  }
  for (const dir of [root, path.join(root, 'database'), path.join(root, 'src', 'data')]) {
    expect(() => assertOutsideProjectData(dir), dir).not.toThrow()
  }
})
