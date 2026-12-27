import { black, white } from './color-space.mjs';

const decimal = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;

export function checkSize(size) {
  if (!Number.isInteger(size) || size < 2 || size > 65)
    throw new RangeError('Supported offline cube dimensions are 2 through 65');
}

export function parseCube(text) {
  let title,
    size,
    data,
    offset = 0;
  const headers = new Map();
  const lines = text.split(/\r\n?|\n/);
  for (const [i, raw] of lines.entries()) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const fail = (reason) => {
      throw new Error('Line ' + (i + 1) + ': ' + reason);
    };
    const label = /^TITLE\s+"([^"]*)"\s*(?:#.*)?$/.exec(line);
    if (label) {
      if (offset || title !== undefined) fail('Late or duplicate TITLE');
      title = label[1];
      continue;
    }
    const fields = line.split('#', 1)[0].trim().split(/\s+/);
    const key = fields[0];
    if (key === 'LUT_3D_SIZE') {
      if (size || fields.length !== 2 || !/^\d+$/.test(fields[1])) fail('Invalid LUT_3D_SIZE');
      size = Number(fields[1]);
      checkSize(size);
      data = new Float64Array(3 * size ** 3);
      continue;
    }
    const domain = key === 'DOMAIN_MIN' || key === 'DOMAIN_MAX';
    if (domain) {
      if (offset || headers.has(key)) fail('Late or duplicate ' + key);
      fields.shift();
    } else if (!decimal.test(key)) fail('Invalid number or unsupported directive ' + key);
    if (fields.length !== 3 || !fields.every((v) => decimal.test(v) && Number.isFinite(Number(v))))
      fail('Expected three finite decimal values');
    if (domain) headers.set(key, fields.map(Number));
    else {
      if (!data) fail('Missing LUT_3D_SIZE before data');
      if (offset >= data.length) fail('Excess cube entries');
      for (const v of fields) data[offset++] = Number(v);
    }
  }
  if (!data || offset !== data.length) throw new Error('Missing size or incomplete cube entries');
  const min = headers.get('DOMAIN_MIN') ?? black;
  const max = headers.get('DOMAIN_MAX') ?? white;
  if (min.some((v, c) => v >= max[c] || !Number.isFinite(max[c] - v)))
    throw new RangeError('Invalid cube domain');
  return { title, size, min, max, data };
}
