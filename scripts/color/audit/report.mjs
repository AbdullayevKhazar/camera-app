import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { URL } from 'node:url';
import assert from 'node:assert/strict';

const out = new URL('../../../dist/calibration/audit/', import.meta.url);
const shipped = new URL('../../../modules/frame/ios/Looks/', import.meta.url);
const production = readdirSync(shipped).filter((f) => f.endsWith('.cube'));
const { profiles, pairs } = JSON.parse(readFileSync(new URL('results.json', out), 'utf8'));
const colors = profiles.filter((p) => !p.mono),
  mono = profiles.filter((p) => p.mono);
const sets = [...new Set(profiles.map((p) => p.group))];
const n = (v, d = 2) => v.toFixed(d);
const size = (bytes) => bytes.toLocaleString('en-US') + ' bytes (' + n(bytes / 1048576) + ' MiB)';
const bytes = profiles.reduce((s, p) => s + p.bytes, 0);
const oldBytes = production.reduce((s, f) => s + statSync(new URL(f, shipped)).size, 0);
const cost = 33 ** 3 * 4 * 4;
const esc = (s) =>
  String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const table = (headers, rows) =>
  '<div class="scroll"><table><thead><tr>' +
  headers.map((h) => '<th>' + esc(h) + '</th>').join('') +
  '</tr></thead><tbody>' +
  rows
    .map((row) => '<tr>' + row.map((cell) => '<td>' + esc(cell) + '</td>').join('') + '</tr>')
    .join('') +
  '</tbody></table></div>';
const details = (label, body) => '<details><summary>' + label + '</summary>' + body + '</details>';
const title = (id, label) => '<h2 id="' + id + '">' + label + '</h2>';
const max = (fn) => Math.max(...profiles.map(fn));
const pairTable = (rows) =>
  table(
    ['A', 'B', 'RGB RMS', 'RGB peak', 'Mean Δ', 'P95 Δ', '% Δ < 1', 'Patch Δ', 'Screen'],
    rows.map((t) => [
      t.a,
      t.b,
      n(t.rms),
      n(t.peak),
      n(t.mean),
      n(t.p95),
      n(t.share, 1),
      n(t.patchMean),
      t.flag || '—',
    ]),
  );
const pairMap = new Map(pairs.map((t) => [[t.a, t.b].sort().join('/'), t]));
const matrix = (metric) =>
  table(
    ['Profile', ...profiles.map((p) => p.id)],
    profiles.map((p) => [
      p.id,
      ...profiles.map((q) =>
        p === q ? '—' : n(pairMap.get([p.id, q.id].sort().join('/'))[metric]),
      ),
    ]),
  );
const near = pairs.filter((t) => t.flag === 'near'),
  review = pairs.filter((t) => t.flag === 'review');
const focus = pairs.filter(
  (t) =>
    [
      'cinema-gold/golden-hour',
      'cinema-night/tokyo-night',
      'amalfi/chrome-pacific',
      'cinema-teal/rainy-tokyo',
    ].includes(t.a + '/' + t.b) ||
    (t.a === 'cinema-noir' && t.b.startsWith('noir-')) ||
    (t.a.startsWith('soft-portrait') &&
      [
        'golden-hour',
        'honey',
        'summer-98',
        'amalfi',
        'sunset-glow',
        'desert-gold',
        'cinema-gold',
      ].includes(t.b)),
);
const peakRamp = (p) =>
  Object.entries(p.gradients).sort((a, b) => b[1].error.max - a[1].error.max)[0];
