import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import prettier from 'prettier';

const root = process.cwd();
const foundationZip =
  process.argv.find((arg) => arg.startsWith('--foundation='))?.slice(13) ??
  path.join(root, 'FoodData_Central_foundation_food_csv_2026-10-29.zip');
const legacyZip =
  process.argv.find((arg) => arg.startsWith('--legacy='))?.slice(9) ??
  path.join(root, 'FoodData_Central_sr_legacy_food_csv_2018-04.zip');
const output =
  process.argv.find((arg) => arg.startsWith('--out='))?.slice(5) ??
  path.join(root, 'apps/mobile/src/nutrition/data/foods.json');

const temporaryDirectories = [];
process.on('exit', () => {
  for (const directory of temporaryDirectories) {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

for (const zipPath of [foundationZip, legacyZip]) {
  if (!fs.existsSync(zipPath)) {
    throw new Error(`Missing local USDA ZIP: ${zipPath}`);
  }
}

function extract(zipPath, label) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), `gym-bro-${label}-`));
  temporaryDirectories.push(directory);
  execFileSync('unzip', ['-q', '-o', zipPath, '-d', directory], { stdio: 'inherit' });
  const nested = fs
    .readdirSync(directory)
    .map((name) => path.join(directory, name))
    .find((candidate) => fs.statSync(candidate).isDirectory());
  return nested ?? directory;
}

function parseCsv(filePath) {
  const text = fs.readFileSync(filePath, 'utf8');
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (char === '"') {
      if (quoted && text[index + 1] === '"') {
        field += '"';
        index += 1;
      } else {
        quoted = !quoted;
      }
    } else if (char === ',' && !quoted) {
      row.push(field);
      field = '';
    } else if ((char === '\n' || char === '\r') && !quoted) {
      if (char === '\r' && text[index + 1] === '\n') index += 1;
      if (field !== '' || row.length > 0) {
        row.push(field);
        rows.push(row);
        row = [];
        field = '';
      }
    } else {
      field += char;
    }
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  const headers = rows.shift();
  return rows.map((values) =>
    Object.fromEntries(headers.map((header, index) => [header, values[index] ?? ''])),
  );
}

const foundationDir = extract(path.resolve(foundationZip), 'fdc-foundation');
const legacyDir = extract(path.resolve(legacyZip), 'fdc-legacy');

const foundationFiles = fs.readdirSync(foundationDir);
const legacyFiles = fs.readdirSync(legacyDir);
if (
  !foundationFiles.includes('food.csv') ||
  !foundationFiles.includes('food_nutrient.csv')
) {
  throw new Error('Foundation ZIP does not contain the expected CSV files.');
}
if (!legacyFiles.includes('food.csv') || !legacyFiles.includes('food_nutrient.csv')) {
  throw new Error('SR Legacy ZIP does not contain the expected CSV files.');
}

const foundationFoods = parseCsv(path.join(foundationDir, 'food.csv'));
const legacyFoods = parseCsv(path.join(legacyDir, 'food.csv'));
const foundationNutrients = parseCsv(path.join(foundationDir, 'food_nutrient.csv'));
const legacyNutrients = parseCsv(path.join(legacyDir, 'food_nutrient.csv'));
const allFoods = [...foundationFoods, ...legacyFoods];
const allNutrients = [...foundationNutrients, ...legacyNutrients];

const nutrientByFdc = new Map();
for (const row of allNutrients) {
  const id = row.fdc_id;
  if (!id) continue;
  if (!nutrientByFdc.has(id)) nutrientByFdc.set(id, new Map());
  const amount = Number(row.amount);
  if (Number.isFinite(amount)) nutrientByFdc.get(id).set(row.nutrient_id, amount);
}

function nutrientsFor(fdcId) {
  const nutrients = nutrientByFdc.get(String(fdcId)) ?? new Map();
  return {
    kcal: nutrients.get('1008') ?? nutrients.get('2048') ?? nutrients.get('2047') ?? null,
    protein: nutrients.get('1003') ?? null,
    carbs: nutrients.get('1005') ?? nutrients.get('1050') ?? null,
    fat: nutrients.get('1004') ?? nutrients.get('2044') ?? null,
    fibre: nutrients.get('1079') ?? null,
  };
}

