// Gera os módulos TS de src/components/illustrations a partir dos SVGs de design/svg.
// Uso: node scripts/generate-illustrations.mjs
// Cada SVG deve ter um `viewBox` e um único <path d="...">. Saída: um módulo por desenho
// (`export const viewBox`, `export const d`) e `registry.ts` com nomes, proporções e loaders.
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const srcDir = join(root, 'design', 'svg')
const outDir = join(root, 'src', 'components', 'illustrations')
const HEADER = '// Gerado por scripts/generate-illustrations.mjs. Não edite à mão.\n'

// Valida todos os SVGs antes de tocar na saída: um erro não deixa a pasta pela metade.
const entries = []
const modules = []
for (const file of readdirSync(srcDir)
  .filter((f) => f.endsWith('.svg'))
  .sort()) {
  const name = file.replace(/\.svg$/, '')
  const svg = readFileSync(join(srcDir, file), 'utf8')
  const viewBox = /viewBox="([^"]+)"/.exec(svg)?.[1]
  const paths = [...svg.matchAll(/<path\b[^>]*?\sd="([^"]+)"/g)]
  if (!viewBox || paths.length !== 1) {
    throw new Error(`${file}: esperado um viewBox e exatamente um <path d>`)
  }
  const d = paths[0][1].replace(/\s+/g, ' ').trim()
  const [, , w, h] = viewBox.split(/\s+/).map(Number)
  if (!Number.isFinite(w) || !Number.isFinite(h)) {
    throw new Error(`${file}: viewBox inválido (${viewBox})`)
  }
  modules.push({
    name,
    content: `${HEADER}export const viewBox = ${JSON.stringify(viewBox)}\nexport const d = ${JSON.stringify(d)}\n`,
  })
  entries.push({ name, viewBox, w, h })
}

mkdirSync(outDir, { recursive: true })
for (const file of readdirSync(outDir)) {
  if (file.endsWith('.ts')) rmSync(join(outDir, file))
}
for (const { name, content } of modules) writeFileSync(join(outDir, `${name}.ts`), content)

const lines = [
  HEADER.trimEnd(),
  'export const ILLUSTRATION_NAMES = [',
  ...entries.map((e) => `  '${e.name}',`),
  '] as const',
  '',
  'export type IllustrationName = (typeof ILLUSTRATION_NAMES)[number]',
  '',
  '/** Largura e altura do viewBox, para reservar o espaço antes de o desenho carregar. */',
  'export const ILLUSTRATION_SIZES: Record<IllustrationName, { width: number; height: number }> = {',
  ...entries.map((e) => `  '${e.name}': { width: ${e.w}, height: ${e.h} },`),
  '}',
  '',
  'export interface IllustrationData {',
  '  viewBox: string',
  '  d: string',
  '}',
  '',
  '/** Um import dinâmico por desenho: cada um vira um chunk separado. */',
  'export const ILLUSTRATION_LOADERS: Record<IllustrationName, () => Promise<IllustrationData>> = {',
  ...entries.map((e) => `  '${e.name}': () => import('./${e.name}'),`),
  '}',
  '',
]
writeFileSync(join(outDir, 'registry.ts'), lines.join('\n'))
console.log(`${entries.length} ilustrações geradas em ${outDir}`)