assert.equal(pairs.length, 630);
assert.equal(pairMap.size, 630);
assert.ok(
  profiles.every(
    (p) =>
      p.metrics.interiorHits === 0 &&
      p.metrics.hits === 0 &&
      p.metrics.grayFalls === 0 &&
      p.metrics.reversals === 0 &&
      p.stats.clamps === 0 &&
      p.flatRuns === 0 &&
      p.rampFalls === 0 &&
      p.metrics.flatEdges === 0,
  ),
  'Update findings for changed numerical results',
);
const page = [
  `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Frame · Final LUT audit</title>
<style>
*{box-sizing:border-box}body{background:#f7f6f2;color:#182824;font:16px/1.58 system-ui;margin:0 auto;max-width:1370px;padding:4vw}header{border-top:5px solid #155747;padding:25px 0 10px}small{color:#246252;text-transform:uppercase;letter-spacing:.16em;font-weight:700}h1{font:normal clamp(38px,5vw,72px)/1.1 Georgia;margin:14px 0}h2{margin:52px 0 14px;letter-spacing:-.03em}h3{margin:24px 0 8px}a{color:#135d51;margin-right:14px}p,li{max-width:90ch}li{margin:9px 0}.scroll{overflow:auto;max-height:70vh;border:1px solid #d5dad4;border-radius:8px;background:white}table{width:100%;border-collapse:separate;border-spacing:0;font:13px/1.4 ui-monospace,Consolas,monospace;text-align:right;white-space:nowrap}th,td{padding:8px 11px;border-bottom:1px solid #e4e9e6}td:first-child,th:first-child{position:sticky;left:0;background:#edf2ed;text-align:left}th{position:sticky;top:0;background:#184f44;color:white;z-index:2}th:first-child{background:#184f44;z-index:3}tr:hover td{background:#fff0c7}details{margin:18px 0}summary{cursor:pointer;color:#165b4a;font-weight:650;padding:8px 0}code{overflow-wrap:anywhere}nav{display:flex;flex-wrap:wrap;gap:8px}strong{color:#194b40}@media print{body{padding:0;background:white}.scroll{max-height:none}table{font-size:8px}td,th{padding:3px}}
</style><header><small>Frame Color Lab / Phase 05.5 / SDR sRGB</small><h1>Final LUT collection audit</h1>
<nav><a href="../soft-portrait/index.html">Open studio</a><a href="results.json">Raw measurements</a><a href="#inventory">Inventory</a><a href="#quality">Measurements</a><a href="#pairs">Similarity</a><a href="#stress">Photo probes</a><a href="#native">Native readiness</a></nav></header>
<p><strong>36 verified tables across six collections.</strong> The data is ready for an isolated native validation pass. Creative selection and saved-output validation remain open. No profile was removed, promoted or recalibrated.</p>
<ul><li>The main interpolation risk is Soft Portrait B (Cream) in very dark colors. Check its toe before approval. None of the 36 profiles clipped at the tested lattice nodes or reversed on positive RGB edges.</li>
<li>Review Soft Portrait D and F alongside Chrome Classic, and Soft Portrait E alongside Cinema 35. Nine pairs merit priority review. Differences depend on scene content.</li>
<li>Use stable resource IDs before packaging. Production look names currently participate in both file lookup and access control.</li></ul>`,
];
page.push(
  title('inventory', '01 / Integrity and inventory'),
  table(
    ['Collection', 'Tables', 'Bytes'],
    sets.map((group) => {
      const a = profiles.filter((p) => p.group === group);
      return [group, a.length, a.reduce((s, p) => s + p.bytes, 0)];
    }),
  ),
  `<p>All 36 unique IDs and display names matched their collection, recipe, embedded table and file. No missing or extra top-level cubes. Files have 35,937 red-fastest RGB rows, normalized unit domains and nine decimal places. Each was regenerated in memory and compared byte for byte. A second traversal recomputed all coordinates. Maximum normalized serialization difference was ${max((p) => p.serialization).toExponential(3)}, and conversion to float32 changed a component by at most ${max((p) => p.float32).toExponential(3)}. The full manifest includes SHA-256 digests.</p>`,
  table(
    ['ID', 'Studio label', 'Collection', 'Recipe name', 'Version', 'Bytes', 'SHA-256'],
    profiles.map((p) => [p.id, p.display, p.group, p.name, p.version, p.bytes, p.sha256]),
  ),
);
page.push(
  title('quality', '02 / Common numerical protocol'),
  `<p>All tables use the same full-strength inputs. Per profile, 29,791 interior nodes, 104,544 axis edges, 1,024 gray steps and ${Object.keys(profiles[0].gradients).length} ramps of 1,024 steps. Zero endpoint hits, interior clipping, safety clamps, grayscale falls, axis reversals, flat edges and flat ramp runs across the collection. Reversal tolerance is 10⁻¹⁰ linear relative luminance. Flat runs use serialized floating-point samples before screen quantization.</p>
<p>Gray levels count rounded luma codes on 256 gray samples. Slopes cover 0–12.5%, 25–75% and 87.5–100% gray. Neutral Δ measures maximum neutral-input displacement from the original in OKLab × 100 including tone. Tint isolates maximum neutral chroma × 100. RGB spread is the maximum gray-ramp channel difference in 8-bit codes.</p>`,
  table(
    [
      'ID',
      'Levels',
      'Shadow',
      'Mid',
      'Highlight',
      'Neutral Δ',
      'Tint',
      'RGB spread',
      'Clip %',
      'Clamps',
      'Axis falls',
      'Gray falls',
      'Ramp falls',
      'Flat run',
    ],
    profiles.map((p) => {
      const m = p.metrics;
      return [
        p.id,
        m.grayLevels,
        n(m.shadowSeparation, 3),
        n(m.contrast, 3),
        n(1 - m.highlightCompression, 3),
        n(p.neutralShift),
        n(p.neutralTint),
        n(p.graySpread),
        m.interiorPercent,
        p.stats.clamps,
        m.reversals,
        m.grayFalls,
        p.rampFalls,
        p.flatRuns,
      ];
    }),
  ),
  '<h3>Interpolation</h3><p>Mean, P95 and maximum are largest absolute RGB component errors in 8-bit codes against analytical grading at 4,096 seeded off-grid inputs. Ramp errors are separate. Soft Portrait B peaks at 7.53 codes on blue input (0, 0, 0.006836), within the first cell where a lifted toe curves sharply. Check dark hair, neutral shadows and colored LEDs. The maximum off-grid error is 2.71 on Soft Portrait F. Preserve recipes while comparing the table with the direct transform.</p>',
  table(
    ['ID', 'Mean', 'P95', 'Max', 'Worst ramp', 'Ramp max', 'Worst ramp input'],
    profiles.map((p) => {
      const [name, g] = peakRamp(p);
      return [
        p.id,
        n(p.interpolation.mean, 3),
        n(p.interpolation.p95, 3),
        n(p.interpolation.max, 3),
        name,
        n(g.error.max, 3),
        g.error.worst.input.map((v) => n(v, 5)).join(' / '),
      ];
    }),
  ),
  '<h3>Color grades</h3><p>Output saturation percentiles use (max − min) / max on encoded RGB at every lattice node. Hue continuity uses closed 0.25° OKLCH steps at L/C 0.42/0.06, 0.61/0.095 and 0.80/0.085. Skin shift covers nine synthetic undertones.</p>',
  table(
    ['ID', 'Sat P10', 'P50', 'P90', 'P99', 'Peak hue step °', 'Backsteps', 'Max skin Δh °'],
    colors.map((p) => [
      p.id,
      ...p.saturation.map((v) => n(v, 3)),
      n(p.maxHueStep, 3),
      p.backwards,
      n(p.maxSkinHue),
    ]),
  ),
  '<h3>Monochrome grades</h3><p>Hue is undefined near gray. The same hue sweeps measure luma continuity. The minimum skin gap is the smallest separation of adjacent dark, medium and light patches within each undertone. Five profiles have exactly equal channels. The small warm spread of 1975 is intentional. Cinema Noir is a muted color look.</p>',
  table(
    ['ID', 'Max RGB spread', 'Gray spread', 'Minimum skin gap', 'Max sweep step'],
    mono.map((p) => [
      p.id,
      n(p.maxSpread, 4),
      n(p.graySpread, 4),
      n(p.minSkinGap),
      n(p.maxLumaStep, 4),
    ]),
  ),
);
page.push(
  title('pairs', '03 / Differentiation and overlap'),
  `<p>All 630 unordered pairs were measured. ${pairs.filter((t) => t.flag === 'identical').length} identical tables, ${near.length} near matches and ${review.length} additional review flags. RGB RMS and peak use 0–255 codes. Δ is 100 times Euclidean distance in OKLab after sRGB decoding. Mean and the share below 1 cover every node. P95 uses the same 17³ even-index subgrid including the boundaries. Patch Δ averages 21 photographic probes, including nine skin-like colors.</p>
<p>Near matches require RMS below 6, mean Δ below 2 and P95 below 4. Broader review flags use RMS below 6, or mean Δ below 1.5 together with patch Δ below 1.6, or at least 55% of nodes below 1, or patch Δ below 0.9. These are triage rules, not human visibility or quality scores. Full-cube weighting emphasizes saturated colors. The patch set favors portrait subjects.</p>
<h3>Closest matches to review first</h3>`,
  pairTable(near),
  `<p>Soft Portrait D and Chrome Classic share very similar responses over much of the cube. Compare foliage and skin at identical intensity. Cinema Gold and Golden Hour overlap on warm subjects but differ more on strongly colored surfaces. Compare Chrome Pacific with Amalfi on water and pale walls. Cinema Night and Tokyo Night are close on patches. Try saturated signs and mixed skin lighting. Cinema Teal and Rainy Tokyo show a larger full-cube difference than their patch results suggest. Check wet pavement and green-blue shadows. Cinema Noir retains enough color to separate it from all six Noir grades.</p>`,
  details(
    'Requested cross-collection comparisons, including all warm portrait pairs',
    pairTable(focus),
  ),
  details('Other review flags', pairTable(review)),
  details('36 × 36 matrix · perceptual mean Δ', matrix('mean')),
  details('36 × 36 matrix · RGB RMS', matrix('rms')),
  details('All 630 pairs ordered by mean Δ', pairTable(pairs)),
);
page.push(
  title('stress', '04 / Photographic stress probes'),
  `<p>These are synthetic encoded sRGB samples. The JSON records input and output RGB, signed OKLab lightness and chroma changes, and hue where meaningful. No measured score establishes an artistic preference. Compare the original image, the nearest flagged peer and two candidates at full intensity, then repeat at working intensity.</p>
<ol><li><b>Portraits and shadow detail.</b> Review Cream first. It lightens dark hair and near-black neutrals considerably. Check A and C and Summer 98 at very low blue values. Cinema Gold has the largest standard skin hue change (3.65°). Check lighter, cooler complexions alongside E and Sunset Glow.</li>
<li><b>White fabric and neutrals.</b> Check Chrome Vivid on white fabric and Chrome Deep near white. Midnight Blue has the largest neutral tint and about 14 codes of channel spread. Confirm the cool cast suits the scene.</li>
<li><b>Skies, foliage and red textiles.</b> Cinema Noir intentionally removes much chroma. Compare it to Noir Street on blue sky and red fabric. Check Midnight Blue for muted foliage and reds, and Cyberpunk for sunset and sky hue changes.</li>
<li><b>Artificial light.</b> Inspect pink signs under Midnight Blue, green signs under Cyberpunk and cyan LEDs under Neon Rouge. Compare the low-blue ramp on Golden Hour. Check texture and color boundaries independently of display clipping.</li></ol>`,
  details(
    'Color stress matrix · Δ from original',
    table(
      ['ID', ...profiles[0].stress.map((p) => p.name)],
      colors.map((p) => [p.id, ...p.stress.map((s) => n(s.delta))]),
    ),
  ),
  details(
    'Monochrome stress matrix · output luma codes',
    table(
      ['ID', ...profiles[0].stress.map((p) => p.name)],
      mono.map((p) => [p.id, ...p.stress.map((s) => n(s.luma, 1))]),
    ),
  ),
  details(
    'All gradients · maximum interpolation error',
    table(
      ['ID', ...Object.keys(profiles[0].gradients)],
      profiles.map((p) => [p.id, ...Object.values(p.gradients).map((g) => n(g.error.max))]),
    ),
  ),
);
page.push(
  title('native', '05 / Native integration readiness'),
  `<p><strong>Static compatibility for all 36 files.</strong> Grade.swift lines 8–42 accept the generated UTF-8 headers, size 33, unit domains and finite RGB triples under the 32,000,000-byte cap. The parser appends alpha 1 and passes contiguous RGBA float32 data to CIColorCube. This checks structure and data order. Swift execution, GPU interpolation, output color and device latency remain unverified.</p>`,
  table(
    ['Resource', 'Uncompressed cost'],
    [
      ['36 new text cubes', size(bytes)],
      ['22 shipped text cubes', size(oldBytes)],
      ['Combined if additive', size(bytes + oldBytes)],
      ['One parsed RGBA table', size(cost)],
      ['Six parsed tables', size(6 * cost)],
      ['All 36 parsed', size(36 * cost)],
      ['Current cache cost target', size(16 * 1024 * 1024)],
    ],
  ),
  `<p>These are file and payload sizes. Bundle compression, Swift parsing strings, transient array and Data copies, object overhead, Core Image textures and live snapshots are excluded. Grade.swift lines 45–70 set a 16 MiB NSCache target, roughly 29 tables with no other entries. Eviction is advisory. An active grade or capture snapshot may retain a table after eviction.</p>
<ol><li><b>Keep loading lazy.</b> FrameModule.swift lines 152–187 already parse on a serial worker, skip superseded selections and gate publication with a token. Keep the reusable sRGB CIContext and selection checks. Cold decoding still scans 35,937 rows. Coalesce in-flight requests per URL across selection and thumbnails. Give the chosen look priority. Prefetch at most adjacent visible looks when idle. Never parse the catalogue at launch.</li>
<li><b>Bound thumbnails.</b> FrameModule.swift lines 464–482 and Thumbnail.swift lines 55–98 use one slot, visible cells, a 164-pixel short edge and one render per visible name. Admission is up to 5 batches/s, 2 during interaction or scrolling and 1 under fair thermal or low-power conditions. Recording, capture and elevated pressure suppress work. Maintain those limits and profile fast swipes, cold cache contention, memory warnings and capture while changing looks.</li>
<li><b>Separate IDs from labels.</b> FrameEngineKit.podspec packages LUTs/*.lut33. Grade.swift resolves bundled resource stems only. Cinema 35, Golden Hour and Tokyo Night share titles with legacy looks. Keep unique IDs and validate every bundle mapping before release.</li>
<li><b>Preserve entitlement behavior.</b> Keep the free collection and legacy IDs in catalog.ts and CaptureAccess.swift synchronized. Test offline entitlements, restore, expiry, favorites and capture with locked looks before shipping.</li>
<li><b>Release gate.</b> Grade.swift lines 71–93 apply intensity before film effects. Check identity and red/blue sentinel cubes on a physical iPhone, then compare SDR preview, saved stills and video independently with film disabled at 0%, 50% and 100%. Verify clipping and shadow transitions on original captures. Keep HDR and Log paths separate. Record load times, missed frames and peak memory. No creative approvals or native integration were made.</li></ol>
<p>Reproduce from the project root with <code>npm run color:final-audit</code> against the existing studio and cubes. The audit fails if a registered file, embedded table or deterministic regeneration differs. Raw inputs and numerical results are local.</p></html>`,
);
writeFileSync(new URL('index.html', out), page.join('\n'));
