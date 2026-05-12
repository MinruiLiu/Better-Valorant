/** Lineup 瞄准图：Electron 写入 `public/assets/uploads`（开发）或 `userData/assets/uploads`（安装版）；预览 URL 与页面协议一致。 */

export function canUseLineupAimImage(): boolean {
  return Boolean(window.electronAPI?.saveLineupAimImage && window.electronAPI?.resolveLineupAimImage)
}

export async function saveLineupAimImageFromFile(
  file: File,
): Promise<{ fileName: string; fileUrl: string } | null> {
  const api = window.electronAPI?.saveLineupAimImage
  if (!api) return null
  const mime = file.type || 'image/png'
  const data = await file.arrayBuffer()
  return api({ data, mime })
}

export async function resolveLineupAimImageUrl(fileName: string): Promise<string | null> {
  const api = window.electronAPI?.resolveLineupAimImage
  if (!api) return null
  return api(fileName)
}

export async function deleteLineupAimImageFile(fileName: string): Promise<boolean> {
  const api = window.electronAPI?.deleteLineupAimImage
  if (!api) return false
  return api(fileName)
}
