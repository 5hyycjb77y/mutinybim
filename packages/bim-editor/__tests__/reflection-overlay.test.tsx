// SPDX-License-Identifier: Apache-2.0
import { fireEvent, render, screen } from '@testing-library/react'
import { createShowcaseDemoModel } from '@permitzip/bim-first-party/seed'
import { DEFAULT_GROUP_ID, executeCommand, withUpgradePolicy, type Command, type ModelState } from '@permitzip/bim-kernel'
import { readFieldSummary } from '@permitzip/bim-pack-architecture'
import { ReflectionOverlay } from '../src/editor/architecture/ReflectionOverlay'

// Build the full Showcase fixture once, outside the timed interaction with the overlay.
const model = createShowcaseDemoModel('room-response')

function shortImpulse() {
  // Direct is frame 4. The remaining 272 frames at 24 kHz end before W03's 11.34 ms return.
  const wav = Buffer.alloc(44 + 276 * 2)
  wav.write('RIFF')
  wav.write('WAVEfmt ', 8)
  wav.write('data', 36)
  wav.writeUInt32LE(wav.length - 8, 4)
  wav.writeUInt32LE(16, 16)
  wav.writeUInt16LE(1, 20)
  wav.writeUInt16LE(1, 22)
  wav.writeUInt32LE(24000, 24)
  wav.writeUInt32LE(48000, 28)
  wav.writeUInt16LE(2, 32)
  wav.writeUInt16LE(16, 34)
  wav.writeUInt32LE(wav.length - 44, 40)
  wav.writeInt16LE(16384, 44 + 4 * 2)
  return { name: 'short.wav', size: wav.length, arrayBuffer: async () => Uint8Array.from(wav).buffer }
}

it('preserves a checked recording and A through invalid geometry or a changed seat group, withholding stale results', async () => {
  const viewer = { canvasPointOf: () => null, onCameraChange: () => () => undefined }
  const overlay = (state: ModelState) => <ReflectionOverlay model={state} viewer={viewer}
    services={{ editBlocked: null, submit: () => null }} close={() => undefined} />
  const { rerender } = render(overlay(model))
  fireEvent.click(screen.getByText('Room response'))
  fireEvent.click(screen.getByText('Pin A'))
  fireEvent.click(screen.getByText('Import a room reading'))
  fireEvent.change(screen.getByLabelText('Test source'), { target: { value: 'Synthetic' } })
  fireEvent.change(screen.getByLabelText('Ventilation'), { target: { value: 'Air off' } })
  fireEvent.change(screen.getByLabelText('Setup notes'), { target: { value: '測定' } })
  fireEvent.change(screen.getByPlaceholderText('From analyzer, not peak'), { target: { value: '4' } })
  fireEvent.change(screen.getByLabelText('Mono impulse WAV or octave CSV'), { target: { files: [shortImpulse()] } })
  await screen.findByText('Original file loaded')
  expect(screen.getByText(/through 11\.333 ms/)).toBeTruthy()
  expect(screen.getByRole('img').querySelector('path[stroke-dasharray]')).toBeNull()
  const download = () => screen.getByText('Save original summary').getAttribute('href')!
  const original = download()
  const json = decodeURIComponent(original.slice(original.indexOf(',') + 1))
  expect(readFieldSummary(json).notes).toBe('測定')
  expect(json).toBe(JSON.stringify(JSON.parse(json)))

  const edits: Command[] = [
    { type: 'assign_elements_to_group', ids: ['seat-201-S2'], groupId: DEFAULT_GROUP_ID },
    { type: 'set_parameters', scope: 'instance', id: 'ac-201-W03', values: { ac_gap: null } },
  ]
  for (const edit of edits) {
    const changed = withUpgradePolicy(() => true, () => executeCommand(model, edit))
    if (!changed.ok) throw new Error(changed.error.message)
    rerender(overlay(changed.model))
    expect(screen.getByRole('alert').textContent).toContain('Not proven')
    expect(screen.queryByTestId('listening-map')).toBeNull()
    expect(screen.queryByText('Play through import')).toBeNull()
    expect(download()).toBe(original)
    rerender(overlay(model))
    expect(screen.getByTestId('listening-map')).toBeTruthy()
    expect(screen.getByText('Play through import')).toBeTruthy()
    expect(download()).toBe(original)
  }
})
