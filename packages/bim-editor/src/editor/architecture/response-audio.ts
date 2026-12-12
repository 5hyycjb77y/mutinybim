import type { MonoWave } from '@permitzip/bim-pack-architecture'

// Three short, repeatable bursts for a first listen without a microphone or speech file.
export function testSound(): MonoWave {
  const rateHz = 24000
  const samples = new Float32Array(2 * rateHz)
  let seed = 1
  for (let n = 0; n < 3; n++) {
    for (let i = 0; i < 4800; i++) {
      seed = (1664525 * seed + 1013904223) >>> 0
      samples[n * 14400 + i] = (seed / 2147483648 - 1) * Math.exp(-i / (400 + n * 220))
    }
  }
  return { rateHz, samples }
}

// Render first so an unusually hot imported IR cannot clip unnoticed. Playback level
// is fixed across all takes. Web Audio resamples the dry source to the impulse rate.
export async function renderListeningClip(dry: MonoWave, ir: MonoWave) {
  const frames = Math.ceil(dry.samples.length * ir.rateHz / dry.rateHz) + ir.samples.length
  if (frames > 4000000) throw new Error('Use a shorter clip or lower sample rate.')
  const studio = new OfflineAudioContext(1, frames, ir.rateHz)
  const buffer = (wave: MonoWave) => {
    const result = studio.createBuffer(1, wave.samples.length, wave.rateHz)
    result.getChannelData(0).set(wave.samples)
    return result
  }
  const voice = studio.createBufferSource()
  voice.buffer = buffer(dry)
  const room = studio.createConvolver()
  room.normalize = false
  room.buffer = buffer(ir)
  const volume = studio.createGain()
  volume.gain.value = 0.5
  voice.connect(room).connect(volume).connect(studio.destination)
  voice.start()
  const clip = await studio.startRendering()
  if (clip.getChannelData(0).some((x) => !Number.isFinite(x) || Math.abs(x) >= 1)) {
    throw new Error('Playback would clip. Lower the dry source for both takes.')
  }
  return clip
}