function isUsable(fdcId) {
  const values = nutrientsFor(fdcId);
  const macroTotal = values.protein + values.carbs + values.fat;
  const fibreIsPlausible =
    values.fibre === null || (values.fibre >= 0 && values.fibre <= values.carbs);
  const macroCalories = values.protein * 4 + values.carbs * 4 + values.fat * 9;
  const caloriesArePlausible =
    values.kcal !== null &&
    Math.abs(values.kcal - macroCalories) <= Math.max(50, macroCalories * 0.35);
  return (
    values.kcal !== null &&
    values.kcal >= 0 &&
    values.kcal <= 900 &&
    values.protein !== null &&
    values.protein >= 0 &&
    values.protein <= 100 &&
    values.carbs !== null &&
    values.carbs >= 0 &&
    values.carbs <= 100 &&
    values.fat !== null &&
    values.fat >= 0 &&
    values.fat <= 100 &&
    macroTotal <= 100 &&
    fibreIsPlausible &&
    caloriesArePlausible
  );
}

function round(value) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.round((number + Number.EPSILON) * 10) / 10 : 0;
}
function roundOrNull(value) {
  return value === null ? null : round(value);
}

const foundationIds = new Set(
  fs.existsSync(path.join(foundationDir, 'foundation_food.csv'))
    ? parseCsv(path.join(foundationDir, 'foundation_food.csv')).map((row) => row.fdc_id)
    : foundationFoods.map((row) => row.fdc_id),
);
const banned =
  /(babyfood|infant|dog food|cat food|meal replacement|multivitamin|vitamin|mineral)/i;
function isBannedDescription(description) {
  return banned.test(description) && !/^milk[, ]/i.test(description);
}

function findRecords(terms, limit = 12) {
  const found = new Map();
  for (const term of terms) {
    const normalizedTerm = term.toLowerCase();
    const matches = allFoods
      .filter((row) => row.description)
      .filter((row) => !isBannedDescription(row.description))
      .filter((row) => isUsable(row.fdc_id))
      .filter((row) => {
        const description = row.description.toLowerCase();
        if (
          normalizedTerm.includes('milk') &&
          /potato|margarine|milk substitute/.test(description)
        ) {
          return false;
        }
        if (
          normalizedTerm.includes('oil') &&
          (!/^oil[, ]/.test(description) ||
            /butter|margarine|spread|hydrogenated/.test(description))
        ) {
          return false;
        }
        return true;
      })
      .filter((row) => row.description.toLowerCase().includes(normalizedTerm))
      .sort((left, right) => {
        const leftFoundation = foundationIds.has(left.fdc_id) ? 1 : 0;
        const rightFoundation = foundationIds.has(right.fdc_id) ? 1 : 0;
        return rightFoundation - leftFoundation;
      });
    for (const match of matches.slice(0, limit)) found.set(match.fdc_id, match);
  }
  return [...found.values()];
}

function recordFor(terms) {
  for (const term of terms) {
    const matches = allFoods
      .filter((row) => row.description?.toLowerCase().includes(term.toLowerCase()))
      .filter((row) => isUsable(row.fdc_id))
      .filter((row) => !isBannedDescription(row.description))
      .filter((row) => {
        const query = term.toLowerCase();
        const description = row.description.toLowerCase();
        if (
          query.includes('milk') &&
          /potato|margarine|milk substitute/.test(description)
        ) {
          return false;
        }
        if (
          query.includes('oil') &&
          (!/^oil[, ]/.test(description) ||
            /butter|margarine|spread|hydrogenated/.test(description))
        ) {
          return false;
        }
        return true;
      })
      .sort((left, right) => {
        const leftFoundation = foundationIds.has(left.fdc_id) ? 1 : 0;
        const rightFoundation = foundationIds.has(right.fdc_id) ? 1 : 0;
        return rightFoundation - leftFoundation;
      });
    if (matches[0]) return matches[0];
  }
  return null;
}

