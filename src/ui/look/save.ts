const END: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'video/mp4': 'mp4', 'video/webm': 'webm' }

/** Puts a file in Downloads. The name gets the right ending. */
export async function saveFile(file: Blob, name: string): Promise<void> {
  const url = URL.createObjectURL(file)
  Object.assign(document.createElement('a'), { href: url, download: `${name}.${END[file.type.split(';')[0]] ?? 'jpg'}` }).click()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
  // Chrome drops downloads that start at the same moment
  await new Promise(r => setTimeout(r, 400))
}
