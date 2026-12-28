import { paperTextWidth, withDrawingCapitals, formatScheduleCell, isCutSheetColumn, formScheduleSupport as forms, type FormScheduleDefinition, type EvaluatedForm } from "@permitzip/bim-kernel";

/** Keep identifiers, units and evidence on one line per record.
 * Size only the evaluated copy. Leave the stored template unchanged. */
export function fitFpList(form: EvaluatedForm, def: FormScheduleDefinition): EvaluatedForm {
  if (form.problem) return form;
  const t = def.graphics?.textSizeMm ?? def.textSizeMm ?? 2;
  const pad = Math.max(1.2, def.graphics?.cellPaddingMm ?? 1.2);
  const g = form.grid;
  const fail = (reason: string) => forms.empty(def, "WIDEN TABLE", reason);
  const control = /[\x00-\x1f\x7f-\x9f\u2028\u2029]/;
  const text = (value: string) => !control.test(value);
  const limit = def.graphics?.maxWidthMm;
  const padding = def.graphics?.cellPaddingMm;
  if (!Number.isFinite(t) || t < 1.2 || t > 6 ||
      (padding !== undefined && (!Number.isFinite(padding) || padding < 0.4 || padding > 6)) ||
      (limit !== undefined && (!Number.isFinite(limit) || limit < 40 || limit > 900)) ||
      !Number.isInteger(form.headerColumns) || form.headerColumns < 1 || form.headerColumns > 4)
    return fail("Invalid schedule graphics");
  if (![form.title, ...form.notes, ...form.header.flatMap(f => [f.label,f.value]), ...g.headings].every(text))
    return fail("Use one line for all schedule text");
  for (const field of form.header) {
    const shown = formatScheduleCell(field.value,{heading:field.label});
    if (isCutSheetColumn(null,field.label) || shown.text !== field.value || shown.href)
      return fail("Use plain text for schedule header");
  }
  // A form can be cached before the drawing writer sets its capitals scope.
  // Fit both actual drawing modes to keep that evaluation safe in either order.
  const width = (value: string, size: number, bold = false) => Math.max(
    withDrawingCapitals(false, () => paperTextWidth(value,size,bold)),
    withDrawingCapitals(true, () => paperTextWidth(value,size,bold)));
  const widths: number[] = [];
  for (const [j, heading] of g.headings.entries()) {
    const columnKey = /^\{\s*([A-Za-z0-9_.-]+)\s*\}$/.exec(def.template.body.columns[j]?.value.trim() ?? "")?.[1];
    if (isCutSheetColumn(columnKey,heading)) return fail("Use plain text for " + heading);
    let need = width(heading, t, true);
    for (const row of g.rows) {
      const value = row[j] ?? "";
      if (!text(value)) return fail("Use one line for " + heading);
      // The shared paper renderer interprets some stored cells as hyperlinks;
      // hydraulic IDs and provenance text must print literally, never as Cut Sheet.
      const shown = formatScheduleCell(value,{columnKey,heading});
      if (shown.text !== value || shown.href) return fail("Use plain text for " + heading);
      need = Math.max(need, width(value, t));
    }
    need = Math.ceil((need + 2 * pad) * 100) / 100;
    const fixed = g.widths[j];
    if (fixed !== undefined && (!Number.isFinite(fixed) || fixed < need))
      return fail("Widen " + heading + " to " + need + " mm");
    widths.push(fixed ?? Math.max(5, need));
  }
  let total = Math.max(25.4, widths.reduce((a,b) => a + b, 0),
    width(form.title,t * 1.4,true) + 2 * pad);
  for (const note of form.notes) total = Math.max(total, width(note,t) + 2 * pad);
  for (const field of form.header) total = Math.max(total,form.headerColumns *
    (width(field.label + ":",t,true) + width(field.value,t) + 3 * pad));
  if (!Number.isFinite(total)) return fail("Invalid schedule size");
  if (limit !== undefined && total > limit)
    return fail("Allow " + Math.ceil(total) + " mm or reduce text size");
  return { ...form,grid:{ ...g,widths } };
}
