# Task: GYM BRO v0.3.0 — casual food entry and on-device photo analysis

You are working in the GYM BRO repo (Expo SDK 58, React Native 0.88, npm workspaces, SQLite).
Follow this document in order. Do not redesign it. If a step is impossible, STOP, say exactly why,
and ask. Never fake a result, stub a feature as "done", or invent nutrition numbers.

## Hard rules

1. A photo, thumbnail, or anything derived from a photo (labels, ingredients, embeddings) must NEVER
   leave the device. The photo flow makes zero network requests.
2. No analytics, crash-reporting or ads SDKs.
3. Typing and saving food must never block on a spinner or on the network.
4. All numbers are estimates: label them, and let the user edit grams before or after saving.
5. No API key or token in the repo, APK, logs, CSV export or error messages.
6. Read apps/mobile/AGENTS.md and check current docs for every library before using it.
7. Keep existing user data. Schema changes go through a versioned migration.
8. Work in 4 phases. Per the owner's direction, Phases 1 and 2 are combined in the current pull
   request; Phases 3 and 4 remain separate pull requests. Each must pass: npm test,
   npm run typecheck, npm run lint, npm run format:check.

---

## Phase 1: Food database and casual text entry (fully offline)

### 1.1 Database: `apps/mobile/src/nutrition/data/`

Create `foods.json` with at least 250 foods, mainly Bangladeshi and South Asian, plus common
international foods. Each record:

```ts
{ id, name, aliases: string[],            // English, Banglish and Bangla script
  per100g: { kcal, protein, carbs, fat, fibre },
  units: { [unit: string]: number },      // grams per 1 unit
  defaultUnit: string,
  source: string,                         // FoodData Central ID, or "recipe"
  recipe?: { foodId: string, grams: number }[], cookedWeight?: number }
```

- Ingredient values come only from the owner-provided USDA Foundation Foods and SR Legacy CSV ZIPs.
  Write a script in `scripts/` that reads those local ZIPs, records each FDC ID, and uses no API key
  or network access. Do not commit extracted files or type nutrient values from memory.
- Cooked dishes (shingara, dudh cha, biryani, khichuri, curries, bhorta, pitha, sweets) are
  calculated from a recipe of ingredients. List these recipes in the PR so the owner can review them.
- Do not copy another food table unless its licence allows it.
- Must include at least: bhat/rice, polao, khichuri, biryani, tehari, roti, paratha, luchi, dal,
  egg (boiled/fried/omelette), chicken, beef and mutton curry, hilsa, rui, small fish, shrimp,
  aloo bhorta, begun bhaji, mixed vegetables, shak, shingara, samosa, puri, piyaju, beguni, chola,
  fuchka, chotpoti, jhalmuri, dudh cha, rong cha, coffee, milk, yogurt, mishti doi, rasgulla,
  jilapi, banana, mango, apple, biscuits, bread, noodles, burger, pizza, soft drinks.

Starting portion weights (editable estimates, keep in the data, not in UI code):

| Food / unit             | Grams  |
| ----------------------- | ------ |
| 1 plate cooked rice     | 250    |
| 1 cup cooked rice       | 160    |
| 1 roti                  | 40     |
| 1 paratha               | 80     |
| 1 shingara              | 60     |
| 1 bowl dal              | 200    |
| 1 cup tea               | 150    |
| 1 glass (milk, drinks)  | 250    |
| 1 egg                   | 50     |
| 1 piece chicken or fish | 80     |
| 1 tablespoon / teaspoon | 15 / 5 |

Starting recipes: shingara (per 60 g piece): 25 g flour, 30 g potato, 8 g oil.
Dudh cha (per 150 ml cup): water, 60 g whole milk, 10 g sugar, tea.

### 1.2 Parser: `apps/mobile/src/nutrition/parse.ts`

Pure function, no network, returns a list of `{ rawText, foodId | null, quantity, unit, grams, confidence }`.

- Split on commas, "+", "and", "ar", "আর", "এবং", newlines. Do not split a known food name.
  "with" also splits, unless the whole phrase is a known food.
- Numbers: digits, decimals, Bangla digits, fractions ("1/2"), words in English and Banglish
  (one, two, half, ek, dui, tin, char, adha, der, arai). "a/an" = 1.
