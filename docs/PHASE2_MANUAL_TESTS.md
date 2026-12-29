# Phase 2 Manual Test List

## Offline and exact local matches

1. Enable airplane mode and leave Online food lookup disabled with no saved key.
2. Enter `mango`; confirm the default portion is one whole fruit (200 g).
3. Enter each description and confirm the local food, portion and estimated kcal appear
   immediately:
   - `milk`
   - `banana`
   - `paratha`
   - `piyaju`
   - `daal`
   - `ekta dim`
   - `duita ruti ar daal`
   - `rice with dal`
   - `1 plate rice`
   - `2 roti and 1 egg`
   - `2 shingara`
   - `dudh cha`
   - `200g chicken`
4. Enter `asdfgh`; confirm it has no local food match and is not assigned a tiny portion.
5. Enter a likely typo such as `mangoo`; confirm it remains a suggestion or manual item rather than
   being silently assigned a food.
6. Enter `fried triangle snack with potato inside` and `rice mixed with lentils, yellow and soft`
   with no key or with lookup disabled. Confirm the full text stays in the editor, no request is
   made, and manual entry remains available.

## Consent and optional online understanding

1. Save a Google AI Studio key in Settings and confirm the interface never displays it after saving.
2. Test the key, enable lookup, and confirm the disclosure is shown before the feature is enabled.
3. Type each descriptive example above. Confirm the UI remains editable, shows "Understanding…",
   then shows separate guesses, grams, confidence, alternatives, and estimated nutrition.
4. Change a proposed food and its grams. Confirm nothing is added to the daily log until Save.
5. Press Save before a response arrives. Confirm the description appears as pending, contributes no
   calories/macros, and can be reviewed and explicitly confirmed after a result is available.
6. Disable lookup or remove the key. Confirm new descriptions stay local and no request is made.
7. Test airplane mode and a rate-limited key. Confirm typed text remains available and manual entry
   is still usable.
8. Confirm no photo is selected or sent by any text lookup flow.

## Food photos (v0.4.0)

1. Without a saved key, tap Take Food Photo and confirm it leads to Settings.
2. With a key, accept the photo consent, photograph a meal, and review the result. Change a food, edit grams with a decimal, remove an item, and save.
3. Turn on airplane mode and photograph a meal. Confirm it shows "Waiting for internet" with no error, close the app, reopen it, and turn airplane mode off. It must become "Ready to review" by itself.
4. Deny camera permission and confirm the gallery still works.
5. Edit the saved entry from Today and from History, and confirm there is no duplicate.

Automated tests mock the provider responses. A live Gemini request and device-level network behavior
have not been exercised by those tests.
