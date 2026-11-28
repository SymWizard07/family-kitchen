import { mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const publicDir = join(root, 'public')
const outDir = join(publicDir, 'icons')
const svgPath = join(publicDir, 'app-icon.svg')
const ICON_BG = '#1a0f0a'

mkdirSync(outDir, { recursive: true })

const svg = readFileSync(svgPath)

async function png(size, outPath) {
  await sharp(svg).resize(size, size).png().toFile(outPath)
}

await png(180, join(publicDir, 'apple-touch-icon.png'))
await png(180, join(outDir, 'apple-touch-icon.png'))
await png(32, join(publicDir, 'favicon.png'))
await png(192, join(outDir, 'icon-192.png'))
await png(512, join(outDir, 'icon-512.png'))

const maskableSvg = Buffer.from(`<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" fill="${ICON_BG}"/>
  <g transform="translate(256 256) scale(0.72) translate(-256 -256)">
    ${readFileSync(svgPath, 'utf8').replace(/<\/?svg[^>]*>/g, '')}
  </g>
</svg>`)

await sharp(maskableSvg).resize(512, 512).png().toFile(join(outDir, 'icon-512-maskable.png'))

writeFileSync(join(publicDir, 'favicon.svg'), readFileSync(svgPath))
console.log('PWA icons generated')
