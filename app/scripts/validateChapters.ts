import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Chapter, ChapterSchema } from '../src/core/schema';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const chaptersDir = path.resolve(__dirname, '../chapters');

export function validateAllChapters(chapters: Chapter[]) {
  const chapterIds = new Set<string>();
  const orders = new Set<number>();
  const globalScenarioIds = new Set<string>();

  for (const ch of chapters) {
    if (chapterIds.has(ch.id)) throw new Error(`Duplicate chapter.id: ${ch.id}`);
    if (orders.has(ch.order)) throw new Error(`Duplicate chapter.order: ${ch.order}`);
    chapterIds.add(ch.id);
    orders.add(ch.order);

    const localScenarioIds = new Set<string>();
    for (const sc of ch.scenarios) {
      if (globalScenarioIds.has(sc.id)) throw new Error(`Duplicate scenario.id: ${sc.id}`);
      globalScenarioIds.add(sc.id);
      localScenarioIds.add(sc.id);
    }

    for (const bossScId of ch.boss.scenario_ids) {
      if (!localScenarioIds.has(bossScId)) {
        throw new Error(`Broken boss reference in ${ch.id}: ${bossScId} not found`);
      }
    }
  }
}

function main() {
  if (!fs.existsSync(chaptersDir)) {
    console.error(`[validateChapters] Directory not found: ${chaptersDir}`);
    process.exit(1);
  }

  const files = fs
    .readdirSync(chaptersDir)
    .filter((f) => f.endsWith('.json') && !f.startsWith('_') && f !== 'manifest.json')
    .sort();

  if (files.length === 0) {
    console.error('[validateChapters] No chapter JSON files found.');
    process.exit(1);
  }

  const errors: string[] = [];
  const validChapters: Array<{ file: string; chapter: Chapter; hash: string }> = [];

  for (const file of files) {
    const fullPath = path.join(chaptersDir, file);
    const content = fs.readFileSync(fullPath, 'utf-8');
    let raw: unknown;

    try {
      raw = JSON.parse(content);
    } catch (err) {
      errors.push(`${file}: Invalid JSON syntax (${String(err)})`);
      continue;
    }

    const parsed = ChapterSchema.safeParse(raw);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        errors.push(`${file} [${issue.path.join('.')}]: ${issue.message}`);
      }
      continue;
    }

    const hash = crypto.createHash('sha256').update(content).digest('hex').slice(0, 12);
    validChapters.push({ file, chapter: parsed.data, hash });
  }

  if (errors.length === 0) {
    try {
      validateAllChapters(validChapters.map((v) => v.chapter));
    } catch (err) {
      errors.push(err instanceof Error ? err.message : String(err));
    }
  }

  if (errors.length > 0) {
    console.error('\n❌ Chapter validation failed:\n');
    for (const e of errors) console.error(`  - ${e}`);
    process.exit(1);
  }

  validChapters.sort((a, b) => a.chapter.order - b.chapter.order);

  // Build / refresh OTA manifest.json
  const combinedHash = crypto
    .createHash('sha256')
    .update(validChapters.map((v) => `${v.chapter.id}:${v.hash}`).join('|'))
    .digest('hex')
    .slice(0, 10);

  const manifest = {
    version: `1.0.${combinedHash}`,
    updatedAt: new Date().toISOString(),
    chapters: validChapters.map((v) => ({
      id: v.chapter.id,
      file: v.file,
      order: v.chapter.order,
      tier: v.chapter.tier,
      hash: v.hash,
    })),
  };

  fs.writeFileSync(
    path.join(chaptersDir, 'manifest.json'),
    `${JSON.stringify(manifest, null, 2)}\n`,
    'utf-8'
  );

  const totalScenarios = validChapters.reduce((sum, v) => sum + v.chapter.scenarios.length, 0);
  console.log(
    `✅ Validated ${validChapters.length} chapter(s), ${totalScenarios} scenario(s) & updated manifest.json (v=${manifest.version}).`
  );
}

main();
