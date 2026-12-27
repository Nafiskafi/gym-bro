import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';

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

for (const zipPath of [foundationZip, legacyZip]) {
  if (!fs.existsSync(zipPath)) {
    throw new Error(`Missing local USDA ZIP: ${zipPath}`);
  }
}

function extract(zipPath, label) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), `gym-bro-${label}-`));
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
    fibre: nutrients.get('1079') ?? nutrients.get('2033') ?? null,
  };
}

function isUsable(fdcId) {
  const values = nutrientsFor(fdcId);
  return (
    values.kcal !== null &&
    values.kcal >= 0 &&
    values.kcal <= 900 &&
    (values.protein === null || (values.protein >= 0 && values.protein <= 100)) &&
    (values.carbs === null || (values.carbs >= 0 && values.carbs <= 100)) &&
    (values.fat === null || (values.fat >= 0 && values.fat <= 100))
  );
}

function round(value) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.round((number + Number.EPSILON) * 10) / 10 : 0;
}

const foundationIds = new Set(
  fs.existsSync(path.join(foundationDir, 'foundation_food.csv'))
    ? parseCsv(path.join(foundationDir, 'foundation_food.csv')).map((row) => row.fdc_id)
    : foundationFoods.map((row) => row.fdc_id),
);
const banned =
  /(babyfood|infant|dog food|cat food|meal replacement|multivitamin|vitamin|mineral)/i;

function findRecords(terms, limit = 12) {
  const found = new Map();
  for (const term of terms) {
    const normalizedTerm = term.toLowerCase();
    const matches = allFoods
      .filter((row) => row.description)
      .filter((row) => !banned.test(row.description))
      .filter((row) => isUsable(row.fdc_id))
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
      .filter((row) => !banned.test(row.description))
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
      fibre: round(nutrients.fibre ?? 0),
    },
    units: { g: 1, kg: 1000 },
    defaultUnit: 'g',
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
      fibre: round(nutrients.fibre ?? 0),
    },
    units: { g: 1, kg: 1000 },
    defaultUnit: 'g',
    source: record.fdc_id,
  };
  foods.push(food);
  return food;
}

