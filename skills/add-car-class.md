# Skill: Add Car Class

## Input

`/add-car-class <RaceRoom Store car-class URL>`

Example:
`https://game.raceroomracing.com/store/cars/renault-clio-cup/14240`

## Goal

Add the complete Store car class and every enclosed car, with no partial class
or hidden/omitted cars.

## Required behavior

- Use `add-car` for the car-object, livery, year, logo, and factual-source
  rules. Do not create a second version of that workflow.
- Start from the latest merged repository state and inspect the current class
  and car schemas plus the newest content-adding commit.
- Render the supplied class page. Capture its exact displayed class name, final
  numeric class ID, class logo, and every enclosed car link.
- Collect all cars, including items in different ownership/price sections.
  Count the car links on the class page and require the same number of unique
  car URLs in the final class entry.
- Never substitute the car ID for the class ID.
- Do not invent a `superclass`. Add one only when the Store provides that
  relationship directly or an existing, verified repository convention maps
  the exact class.

## Update the repository

1. Before editing, record each unique enclosed car URL. Open every URL and
   apply the full `add-car` workflow to obtain its factual data and livery
   list.
2. Add the class ID/name to `modules/data/car-classes.js` and update the
   documented total only if that comment is maintained.
3. Add one complete entry to `modules/data/cars.js`:
   - use the exact Store class display name;
   - use the rendered `CarClass:<class-id>:small.webp` URL as `logo`;
   - include every enclosed car exactly once.
4. Add one `modules/data/car-images.js` entry for every enclosed car URL.
5. Add new manufacturer assets/`car-helper.js` wiring only when required by a
   car, following `add-car`.
6. Add focused tests proving:
   - class ID resolves to the class name and does not resolve a car ID;
   - every Store car link appears once in `CARS_DATA`;
   - every class car has an image-gallery entry and an expected hero image.
7. Apply the same cache-busting and `sitemap.xml` `lastmod` rules as `add-car`.
   If several related client data files change, bump and verify them together.

## Stop conditions

Stop and report rather than guess if:

- the class page is not fully rendered;
- a car link cannot be resolved to a Store car page;
- a car's year cannot be verified;
- the class logo or livery set is missing;
- the Store class count cannot be reconciled with the unique car links.

## Verify

- Run `npx vitest run`.
- Start and keep running `node scripts\preview-server.cjs`.
- Inspect the Cars page and challenge/detail filters to verify the class,
  every car, logos, thumbnails, and galleries.
- Reconcile the final class count and car count in the completion summary.