- Units with synonyms: plate/thala, cup/kap, bowl/bati, glass, piece/pcs/ta/ti, spoon/chamoch, g, kg, ml.
- Size words: small = 0.75, large/big/boro = 1.35, "ektu"/little = 0.5. Never apply these to explicit grams.
- No number = 1 default unit.
- Matching order: exact alias, normalised alias (case, spaces, plurals, common spellings such as
  shingara/singara/singra), then fuzzy match with a strict threshold. A weak match is NOT accepted
  silently: show it as "Did you mean …?".

Tests (all required): "1 plate rice", "2 shingara", "dudh cha", "2 roti and 1 egg", "half plate
biryani", "১ প্লেট ভাত", "ek bati dal", "200g chicken", "2 singara ar 1 cup cha", gibberish.

### 1.3 UI: `apps/mobile/src/app/food-entry.tsx`

- Replace the search list with one large text box: placeholder "e.g. 2 shingara and dudh cha".
- Parse on every keystroke (database loaded once). Under the box show one row per item: name,
  quantity, grams, kcal, protein, and "estimate". Results appear instantly, with no spinner.
- Tapping a row lets the user change food, quantity or grams.
- One button saves all rows in one transaction with the chosen meal.
- Unknown item: show "Not recognised yet" with manual fields (name, grams, kcal, macros). Save it
  to a `custom_foods` table so the same words work next time.
- Editing an old entry must work for every database and custom food, not only the 14 starter foods.

### 1.4 Migration

Use versioned migrations through DATABASE_VERSION = 3 in `database/migrate.ts`: v1 to v2 adds
`custom_foods` and `food_lookup_cache`; v2 to v3 adds the text-description cache and pending lookup
tables. Store per-100 g values and the food id with each new entry. Old entries must still display
and edit.
Update CSV export and "Delete food history" to cover the new data as appropriate. Add a v1 → v2
migration test with existing rows.

---

## Phase 2: Optional online understanding of typed food descriptions

The app must be fully usable without a key, consent, or network. Never start photo analysis in this
phase.

- Keep exact local name and alias matches instant and offline. Do not silently accept fuzzy matches.
  Suggestions remain user-selectable. If any part of the description is not an exact local match,
  send the entire typed description (maximum 300 characters) for understanding; do not make the user
  learn or add food names first.
- Understand English, Banglish, Bangla, typos, quantities, spelling variants, and descriptive phrases
  such as "fried triangle snack with potato inside" or "rice mixed with lentils, yellow and soft".
  Give the model the full text plus the local database food IDs and names to choose from.
- Model output is JSON with `items`; each item includes a name, matching local food ID or null,
  estimated grams, confidence, and up to three alternatives. For a non-matching food only, include
  per-100 g nutrition estimates. Calculate a matched food's nutrition only from the local database.
  Validate every response and all per-100 g estimates with zod before showing or saving them.
- Put the network provider behind one text-understanding interface so a later on-device provider can
  replace it. The text provider accepts only the entire typed description (maximum 300 characters)
  and the database food ID/name list. It must not import anything from the photo module. Never send
  photos, thumbnails, labels, ingredients, or other photo-derived data.
- Settings: "Online food lookup" is off by default and has a key field, Save, Test, Remove, and a
  "Get a free key" link to https://aistudio.google.com/apikey. Store the owner's key with
  `expo-secure-store` only; never put it in preferences, SQLite, logs, CSV, errors, or requests other
  than the `x-goog-api-key` header.
- Show and require affirmative consent before enabling: "Food names you type that the app doesn't
  know are sent to Google. On the free tier Google may use them to improve its products and people
  may review them. Photos are never sent." No key or no consent means no food-description request;
  keep the typed text and show local suggestions/manual nutrition fields. The Settings Test button
  may make a metadata-only request after an explicit tap; it never sends a food description.
- Use `gemini-3.5-flash-lite` from one constant. Verify its current free-tier availability against
  Google's official model/pricing documentation
  (`https://aistudio.google.com/docs/models/gemini-3.5-flash-lite`). Request JSON using a schema.
  Do not use Google Search grounding.
- Never freeze or block typing/saving. Show "Understanding…" while a request runs, make every guess
  editable (food choice and grams), and save nothing until the user presses Save. If the user saves
  before a result arrives, persist the typed description as pending with no calories or macros, keep
  it out of nutrition totals, and offer it for later review and explicit confirmation. Retry pending
  descriptions on the next app start only while lookup is enabled, consented, and a key is available.
- Use an eight-second timeout. Cache validated successful results. Label unmatched values "AI
  estimate"; never imply they came from USDA. Matched IDs always use local nutrient values.
