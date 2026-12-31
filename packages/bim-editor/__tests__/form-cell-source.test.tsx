// SPDX-License-Identifier: Apache-2.0
/** @jest-environment jsdom */
import { fireEvent, render, screen, within } from '@testing-library/react'
import { asRevision, builtinFormTemplate, evaluateFormSchedule, traceFormCell, type FormScheduleDefinition, type ModelState, type ViewElement } from '@permitzip/bim-kernel'
import { fpTeeCommand } from '@permitzip/bim-first-party'
import { applyCommand as apply, fixture } from '../../bim-first-party/__tests__/fp-fixture'
import { FormScheduleViewer } from '../src/editor/schedules/FormScheduleViewer'
import { TooltipProvider } from '../src/ui/tooltip'

function study(kind = 'fp_balanced_study') {
  const base = fixture(0)
  const tee = apply(base, fpTeeCommand(base, 'tee-b-f1', 0.35, 1.25, 'Synthetic T1'))
  const formSchedule = { kind, elementId: 's', template: builtinFormTemplate(kind) }
  return apply(tee, { type: 'create_view', viewId: 'view', viewType: 'schedule', name: 'Live form', props: { formSchedule } })
}

function formOf(model: ModelState): { view: ViewElement; form: FormScheduleDefinition } {
  const view = model.elements.view
  if (view?.kind !== 'view' || !view.props?.formSchedule) throw Error('Missing schedule')
  return { view, form: view.props.formSchedule }
}

const show = jest.fn()
function editor(model: ModelState) {
  return <TooltipProvider>
    <FormScheduleViewer model={model} {...formOf(model)} submit={jest.fn()} editBlocked={null} onShowInModel={show} />
  </TooltipProvider>
}

const cell = (row: number, name: RegExp) => within(screen.getByTestId(`form-schedule-row-${row}`)).getByRole('button', { name })
const panel = () => screen.getByTestId('form-cell-source')
const exact = (model: ModelState, row: number, field: string) => {
  const { form } = formOf(model)
  const out = traceFormCell(model, form, { ids: evaluateFormSchedule(model, form).grid.rowIds[row]!, field })
  if ('refused' in out) throw Error(out.refused)
  return String(out.source.value)
}

it('shows the exact value, basis, records and path of a clicked outlet value', () => {
  const model = study()
  render(editor(model))
  expect(screen.queryByTestId('form-cell-source')).toBeNull()
  const flow = cell(1, /^Flow gpm/)
  fireEvent.click(flow)
  expect(flow).toHaveAttribute('aria-pressed', 'true')
  expect(panel()).toHaveTextContent(`${exact(model, 1, 'flow')} gpm`)
  expect(panel()).toHaveTextContent('QA-2-type')
  expect(panel()).toHaveTextContent(/sha512:/)
  expect(within(panel()).getAllByRole('listitem').length).toBeGreaterThan(2)
  fireEvent.click(within(panel()).getByRole('button', { name: /Show fp-s2 in the model/ }))
  expect(show).toHaveBeenLastCalledWith(['fp-s2'])
  fireEvent.click(within(panel()).getByRole('button', { name: /Close/ }))
  expect(screen.queryByTestId('form-cell-source')).toBeNull()
})

it('cites a fitting coefficient', () => {
  render(editor(study('fp_loss_detail')))
  fireEvent.click(cell(0, /^K:/))
  expect(panel()).toHaveTextContent('Synthetic T1')
  expect(panel()).toHaveTextContent('0.35')
})

it('follows the model in metric while keeping the solved number', () => {
  const us = study()
  const si = apply(us, { type: 'set_model_unit_system', expected: 'imperial', unitSystem: 'metric' })
  const ui = render(editor(us))
  fireEvent.click(cell(0, /^Flow gpm/))
  ui.rerender(editor(si))
  expect(panel()).toHaveTextContent('Flow L/s')
  expect(panel()).toHaveTextContent(`${exact(si, 0, 'flow')} gpm`)
  expect(exact(si, 0, 'flow')).toBe(exact(us, 0, 'flow'))
})

it('drops the traced value when the live form refuses, and on a partial copy', () => {
  const model = study()
  const ui = render(editor(model))
  fireEvent.click(cell(0, /^Flow gpm/))
  const value = exact(model, 0, 'flow')
  ui.rerender(editor({ ...model, revision: asRevision(model.revision), partialRead: true }))
  expect(screen.getByTestId('form-schedule-problem')).toHaveTextContent('INCOMPLETE_SCOPE')
  expect(panel()).toHaveTextContent('INCOMPLETE_SCOPE')
  expect(panel()).not.toHaveTextContent(value)
  ui.rerender(editor(model))
  expect(panel()).toHaveTextContent(value)
})
