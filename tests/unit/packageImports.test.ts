import fs from 'fs'
import os from 'os'
import path from 'path'

import { findPackageImport } from '../../src/utils/packageImports'

describe('findPackageImport', () => {
  let root: string
  const writePackageJson = (imports: unknown, mtime: Date) => {
    const file = path.join(root, 'package.json')
    fs.writeFileSync(file, JSON.stringify({ name: 'fixture', imports }))
    fs.utimesSync(file, mtime, mtime)
  }

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'preferred-import-'))
    fs.mkdirSync(path.join(root, 'src', 'a'), { recursive: true })
  })

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true })
  })

  it('reads package.json again once it changes', () => {
    const from = path.join(root, 'src', 'a')
    const target = path.join(root, 'src', 'b')

    writePackageJson({ '#src/*': './src/*' }, new Date(2020, 0, 1))
    expect(findPackageImport(from, target)).toBe('#src/b')

    writePackageJson({ '#app/*': './src/*' }, new Date(2021, 0, 1))
    expect(findPackageImport(from, target)).toBe('#app/b')

    writePackageJson({}, new Date(2022, 0, 1))
    expect(findPackageImport(from, target)).toBeNull()
  })

  it('keeps a pattern to its own folder', () => {
    writePackageJson({ '#src/*': './src/*' }, new Date(2020, 0, 1))
    // './src/*' must not match a sibling folder that only starts with "src"
    expect(findPackageImport(root, path.join(root, 'srcx', 'b'))).toBeNull()
    expect(findPackageImport(root, path.join(root, 'src'))).toBeNull()
  })

  it('carries text around the star in both key and target', () => {
    writePackageJson({ '#feature-*.js': './src/features/*/index.js' }, new Date(2020, 0, 1))
    expect(findPackageImport(root, path.join(root, 'src', 'features', 'login', 'index.js'))).toBe('#feature-login.js')
    expect(findPackageImport(root, path.join(root, 'src', 'features', 'login', 'main.js'))).toBeNull()
  })

  it('takes the first key that matches, in the order package.json lists them', () => {
    writePackageJson({ '#first/*': './src/*', '#second/*': './src/*' }, new Date(2020, 0, 1))
    expect(findPackageImport(root, path.join(root, 'src', 'b'))).toBe('#first/b')
  })

  it('skips a package.json that is not valid JSON', () => {
    fs.writeFileSync(path.join(root, 'package.json'), '{ "imports": ')
    expect(findPackageImport(root, path.join(root, 'src', 'b'))).toBeNull()
  })

  it('finds no package.json above the file system root', () => {
    expect(findPackageImport(path.parse(root).root, path.join(path.parse(root).root, 'x'))).toBeNull()
  })
})
