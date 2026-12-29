import path from 'node:path'

const projectDataDir = path.resolve(import.meta.dirname, '../../data')

/** Throws when `dir` resolves to the project's `./data` or to a path inside it. */
export function assertOutsideProjectData(dir: string): void {
  const fromData = path.relative(projectDataDir, path.resolve(dir))
  const outside =
    fromData === '..' || fromData.startsWith(`..${path.sep}`) || path.isAbsolute(fromData)
  if (!outside) throw new Error(`Tests must not use the project data directory: ${dir}`)
}
