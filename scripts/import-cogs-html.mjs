#!/usr/bin/env node
/**
 * One-off local importer for docs/reference/cogs.html -> Supabase API.
 *
 * Uses Supabase Auth (email + password) so all writes pass through real RLS
 * policies and table grants — zero hardcoded credentials or service keys.
 *
 * Usage:
 *   node scripts/import-cogs-html.mjs --dry-run
 *   node scripts/import-cogs-html.mjs [--date YYYY-MM-DD]
 *
 * Optional env vars (otherwise prompted interactively):
 *   ROSELLA_EMAIL, ROSELLA_PASSWORD
 */

import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { createClient } from '@supabase/supabase-js';

const ROOT_DIR = process.cwd();
const HTML_PATH = path.join(ROOT_DIR, 'docs', 'reference', 'cogs.html');
const ENV_PATH = path.join(ROOT_DIR, '.env');
const DEFAULT_MULTIPLIER = 3.2;

// -----------------------------------------------------------------------------
// CLI & Environment Helpers
// -----------------------------------------------------------------------------

function parseArgs(argv) {
  let dryRun = false;
  let effectiveDate = todayIso();

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--dry-run') {
      dryRun = true;
    } else if (arg === '--date' && argv[i + 1]) {
      effectiveDate = argv[i + 1].trim();
      i += 1;
    } else if (arg.startsWith('--date=')) {
      effectiveDate = arg.slice('--date='.length).trim();
    }
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(effectiveDate)) {
    throw new Error(`Invalid --date format "${effectiveDate}" (expected YYYY-MM-DD).`);
  }

  return { dryRun, effectiveDate };
}

function todayIso() {
  const now = new Date();
  const y = String(now.getFullYear()).padStart(4, '0');
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function loadDotEnv(filePath) {
  if (!fs.existsSync(filePath)) return {};
  const result = {};
  const content = fs.readFileSync(filePath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = line.slice(0, eqIndex).trim();
    let value = line.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    result[key] = value;
  }
  return result;
}

function promptText(question) {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer.trim());
    });
  });
}

function promptHidden(question) {
  if (!process.stdin.isTTY) {
    return promptText(question);
  }
  return new Promise((resolve) => {
    process.stdout.write(question);
    const stdin = process.stdin;
    const wasRaw = stdin.isRaw;
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');

    let value = '';
    const onData = (ch) => {
      if (ch === '\r' || ch === '\n' || ch === '\u0004') {
        stdin.setRawMode(wasRaw);
        stdin.pause();
        stdin.removeListener('data', onData);
        process.stdout.write('\n');
        resolve(value);
      } else if (ch === '\u0003') {
        stdin.setRawMode(wasRaw);
        process.stdout.write('\n');
        process.exit(1);
      } else if (ch === '\u007f' || ch === '\b') {
        if (value.length > 0) value = value.slice(0, -1);
      } else {
        value += ch;
      }
    };
    stdin.on('data', onData);
  });
}

// -----------------------------------------------------------------------------
// HTML Parsing
// -----------------------------------------------------------------------------

function decodeHtml(str) {
  return str
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, (_m, n) => String.fromCharCode(Number(n)))
    .replace(/\s+/g, ' ')
    .trim();
}

function extractRows(html) {
  const rows = [];
  const tbodyMatch = /<tbody[^>]*>([\s\S]*?)<\/tbody>/i.exec(html);
  const body = tbodyMatch ? tbodyMatch[1] : html;
  const trRegex = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
  let trMatch;
  while ((trMatch = trRegex.exec(body)) !== null) {
    const tdRegex = /<td[^>]*>([\s\S]*?)<\/td>/gi;
    const cells = [];
    let tdMatch;
    while ((tdMatch = tdRegex.exec(trMatch[1])) !== null) {
      cells.push(decodeHtml(tdMatch[1]));
    }
    if (cells.length > 0) rows.push(cells);
  }
  return rows;
}

function parseNumber(raw) {
  const cleaned = raw.replace(/,/g, '').trim();
  const num = Number(cleaned);
  if (!Number.isFinite(num)) return null;
  return num;
}