- Handle offline, invalid output, bad keys, timeouts, and HTTP 429 quietly while preserving the
  manual-entry option. Do not log request content or provider responses.
- Test valid and invalid mocked responses, timeout, offline, rate limit, cache and pending-confirm
  flows. Check realistic kcal ranges for "1 plate rice", "2 roti and 1 egg", "2 shingara",
  "dudh cha", and "200g chicken"; "asdfgh" must not match. Provide a manual test list including the
  two descriptive examples above. Do not claim real AI works unless a real request was actually run.

---

## Phase 3: On-device photo analysis

### 3.1 Spike FIRST (do not build UI until this works)

- Use `llama.rn` (needs New Architecture and a native build; it will not run in Expo Go). Follow its
  README for Android and Expo plugin setup. Confirm it builds with React Native 0.88.
- Model: `unsloth/gemma-4-E2B-it-GGUF` from Hugging Face (Apache 2.0):
  - `gemma-4-E2B-it-Q4_K_M.gguf` (about 3.1 GB)
  - `mmproj-F16.gguf` (about 986 MB, SHA256
    140be8d7849741f88c50757d529b84373ee8e27052cc2236855b537f4a8215fa)
- Pin a repository commit in the URLs and verify size and SHA256 of both files after download.
- Build a release APK, run one food photo in airplane mode, and report RAM use and time taken.
  The owner must confirm this on a real phone. If it fails, STOP and report. Do not switch to a cloud
  vision API.

### 3.2 Model download screen

- Before download show: about 4.1 GB, Wi-Fi recommended, needs about 6 GB free storage.
- Check device RAM with `expo-device`. Under 6 GB: disable photo analysis and explain.
  6–8 GB: allow with a "may be slow or fail" warning.
- Downloads resume, show progress, can be cancelled and deleted from Settings.
  This download is the only network use of this feature, and nothing about the user is sent.

### 3.3 Photo flow (`src/vision/`)

- "Take Food Photo" offers Camera or Gallery (`expo-image-picker`). Remove "COMING LATER".
- Resize to max 896 px with `expo-image-manipulator`. Delete all temporary copies after analysis,
  cancel or error (and clean leftovers at startup). Do not add camera photos to the gallery.
- Do not request microphone or location permissions.
- Load the model only when needed, release it afterwards. Show progress and a Cancel button.
- Ask the model for JSON only:
  `{ "items": [{ "name", "grams_estimate", "grams_min", "grams_max", "likely_ingredients": [{ "name", "grams" }], "confidence": "low|medium|high" }] }`
- Validate with zod; retry once on invalid output; then offer manual entry. "No food found" is valid.
- Calculate nutrition from the local database (match the dish; otherwise sum matched ingredients).
  Never trust calorie totals written by the model. Unmatched items are flagged for manual input,
  never counted as 0 silently. Never call textLookup from this flow.
- Review screen: each item with editable name, grams (with range), ingredients, kcal, protein,
  carbs, fat, fibre and confidence; add/remove items. Nothing is saved until the user confirms.
  Say that hidden oil, sugar and portion size cannot be measured reliably from a photo.
- Save with entry_method 'photo' and fill `entry_ingredients`.

### 3.4 Privacy tests

- A test fails if anything under `src/vision/` imports textLookup or uses fetch, XMLHttpRequest,
  WebSocket or an upload API. Keep the model downloader outside `src/vision/`.
- Manual check: with the model installed, the whole photo flow works in airplane mode.

---

## Phase 4: Release

- app.json: version 0.3.0, android.versionCode 6, ios.buildNumber "6".
- Update the in-app privacy text, README, docs/ARCHITECTURE.md, docs/ROADMAP.md and the release
  notes in `.github/workflows/android-preview-release.yml` (they currently say there is no AI).
- Keep assembleRelease and the bundle check. Confirm the APK does not contain the model files.
- After all PRs are merged and the owner has tested on a phone, create tag `v0.3.0-m3` on main.
  If you cannot merge or tag, give the owner the steps. Do not claim a release exists until the
  workflow succeeds and the APK is attached.

## Owner's phone checklist

- Upgrade over the old version: old entries still there.
- Airplane mode: "1 plate rice", "2 shingara", "dudh cha" give results instantly.
- Airplane mode: photo analysis works after the model is downloaded.
- No key set: the app works and never asks for one.
- Delete model and delete key both work.
