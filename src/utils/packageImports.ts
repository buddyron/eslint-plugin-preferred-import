import fs from 'fs'
import path from 'path'

import { toImportPath } from './path'

// One key of "imports" with the path it names. `match` gives the specifier that names a file through
// this key, and `specificity` ranks the keys that name the same file: an exact key first, then the
// pattern whose target pins down the most of the path.
interface PackageImportMatcher {
  key: string
  specificity: number
  match: (absolutePath: string) => string | null
}

// Extensions a relative import may leave out of a path that a subpath import names with one.
const OMITTABLE_EXTENSIONS = ['.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs']

// The extensions an import may name a TypeScript file with, as its ESM output wants.
const IMPORT_EXTENSIONS: Record<string, string[]> = {
  '.ts': ['.js'],
  '.tsx': ['.js', '.jsx'],
  '.mts': ['.mjs'],
  '.cts': ['.cjs'],
}

const splitExtension = (filePath: string) => {
  const extension = OMITTABLE_EXTENSIONS.find((candidate) => filePath.endsWith(candidate)) ?? ''
  return { stem: filePath.slice(0, filePath.length - extension.length), extension }
}

/**
 * The one path a target names whatever the conditions, or null: for a package, an exclusion (null), or
 * conditions that name different paths, since which one applies depends on who resolves it.
 * Conditions name one path only when every condition names it and `default` is among them.
 * Of an array, Node.js takes the first entry that resolves, which is the first one when it is a path.
 */
const getTargetPath = (target: unknown): string | null => {
  if (typeof target === 'string') {
    return target.startsWith('./') ? target : null
  }
  if (Array.isArray(target)) {
    return getTargetPath(target[0])
  }
  if (target !== null && typeof target === 'object') {
    const paths = Object.values(target).map(getTargetPath)
    return 'default' in target && paths.every((targetPath) => targetPath === paths[0]) ? paths[0] : null
  }
  return null
}

const makeMatcher = (packageDirectory: string, key: string, targetPath: string): PackageImportMatcher | null => {
  const keyStar = key.indexOf('*')
  const targetStar = targetPath.indexOf('*')

  if ((keyStar === -1) !== (targetStar === -1)) {
    // A pattern key needs a pattern target and a plain key a plain one; Node.js refuses the rest
    return null
  }

  if (keyStar === -1) {
    // `"#config": "./src/config.ts"` names that file, with its extension, without one, with the extension
    // its build gives it (.js), or as its folder when it is an index file
    const target = path.resolve(packageDirectory, targetPath)
    const { stem, extension } = splitExtension(target)
    const names = new Set([target, stem, ...(IMPORT_EXTENSIONS[extension] ?? []).map((other) => stem + other)])
    const folder = path.basename(stem) === 'index' ? path.dirname(stem) : null
    return {
      key,
      specificity: Number.POSITIVE_INFINITY,
      match: (absolutePath) => {
        if (absolutePath === folder) {
          // `../utils` is the file utils.ts where there is one, not the folder's index
          return OMITTABLE_EXTENSIONS.some((other) => fs.existsSync(folder + other)) ? null : key
        }
        return names.has(absolutePath) ? key : null
      },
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
    key,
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
      // Node.js reads `#`, `?` and `%` in a specifier as URL syntax, and refuses a node_modules segment
      if (
        middle === '' ||
        /[#?%]/.test(middle) ||
        middle.split('/').some((part) => part.toLowerCase() === 'node_modules')
      ) {
        return null
      }
      return `${key.slice(0, keyStar)}${middle}${key.slice(keyStar + 1)}`
    },
  }
}

/**
 * The key Node.js resolves `specifier` through: the key equal to it, else the pattern key that matches
 * it with the longest text before its `*`, then the longest such key, then the first listed.
 */
export const selectPackageImportKey = (keys: readonly string[], specifier: string): string | null => {
  if (keys.includes(specifier)) {
    return specifier
  }
  let best: string | null = null
  for (const key of keys) {
    const star = key.indexOf('*')
    if (
      star === -1 ||
      star !== key.lastIndexOf('*') ||
      specifier.length < key.length ||
      !specifier.startsWith(key.slice(0, star)) ||
      !specifier.endsWith(key.slice(star + 1))
    ) {
      continue
    }
    if (best === null || star > best.indexOf('*') || (star === best.indexOf('*') && key.length > best.length)) {
      best = key
    }
  }
  return best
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

interface PackageImports {
  keys: string[]
  matchers: PackageImportMatcher[]
}

// Read once per package.json until it changes, since every linted file of a package asks for the same one.
const cache = new Map<string, { mtimeMs: number; packageImports: PackageImports }>()

const readPackageImports = (packageJsonPath: string): PackageImports => {
  const { mtimeMs } = fs.statSync(packageJsonPath)
  const cached = cache.get(packageJsonPath)
  if (cached?.mtimeMs === mtimeMs) {
    return cached.packageImports
  }

  let imports: unknown
  try {
    imports = JSON.parse(fs.readFileSync(packageJsonPath, 'utf8')).imports
  } catch {
    imports = undefined
  }

  const packageDirectory = path.dirname(packageJsonPath)
  const entries =
    imports !== null && typeof imports === 'object'
      ? Object.entries(imports).filter(([key]) => key.startsWith('#'))
      : []
  const packageImports = {
    keys: entries.map(([key]) => key),
    matchers: entries.flatMap(([key, target]) => {
      const targetPath = getTargetPath(target)
      const matcher = targetPath === null ? null : makeMatcher(packageDirectory, key, targetPath)
      return matcher ? [matcher] : []
    }),
  }
  cache.set(packageJsonPath, { mtimeMs, packageImports })
  return packageImports
}

/**
 * The `#` specifier of the nearest package.json's "imports" that names `absolutePath`, or null.
 * A specifier counts only when Node.js resolves it through the key it came from, so a more specific key
 * or an exclusion never sends it to another file. Where several count, the most specific; among
 * equals, the first listed.
 * @param fromDirectory The directory of the file being linted, where the search for package.json starts.
 * @param absolutePath The file a relative import points at.
 */
export const findPackageImport = (fromDirectory: string, absolutePath: string) => {
  const packageJsonPath = findPackageJson(fromDirectory)
  if (!packageJsonPath) {
    return null
  }
  const { keys, matchers } = readPackageImports(packageJsonPath)
  let best: { specifier: string; specificity: number } | null = null
  for (const { key, specificity, match } of matchers) {
    const specifier = match(absolutePath)
    if (
      specifier !== null &&
      selectPackageImportKey(keys, specifier) === key &&
      (best === null || specificity > best.specificity)
    ) {
      best = { specifier, specificity }
    }
  }
  return best?.specifier ?? null
}
