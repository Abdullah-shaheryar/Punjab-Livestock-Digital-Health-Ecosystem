import * as ort from 'onnxruntime-web/wasm'
import wasm from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url'

const breeds = [
  ['Friesian/HF type', '30-35'], ['Friesian cross', '20-25'],
  ['Jersey cross', '15-20'], ['Sahiwal zebu', '10-15'],
  ['Cholistani zebu', '10-15'], ['Local zebu', '5-10'], ['Crossbred (mixed)', '15-20']
]
const side = 224
const pixels = side * side
let session

function loadModel() {
  ort.env.wasm.numThreads = 1
  ort.env.wasm.wasmPaths = { wasm }
  const model = import.meta.env.BASE_URL + 'models/breed_model.onnx'
  return ort.InferenceSession.create(model, {
    executionProviders: ['wasm'],
    externalData: [{ path: 'breed_model.onnx.data', data: model + '.data' }]
  })
}

// Match the antialiased bilinear resize used by the PyTorch reference.
function resizeChannel(source, width, height, stride, offset) {
  const scale = width / side
  const radius = Math.max(1, scale)
  const output = new Uint8Array(side * height)
  for (let x = 0; x < side; x++) {
    const center = (x + 0.5) * scale - 0.5
    const left = Math.max(0, Math.ceil(center - radius))
    const right = Math.min(width - 1, Math.floor(center + radius))
    let sum = 0
    const weights = []
    for (let i = left; i <= right; i++) {
      const weight = 1 - Math.abs(i - center) / radius
      weights.push(weight)
      sum += weight
    }
    for (let y = 0; y < height; y++) {
      let value = 0
      for (let i = left; i <= right; i++) {
        value += source[(y * width + i) * stride + offset] * weights[i - left]
      }
      output[x * height + y] = Math.round(value / sum)
    }
  }
  return output
}

async function inputTensor(photo) {
  const bitmap = await createImageBitmap(photo)
  try {
    if (bitmap.width * bitmap.height > 25000000) return null
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const ctx = canvas.getContext('2d')
    ctx.drawImage(bitmap, 0, 0)
    const rgba = ctx.getImageData(0, 0, bitmap.width, bitmap.height).data
    const values = new Float32Array(3 * pixels)
    const mean = [0.485, 0.456, 0.406]
    const std = [0.229, 0.224, 0.225]
    for (let c = 0; c < 3; c++) {
      const rows = resizeChannel(rgba, bitmap.width, bitmap.height, 4, c)
      const channel = resizeChannel(rows, bitmap.height, side, 1, 0)
      for (let i = 0; i < pixels; i++) {
        values[c * pixels + i] = (channel[i] / 255 - mean[c]) / std[c]
      }
    }
    return new ort.Tensor('float32', values, [1, 3, side, side])
  } finally {
    bitmap.close()
  }
}

function summarize(logits) {
  if (logits.length !== breeds.length || !logits.every(Number.isFinite)) {
    throw new Error('Incompatible breed model')
  }
  const peak = Math.max(...logits)
  const weights = Array.from(logits, value => Math.exp(value - peak))
  const total = weights.reduce((sum, value) => sum + value, 0)
  const ranked = weights.map((value, index) => ({
    breed: breeds[index][0], milk: breeds[index][1], value, score: Math.round(100 * value / total)
  })).sort((a, b) => b.value - a.value)
  const [first, second] = ranked
  const confirmed = first.score >= 55 && first.score - second.score >= 15
  return {
    breed: confirmed ? first.breed : null,
    confidence: first.score,
    alternatives: ranked.slice(1, 3).filter(item => item.score >= 3)
      .map(({ breed, score }) => ({ breed, score })),
    milk: confirmed ? first.milk : null
  }
}

export async function predictBreed(photo, signal) {
  const input = await inputTensor(photo)
  if (!input) return { error: 'invalid_photo' }
  signal.throwIfAborted()
  session ??= loadModel().catch(error => {
    session = undefined
    throw error
  })
  const model = await session
  signal.throwIfAborted()
  const result = await model.run({ input })
  return summarize(result.output.data)
}
