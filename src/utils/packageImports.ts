import fs from 'fs'
import path from 'path'

import { toImportPath } from './path'

// One key of "imports" and one path it names. `specificity` ranks the keys that match a file, as Node.js
// ranks them when it resolves: an exact key first, then the pattern with the most text around its `*`.
interface PackageImportMatcher {
  specificity: number
  match: (absolutePath: string) => string | null
}

const NO_MATCH: PackageImportMatcher = { specificity: -1, match: () => null }

// Extensions a relative import may leave out of a path that a subpath import names with one.
const OMITTABLE_EXTENSIONS = ['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs']

const stripExtension = (filePath: string) => {
  const extension = OMITTABLE_EXTENSIONS.find((candidate) => filePath.endsWith(candidate))
  return extension ? filePath.slice(0, -extension.length) : filePath
}

// The paths a target names: a string, or each string under its conditions or in its fallback array.
const getTargetPaths = (target: unknown): string[] => {
  if (typeof target === 'string') {
    return target.startsWith('./') ? [target] : []
  }
  if (target !== null && typeof target === 'object') {
    return Object.values(target).flatMap(getTargetPaths)
  }
  return []
}

const makeMatcher = (packageDirectory: string, key: string, targetPath: string): PackageImportMatcher => {
  const keyStar = key.indexOf('*')
  const targetStar = targetPath.indexOf('*')

  if ((keyStar === -1) !== (targetStar === -1)) {
    // A pattern key needs a pattern target and a plain key a plain one; Node.js refuses the rest
    return NO_MATCH
  }

  if (keyStar === -1) {
    // `"#config": "./src/config.ts"` matches that file, written with any or no extension, or as its folder's index
    const target = path.resolve(packageDirectory, targetPath)
    const targetWithoutExtension = stripExtension(target)
    const candidates = new Set([target, targetWithoutExtension])
    if (path.basename(targetWithoutExtension) === 'index') {
      candidates.add(path.dirname(targetWithoutExtension))
    }
    return {
      specificity: Number.POSITIVE_INFINITY,
      // An import may name a .ts file with .js, as TypeScript's ESM output wants
      match: (absolutePath) =>
        candidates.has(absolutePath) || candidates.has(stripExtension(absolutePath)) ? key : null,
    }
  }

  // `"#src/*.js": "./src/*.js"`: what the `*` stands for is carried from the path into the specifier
  const prefix =
    path.resolve(packageDirectory, targetPath.slice(0, targetStar)) +
    (targetPath[targetStar - 1] === '/' ? path.sep : '')
  const suffix = targetPath
    .slice(targetStar + 1)
    .split('/')
    .join(path.sep)
  return {
    specificity: prefix.length + suffix.length,
    match: (absolutePath) => {
      if (
        !absolutePath.startsWith(prefix) ||
        !absolutePath.endsWith(suffix) ||
        absolutePath.length < prefix.length + suffix.length
      ) {
        return null
      }
      const middle = toImportPath(absolutePath.slice(prefix.length, absolutePath.length - suffix.length))
      return middle === '' ? null : `${key.slice(0, keyStar)}${middle}${key.slice(keyStar + 1)}`
    },
  }
}

const findPackageJson = (directory: string): string | null => {
  for (let current = directory; ; current = path.dirname(current)) {
    const candidate = path.join(current, 'package.json')
    if (fs.existsSync(candidate)) {
      return candidate
    }
    if (path.dirname(current) === current) {
      return null
    }
  }
}

// Read once per package.json until it changes, since every linted file of a package asks for the same one.
const cache = new Map<string, { mtimeMs: number; matchers: PackageImportMatcher[] }>()

const readMatchers = (packageJsonPath: string): PackageImportMatcher[] => {
  const { mtimeMs } = fs.statSync(packageJsonPath)
  const cached = cache.get(packageJsonPath)
  if (cached?.mtimeMs === mtimeMs) {
    return cached.matchers
  }

  let imports: unknown
  try {
    imports = JSON.parse(fs.readFileSync(packageJsonPath, 'utf8')).imports
  } catch {
    imports = undefined
  }

  const packageDirectory = path.dirname(packageJsonPath)
  const matchers =
    imports !== null && typeof imports === 'object'
      ? Object.entries(imports)
          .filter(([key]) => key.startsWith('#'))
          .flatMap(([key, target]) =>
            getTargetPaths(target).map((targetPath) => makeMatcher(packageDirectory, key, targetPath)),
          )
      : []
  cache.set(packageJsonPath, { mtimeMs, matchers })
  return matchers
}

/**
 * The `#` specifier of the nearest package.json's "imports" that points at `absolutePath`, or null.
 * Where several do, the most specific one; among equals, the first listed.
 * @param fromDirectory The directory of the file being linted, where the search for package.json starts.
 * @param absolutePath The file a relative import points at.
 */
export const findPackageImport = (fromDirectory: string, absolutePath: string) => {
  const packageJsonPath = findPackageJson(fromDirectory)
  if (!packageJsonPath) {
    return null
  }
  let best: { specifier: string; specificity: number } | null = null
  for (const { specificity, match } of readMatchers(packageJsonPath)) {
    const specifier = match(absolutePath)
    if (specifier !== null && (best === null || specificity > best.specificity)) {
      best = { specifier, specificity }
    }
  }
  return best?.specifier ?? null
}
