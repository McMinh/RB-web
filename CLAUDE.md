# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Overview

Riftbound TCG collection manager: a static site (plain HTML/CSS/JS, no build step, no dependencies, no test suite) hosted on GitHub Pages at https://mcminh.github.io/RB-web/. All user data lives in the browser's LocalStorage. The owner writes in Vietnamese: UI text, code comments, commit messages and PR titles are in Vietnamese.

## Commands

- Run locally: serve the repo root over HTTP (the app `fetch()`es `data/*.json`, so `file://` won't work), e.g. `python3 -m http.server` then open http://localhost:8000.
- Refresh card data: `node scripts/fetch-cards.js` (or `node scripts/fetch-cards.js saved-gallery.html` to parse a saved page instead of downloading).
- Refresh ban list: `node scripts/fetch-banlist.js` (`<file.html>` to parse a saved page; `--offline` to only re-resolve `ids` from the `names` already in `data/banned.json`).
- Fix duplicate IDs in an existing `data/cards.json`: `node scripts/dedupe-cards.js`.

Node 20, standard library only.

## Architecture

### Front end

- `index.html` has five tabs (`data-tab` → `section#tab-<name>`): collection, search, deck, import, stats.
- `app.js` loads first and defines shared globals (`cardDatabase`, `cardMap`, `loadCollection`, `loadFoil`, `escapeHTML`, `isLandscape`, `fitOrientation`, `openImageModal`, …). `deck.js` is loaded after it and relies on those globals; there are no modules.
- **Cache busting:** `index.html` references `style.css?v=N`, `app.js?v=N`, `deck.js?v=N`. Bump `N` (all three together) whenever CSS or JS changes, otherwise phones keep the stale cached files.
- LocalStorage keys: `riftbound_collection` (id → regular count), `riftbound_collection_foil` (id → foil count), `riftbound_decks`, `riftbound_ids_version`.
- Foil counts exist only for `FOIL_RARITIES` (Common/Uncommon) and never for sets in `NO_FOIL_SETS` (currently `OGS`); stored foil counts for ineligible cards are folded into regular on load.
- When card IDs change: bump `ID_VERSION` in `app.js` and add old→new pairs to `data/id-migration.json`; saved collections migrate once, all at once (some old IDs equal other cards' new IDs). When cards are removed from the data: add them to `REMOVED_CARD_IDS` so saved collections get cleaned.
- `deck.js` implements the official deck rules (listed in its header comment). Copy limits and "owned" counts group printings by base name (stripping "(Signature)", "(Overnumbered)", "(Alternate Art)"). Banned cards are errors.

### Card data pipeline

`data/cards.json` is generated; don't hand-edit it. `scripts/fetch-cards.js` builds it from Riot's official gallery (https://playriftbound.com/en-us/card-gallery/, read from the page's `__NEXT_DATA__` JSON) in this order:

1. Normalize each card; ID = the code printed on the card without the `/total` (e.g. `UNL-121`, `UNL-116a`, `UNL-229*`).
2. Drop excluded cards (`isExcluded`: Tokens and Common Runes; Showcase Runes are kept). The official gallery has no promo cards.
3. `dedupeCards` (`scripts/dedupe-cards.js`) guarantees unique IDs.
4. Append `data/cards-supplement.json`: real cards missing from the gallery (VEN/UNL/SFD Showcase Runes). Official data wins if the gallery later has the same ID.
5. Apply `data/card-overrides.json`: fills only fields Riot left empty, unless the entry has `"force": true` (used where Riot's data is wrong).
6. Refuse to write if the card count drops below 95% of the previous file.

`scripts/fetch-banlist.js` parses the "Constructed Format Legality" and "2v2 Constructed Legality" tables from the Rules Hub into `data/banned.json`. Bans are by card name; the script resolves the `ids` of every printing of each name from `cards.json`.

`.github/workflows/update-cards.yml` runs both scripts every Monday (also on manual dispatch and on pushes to `main` touching `scripts/**` or the workflow) and opens/updates a PR from the `auto/update-cards` branch when `data/cards.json` or `data/banned.json` change.

### Data source rules (owner's decisions)

- Riot's official gallery and Rules Hub are the primary sources. Third-party sources are used only to fill gaps, through `cards-supplement.json` / `card-overrides.json`, so the weekly refresh keeps them.
- Card images should show a printed code matching the card's own set.