function recipeFood(id, name, aliases, cookedWeight, defaultUnit, units, ingredients) {
  const totals = { kcal: 0, protein: 0, carbs: 0, fat: 0, fibre: 0 };
  const recipe = [];
  const missing = [];

  for (const ingredient of ingredients) {
    const food = findForRecipe(ingredient.terms);
    if (!food) {
      missing.push(ingredient.label);
      continue;
    }
    recipe.push({ foodId: food.id, grams: ingredient.grams });
    const scale = ingredient.grams / 100;
    totals.kcal += food.per100g.kcal * scale;
    totals.protein += food.per100g.protein * scale;
    totals.carbs += food.per100g.carbs * scale;
    totals.fat += food.per100g.fat * scale;
    totals.fibre += food.per100g.fibre * scale;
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
        fibre: round(totals.fibre * scale),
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
      { label: 'vegetable oil', grams: 8, terms: ['Vegetable Oil', 'Oil, soybean'] },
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
      { label: 'whole milk', grams: 60, terms: ['Milk, whole', 'milk, fluid'] },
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
      { label: 'vegetable oil', grams: 10, terms: ['Vegetable Oil', 'Oil, soybean'] },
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
      { label: 'oil', grams: 8, terms: ['Vegetable Oil', 'Oil, soybean'] },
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
      { label: 'oil', grams: 10, terms: ['Vegetable Oil', 'Oil, soybean'] },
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
      { label: 'oil', grams: 10, terms: ['Vegetable Oil', 'Oil, soybean'] },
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
      { label: 'mutton', grams: 120, terms: ['Lamb, ground', 'Mutton'] },
      { label: 'onion', grams: 20, terms: ['Onion, raw', 'Onions, raw'] },
      { label: 'tomato', grams: 15, terms: ['Tomatoes, red, ripe, raw', 'Tomato, raw'] },
      { label: 'oil', grams: 10, terms: ['Vegetable Oil', 'Oil, soybean'] },
    ],
  ),
  recipeFood(
    'recipe-hilsa-herring',
    'Hilsa / ilish (herring substitute)',
    ['hilsa', 'ilish', 'ইলিশ'],
    80,
    'piece',
    { piece: 80, g: 1, kg: 1000 },
    [
      {
        label: 'Atlantic herring',
        grams: 80,
        terms: ['Fish, herring, Atlantic', 'herring'],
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
      { label: 'oil', grams: 5, terms: ['Vegetable Oil', 'Oil, soybean'] },
    ],
  ),
  recipeFood(
    'recipe-begun-bhaji',
    'Begun bhaji',
    ['begun bhaji', 'beguni', 'বেগুন ভাজি'],
    100,
    'piece',
    { piece: 100, g: 1, kg: 1000 },
    [
      { label: 'eggplant', grams: 90, terms: ['Eggplant, raw', 'Eggplant'] },
      { label: 'oil', grams: 10, terms: ['Vegetable Oil', 'Oil, soybean'] },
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
      { label: 'whole milk', grams: 25, terms: ['Milk, whole', 'milk, fluid'] },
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
      { label: 'oil', grams: 5, terms: ['Vegetable Oil', 'Oil, soybean'] },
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
      { label: 'oil', grams: 10, terms: ['Vegetable Oil', 'Oil, soybean'] },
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

const explicitAliases = [
  ['bhat', 'ভাত', 'cooked rice'],
  ['roti', 'রুটি'],
  ['dal', 'ডাল'],
  ['small fish', 'ছোট মাছ'],
  ['shak', 'শাক'],
];
for (const aliases of explicitAliases) {
  let target = null;
  if (aliases.includes('bhat'))
    target = foods.find((food) => /rice.*(cooked|prepared)/i.test(food.name));
  if (aliases.includes('roti'))
    target = foods.find((food) => /chapati|roti/i.test(food.name));
  if (aliases.includes('dal'))
    target = foods.find((food) => /lentils.*cooked/i.test(food.name));
  if (aliases.includes('small fish'))
    target = foods.find((food) => /tilapia|herring/i.test(food.name));
  if (aliases.includes('shak')) target = foods.find((food) => /spinach/i.test(food.name));
  if (target)
    aliases.forEach((term) => {
      if (!target.aliases.includes(term)) target.aliases.push(term);
    });
}

for (const alias of [
  ['bhat', 'ভাত', 'cooked rice'],
  ['polao', 'পোলাও'],
  ['tehari', 'তেহারি'],
  ['luchi', 'লুচি'],
  ['dal', 'ডাল'],
  ['small fish', 'ছোট মাছ'],
  ['shak', 'শাক'],
  ['rong cha', 'রং চা'],
  ['mishti doi', 'মিষ্টি দই'],
  ['rasgulla', 'রসগোল্লা'],
  ['jilapi', 'জিলাপি'],
  ['chola', 'চোলা'],
  ['fuchka', 'ফুচকা'],
  ['chotpoti', 'চটপটি'],
  ['jhalmuri', 'ঝালমুড়ি'],
]) {
  const food = foods.find((candidate) =>
    alias.some((term) => candidate.name.toLowerCase().includes(term.toLowerCase())),
  );
  if (food) alias.forEach((term) => food.aliases.push(term));
}

if (foods.length < 250) {
  throw new Error(
    `Generated ${foods.length} foods; at least 250 source-backed records are required.`,
  );
}

fs.mkdirSync(path.dirname(output), { recursive: true });
fs.writeFileSync(output, `${JSON.stringify(foods.slice(0, 350), null, 2)}\n`);
console.log(`Generated ${Math.min(foods.length, 350)} foods in ${output}`);
fs.rmSync(foundationDir, { recursive: true, force: true });
fs.rmSync(legacyDir, { recursive: true, force: true });
