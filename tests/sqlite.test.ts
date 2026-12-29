import path from 'node:path'
import Database from 'better-sqlite3'
import { expect, test } from 'vitest'

test('19.1 SQLite finds a Thai substring through an FTS5 trigram table', () => {
  const db = new Database(path.join(process.env.BRAINDUMP_DATA_DIR!, 'trigram.sqlite'))
  try {
    db.exec("CREATE VIRTUAL TABLE notes USING fts5(body, tokenize = 'trigram')")
    const sentence = 'เราเขียนการทดสอบระบบทุกวัน'
    db.prepare('INSERT INTO notes (body) VALUES (?)').run(sentence)

    const search = db.prepare('SELECT body FROM notes WHERE notes MATCH ?').pluck()
    expect(search.all('"ทดสอบ"')).toEqual([sentence])
    expect(search.all('"ทดลอง"')).toEqual([])
  } finally {
    db.close()
  }
})

test('19.6 better-sqlite3 loads the binary shipped in the package, not a local compile', () => {
  new Database(':memory:').close()

  const { sharedObjects } = process.report.getReport() as { sharedObjects: string[] }
  const prebuild = path.join('better-sqlite3', 'prebuilds', `${process.platform}-${process.arch}.node`)
  expect(sharedObjects.filter((file) => file.endsWith(prebuild))).toHaveLength(1)
})