const SECTION_TARGETS = [
  {
    match: (title) => title.includes('اورو'),
    items: [
      { code: 'ITEM-01', name: 'لازانیا اورو', variant: 'بزرگ', category: 'لازانیا', divisor: 4, note: 'رسپی سینی کامل تقسیم بر ۴ پرس بزرگ (cogs.html)' },
      { code: 'ITEM-02', name: 'لازانیا اورو', variant: 'کوچک', category: 'لازانیا', divisor: 6, note: 'رسپی سینی کامل تقسیم بر ۶ پرس کوچک (cogs.html)' },
    ],
    takeawayCodes: [],
  },
  {
    match: (title) => title.includes('ولوتو'),
    items: [
      {
        code: 'ITEM-03',
        name: 'لازانیا ولوتو',
        variant: 'بزرگ',
        category: 'لازانیا',
        divisor: 4,
        note: 'کره حیوانی ۹۰ گرم در سینی کامل (۴۰ گرم تفت مرغ + ۵۰ گرم سس بشامل)؛ تقسیم بر ۴ پرس بزرگ',
      },
      {
        code: 'ITEM-04',
        name: 'لازانیا ولوتو',
        variant: 'کوچک',
        category: 'لازانیا',
        divisor: 6,
        note: 'کره حیوانی ۹۰ گرم در سینی کامل (۴۰ گرم تفت مرغ + ۵۰ گرم سس بشامل)؛ تقسیم بر ۶ پرس کوچک',
      },
    ],
    takeawayCodes: [],
  },
  {
    match: (title) => title.includes('نوبیله'),
    items: [
      { code: 'ITEM-05', name: 'لازانیا نوبیله', variant: 'بزرگ', category: 'لازانیا', divisor: 4, note: 'رسپی سینی کامل تقسیم بر ۴ پرس بزرگ (cogs.html)' },
      { code: 'ITEM-06', name: 'لازانیا نوبیله', variant: 'کوچک', category: 'لازانیا', divisor: 6, note: 'رسپی سینی کامل تقسیم بر ۶ پرس کوچک (cogs.html)' },
    ],
    takeawayCodes: [],
  },
  {
    match: (title) => title.includes('سالاد سزار') && title.includes('سالنی'),
    items: [
      { code: 'ITEM-07', name: 'سالاد سزار', variant: 'سالنی', category: 'سالاد', divisor: 1, note: 'ایمپورت‌شده از cogs.html (۱ پرس سالنی)' },
    ],
    takeawayCodes: [],
  },
  {
    match: (title) => title.includes('سالاد سزار') && title.includes('بیرون‌بر'),
    items: [
      {
        code: 'ITEM-08',
        name: 'سالاد سزار',
        variant: 'بیرون‌بر',
        category: 'سالاد',
        divisor: 1,
        note: 'ایمپورت‌شده از cogs.html (۱ پرس بیرون‌بر، شامل ۶۵ گرم لیموترش سنگی)',
      },
    ],
    takeawayCodes: [],
  },
  {
    match: (title) => title.includes('موهیتو'),
    items: [
      { code: 'ITEM-09', name: 'موهیتو', variant: 'یک‌نفره', category: 'نوشیدنی', divisor: 1, note: 'ایمپورت‌شده از cogs.html (بطری پت در بخش بسته‌بندی بیرون‌بر)' },
    ],
    takeawayCodes: ['RM-031'],
  },
  {
    match: (title) => title.includes('لیموناد'),
    items: [
      { code: 'ITEM-10', name: 'لیموناد', variant: 'یک‌نفره', category: 'نوشیدنی', divisor: 1, note: 'ایمپورت‌شده از cogs.html (بطری پت در بخش بسته‌بندی بیرون‌بر)' },
    ],
    takeawayCodes: ['RM-031'],
  },
];