const targetTerms = [
  'rice',
  'lentil',
  'dal',
  'egg',
  'chicken',
  'beef',
  'lamb',
  'mutton',
  'fish',
  'herring',
  'tilapia',
  'shrimp',
  'prawn',
  'potato',
  'eggplant',
  'mixed vegetables',
  'spinach',
  'shak',
  'tomato',
  'onion',
  'garlic',
  'ginger',
  'wheat flour',
  'roti',
  'chapati',
  'paratha',
  'bread',
  'noodle',
  'milk',
  'yogurt',
  'banana',
  'mango',
  'apple',
  'orange',
  'guava',
  'papaya',
  'biscuit',
  'cookie',
  'pizza',
  'burger',
  'coffee',
  'tea',
  'soft drink',
  'sugar',
  'oil',
  'beef curry',
  'chicken curry',
  'fish curry',
  'lentils',
  'samosa',
  'puri',
  'shrimp',
  'yogurt',
];

const selected = new Map();
for (const row of findRecords(targetTerms, 10)) selected.set(row.fdc_id, row);

const generalTerms = [
  'fruit, raw',
  'vegetables, raw',
  'meat, cooked',
  'fish, cooked',
  'cheese',
  'cereal',
  'pasta',
  'beans',
  'nuts',
  'juice',
  'soup',
];
for (const row of findRecords(generalTerms, 30)) selected.set(row.fdc_id, row);

const requiredRecords = [
  ['rice', ['rice']],
  ['roti', ['chapati', 'roti']],
  ['paratha', ['paratha']],
  ['egg', ['egg, whole']],
  ['lentils', ['lentils, mature', 'lentils, dry']],
  ['chicken', ['chicken, breast', 'chicken, broilers']],
  ['beef', ['beef, chuck']],
  ['mutton', ['lamb, ground']],
  ['hilsa', ['fish, herring', 'herring']],
  ['fish', ['tilapia', 'fish, salmon']],
  ['shrimp', ['shrimp']],
  ['vegetables', ['eggplant', 'spinach', 'potato']],
  ['milk', ['milk, whole', 'milk, fluid']],
  ['tea', ['beverages, tea']],
  ['coffee', ['coffee']],
  ['yogurt', ['yogurt']],
  ['banana', ['banana']],
  ['mango', ['mango']],
  ['apple', ['apple']],
  ['biscuit', ['biscuit']],
  ['bread', ['bread, white']],
  ['noodles', ['noodle']],
  ['burger', ['burger']],
  ['pizza', ['pizza']],
  ['soft drink', ['soft drink', 'carbonated']],
];

for (const [, terms] of requiredRecords) {
  const row = recordFor(terms);
  if (row) selected.set(row.fdc_id, row);
}

const entries = [...selected.values()]
  .filter((row) => isUsable(row.fdc_id))
  .filter(
    (row, index, rows) =>
      rows.findIndex((candidate) => candidate.description === row.description) === index,
  )
  .slice(0, 300);

function aliasBase(name) {
  return [name, name.replace(/[(),]/g, ' ').replace(/\s+/g, ' ').trim()];
}

const foods = entries.map((row) => {
  const nutrients = nutrientsFor(row.fdc_id);
  return {
    id: `fdc-${row.fdc_id}`,
    name: row.description,
    aliases: aliasBase(row.description),
    per100g: {
      kcal: round(nutrients.kcal),
      protein: round(nutrients.protein),
      carbs: round(nutrients.carbs),
      fat: round(nutrients.fat),
      fibre: roundOrNull(nutrients.fibre),
    },
    units: { g: 1, kg: 1000, serving: 100 },
    defaultUnit: 'serving',
    source: row.fdc_id,
  };
});

function findForRecipe(terms) {
  const record = recordFor(terms);
  if (!record) return null;
  const existing = foods.find((food) => food.id === `fdc-${record.fdc_id}`);
  if (existing) return existing;
  const nutrients = nutrientsFor(record.fdc_id);
  const food = {
    id: `fdc-${record.fdc_id}`,
    name: record.description,
    aliases: aliasBase(record.description),
    per100g: {
      kcal: round(nutrients.kcal),
      protein: round(nutrients.protein),
      carbs: round(nutrients.carbs),
      fat: round(nutrients.fat),
      fibre: roundOrNull(nutrients.fibre),
    },
    units: { g: 1, kg: 1000, serving: 100 },
    defaultUnit: 'serving',
    source: record.fdc_id,
  };
  foods.push(food);
  return food;
}

