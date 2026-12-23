// How a student's uploaded file is shown on the grading page, by its name
// (its type only when the name says nothing).

export type FileKind =
  | "pdf" | "slides" | "word" | "sheet" | "image" | "video" | "audio" | "text" | "zip"
  | "unsupported" // known, but no browser can draw it
  | "unknown"     // looked at first: text is shown, anything else is not

const KINDS: Partial<Record<FileKind, string>> = {
  pdf: "pdf",
  slides: "ppt pptx pptm pps ppsx pot potx odp",
  word: "doc docx docm dot dotx odt rtf",
  sheet: "xls xlsx xlsm xlsb ods csv tsv",
  image: "png jpg jpeg jfif gif webp bmp svg ico avif",
  video: "mp4 webm mov m4v ogv mkv avi 3gp",
  audio: "mp3 wav m4a ogg oga aac flac opus",
  zip: "zip",
  text:
    "txt md markdown log json jsonc xml yml yaml toml ini cfg conf env properties sql psql ddl html htm css scss sass less " +
    "js jsx mjs cjs ts tsx vue svelte py ipynb java kt kts c h cpp cc cxx hpp cs go rs rb php pl r swift scala dart lua " +
    "sh bash zsh bat cmd ps1 gradle cmake dockerfile gitignore gitattributes editorconfig graphql gql prisma proto tex srt vtt",
  unsupported:
    "rar 7z tar gz tgz bz2 xz exe msi dll so dylib bin iso dmg apk aab ipa class jar war o obj pyc psd ai heic heif tif tiff " +
    "mdb accdb sqlite db pbix fig sketch dwg woff woff2 ttf otf eot",
}

const KIND_OF_EXT = new Map<string, FileKind>()
for (const [kind, list] of Object.entries(KINDS)) for (const ext of list!.split(" ")) KIND_OF_EXT.set(ext, kind as FileKind)

/** "Report.PDF" → "pdf"; "Dockerfile" → "dockerfile" */
export const extOf = (name: string): string => (name.split(/[\\/]/).pop() || "").split(".").pop()!.toLowerCase()

export function kindOf(name: string, mime = ""): FileKind {
  const byName = KIND_OF_EXT.get(extOf(name))
  if (byName) return byName
  const m = mime.toLowerCase()
  if (m.includes("pdf")) return "pdf"
  if (m.includes("presentation") || m.includes("powerpoint")) return "slides"
  if (m.includes("wordprocessing") || m.includes("msword")) return "word"
  if (m.includes("spreadsheet") || m.includes("ms-excel")) return "sheet"
  if (m.startsWith("image/")) return "image"
  if (m.startsWith("video/")) return "video"
  if (m.startsWith("audio/")) return "audio"
  if (m.includes("zip") && !m.includes("gzip")) return "zip"
  if (m.startsWith("text/")) return "text"
  return "unknown"
}

const MEDIA_TYPES: Record<string, string> = {
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", jfif: "image/jpeg", gif: "image/gif", webp: "image/webp",
  bmp: "image/bmp", svg: "image/svg+xml", ico: "image/x-icon", avif: "image/avif",
  mp4: "video/mp4", m4v: "video/mp4", mov: "video/quicktime", webm: "video/webm", ogv: "video/ogg", mkv: "video/x-matroska",
  avi: "video/x-msvideo", "3gp": "video/3gpp",
  mp3: "audio/mpeg", wav: "audio/wav", m4a: "audio/mp4", ogg: "audio/ogg", oga: "audio/ogg", aac: "audio/aac", flac: "audio/flac", opus: "audio/ogg",
  pdf: "application/pdf",
}
/** Only types that cannot run anything; every other file stays plain bytes. */
export const mediaTypeOf = (name: string): string => MEDIA_TYPES[extOf(name)] || "application/octet-stream"

export function sizeLabel(bytes: number | null): string {
  if (bytes === null) return ""
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}
