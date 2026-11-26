// Gerado por scripts/generate-illustrations.mjs. Não edite à mão.
export const ILLUSTRATION_NAMES = [
  'gato-camera',
  'gato-chapeu-mala',
  'gato-dormindo-mala',
  'gato-globo',
  'gato-janela-aviao',
  'gato-mochila-mapa',
  'gato-passaporte',
  'gato-placas',
  'gato-praia-coco',
  'icone-camera',
  'icone-cidade',
  'icone-farol',
  'icone-igreja',
  'icone-mapa',
  'icone-montanha',
  'icone-praia',
] as const

export type IllustrationName = (typeof ILLUSTRATION_NAMES)[number]

/** Largura e altura do viewBox, para reservar o espaço antes de o desenho carregar. */
export const ILLUSTRATION_SIZES: Record<IllustrationName, { width: number; height: number }> = {
  'gato-camera': { width: 253, height: 325 },
  'gato-chapeu-mala': { width: 276, height: 370 },
  'gato-dormindo-mala': { width: 376, height: 328 },
  'gato-globo': { width: 288, height: 310 },
  'gato-janela-aviao': { width: 262, height: 335 },
  'gato-mochila-mapa': { width: 299, height: 357 },
  'gato-passaporte': { width: 323, height: 356 },
  'gato-placas': { width: 329, height: 345 },
  'gato-praia-coco': { width: 382, height: 371 },
  'icone-camera': { width: 185, height: 147 },
  'icone-cidade': { width: 194, height: 157 },
  'icone-farol': { width: 220, height: 185 },
  'icone-igreja': { width: 141, height: 172 },
  'icone-mapa': { width: 202, height: 185 },
  'icone-montanha': { width: 238, height: 153 },
  'icone-praia': { width: 209, height: 176 },
}

export interface IllustrationData {
  viewBox: string
  d: string
}

/** Um import dinâmico por desenho: cada um vira um chunk separado. */
export const ILLUSTRATION_LOADERS: Record<IllustrationName, () => Promise<IllustrationData>> = {
  'gato-camera': () => import('./gato-camera'),
  'gato-chapeu-mala': () => import('./gato-chapeu-mala'),
  'gato-dormindo-mala': () => import('./gato-dormindo-mala'),
  'gato-globo': () => import('./gato-globo'),
  'gato-janela-aviao': () => import('./gato-janela-aviao'),
  'gato-mochila-mapa': () => import('./gato-mochila-mapa'),
  'gato-passaporte': () => import('./gato-passaporte'),
  'gato-placas': () => import('./gato-placas'),
  'gato-praia-coco': () => import('./gato-praia-coco'),
  'icone-camera': () => import('./icone-camera'),
  'icone-cidade': () => import('./icone-cidade'),
  'icone-farol': () => import('./icone-farol'),
  'icone-igreja': () => import('./icone-igreja'),
  'icone-mapa': () => import('./icone-mapa'),
  'icone-montanha': () => import('./icone-montanha'),
  'icone-praia': () => import('./icone-praia'),
}
