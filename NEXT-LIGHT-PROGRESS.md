# 519 Chester · Light and materials

Base `69ed537df38af78335fc1ba93cc614bd654e9756` · `codex/chester-next-light`.
Each entry identifies the previous checkpoint. Run `git log --oneline 69ed537d..HEAD` for the current tip.

## 1 · Solar time

- Done — one validated solar time, date and direction calculation for the scene and room daylight estimates. The four seasonal presets use approximate calendar dates in the solver's fixed year.
- Ran — focused Jest in band, light-time and room-daylight, 9 passed. Diff whitespace check passed.
- Next — projected sun patches on the finished floor and cached ambient light for phones.
- Needs a human — time is solar time. Confirm a design view on the target iPad before relying on frame rate.

## 2 · Clip estimated window light to the modelled room and bake phone ambient

- Done — Window samples trace through exterior shade, interior returns and the actual finished floor. Soft room decals are reusable across camera moves. Phone ambient is baked once per model, using room edges and glazing.
- Ran — Focused Jest in band, 12 passed. Private model probe resolved all rooms and exterior window geometry. App typecheck queued.
- Next — Connect modelled fixture bodies and directional shadows to the native viewer.
- Needs a human — Confirm furnishings, blinds and tree shade in person. The patches estimate wall and roof shade only.
- Previous checkpoint — local `5a18f59570`, fork `77ac021cc8`.