function parseCogsHtml(html) {
  const rows = extractRows(html);

  const ingredients = [];
  const ingredientsByCode = new Map();
  const sections = [];
  let currentSection = null;

  for (const cells of rows) {
    // Section header row
    if (cells.length === 1 && cells[0].includes('آنالیز رسپی')) {
      currentSection = { title: cells[0], lines: [] };
      sections.push(currentSection);
      continue;
    }

    // Master ingredient row (outside recipe sections)
    if (!currentSection && /^RM-\d+$/.test(cells[0] ?? '')) {
      const code = cells[0];
      const name = cells[1];
      const category = cells[2];
      const unit = cells[3];
      const unitPrice = parseNumber(cells[4] ?? '');
      const note = cells[6] ?? '';
      if (!name || !unit || unitPrice === null || !Number.isInteger(unitPrice)) {
        throw new Error(`Invalid master ingredient row for ${code}: ${JSON.stringify(cells)}`);
      }
      const ing = {
        code,
        name,
        kind: category === 'بسته‌بندی' ? 'packaging' : 'food',
        category,
        brand: '',
        unit,
        unit_price: unitPrice,
        note,
      };
      ingredients.push(ing);
      ingredientsByCode.set(code, ing);
      continue;
    }

    // Recipe row inside a section
    if (currentSection && /^RM-\d+$/.test(cells[1] ?? '')) {
      const code = cells[1];
      const label = cells[2];
      const rawQty = parseNumber(cells[3] ?? '');
      const rawUnit = cells[4];
      if (rawQty === null || rawQty <= 0) {
        throw new Error(`Invalid recipe quantity in "${currentSection.title}": ${JSON.stringify(cells)}`);
      }
      currentSection.lines.push({ code, label, rawQty, rawUnit });
    }
  }

  if (ingredients.length === 0) {
    throw new Error('No ingredients found in cogs.html.');
  }
  if (sections.length !== SECTION_TARGETS.length) {
    throw new Error(`Expected ${SECTION_TARGETS.length} recipe sections, found ${sections.length}.`);
  }

  const menuItems = [];

  for (const section of sections) {
    const target = SECTION_TARGETS.find((t) => t.match(section.title));
    if (!target) {
      throw new Error(`Unmapped recipe section: "${section.title}"`);
    }
    const takeawaySet = new Set(target.takeawayCodes);

    for (const def of target.items) {
      // Merge duplicate (usage_scope, code) lines inside the same recipe
      const merged = new Map();
      for (const line of section.lines) {
        const ing = ingredientsByCode.get(line.code);
        if (!ing) {
          throw new Error(`Recipe "${section.title}" references unknown code ${line.code}.`);
        }
        const usage_scope = takeawaySet.has(line.code) ? 'takeaway' : 'base';
        const key = `${usage_scope}:${line.code}`;
        const existing = merged.get(key);
        if (existing) {
          existing.rawQty += line.rawQty;
        } else {
          merged.set(key, {
            code: line.code,
            usage_scope,
            rawQty: line.rawQty,
            rawUnit: line.rawUnit,
          });
        }
      }

      const recipeLines = [];
      let rawBaseCogs = 0;
      let rawPackagingCost = 0;

      for (const m of merged.values()) {
        const ing = ingredientsByCode.get(m.code);
        let qty = m.rawQty / def.divisor;
        if (ing.unit === 'کیلوگرم' && m.rawUnit === 'گرم') {
          qty = qty / 1000;
        }
        const roundedQty = Number(qty.toFixed(4));
        if (roundedQty <= 0) {
          throw new Error(`Converted quantity rounded to 0 for ${def.code} / ${m.code}.`);
        }
        const lineCost = roundedQty * ing.unit_price;
        if (m.usage_scope === 'takeaway') {
          rawPackagingCost += lineCost;
        } else {
          rawBaseCogs += lineCost;
        }
        recipeLines.push({
          ingredient_code: ing.code,
          ingredient_name: ing.name,
          unit: ing.unit,
          usage_scope: m.usage_scope,
          quantity: roundedQty,
        });
      }

      const baseUnitCogs = Math.round(rawBaseCogs);
      const packagingCost = Math.round(rawPackagingCost);
      const takeawayUnitCogs = baseUnitCogs + packagingCost;
      const suggestedPrice = Math.round(baseUnitCogs * DEFAULT_MULTIPLIER) + packagingCost;
      const sampleMenuPrice = Math.round(suggestedPrice / 10000) * 10000;

      menuItems.push({
        code: def.code,
        name: def.name,
        variant: def.variant,
        category: def.category,
        target_cogs_multiplier: DEFAULT_MULTIPLIER,
        menu_price: sampleMenuPrice,
        baseUnitCogs,
        packagingCost,
        takeawayUnitCogs,
        suggestedPrice,
        recipeNote: def.note,
        priceNote: `قیمت نمونه اولیه (ضریب ${DEFAULT_MULTIPLIER}، قابل ویرایش)`,
        recipeLines,
      });
    }
  }

  return { ingredients, menuItems };
}

