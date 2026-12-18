# Skill: Add Car

## Input

`/add-car <RaceRoom Store car URL>`

Example:
`https://game.raceroomracing.com/store/cars/renault-clio-cup/renault-clio-cup/14164`

## Goal

Add one factual car from the RaceRoom Store to the existing car catalog and all
dependent lookup/image data.

## Required behavior

- Start from the latest merged repository state. Inspect the most recent
  content-adding commit and the current data schemas before editing; do not
  assume this document is more current than the code.
- Never invent or infer facts. Use only values visible on the rendered Store
  page or in its factual asset/network responses.
- The one permitted external car fact search is the model year. Prefer an
  authoritative manufacturer, homologation, or championship source. If the
  year cannot be established confidently, leave it as `""` and report the gap;
  do not guess. Do not web-search for other missing car fields.
- Raw Store HTML is only an application shell. Open the supplied URL in a
  rendered browser, wait for the page to finish loading, and inspect the
  Overview and Liveries views.
- Reject or stop for a wrong-domain URL, a class URL without a car ID, a Store
  error page, or duplicate `car.link`. Do not silently substitute a different
  car.

## Source checklist

Capture these values without rewriting their facts:

- canonical Store URL, car name, class name, and parent class link/ID;
- manufacturer and country;
- exact Overview description;
- Engine, Drivetrain, Shifting, Gears, Downforce, Difficulty, and Raced in;
- Power and Weight, including the "with driver" distinction;
- hero livery `Livery:<id>:small.webp` URL and every livery ID/URL;
- class logo `CarClass:<class-id>:small.webp` URL.

Preserve Unicode, punctuation, capitalization, and Store version query strings.
Convert Store display formatting only where the current catalog already does:
for example, `1,120kg` shown "with driver" becomes `1120kg*`.

Do not derive `wheel_cat`, `TC`, `ABS`, `LC`, or any other unsupported field from
the car type. Leave an unavailable optional field empty. `transmission_cat`
comes from the Store's Shifting value, normalized to an existing catalog value.

## Update the repository

1. Confirm that the parent class exists in `modules/data/cars.js`. If it does
   not, use `add-car-class` rather than inventing a partial class. Match the
   Store class's exact spelling and insert the car into that class's `cars`
   array.
2. Add the complete car object using the existing field order. Match nearby
   entries for formatting only; never copy facts from a similar car.
3. Confirm the class ID/name pair exists in
   `modules/data/car-classes.js`. For a car URL, the class ID comes from the
   parent class page/`CarClass` asset, never from the final car ID.
4. Add `modules/data/car-images.js` entry keyed by the exact canonical Store
   URL. Enumerate every livery in Store order and use its `Livery:<id>:full.webp`
   counterpart with the same version query. Do not truncate a livery list.
5. Use the hero livery's `small.webp` URL as the car `thumbnail`.
6. If the manufacturer has no local logo:
   - add the Store manufacturer logo under
     `images/brands/logo-<normalized-brand>.webp`;
   - update `CAR_BRANDS`, `BRAND_LOGO_OVERRIDES` when needed, and
     `AVAILABLE_BRAND_LOGO_KEYS` in `modules/car-helper.js`;
   - add a focused brand-logo test. A downloaded logo alone is not enough.
7. Add or update focused tests for the exact car URL, class mapping, and
   complete livery coverage. Run the generic static-data invariants as well.
8. Bump every HTML `?v=` reference to each changed browser-delivered `.js` asset
   by one, keeping all references to the same asset on the same version.
9. Update `sitemap.xml` `lastmod` for affected user-facing content.

## Verify

- Run `npx vitest run`.
- Start `node scripts\preview-server.cjs`, keep it running, and inspect the Cars
  page, challenge picker, and detail views for the new car in a browser.
- Verify the name, manufacturer logo, thumbnail, all gallery liveries, and
  class navigation.
- Report the resulting preview URL and cite the external source used for the
  year, if one was required.