function recipeFood(id, name, aliases, cookedWeight, defaultUnit, units, ingredients) {
  const totals = { kcal: 0, protein: 0, carbs: 0, fat: 0, fibre: 0 };
  let fibreIsKnown = true;
  const recipe = [];
  const missing = [];

  for (const ingredient of ingredients) {
    const food = findForRecipe(ingredient.terms);
    if (!food) {
      missing.push(ingredient.label);
      continue;
    }
    const description = food.name.toLowerCase();
    const descriptorChecks = {
      oil:
        /^oil[, ]/.test(description) &&
        !/butter|margarine|spread|hydrogenated/.test(description),
      'vegetable oil':
        /^oil[, ]/.test(description) &&
        !/butter|margarine|spread|hydrogenated/.test(description),
      'whole milk':
        /^milk[, ]/.test(description) && !/potato|margarine/.test(description),
      chicken: /^chicken[, ]/.test(description) && /raw/.test(description),
      beef: /^beef[, ]/.test(description) && /raw/.test(description),
      mutton: /^lamb[, ]/.test(description) && /raw/.test(description),
      'Atlantic herring': /^fish, herring, atlantic, raw/.test(description),
      'wheat flour': /flour, wheat/.test(description),
    };
    if (descriptorChecks[ingredient.label] === false) {
      throw new Error(
        `FDC ${food.source} (${food.name}) does not match recipe ingredient "${ingredient.label}".`,
      );
    }
    recipe.push({ foodId: food.id, grams: ingredient.grams });
    const scale = ingredient.grams / 100;
    totals.kcal += food.per100g.kcal * scale;
    totals.protein += food.per100g.protein * scale;
    totals.carbs += food.per100g.carbs * scale;
    totals.fat += food.per100g.fat * scale;
    if (food.per100g.fibre === null) fibreIsKnown = false;
    else totals.fibre += food.per100g.fibre * scale;
  }

  if (missing.length > 0) return { missing };
  const scale = 100 / cookedWeight;
  return {
    missing,
    food: {
      id,
      name,
      aliases,
      per100g: {
        kcal: round(totals.kcal * scale),
        protein: round(totals.protein * scale),
        carbs: round(totals.carbs * scale),
        fat: round(totals.fat * scale),
        fibre: fibreIsKnown ? round(totals.fibre * scale) : null,
      },
      units,
      defaultUnit,
      source: 'recipe',
      recipe,
      cookedWeight,
    },
  };
}

