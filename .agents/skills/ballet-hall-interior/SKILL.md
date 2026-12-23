---
name: ballet-hall-interior
description: Design and build the interior of a ballet / opera performance hall (auditorium, balconies, ceiling, proscenium, finishes, light) in Revit. Use when the user asks for a theatre, opera or ballet hall interior, or names one of the hall master skills (hall-snohetta-oslo, hall-henning-larsen-copenhagen, hall-diamond-schmitt-mariinsky, hall-zaha-hadid-guangzhou, hall-jean-nouvel-lyon, hall-herzog-de-meuron-elbphilharmonie, hall-persian-roudaki).
---

# Ballet hall interior — method, rules and Revit pipeline

This is the base skill. It holds the technical brief every ballet hall must meet,
the design method, and the Revit pipeline. The *character* of the hall comes from
one master skill (see the list at the end). Always load this skill first, then
exactly one master skill (or two, if the user asks for a hybrid — then say which
moves come from which).

## 1. Design method (learned from the Anthropic and OpenAI design skills)

Neither Anthropic's nor OpenAI's public skill repositories contain an interior
design skill. Their design skills (Anthropic: frontend-design, canvas-design,
theme-factory; OpenAI: imagegen, figma-generate-design) do contain a method that
transfers directly to a room:

1. **Ground the design in the subject.** Ballet is bodies in motion, seen whole,
   head to feet. The room's job: make 1,000–2,000 people see the full figure and
   the floor, hear an orchestra in a pit, and feel close. Vocabulary comes from
   ballet itself (line, extension, port de bras, tulle, rosin, sprung floor,
   the curtain call) and from the place (Iran: wood, brick, muqarnas, girih,
   miniature painting, the Persian garden).
2. **Write a design philosophy first** (canvas-design): name it in 1–3 words and
   write 4–6 short paragraphs on space and form, material and colour, scale and
   rhythm, light, and the one memorable gesture. Save it as
   `design/philosophy.md` next to the model.
3. **Make a token plan before modelling** (frontend-design): 4–6 named colours
   (hex), 3–5 materials with their Revit appearance values, a light concept, and
   an ASCII section/plan sketch. Then **review the plan against generic
   defaults** — "red velvet + gold", "black box + LED strips" and "white
   parametric waves" are defaults unless the brief or the master asks for them.
   Revise anything generic and say what changed.
4. **Spend boldness in one place.** One element is the memorable thing (the
   ceiling, the balcony line, the proscenium, the wall skin). Everything else
   is quiet and disciplined. Before finishing, remove one accessory.
5. **Build from a library, not from primitives** (figma-generate-design): first
   create the hall's materials and types (wall finishes, balcony-front profile,
   seat, ceiling panel), then assemble zone by zone: stalls → balconies →
   walls → ceiling → proscenium → light. Never hard-code a colour in a zone
   that a material already defines.
6. **Critique with pictures.** After each zone export a 3D view and a section
   image and look at them. A picture is worth a thousand tokens.
7. **Concept images** (imagegen): when an image model is available, prompt as
   scene → subject → details → constraints, e.g.
   `Ballet auditorium interior, view from rear balcony toward a lit stage |
   horseshoe of three balconies in dark-stained oak | continuous warm light
   line under each balcony front, ceiling of ... | photoreal, no people on
   stage, no text, no logos`.

## 2. Technical brief (check every item; these are design targets, confirm
with the project's theatre and acoustic consultants)