function fmt(n) {
  return Math.round(n).toLocaleString('en-US');
}

function printSummary(ingredients, menuItems, effectiveDate) {
  const packagingCount = ingredients.filter((i) => i.kind === 'packaging').length;
  console.log(`\nParsed ${ingredients.length} ingredients (${ingredients.length - packagingCount} food, ${packagingCount} packaging)`);
  console.log(`Effective date: ${effectiveDate}\n`);

  console.log('Ingredients sample check:');
  for (const code of ['RM-001', 'RM-015', 'RM-031']) {
    const ing = ingredients.find((i) => i.code === code);
    if (ing) {
      const perGram = ing.unit === 'کیلوگرم' ? ` (per g: ${ing.unit_price / 1000})` : '';
      console.log(`  ${ing.code} | ${ing.name} | ${ing.kind} | ${ing.unit} | ${fmt(ing.unit_price)}${perGram}`);
    }
  }

  console.log('\nMenu Items COGS & Sample Pricing Summary:');
  console.log('CODE    | NAME (VARIANT)           | BASE COGS | PKG    | TAKEAWAY | SUGGESTED (3.2x) | SAMPLE PRICE');
  console.log('--------+--------------------------+-----------+--------+----------+------------------+-------------');
  for (const item of menuItems) {
    const label = `${item.name} (${item.variant})`.padEnd(24, ' ');
    console.log(
      `${item.code} | ${label} | ${fmt(item.baseUnitCogs).padStart(9, ' ')} | ${fmt(item.packagingCost).padStart(6, ' ')} | ${fmt(item.takeawayUnitCogs).padStart(8, ' ')} | ${fmt(item.suggestedPrice).padStart(16, ' ')} | ${fmt(item.menu_price).padStart(12, ' ')}`,
    );
  }
  console.log('');
}

// -----------------------------------------------------------------------------
// Main
// -----------------------------------------------------------------------------

