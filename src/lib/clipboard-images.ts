/**
 * Imagens da área de transferência (print, cópia de imagem), na ordem em que aparecem.
 * Prefere `files`; só consulta `items` quando `files` não traz imagem.
 */
export function imagesFromClipboard(data: DataTransfer | null): File[] {
  if (!data) return []
  const files = Array.from(data.files).filter((file) => file.type.startsWith('image/'))
  if (files.length > 0) return files
  const fromItems: File[] = []
  for (const item of Array.from(data.items)) {
    if (item.kind === 'file' && item.type.startsWith('image/')) {
      const file = item.getAsFile()
      if (file) fromItems.push(file)
    }
  }
  return fromItems
}