| Topic | Target for a ballet / lyric hall |
|---|---|
| Capacity | 1,000–2,000 seats; say the number and how it was reached |
| Form | horseshoe or fan-horseshoe with 2–4 balconies keeps distance short |
| Distance | farthest seat to the stage front ≈ 30–33 m; for dance try to keep most seats within ~25 m |
| Sightlines | the focal point is the **stage floor at the front edge** (dancers' feet), not a head height; C-value ≥ 90 mm (120 mm preferred); staggered seats |
| Rake | stalls rise so the C-value is met row by row (compute it, don't guess); balcony rakes ≤ 35° for safety |
| Horizontal angle | side seats within ~30° of the stage centreline for full-stage view; no seat looks past the proscenium edge to less than ~2/3 of the stage width |
| Proscenium | 14–18 m wide, 9–12 m high for a large dance house |
| Stage | main stage ≥ proscenium width + 2 × 4–6 m wings; depth ≥ 15–20 m; sprung, resilient, slip-controlled floor (vinyl dance surface on a sprung sub-floor) |
| Pit | open orchestra pit for ~60–90 players, partly under the stage apron; adjustable lift if possible |
| Acoustics | mid-frequency RT (occupied) ≈ 1.3–1.6 s for opera/ballet; hard, heavy, diffusing surfaces near the pit and on balcony soffits; absorption only where echoes appear (rear wall); quiet HVAC under the seats |
| Seats | row spacing 900–1,000 mm (continental 1,050+), seat width 520–560 mm |
| Egress | aisles and exits per Iranian National Building Regulations topic 3 (fire and escape); check travel distance and two ways out from every balcony |
| Light | house light dimmable to zero, aisle and step lights, balcony-front integrated lights, no glare toward the stage; stage lighting positions (FOH bridges, box booms) shown in the ceiling and side walls |

Write any number you could not verify as **"assumption"**.

## 3. Revit pipeline (daedalus-revit tools)

1. **Observe** — `revit_status`, `revit_view_image` of the hall level; list
   rooms, levels, grids and the existing walls of the hall with
   `revit_run_csharp` (read-only). Find: hall outline, stage line, floor and
   ceiling heights, structure to keep.
2. **Brief** — fill the table above with the real numbers of this model.
3. **Philosophy + tokens** — from the chosen master skill; write them to
   `design/philosophy.md` and confirm with the user before modelling.
4. **Library** — run `jobs/hall_materials.cs` (materials with colour,
   roughness, transparency) and `jobs/hall_types.cs` (wall finish types, floor
   types for rake steps, seat family or DirectShape seat).
5. **Assemble** — `jobs/hall_interior.cs` with the style preset of the master
   skill: stalls rake (stepped floors), seat rows on a sightline-computed
   profile, balcony tiers along the horseshoe, balcony fronts, wall lining,
   ceiling, proscenium frame, light points. Every element gets the comment
   `DAE_HALL:<zone>` so it can be found, replaced or deleted later.
   Always `backup=true`.
6. **Check** — `jobs/hall_check.cs`: seat count, farthest distance, C-value per
   row (min / mean), horizontal angles, aisle widths; report a table.
7. **See** — export: a 3D view from the rear balcony, one from the stage, a long
   section and the plan; look at them and critique against the philosophy.
8. **Refine** once ("remove one accessory"), re-check, export again.

## 4. Master skills

| Skill | Character in one line |
|---|---|
| hall-snohetta-oslo | warm oak horseshoe inside a cool white building; one crystal chandelier |
| hall-henning-larsen-copenhagen | one continuous maple "furniture" of balconies, gold-leaf starry ceiling |
| hall-diamond-schmitt-mariinsky | classical horseshoe re-made modern: warm wood and gold, cool seats, sparkling balcony fronts, backlit onyx |
| hall-zaha-hadid-guangzhou | seamless folded GRG shell, asymmetric flowing terraces, field of point lights |
| hall-jean-nouvel-lyon | black instrument: stacked identical balconies, wood and leather, darkness as frame |
| hall-herzog-de-meuron-elbphilharmonie | parametric acoustic "white skin" of thousands of cells, terraces close to the stage |
| hall-persian-roudaki | Persian lyric theatre: horseshoe of Vienna lineage, muqarnas and girih as acoustic diffusers, miniature-painting curtain |
