import fs from 'fs'
import os from 'os'
import path from 'path'

import { findPackageImport, selectPackageImportKey } from '../../src/utils/packageImports'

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

  it('offers a specifier only when Node.js resolves it to the same file', () => {
    writePackageJson(
      {
        '#a/*': './src/*',
        '#a/b/*': './other/*',
        '#a/config': './lib/config.ts',
        '#env/*': { node: './src/node/*', default: './src/browser/*' },
        '#utils': './src/utils/index.ts',
      },
      new Date(2020, 0, 1),
    )
    const find = (...segments: string[]) => findPackageImport(root, path.join(root, ...segments))
    // '#a/b/x' and '#a/config' resolve through the more specific keys, to ./other and ./lib
    expect(find('src', 'b', 'x')).toBeNull()
    expect(find('other', 'x')).toBe('#a/b/x')
    expect(find('src', 'config')).toBeNull()
    expect(find('lib', 'config.ts')).toBe('#a/config')
    // '#env/feat' names a different file under each condition
    expect(find('src', 'browser', 'feat')).toBe('#a/browser/feat')
    // A file beside the folder is not the folder's index
    expect(find('src', 'utils.js')).toBe('#a/utils.js')
    expect(find('src', 'utils')).toBe('#utils')
    expect(find('src', 'utils', 'index.js')).toBe('#utils')
    expect(find('src', 'utils', 'index.jsx')).toBe('#a/utils/index.jsx')
  })

  it('takes a folder for its index only where no file of that name sits beside it', () => {
    writePackageJson({ '#utils': './src/utils/index.ts' }, new Date(2020, 0, 1))
    const folder = path.join(root, 'src', 'utils')
    expect(findPackageImport(root, folder)).toBe('#utils')
    fs.writeFileSync(path.join(root, 'src', 'utils.mjs'), '')
    expect(findPackageImport(root, folder)).toBeNull()
    expect(findPackageImport(root, path.join(folder, 'index'))).toBe('#utils')
  })

  it('offers no specifier that Node.js would read as URL syntax or refuse', () => {
    writePackageJson({ '#src/*': './src/*' }, new Date(2020, 0, 1))
    const find = (...segments: string[]) => findPackageImport(root, path.join(root, 'src', ...segments))
    expect([find('a#b.js'), find('a?b.js'), find('a%20b.js')]).toEqual([null, null, null])
    expect([find('node_modules', 'x.js'), find('Node_Modules', 'x.js')]).toEqual([null, null])
    expect(find('node_modules_x', 'x.js')).toBe('#src/node_modules_x/x.js')
  })

  it('names a .tsx file with .js or .jsx, and a .mts or .cts file with its own build extension', () => {
    writePackageJson(
      { '#view': './src/view.tsx', '#esm': './src/esm.mts', '#cjs': './src/cjs.cts' },
      new Date(2020, 0, 1),
    )
    const find = (name: string) => findPackageImport(root, path.join(root, 'src', name))
    expect([find('view.js'), find('view.jsx'), find('view'), find('view.ts')]).toEqual([
      '#view',
      '#view',
      '#view',
      null,
    ])
    expect([find('esm.mjs'), find('esm.js'), find('cjs.cjs'), find('cjs.js')]).toEqual(['#esm', null, '#cjs', null])
  })

  it('reads one path from conditions only when they all name it and include default', () => {
    writePackageJson(
      {
        '#same': { import: './src/same.ts', default: './src/same.ts' },
        '#nodefault': { import: './src/nodefault.ts', require: './src/nodefault.ts' },
        '#nested': { node: { default: './src/nested.ts' }, default: './src/nested.ts' },
        '#first': [{ default: './src/first.ts' }, './src/second.ts'],
        '#empty': [],
      },
      new Date(2020, 0, 1),
    )
    const find = (name: string) => findPackageImport(root, path.join(root, 'src', name))
    expect(find('same.ts')).toBe('#same')
    expect(find('nodefault.ts')).toBeNull()
    expect(find('nested.ts')).toBe('#nested')
    expect([find('first.ts'), find('second.ts')]).toEqual(['#first', null])
  })

  it('finds no package.json above the file system root', () => {
    expect(findPackageImport(path.parse(root).root, path.join(path.parse(root).root, 'x'))).toBeNull()
  })
})

describe('selectPackageImportKey', () => {
  it.each([
    // An exact key first, even over a longer pattern
    [['#a/*', '#a/x'], '#a/x', '#a/x'],
    // The pattern with the longest text before its `*`
    [['#a/*', '#a/b/*'], '#a/b/x', '#a/b/*'],
    [['#a/b/*', '#a/*'], '#a/b/x', '#a/b/*'],
    // Then the longest key
    [['#a/*', '#a/*.js'], '#a/x.js', '#a/*.js'],
    [['#a/*.js', '#a/*'], '#a/x.js', '#a/*.js'],
    [['#a/*.js', '#a/*'], '#a/x.ts', '#a/*'],
    // The `*` stands for at least one character
    [['#a/*'], '#a/', null],
    [['#a/*.js'], '#a/.js', null],
    // A key with two `*` is no pattern, even for a file whose name has a `*`
    [['#a/*/*'], '#a/x/y', null],
    [['#a/*/*'], '#a/x/*', null],
    [['#a/*'], '#a/*', '#a/*'],
    [['#b/*'], '#a/x', null],
  ])('in %j resolves %s through %s', (keys, specifier, expected) => {
    expect(selectPackageImportKey(keys, specifier)).toBe(expected)
  })
})
