import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildRadar, parseSnapshot, validateBoard } from './lib/valuation.ts';
import { buildDossier } from './vendor/makefun-board.ts';

const rootDir = dirname(fileURLToPath(import.meta.url));

function readFlag(name: string, fallback: string): string {
  const idx = process.argv.indexOf(`--${name}`);
  if (idx >= 0 && idx + 1 < process.argv.length) return process.argv[idx + 1]!;
  const eq = process.argv.find((a) => a.startsWith(`--${name}=`));
  return eq ? eq.slice(name.length + 3) : fallback;
}

const inputPathArg = readFlag('input', '/input');
const snapshotFile = inputPathArg.endsWith('.json') ? inputPathArg : join(inputPathArg, 'snapshot.json');
if (!existsSync(snapshotFile)) {
  process.stderr.write(`Missing snapshot at ${snapshotFile}\n`);
  process.exit(2);
}

const outputDir = readFlag('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');
const snapshot = parseSnapshot(readFileSync(snapshotFile, 'utf8'));
const { board, radar } = buildRadar(snapshot);

const boardErr = validateBoard(board, snapshot);
if (boardErr !== null) {
  process.stderr.write(`Board gate validation failed: ${boardErr}\n`);
  process.exit(1);
}

mkdirSync(outputDir, { recursive: true });
writeFileSync(join(outputDir, 'board.json'), `${JSON.stringify({ rows: board })}\n`);
writeFileSync(
  join(outputDir, 'data.js'),
  `window.__SNAPSHOT__ = ${JSON.stringify({
    as_of: snapshot.as_of,
    floor_usd: snapshot.floor_usd,
    watchlist: snapshot.watchlist,
    protocols: snapshot.protocols,
  })};\n`,
);

cpSync(join(rootDir, 'dashboard'), join(outputDir, 'dashboard'), { recursive: true });
mkdirSync(join(outputDir, 'screenshots'), { recursive: true });
if (existsSync(join(rootDir, 'screenshots'))) {
  cpSync(join(rootDir, 'screenshots'), join(outputDir, 'screenshots'), { recursive: true });
}

const dossier = buildDossier(outputDir, {
  text_max_bytes: 65_536,
  screenshots: { max: 4, max_bytes: 524_288 },
  dashboard: { max_files: 400, max_bytes: 4_194_304 },
});
writeFileSync(join(outputDir, 'dossier.json'), dossier);

process.stdout.write(
  `Scored ${board.length} pre-token protocols (${radar.watchlist_count} watchlist + ${radar.early_count} early; separated ${radar.live_count} live + ${radar.excluded_count} derivatives)\n`,
);
