# Skill: Add Track

## Input

`/add-track <RaceRoom Store track URL>`

Example:
`https://game.raceroomracing.com/store/tracks/circuit-dijon-prenois/circuit-dijon-prenois/9656`

## Goal

Add a factual Store track, all of its layouts, metadata, and logo mappings to
the site.

## Required behavior

- Start from the latest merged repository state. Inspect the current track
  schema, grouping behavior, image mappings, tests, and the newest
  content-adding commit before editing.
- Render the Store page in a browser. Raw HTML is not sufficient because the
  Store is client-rendered.
- Use no external track data source. Every label and metadata value must come
  from the supplied Store page or a directly associated Store CDN/network
  response.
- Never invent missing history, aliases, layout details, or display names. If a
  required Store field is unavailable, omit that optional metadata field and
  report it.
- Preserve exact Store wording, Unicode, punctuation, and capitalization in
  location, Track, Opened, Raced here, and description.

## Source checklist

Capture:

- canonical Store track URL and exact track title;
- all layout names displayed by the page, in Store order;
- each layout's numeric ID from the associated
  `TrackLayout:<id>:map.svg` response/asset;
- location, Track, Opened, Raced here, and the complete description;
- the `VenueLogo:<id>:on_dark_small.webp` asset.

Do not confuse the final track Store item ID with a layout ID. They are
different identifiers. Map layout IDs to the rendered layout cards by their
Store order and asset association, and require a one-to-one count.

## Update the repository

1. Add every layout to `window.TRACKS_DATA` in the existing venue order.
   Use `<exact track title> - <exact layout name>` as the label unless the
   current data clearly uses a separate established convention for that
   venue. Add aliases only when visibly supported by the site or already
   established for the venue.
2. Add one grouped entry in `window.TRACKS_META`. The key must contain every
   layout ID; do not create one metadata object per layout when they share a
   Store page. Set `url` to the canonical Store URL and copy only verified
   displayed metadata.
3. Download the Store venue logo to
   `images/tracks/VenueLogo_<venue-id>_on_dark_small.webp`, using the venue ID
   from the Store CDN asset. Add every layout ID to
   `TRACK_LOGOS_BY_ID` in `modules/data/track-images.js`, all pointing to that
   one local file.
4. Add focused tests for:
   - exact layout IDs and labels;
   - grouped layout options resolving from the first filter value;
   - every layout ID resolving to the downloaded venue logo;
   - the metadata URL and relevant displayed fields.
5. Bump every HTML `?v=` reference to changed `tracks.js` or
   `track-images.js` assets by one, keeping equal versions for all occurrences
   of the same asset.
6. Update `sitemap.xml` `lastmod` for affected user-facing content.

## Verify

- Run `npx vitest run`.
- Start and keep running `node scripts\preview-server.cjs`.
- Inspect Leaderboards, Challenge, and a detail view for the new venue.
- Verify the venue label, all layout names, shared logo, Store link, location,
  opened date, raced-here text, and description.
- Report the Store URL, layout ID/name pairs, and preview URL.
