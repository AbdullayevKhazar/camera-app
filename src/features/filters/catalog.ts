// Approved Phase 05.5 hashes. Synchronization reads these pins and never updates them.
export const collections = [
  { id: 'soft-portrait', name: 'Soft Portrait' },
  { id: 'cinema', name: 'Cinema' },
  { id: 'golden-hour', name: 'Golden Hour' },
  { id: 'chrome', name: 'Chrome' },
  { id: 'tokyo-night', name: 'Tokyo Night' },
  { id: 'noir', name: 'Noir' },
] as const;

type CollectionId = (typeof collections)[number]['id'];
type Access = 'free' | 'premium';
type Approval = readonly [
  id: string,
  collectionId: CollectionId,
  displayName: string,
  sortOrder: number,
  access: Access,
  sha256: string,
];

const approvals = [
  [
    'soft-portrait-a',
    'soft-portrait',
    'Soft Portrait A - Natural',
    1,
    'free',
    'dd251818a735053e802ed9af46b1d4ae3b6c2893b2943de09cadff3a3897c7ee',
  ],
  [
    'soft-portrait-b',
    'soft-portrait',
    'Soft Portrait B - Cream',
    2,
    'premium',
    'b90961dbb8c9006d3cf9f1f0fab1399bc1569903f20dd74c6a2061f4a8eff8c9',
  ],
  [
    'soft-portrait-c',
    'soft-portrait',
    'Soft Portrait C - Editorial',
    3,
    'premium',
    'edf5615fa0fb324d4c336372ddbbbe813848c99a7db62aee54a4463bd7335b61',
  ],
  [
    'soft-portrait-d',
    'soft-portrait',
    'Soft Portrait D - Rich Natural',
    4,
    'premium',
    '1f3043bff6eb104e3dcecda442946034e452b842a85f4b7ca2958745930daf56',
  ],
  [
    'soft-portrait-e',
    'soft-portrait',
    'Soft Portrait E - Premium Portrait',
    5,
    'premium',
    'd48776cceb3eea69bf027b84504149995694abf851a7218439b789a393b60ac6',
  ],
  [
    'soft-portrait-f',
    'soft-portrait',
    'Soft Portrait F - Vivid Editorial',
    6,
    'premium',
    '21379e3186664a1af31cf910da6ebdb9d918c2423dc058e28152d7053a147c56',
  ],
  [
    'cinema-35',
    'cinema',
    'Cinema 35',
    7,
    'free',
    'baefec7fd1808f318cffc4ad70e78189f8c29c5a4976fbd727f1c8012a10135f',
  ],
  [
    'cinema-teal',
    'cinema',
    'Cinema Teal',
    8,
    'premium',
    'd4f9e90945159504e0f4ec93665fd3390caf1e4060b180629465a36aecef34a7',
  ],
  [
    'cinema-noir',
    'cinema',
    'Cinema Noir',
    9,
    'premium',
    'f919970ec73b134650d4a8582deaa0613504a59e3ade71ddefba971e90946d07',
  ],
  [
    'cinema-gold',
    'cinema',
    'Cinema Gold',
    10,
    'premium',
    'cf0e238adc0768839ff043b0e72a7a4bfc63ed6ecb40663e79158f32cc59e803',
  ],
  [
    'cinema-night',
    'cinema',
    'Cinema Night',
    11,
    'premium',
    'bcfbccd1fae45ee7e3e1a969723a957978b62b65e2bb122f74b424138a7299e7',
  ],
  [
    'cinema-vintage',
    'cinema',
    'Cinema Vintage',
    12,
    'premium',
    '464c737dc073b6be342a286d35a29cf11041f0b84144e395709c3b595601a3ce',
  ],
  [
    'golden-hour',
    'golden-hour',
    'Golden Hour',
    13,
    'free',
    '7c8aa577fedf44c472cdc3b1c979d985586b6d71ad20dc591d5e599022637a3e',
  ],
  [
    'honey',
    'golden-hour',
    'Honey',
    14,
    'premium',
    '551e4b612338cdb66127ada025cdf7377255d27c5dd0683fb8a52ade7e1ddae0',
  ],
  [
    'summer-98',
    'golden-hour',
    'Summer 98',
    15,
    'premium',
    'b0ebee54c1ab63c9845ee896dfee915e2fc1eff49ce2b0ff1d0df4030a50dd2b',
  ],
  [
    'amalfi',
    'golden-hour',
    'Amalfi',
    16,
    'premium',
    '8e531512be23ef6497cec495dfcf4445dfd06f1c59373d338fd45c8e86c19d58',
  ],
  [
    'sunset-glow',
    'golden-hour',
    'Sunset Glow',
    17,
    'premium',
    '33293e36547e20a38b6ccafbb07bc2cbdb97d9fb332fa73922d5420d0becb11b',
  ],
  [
    'desert-gold',
    'golden-hour',
    'Desert Gold',
    18,
    'premium',
    'eed91ce1d1f78cd2a7333938ea6b7b27026eb09faaf9f0a8b25bdabf1f748279',
  ],
  [
    'chrome-classic',
    'chrome',
    'Chrome Classic',
    19,
    'free',
    '4f39fad7fb44a8b8e29febf41243d64a3fa41951bd750a714080be46fb739526',
  ],
  [
    'chrome-vivid',
    'chrome',
    'Chrome Vivid',
    20,
    'premium',
    'dbee9abdc0361cfa6256f34753f12290c46c4da4c9b3eda3d109184b7de7ea1e',
  ],
  [
    'chrome-deep',
    'chrome',
    'Chrome Deep',
    21,
    'premium',
    'fd823502840637912e1073d9a874f47560e159007bd517e9cd845c13fe71c5d3',
  ],
  [
    'chrome-street',
    'chrome',
    'Chrome Street',
    22,
    'premium',
    '145eea99fc567205b44d1c850782105a254507d04754617c852034f50260b2d9',
  ],
  [
    'chrome-pacific',
    'chrome',
    'Chrome Pacific',
    23,
    'premium',
    'ff9ef10685426bc37abac85087080fc6d62b709b83dc9a9f3915146def3923f4',
  ],
  [
    'chrome-editorial',
    'chrome',
    'Chrome Editorial',
    24,
    'premium',
    'd0e5ae31ecf50c1eb19c276728762ad37b8fc9c6dde8c986ce90aa392a32b6aa',
  ],
  [
    'tokyo-night',
    'tokyo-night',
    'Tokyo Night',
    25,
    'free',
    '9d72f4302c6aa933ea06614351665bead820b0ade7427810681123b2efd40fff',
  ],
  [
    'cyberpunk',
    'tokyo-night',
    'Cyberpunk',
    26,
    'premium',
    'afd8dbb80ed73079d883ec7805ff77502039b1c15354171e28952753bc2d8c40',
  ],
  [
    'shibuya',
    'tokyo-night',
    'Shibuya',
    27,
    'premium',
    'a966622c8d664244af45e2697a3dc3c464fa4886e44e82596839bd7c56d2fa24',
  ],
  [
    'midnight-blue',
    'tokyo-night',
    'Midnight Blue',
    28,
    'premium',
    'db150a04e0574c8145d2fa5dfed656bc446b9489a4260140e9c0abbec4008a04',
  ],
  [
    'rainy-tokyo',
    'tokyo-night',
    'Rainy Tokyo',
    29,
    'premium',
    'b09575a8696602c05ba43bd36f8965cd43c0d336daa303ae1cebc73a9390240e',
  ],
  [
    'neon-rouge',
    'tokyo-night',
    'Neon Rouge',
    30,
    'premium',
    '52deccc6ee69f673a59b85227697b403169b7bfe78e7a5b82658c4e2b9b0e7ee',
  ],
  [
    'noir-classic',
    'noir',
    'Noir Classic',
    31,
    'free',
    'ea283175f43f027df3e19843f0f0f8f440e9ee3f139a52c13c24159aa4737755',
  ],
  [
    'noir-contrast',
    'noir',
    'Noir Contrast',
    32,
    'premium',
    '439c46fe2742ba03ae577a4ccc8fc8c88939aca467afdc14be8e956940dba6b7',
  ],
  [
    'noir-portrait',
    'noir',
    'Noir Portrait',
    33,
    'premium',
    '28e780effe60aa2670774ae3a56f1fcc614c04f58dde1e157792e1fdb338554b',
  ],
  [
    'noir-silver',
    'noir',
    'Noir Silver',
    34,
    'premium',
    '856b706208f474082e9fd952223455b92cb55c2c169b814777b21a00a2875b52',
  ],
  [
    'noir-street',
    'noir',
    'Noir Street',
    35,
    'premium',
    '6f58a33eebff70026205e8ec3026c6c1df42c0276e858569ee2b73909b8c772e',
  ],
  [
    'noir-1975',
    'noir',
    'Noir 1975',
    36,
    'premium',
    '2e107c123ca43f41cc28b59e686d5a72dac8655a099b39d149aec32ab9d57fe0',
  ],
] as const satisfies readonly Approval[];

