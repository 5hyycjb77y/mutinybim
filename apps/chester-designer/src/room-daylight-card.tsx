import { useId, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle, Field, Label, MutinyThemeProvider, NativeSelect } from "@permitzip/bim-ui";
import { bestSunRooms, DAYLIGHT_DATES, type RoomSunEstimate } from "./room-daylight";

const showHours = (hours: number) => `${hours} h`;
export function RoomDaylightCard({ rows }: { rows: readonly RoomSunEstimate[] }) {
  const [date, setDate] = useState(0), select = useId();
  const best = (period: "morning" | "evening") => bestSunRooms(rows, date, period).join(", ") || "None found";
  return <Card>
    <CardHeader>
      <CardTitle>Direct sun by room</CardTitle>
      <CardDescription>Estimated hours of direct light at a sampled window under a clear sky.</CardDescription>
    </CardHeader>
    <CardContent>
      {rows.some(row => row.dates) && <Field>
        <Label htmlFor={select}>Modelled day</Label>
        <NativeSelect id={select} value={date} onChange={event => setDate(Number(event.currentTarget.value))}>
          {DAYLIGHT_DATES.map((d, i) => <option key={d.label} value={i}>{d.label}</option>)}
        </NativeSelect>
        <div role="status"><div>Best estimated room before noon · {best("morning")}</div>
          <div>Best estimated room after 4 pm solar time · {best("evening")}</div></div>
      </Field>}
      {!rows.length && <p>No modeled rooms to estimate.</p>}
      {rows.map(row => <section key={row.id} aria-label={row.name}>
        <h3>{row.name}</h3>
        {!row.dates ? <p>Not proven. The latitude band, window host or shadow geometry is incomplete.</p>
          : !row.hasWindows ? <p>No exterior windows assigned from the model.</p>
          : row.dates.map((d, i) => <div key={DAYLIGHT_DATES[i].label} className="daylight-bar-row">
            <span>{DAYLIGHT_DATES[i].label}</span>
            <div aria-hidden="true" className="daylight-bar-track"><div className="daylight-bar-fill" style={{ width: `${d.total / 24 * 100}%` }} /></div>
            <span>{showHours(d.total)}</span>
          </div>)}
      </section>)}
      <small>Modelled solar time in 15-minute steps. Shadows use modeled wall sections and sampled roof and eave geometry.
        Other walls are treated as opaque. Window reveals, blinds, trees, nearby buildings, and reflected light are not checked.</small>
    </CardContent>
  </Card>;
}
let root: Root | undefined;
export function mountRoomDaylight(host: HTMLElement, rows: readonly RoomSunEstimate[]) {
  root = createRoot(host);
  root.render(<MutinyThemeProvider className="room-daylight"><RoomDaylightCard rows={rows} /></MutinyThemeProvider>);
}
export function unmountRoomDaylight() {
  root?.unmount();
  root = undefined;
}
