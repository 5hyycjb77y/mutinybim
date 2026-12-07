'use client'

import { useEffect, useRef, useState } from 'react'
import { currentPosition, formatParam, paramNamed, paramValue, positionValuesMatch, type Command, type ParamValue, type PartInstance, type PartTypeDefinition } from '@permitzip/bim-kernel'
import { Button } from '../../ui/button'
import { Field, FieldLabel } from '../../ui/field'
import { Input } from '../../ui/input'
import type { MotionContactPreview } from '../model-session'

export interface PartPositionPreview {
  values: Record<string, ParamValue>
  positionId?: string
}

interface Props {
  part: PartInstance
  type: PartTypeDefinition
  canEdit: boolean
  onPreview: (preview: PartPositionPreview | null) => string | null
  onShowTravel?: (enabled: boolean) => string | null
  motionContact?: MotionContactPreview | null
  onClearContact?: () => void
  onCommand: (command: Command) => string | null
}

/** The Inspector remounts this control when the selected instance or its type changes. */
export function PartPositionControls({ part, type, canEdit, onPreview, onShowTravel, motionContact, onClearContact, onCommand }: Props) {
  const [preview, setPreview] = useState<PartPositionPreview | null>(null)
  const [error, setError] = useState<string | null>(null)
  const showingPreview = useRef(false)
  useEffect(() => {
    if (motionContact) {
      showingPreview.current = false
      setPreview(null)
      setError(null)
    }
  }, [motionContact])
  useEffect(() => () => onClearContact?.(), [onClearContact])
  useEffect(() => () => {
    if (showingPreview.current) onPreview(null)
  }, [onPreview])

  const positions = type.positions ?? []
  const savedValue = (name: string) => paramValue(type, part.values, name)
  const savedPosition = currentPosition(positions, part.positionId, savedValue)
  const values = motionContact ? { ...part.values, [motionContact.param]: motionContact.value } : preview ? { ...part.values, ...preview.values } : part.values
  const shown = currentPosition(positions, motionContact ? undefined : preview?.positionId ?? part.positionId, (name) => paramValue(type, values, name))

  const show = (next: PartPositionPreview | null) => {
    if (next && (!next.positionId || next.positionId === savedPosition?.id) && positionValuesMatch(next.values, savedValue)) next = null
    showingPreview.current = next !== null
    setPreview(next)
    setError(onPreview(next) ?? null)
  }
  const save = () => {
    if (!preview || !canEdit || motionContact) return
    const refusal = onCommand(preview.positionId
      ? { type: 'set_part_position', ids: [part.id], position: preview.positionId }
      : { type: 'set_parameters', id: part.id, scope: 'instance', values: preview.values })
    if (refusal) setError(refusal)
    else show(null)
  }

  return (
    <section className="flex flex-col gap-2" aria-label="Position" data-testid="part-position-controls">
      <span className="text-sm font-medium">Position</span>
      <div className="flex flex-wrap gap-2">
        {positions.filter((position) => position.role !== 'travel').map((position) => (
          <Button key={position.id} type="button" size="sm" title={position.name}
            data-testid={`part-position-${position.id}`} aria-pressed={shown?.id === position.id}
            variant={shown?.id === position.id ? 'default' : 'outline'} disabled={!canEdit}
            onClick={() => show({ values: position.values ?? {}, positionId: position.id })}>
            {position.role === 'open' ? 'Open' : position.role === 'closed' ? 'Closed' : position.name}
          </Button>
        ))}
      </div>
      {positions.map(({ id, name, sweep }) => {
        if (!sweep) return null
        const report = sweep.reportAs ?? sweep.param
        const def = paramNamed(type, report)
        const driver = paramValue(type, values, sweep.param)
        const value = paramValue(type, values, report)
        const reading = value === undefined ? '—' : formatParam(def, value)
        const inputId = `part-travel-${part.id}-${id}`
        return (
          <Field key={id}>
            <div className="flex items-baseline justify-between gap-2">
              <FieldLabel htmlFor={inputId}>{def?.label ?? name}</FieldLabel>
              <output htmlFor={inputId} data-testid={`part-travel-value-${id}`}>{reading}</output>
            </div>
            <Input id={inputId} type="range" data-testid={`part-travel-slider-${id}`}
              min={Math.min(sweep.from, sweep.to)} max={Math.max(sweep.from, sweep.to)}
              dir={sweep.from <= sweep.to ? 'ltr' : 'rtl'} step={Math.abs(sweep.to - sweep.from) / 100 || 'any'}
              value={typeof driver === 'number' ? driver : sweep.from} aria-valuetext={reading} disabled={!canEdit}
              onChange={(event) => show({ values: { ...preview?.values, [sweep.param]: event.currentTarget.valueAsNumber } })} />
          </Field>
        )
      })}
      <div className="flex items-center gap-2">
        <Button type="button" size="sm" data-testid="part-position-set" disabled={!canEdit || !preview || !!motionContact} onClick={save}>Set</Button>
        {onShowTravel && !part.planned && positions.some((p) => p.role === 'travel' && p.sweep) && (
          <ShowTravelButton onShowTravel={onShowTravel} onError={setError} />
        )}
        {preview && !motionContact && <span role="status" className="text-xs text-muted-foreground" data-testid="part-position-preview-tell">Preview · Only you</span>}
      </div>
      {motionContact && (
        <div className="flex flex-wrap items-center gap-2">
          <span role="status" className="text-xs text-muted-foreground" data-testid="part-travel-contact"
            data-phase={motionContact.phase} data-param={motionContact.param} data-value={motionContact.value}>
            {motionContact.phase === 'contact' ? 'Stopped at contact · Only you' : 'Replaying travel…'}
          </span>
          <Button size="sm" type="button" variant="outline" data-testid="part-clear-contact" onClick={onClearContact}>Return to saved position</Button>
        </div>
      )}
      {error && <p role="alert" className="text-sm text-danger-600">{error}</p>}
    </section>
  )
}

function ShowTravelButton({ onShowTravel, onError }: {
  onShowTravel: (enabled: boolean) => string | null
  onError: (error: string | null) => void
}) {
  const [visible, setVisible] = useState(false)
  useEffect(() => () => { onShowTravel(false) }, [onShowTravel])
  return (
    <Button type="button" size="sm" variant={visible ? 'secondary' : 'outline'} aria-pressed={visible}
      data-testid="part-show-travel" onClick={() => {
        const refusal = onShowTravel(!visible)
        onError(refusal)
        setVisible(!visible && !refusal)
      }}>Show travel</Button>
  )
}