export type ProfileId = (typeof approvals)[number][0];

function profile([id, collectionId, displayName, sortOrder, access, sha256]: Approval) {
  const recipeVersion = 1;
  return Object.freeze({
    id,
    collectionId,
    displayName,
    sortOrder,
    access,
    sha256,
    recipeVersion,
    dimension: 33,
    inputColorSpace: 'encoded SDR sRGB',
    resourceFilename: 'frame-' + id + '-v' + recipeVersion + '-' + sha256.slice(0, 16) + '.cube',
  } as const);
}

export const profiles = Object.freeze(approvals.map(profile));

function previewStem(entry: (typeof profiles)[number]) {
  return entry.resourceFilename.slice(0, -'.cube'.length);
}

// Capture authorization is independent of preview availability.
export function profileResource(id: string, pro: boolean): string | undefined {
  const entry = profiles.find((item) => item.id === id);
  if (!entry || (entry.access !== 'free' && !pro)) return undefined;
  return previewStem(entry);
}

const freeLegacy = new Set(['Cinema 35', 'Tokyo Night']);

export function canCaptureLook(
  entry: { premium: boolean } | undefined,
  proUntil: number,
  now: number,
  direct = false,
) {
  return !!entry && ((entry.premium === false && !direct) || proUntil > now);
}

// Only these entries can reach the live reel. Never pass a display label or
// a caller-supplied bundle stem through as a catalog resource.
export function cameraLooks(legacy: readonly string[]) {
  const entries = new Map<
    string,
    { resource: string; title: string; caption: string; premium: boolean }
  >();
  const profileIds: string[] = [];
  entries.set('', { resource: '', title: '', caption: 'Original', premium: false });
  for (const name of legacy) {
    const shared = profiles.some((p) => p.displayName === name);
    const title = shared ? name + ' (Legacy)' : name;
    entries.set(name, {
      resource: name,
      title,
      caption: shared ? 'Legacy · ' + name : name,
      premium: !freeLegacy.has(name),
    });
  }
  for (const p of profiles) {
    profileIds.push(p.id);
    const title = p.displayName;
    entries.set(p.id, {
      resource: previewStem(p),
      premium: p.access !== 'free',
      title,
      caption: title.replace(/^Soft Portrait [A-F] - /, ''),
    });
  }
  return {
    profileIds,
    resolve(id: string) {
      return entries.get(id);
    },
  };
}