async function main() {
  const { dryRun, effectiveDate } = parseArgs(process.argv.slice(2));
  const html = fs.readFileSync(HTML_PATH, 'utf8');
  const { ingredients, menuItems } = parseCogsHtml(html);

  printSummary(ingredients, menuItems, effectiveDate);

  if (dryRun) {
    console.log('Dry run complete — no database writes performed.');
    return;
  }

  const fileEnv = loadDotEnv(ENV_PATH);
  const supabaseUrl = (process.env.VITE_SUPABASE_URL || fileEnv.VITE_SUPABASE_URL || '').trim();
  const supabaseAnonKey = (
    process.env.VITE_SUPABASE_ANON_KEY ||
    fileEnv.VITE_SUPABASE_ANON_KEY ||
    ''
  ).trim();

  if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error('Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY in .env / environment.');
  }

  const email = (process.env.ROSELLA_EMAIL || (await promptText('Supabase Email: '))).trim().toLowerCase();
  const password = process.env.ROSELLA_PASSWORD || (await promptHidden('Supabase Password: '));

  if (!email || !password) {
    throw new Error('Email and password are required to authenticate against Supabase.');
  }

  const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { error: signInError } = await supabase.auth.signInWithPassword({ email, password });
  if (signInError) {
    throw new Error(`Sign-in failed: ${signInError.message}`);
  }
  console.log(`Authenticated as ${email}. Importing via Supabase API...\n`);

  // 1. Upsert/insert missing ingredients (idempotent by code or name)
  const { data: existingIngredients, error: fetchIngError } = await supabase
    .from('ingredient')
    .select('id, code, name');
  if (fetchIngError) throw fetchIngError;

  const ingIdByCode = new Map();
  const ingIdByName = new Map();
  for (const row of existingIngredients ?? []) {
    if (row.code) ingIdByCode.set(row.code, row.id);
    ingIdByName.set(row.name, row.id);
  }

  let ingInserted = 0;
  let ingSkipped = 0;

  for (const ing of ingredients) {
    const existingId = ingIdByCode.get(ing.code) ?? ingIdByName.get(ing.name);
    if (existingId) {
      ingIdByCode.set(ing.code, existingId);
      ingSkipped += 1;
      continue;
    }

    const { data: created, error } = await supabase
      .from('ingredient')
      .insert({
        code: ing.code,
        name: ing.name,
        kind: ing.kind,
        category: ing.category,
        brand: ing.brand,
        unit: ing.unit,
        unit_price: ing.unit_price,
      })
      .select('id')
      .single();
    if (error) throw new Error(`Insert ingredient ${ing.code} failed: ${error.message}`);

    const { error: histError } = await supabase.from('ingredient_price_history').insert({
      ingredient_id: created.id,
      unit_price: ing.unit_price,
      brand: ing.brand,
      effective_date: effectiveDate,
      note: ing.note,
    });
    if (histError) {
      throw new Error(`Insert price history for ${ing.code} failed: ${histError.message}`);
    }

    ingIdByCode.set(ing.code, created.id);
    ingInserted += 1;
  }

  console.log(`Ingredients: ${ingInserted} inserted, ${ingSkipped} already existed.`);

  // 2. Insert missing menu items, initial price history, recipe history & recipe items
  const { data: existingMenuItems, error: fetchMenuError } = await supabase
    .from('menu_item')
    .select('id, code');
  if (fetchMenuError) throw fetchMenuError;

  const existingMenuCodes = new Set((existingMenuItems ?? []).map((row) => row.code));
  let menuInserted = 0;
  let menuSkipped = 0;

  for (const item of menuItems) {
    if (existingMenuCodes.has(item.code)) {
      menuSkipped += 1;
      continue;
    }

    const { data: createdMenu, error } = await supabase
      .from('menu_item')
      .insert({
        code: item.code,
        name: item.name,
        variant: item.variant,
        category: item.category,
        menu_price: item.menu_price,
        target_cogs_multiplier: item.target_cogs_multiplier,
      })
      .select('id')
      .single();
    if (error) throw new Error(`Insert menu_item ${item.code} failed: ${error.message}`);

    const { error: priceHistError } = await supabase.from('menu_item_price_history').insert({
      menu_item_id: createdMenu.id,
      menu_price: item.menu_price,
      effective_date: effectiveDate,
      note: item.priceNote,
    });
    if (priceHistError) {
      throw new Error(`Insert menu price history for ${item.code} failed: ${priceHistError.message}`);
    }

    const snapshot = item.recipeLines.map((line) => ({
      ingredient_id: ingIdByCode.get(line.ingredient_code),
      ingredient_name: line.ingredient_name,
      unit: line.unit,
      quantity: line.quantity,
      usage_scope: line.usage_scope,
    }));

    const { error: recipeHistError } = await supabase.from('recipe_history').insert({
      menu_item_id: createdMenu.id,
      effective_date: effectiveDate,
      items_snapshot: snapshot,
      note: item.recipeNote,
    });
    if (recipeHistError) {
      throw new Error(`Insert recipe history for ${item.code} failed: ${recipeHistError.message}`);
    }

    const { error: recipeItemError } = await supabase.from('recipe_item').insert(
      snapshot.map((line) => ({
        menu_item_id: createdMenu.id,
        ingredient_id: line.ingredient_id,
        usage_scope: line.usage_scope,
        quantity: line.quantity,
      })),
    );
    if (recipeItemError) {
      throw new Error(`Insert recipe_item rows for ${item.code} failed: ${recipeItemError.message}`);
    }

    menuInserted += 1;
  }

  console.log(`Menu items: ${menuInserted} inserted, ${menuSkipped} already existed.`);
  await supabase.auth.signOut();
  console.log('\nDone! Open /menu in the app to review live COGS and edit sample selling prices.');
}

main().catch((err) => {
  console.error('\nERROR:', err instanceof Error ? err.message : err);
  process.exit(1);
});