const recipes = [
  recipeFood(
    'recipe-shingara',
    'Shingara',
    ['shingara', 'singara', 'singra', 'শিঙ্গারা'],
    60,
    'piece',
    { piece: 60, g: 1, kg: 1000 },
    [
      { label: 'wheat flour', grams: 25, terms: ['Flour, wheat, all-purpose'] },
      {
        label: 'potato',
        grams: 30,
        terms: [
          'Potatoes, red, without skin, raw',
          'Potatoes, russet, without skin, raw',
          'potato',
        ],
      },
      {
        label: 'vegetable oil',
        grams: 8,
        terms: ['Oil, soybean, salad or cooking', 'Oil, soybean'],
      },
    ],
  ),
  recipeFood(
    'recipe-dudh-cha',
    'Dudh cha',
    ['dudh cha', 'milk tea', 'দুধ চা'],
    150,
    'cup',
    { cup: 150, glass: 250, ml: 1, l: 1000 },
    [
      { label: 'tap water', grams: 80, terms: ['Beverages, water, tap'] },
      {
        label: 'whole milk',
        grams: 60,
        terms: ['Milk, whole, 3.25% milkfat, with added vitamin D', 'Milk, whole'],
      },
      { label: 'sugar', grams: 10, terms: ['Sugar, Granulated', 'Sugars, granulated'] },
      {
        label: 'tea',
        grams: 2,
        terms: ['Beverages, tea, green, brewed', 'Beverages, tea, black'],
      },
    ],
  ),
  recipeFood(
    'recipe-biryani',
    'Biryani',
    ['biryani', 'বিরিয়ানি'],
    250,
    'plate',
    { plate: 250, bowl: 200, g: 1, kg: 1000 },
    [
      {
        label: 'cooked rice',
        grams: 100,
        terms: [
          'Rice, white, long-grain, regular, cooked',
          'Rice, cooked',
          'Wild rice, cooked',
        ],
      },
      { label: 'chicken', grams: 80, terms: ['Chicken, breast', 'Chicken, broilers'] },
      { label: 'onion', grams: 20, terms: ['Onion, raw', 'Onions, raw'] },
      { label: 'tomato', grams: 20, terms: ['Tomatoes, red, ripe, raw', 'Tomato, raw'] },
      {
        label: 'vegetable oil',
        grams: 10,
        terms: ['Oil, soybean, salad or cooking', 'Oil, soybean'],
      },
    ],
  ),
  recipeFood(
    'recipe-khichuri',
    'Khichuri',
    ['khichuri', 'kichuri', 'খিচুরি'],
    250,
    'bowl',
    { bowl: 250, plate: 250, g: 1, kg: 1000 },
    [
      {
        label: 'cooked rice',
        grams: 100,
        terms: ['Rice, white, long-grain, regular, cooked', 'Rice, cooked'],
      },
      {
        label: 'lentils',
        grams: 50,
        terms: ['Lentils, mature seeds, cooked', 'lentils, dry'],
      },
      {
        label: 'potato',
        grams: 40,
        terms: ['Potatoes, red, without skin, raw', 'potato'],
      },
      {
        label: 'oil',
        grams: 8,
        terms: ['Oil, soybean, salad or cooking', 'Oil, soybean'],
      },
    ],
  ),
  recipeFood(
    'recipe-chicken-curry',
    'Chicken curry',
    ['chicken curry', 'murghi', 'চিকেন কারি'],
    200,
    'bowl',
    { bowl: 200, piece: 80, g: 1, kg: 1000 },
    [
      { label: 'chicken', grams: 120, terms: ['Chicken, breast', 'Chicken, broilers'] },
      { label: 'onion', grams: 20, terms: ['Onion, raw', 'Onions, raw'] },
      { label: 'tomato', grams: 15, terms: ['Tomatoes, red, ripe, raw', 'Tomato, raw'] },
      {
        label: 'oil',
        grams: 10,
        terms: ['Oil, soybean, salad or cooking', 'Oil, soybean'],
      },
    ],
  ),
  recipeFood(
    'recipe-beef-curry',
    'Beef curry',
    ['beef curry', 'গরুর মাংসের কারি'],
    200,
    'bowl',
    { bowl: 200, piece: 80, g: 1, kg: 1000 },
    [
      { label: 'beef', grams: 120, terms: ['Beef, chuck', 'Beef, ground'] },
      { label: 'onion', grams: 20, terms: ['Onion, raw', 'Onions, raw'] },
      { label: 'tomato', grams: 15, terms: ['Tomatoes, red, ripe, raw', 'Tomato, raw'] },
      {
        label: 'oil',
        grams: 10,
        terms: ['Oil, soybean, salad or cooking', 'Oil, soybean'],
      },
    ],
  ),
  recipeFood(
    'recipe-mutton-curry',
    'Mutton curry',
    ['mutton curry', 'খাসির মাংসের কারি'],
    200,
    'bowl',
    { bowl: 200, piece: 80, g: 1, kg: 1000 },
    [
      { label: 'mutton', grams: 120, terms: ['Lamb, ground, raw'] },
      { label: 'onion', grams: 20, terms: ['Onion, raw', 'Onions, raw'] },
      { label: 'tomato', grams: 15, terms: ['Tomatoes, red, ripe, raw', 'Tomato, raw'] },
      {
        label: 'oil',
        grams: 10,
        terms: ['Oil, soybean, salad or cooking', 'Oil, soybean'],
      },
    ],
  ),
  recipeFood(
    'recipe-hilsa-herring',
    'Hilsa / ilish (Atlantic herring substitute)',
    ['hilsa', 'ilish', 'ইলিশ'],
    80,
    'piece',
    { piece: 80, g: 1, kg: 1000 },
    [
      {
        label: 'Atlantic herring',
        grams: 100,
        terms: ['Fish, herring, Atlantic, raw'],
      },
    ],
  ),
  recipeFood(
    'recipe-aloo-bhorta',
    'Aloo bhorta',
    ['aloo bhorta', 'আলুর ভর্তা'],
    100,
    'bowl',
    { bowl: 100, g: 1, kg: 1000 },
    [
      {
        label: 'potato',
        grams: 70,
        terms: ['Potatoes, red, without skin, raw', 'potato'],
      },
      { label: 'onion', grams: 15, terms: ['Onion, raw', 'Onions, raw'] },
      {
        label: 'oil',
        grams: 5,
        terms: ['Oil, soybean, salad or cooking', 'Oil, soybean'],
      },
    ],
  ),
  recipeFood(
    'recipe-begun-bhaji',
    'Begun bhaji',
    ['begun bhaji', 'বেগুন ভাজি'],
    100,
    'piece',
    { piece: 100, g: 1, kg: 1000 },
    [
      { label: 'eggplant', grams: 90, terms: ['Eggplant, raw', 'Eggplant'] },
      {
        label: 'oil',
        grams: 10,
        terms: ['Oil, soybean, salad or cooking', 'Oil, soybean'],
      },
    ],
  ),
  recipeFood(
    'recipe-polao',
    'Polao',
    ['polao', 'pilaf', 'polaw', 'পোলাও'],
    250,
    'plate',
    { plate: 250, bowl: 200, g: 1, kg: 1000 },
    [
      {
        label: 'cooked rice',
        grams: 150,
        terms: ['Rice, white, long-grain, regular, cooked', 'Rice, cooked'],
      },
      { label: 'oil', grams: 10, terms: ['Vegetable Oil', 'Oil, soybean'] },
      { label: 'chicken', grams: 50, terms: ['Chicken, breast', 'Chicken, broilers'] },
    ],
  ),
  recipeFood(
    'recipe-tehari',
    'Tehari',
    ['tehari', 'তেহারি'],
    250,
    'plate',
    { plate: 250, bowl: 200, g: 1, kg: 1000 },
    [
      {
        label: 'cooked rice',
        grams: 150,
        terms: ['Rice, white, long-grain, regular, cooked', 'Rice, cooked'],
      },
      { label: 'beef', grams: 60, terms: ['Beef, chuck', 'Beef, ground'] },
      {
        label: 'potato',
        grams: 30,
        terms: ['Potatoes, red, without skin, raw', 'potato'],
      },
      { label: 'oil', grams: 8, terms: ['Vegetable Oil', 'Oil, soybean'] },
    ],
  ),
  recipeFood(
    'recipe-rong-cha',
    'Rong cha',
    ['rong cha', 'black tea', 'রং চা'],
    150,
    'cup',
    { cup: 150, glass: 250, ml: 1, l: 1000 },
    [
      { label: 'tap water', grams: 148, terms: ['Beverages, water, tap'] },
      {
        label: 'tea',
        grams: 2,
        terms: ['Beverages, tea, green, brewed', 'Beverages, tea, black'],
      },
    ],
  ),
  recipeFood(
    'recipe-mishti-doi',
    'Mishti doi',
    ['mishti doi', 'মিষ্টি দই'],
    150,
    'bowl',
    { bowl: 150, cup: 150, g: 1, kg: 1000 },
    [
      { label: 'yogurt', grams: 140, terms: ['Yogurt, plain, whole milk', 'Yogurt'] },
      { label: 'sugar', grams: 10, terms: ['Sugar, Granulated', 'Sugars, granulated'] },
    ],
  ),
  recipeFood(
    'recipe-rasgulla',
    'Rasgulla',
    ['rasgulla', 'রসগোল্লা'],
    30,
    'piece',
    { piece: 30, g: 1, kg: 1000 },
    [
      {
        label: 'whole milk',
        grams: 25,
        terms: ['Milk, whole, 3.25% milkfat, with added vitamin D', 'Milk, whole'],
      },
      { label: 'sugar', grams: 5, terms: ['Sugar, Granulated', 'Sugars, granulated'] },
    ],
  ),
  recipeFood(
    'recipe-jilapi',
    'Jilapi',
    ['jilapi', 'jalebi', 'জিলাপি'],
    50,
    'piece',
    { piece: 50, g: 1, kg: 1000 },
    [
      { label: 'wheat flour', grams: 30, terms: ['Flour, wheat, all-purpose'] },
      { label: 'sugar', grams: 15, terms: ['Sugar, Granulated', 'Sugars, granulated'] },
      {
        label: 'oil',
        grams: 5,
        terms: ['Oil, soybean, salad or cooking', 'Oil, soybean'],
      },
    ],
  ),
  recipeFood(
    'recipe-puri',
    'Puri',
    ['puri', 'পুরি'],
    40,
    'piece',
    { piece: 40, g: 1, kg: 1000 },
    [
      { label: 'wheat flour', grams: 30, terms: ['Flour, wheat, all-purpose'] },
      {
        label: 'oil',
        grams: 10,
        terms: ['Oil, soybean, salad or cooking', 'Oil, soybean'],
      },
    ],
  ),
  recipeFood(
    'recipe-piyaju',
    'Piyaju',
    ['piyaju', 'pyaju', 'piaju', 'পিয়াজু'],
    60,
    'piece',
    { piece: 60, g: 1, kg: 1000 },
    [
      { label: 'lentils', grams: 25, terms: ['Lentils, dry', 'Lentils, raw'] },
      { label: 'onion', grams: 10, terms: ['Onions, raw', 'Onion, raw'] },
      {
        label: 'vegetable oil',
        grams: 8,
        terms: ['Oil, soybean, salad or cooking', 'Oil, soybean'],
      },
    ],
  ),
];

