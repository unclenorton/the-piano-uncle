import { memo, useLayoutEffect, useRef } from 'react'
// Seeded woodcut-style miniature covers and wide landscapes.
const palettes = [
  ['#f1ebd9', '#e48256', '#c7cbb8', '#95aea1', '#648e89', '#385f5e', '#163e3b'],
  ['#f5dbbf', '#bd5835', '#ecb584', '#d68860', '#a75337', '#753a2a', '#402c29'],
  ['#e7e4d7', '#eab573', '#b0c4c6', '#819fab', '#547488', '#345068', '#172f43'],
  ['#f0ddb3', '#f9ebbe', '#dfb76a', '#c68c40', '#996530', '#764326', '#432d20'],
  ['#e8e2e9', '#dd967a', '#c3bacc', '#958ba7', '#6b698d', '#514a67', '#30263e'],
  ['#e2e6cb', '#c97546', '#c3cda3', '#9eae70', '#73854a', '#475c33', '#263e24'],
]
export const Landscape = memo(function Landscape({
  seed,
  wide = false,
}: {
  seed: number
  wide?: boolean
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => {
    const canvas = ref.current!,
      c = canvas.getContext('2d')!
    const W = wide ? 1060 : 250,
      H = 250
    const scale = wide ? 2 : 0.7
    canvas.width = W * scale
    canvas.height = H * scale
    c.scale(scale, scale)
    const pal = palettes[seed % palettes.length]
    let state = seed + 205
    function r() {
      state = (state * 16807) % 2147483647
      return state / 2147483647
    }
    const fill = (col: string) => (c.fillStyle = col)
    const poly = (points: number[][], col: string) => {
      fill(col)
      c.beginPath()
      for (const [x, y] of points) c.lineTo(x, y)
      c.closePath()
      c.fill()
    }
    fill(pal[0])
    c.fillRect(0, 0, W, H)
    const sunX = wide ? W * 0.726 : 75 + r() * 95
    fill(pal[1])
    c.beginPath()
    c.arc(sunX, wide ? 83 : 80, wide ? 47 : 48, 0, Math.PI * 2)
    c.fill()
    for (let i = 0; i < 60; i++) {
      c.globalAlpha = 0.35 * r()
      fill('#fff9e5')
      c.fillRect(r() * W, 40 + r() * 100, r() * 155, 1 + r() * 2)
    }
    c.globalAlpha = 1
    const pine = (x: number, y: number, h: number, color: string) => {
      poly(
        [
          [x - h * 0.018, y],
          [x, y - h],
          [x + h * 0.018, y],
        ],
        color,
      )
      for (let i = 0; i < 40; i++) {
        const depth = 0.03 + r() * 0.9,
          yy = y - (1 - depth) * h,
          b = (i % 2 ? 1 : -1) * h * (0.025 + 0.16 * depth) * (0.38 + r() * 0.62)
        poly(
          [
            [x, yy - h * 0.075],
            [x + b, yy + h * 0.062],
            [x + b * 0.46, yy + h * 0.041],
            [x + b * 0.8, yy + h * 0.086],
            [x, yy + h * 0.04],
          ],
          color,
        )
      }
    }
    const ridge = (layer: number, points: number[], trees: number) => {
      const top: number[][] = []
      let jitter = 0
      for (let x = 0; x <= W; x += 1) {
        const k = (x / W) * (points.length - 1),
          i = Math.floor(k),
          t = k - i
        jitter = jitter * 0.92 + (r() - 0.5) * 2.6
        const y =
          points[i] * (1 - t) +
          (points[i + 1] ?? 0) * t +
          jitter +
          Math.sin(x * 0.061 + layer) * 3 +
          Math.sin(x * 0.22) * 1.2
        top.push([x, y])
        if (trees && r() < 0.32) pine(x, y + 2, r() * trees + 2, pal[layer])
      }
      poly([...top, [W, H], [0, H]], pal[layer])
      if (layer < 5) {
        const fog = c.createLinearGradient(0, 70, 0, 195)
        fog.addColorStop(0, '#fff9db00')
        fog.addColorStop(1, '#fff9db92')
        c.fillStyle = fog
        c.fillRect(0, 0, W, H)
      }
    }
    ridge(
      2,
      wide
        ? [160, 165, 175, 154, 126, 145, 105, 80, 124, 104, 61, 96, 48]
        : [100, 56 + r() * 60, 114, 67, 108],
      0,
    )
    ridge(
      3,
      wide ? [189, 172, 185, 171, 159, 126, 149, 165, 137, 96, 134, 82] : [125, 105, 137, 110, 88],
      0,
    )
    ridge(
      4,
      wide ? [190, 199, 186, 200, 166, 144, 183, 191, 162, 141, 119] : [135, 157, 171, 135, 124],
      9,
    )
    fill(pal[2])
    c.fillRect(0, 189, W, H)
    for (let i = 0; i < 490; i++) {
      fill(i % 2 ? '#fff9e569' : '#627b771f')
      c.fillRect(r() * W, 189 + r() * 61, r() * 49, r() * 1.4)
    }
    ridge(
      5,
      wide ? [239, 214, 248, 255, 250, 242, 228, 212, 195, 175, 157] : [184, 202, 230, 201, 164],
      23,
    )
    ridge(
      6,
      wide ? [259, 256, 275, 280, 265, 271, 253, 250, 238, 204, 186] : [225, 255, 252, 224, 197],
      16,
    )
    for (let i = 0; i < (wide ? 22 : 7); i++) {
      const x = W - r() * (wide ? 164 : 69)
      pine(x, 270 - (wide ? 42 : 25) * (1 - (W - x) / 160), 36 + r() * 110, pal[6])
    }
    if (wide) {
      for (const [x, y, size] of [
        [573, 69, 8],
        [601, 55, 11],
        [631, 72, 6],
        [548, 81, 4],
        [648, 45, 5],
      ]) {
        c.beginPath()
        c.moveTo(x - size, y - size * 0.45)
        c.quadraticCurveTo(x - 3, y - 4, x, y)
        c.quadraticCurveTo(x + 3, y - 6, x + size, y - 5)
        c.strokeStyle = pal[6]
        c.lineWidth = 1.45
        c.stroke()
      }
      const fade = c.createLinearGradient(0, 0, W * 0.65, 0)
      fade.addColorStop(0, '#f1ecdf')
      fade.addColorStop(0.48, '#f1ecdfef')
      fade.addColorStop(1, '#f1ecdf00')
      c.fillStyle = fade
      c.fillRect(0, 0, W, H)
    }
    const paper = c.getImageData(0, 0, canvas.width, canvas.height)
    for (let i = 0; i < paper.data.length; i += 4) {
      let n = (r() - 0.5) * 19
      for (let j = 0; j < 3; j++) paper.data[i + j] += n
    }
    c.putImageData(paper, 0, 0)
  }, [seed, wide])
  return <canvas className={wide ? 'landscape' : 'cover'} ref={ref} aria-hidden />
})
