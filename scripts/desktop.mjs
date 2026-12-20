import { readFileSync, writeFileSync, readdirSync } from 'node:fs'
import { build } from 'esbuild'
const notices = ['The Piano Uncle\n' + readFileSync('LICENSE', 'utf8')]
for (const pkg of [
  'react',
  'react-dom',
  'scheduler',
  'lucide-react',
  'zod',
  'better-sqlite3',
  'bindings',
  'file-uri-to-path',
  'electron',
  'tailwindcss',
  '@tonejs/midi',
  'array-flatten',
  'midi-file',
  'vexflow',
  '@fontsource-variable/inter',
  '@fontsource/dm-serif-display',
]) {
  const dir = 'node_modules/' + pkg + '/'
  const file = readdirSync(dir).find((name) => /^LICENSE(\.md|\.txt)?$/i.test(name))
  if (!file) throw Error('Missing license for ' + pkg)
  notices.push(pkg + '\n' + readFileSync(dir + file, 'utf8'))
}
const fonts = 'node_modules/vexflow/licenses/'
for (const file of readdirSync(fonts)) notices.push(file + '\n' + readFileSync(fonts + file, 'utf8'))
writeFileSync('build/ui/notices.txt', notices.join('\n\n'))
await build({
  entryPoints: ['desktop/main.ts', 'desktop/preload.ts'],
  outdir: 'build',
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  outExtension: { '.js': '.cjs' },
  bundle: true,
  external: ['electron', 'better-sqlite3'],
})