const missingRecipeIngredients = [];
for (const result of recipes) {
  if (result.missing?.length) missingRecipeIngredients.push(...result.missing);
  if (result.food) foods.push(result.food);
}

if (missingRecipeIngredients.length > 0) {
  throw new Error(
    `Missing recipe ingredients: ${[...new Set(missingRecipeIngredients)].join(', ')}`,
  );
}

function addAliases(food, aliases) {
  if (!food) return;
  for (const alias of aliases) {
    if (!food.aliases.includes(alias)) food.aliases.push(alias);
  }
}

function findGeneratedFood(terms) {
  const record = recordFor(terms);
  if (!record) return null;
  return findForRecipe([record.description]);
}

const rice = findGeneratedFood([
  'Rice, white, long-grain, regular, cooked',
  'Rice, cooked',
]);
addAliases(rice, ['rice', 'bhat', 'vat', 'ভাত', 'চাল']);
if (rice) {
  rice.defaultUnit = 'plate';
  rice.units = { ...rice.units, plate: 250, cup: 160 };
}
addAliases(findGeneratedFood(['Flour, wheat, all-purpose']), ['flour']);
const roti = findGeneratedFood(['Bread, chapati or roti, plain, commercially prepared']);
addAliases(roti, ['roti', 'ruti', 'chapati', 'রুটি']);
if (roti) {
  roti.defaultUnit = 'piece';
  roti.units = { ...roti.units, piece: 40 };
}
const lentils = foods.find(
  (food) => food.name === 'Lentils, mature seeds, cooked, boiled, without salt',
);
if (!lentils) throw new Error('Cooked USDA lentil record is missing.');
addAliases(lentils, ['dal', 'daal', 'ডাল']);
lentils.defaultUnit = 'bowl';
lentils.units = { ...lentils.units, bowl: 200 };
addAliases(findGeneratedFood(['Egg, whole, raw, fresh']), ['egg', 'dim', 'ডিম']);
const egg = findGeneratedFood(['Egg, whole, raw, fresh']);
if (egg) {
  egg.defaultUnit = 'piece';
  egg.units = { ...egg.units, piece: 50 };
}
const chicken = findGeneratedFood(['Chicken, breast, boneless, skinless, raw']);
addAliases(chicken, ['chicken', 'murgi', 'murghi', 'মুরগি']);
if (chicken) {
  chicken.defaultUnit = 'piece';
  chicken.units = { ...chicken.units, piece: 80 };
}
addAliases(findGeneratedFood(['Mangos, raw']), ['mango', 'আম']);
const mango = findGeneratedFood(['Mangos, raw']);
if (mango) {
  mango.defaultUnit = 'fruit';
  mango.units = { ...mango.units, fruit: 200 };
}
const banana = findGeneratedFood([
  'Bananas, ripe and slightly ripe, raw',
  'Bananas, raw',
]);
addAliases(banana, ['banana', 'kola', 'কলা']);
if (banana) {
  banana.defaultUnit = 'piece';
  banana.units = { ...banana.units, piece: 118 };
}
const milk = findGeneratedFood([
  'Milk, whole, 3.25% milkfat, with added vitamin D',
  'Milk, whole',
]);
addAliases(milk, ['milk', 'দুধ']);
if (milk) {
  milk.defaultUnit = 'glass';
  milk.units = { ...milk.units, glass: 250 };
}
const paratha = findGeneratedFood([
  'Bread, paratha, whole wheat, commercially prepared, frozen',
]);
addAliases(paratha, ['paratha', 'porota', 'পরোটা']);
if (paratha) {
  paratha.defaultUnit = 'piece';
  paratha.units = { ...paratha.units, piece: 80 };
}
addAliases(findGeneratedFood(['Fish, herring, Atlantic, raw']), ['atlantic herring']);
addAliases(findGeneratedFood(['spinach, raw']), ['shak', 'শাক']);

if (foods.length < 250) {
  throw new Error(
    `Generated ${foods.length} foods; at least 250 source-backed records are required.`,
  );
}

const sourceById = new Map(allFoods.map((food) => [String(food.fdc_id), food]));
const foodIds = new Set(foods.map((food) => food.id));
for (const food of foods) {
  const defaultGrams = food.units[food.defaultUnit];
  if (!Number.isFinite(defaultGrams) || defaultGrams <= 1) {
    throw new Error(
      `Food ${food.id} has an unusable one-unit default (${food.defaultUnit}: ${defaultGrams} g).`,
    );
  }
  if (food.source === 'recipe') {
    if (!food.cookedWeight || !food.recipe?.length) {
      throw new Error(`Recipe ${food.id} is missing its cooked weight or ingredients.`);
    }
    for (const ingredient of food.recipe) {
      if (!foodIds.has(ingredient.foodId)) {
        throw new Error(
          `Recipe ${food.id} refers to missing ingredient ${ingredient.foodId}.`,
        );
      }
    }
  } else {
    const sourceFood = sourceById.get(String(food.source));
    if (!sourceFood || sourceFood.description !== food.name) {
      throw new Error(
        `FDC ID ${food.source} does not match food description "${food.name}".`,
      );
    }
  }
  const { kcal, protein, carbs, fat, fibre } = food.per100g;
  const macroCalories = protein * 4 + carbs * 4 + fat * 9;
  if (
    ![kcal, protein, carbs, fat].every(
      (value) => Number.isFinite(value) && value >= 0 && value <= 900,
    ) ||
    protein + carbs + fat > 100 ||
    (fibre !== null && (fibre < 0 || fibre > carbs)) ||
    Math.abs(kcal - macroCalories) > Math.max(50, macroCalories * 0.35)
  ) {
    throw new Error(`Food ${food.id} has impossible nutrient values.`);
  }
}
const recipeIds = foods.filter((food) => food.source === 'recipe').map((food) => food.id);
if (new Set(recipeIds).size !== recipeIds.length) {
  throw new Error('Duplicate recipe IDs were generated.');
}

fs.mkdirSync(path.dirname(output), { recursive: true });
const prettierOptions = (await prettier.resolveConfig(output)) ?? {};
const formattedFoods = await prettier.format(JSON.stringify(foods.slice(0, 350)), {
  ...prettierOptions,
  parser: 'json',
  filepath: output,
});
fs.writeFileSync(output, formattedFoods);
console.log(`Generated ${Math.min(foods.length, 350)} foods in ${output}`);
