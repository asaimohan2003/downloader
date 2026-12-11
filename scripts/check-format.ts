// Run: node --experimental-strip-types scripts/check-format.ts
import assert from 'node:assert/strict';

import { formatBytes, formatDuration, parseIsoDuration, parsePlaylistId } from '../src/lib/format.ts';

assert.equal(parsePlaylistId('https://music.youtube.com/playlist?list=PLabc123DEF456&si=x'), 'PLabc123DEF456');
assert.equal(parsePlaylistId('https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=OLAK5uy_kXyz-12'), 'OLAK5uy_kXyz-12');
assert.equal(parsePlaylistId('  PLabc123DEF456  '), 'PLabc123DEF456');
assert.equal(parsePlaylistId('https://youtu.be/dQw4w9WgXcQ'), null);
assert.equal(parsePlaylistId('hello'), null);

assert.equal(parseIsoDuration('PT4M13S'), 253);
assert.equal(parseIsoDuration('PT1H2M3S'), 3723);
assert.equal(parseIsoDuration('PT45S'), 45);
assert.equal(parseIsoDuration('P1DT2S'), 86402);
assert.equal(parseIsoDuration('P0D'), 0);
assert.equal(parseIsoDuration('garbage'), 0);

assert.equal(formatDuration(253), '4:13');
assert.equal(formatDuration(3723), '1:02:03');
assert.equal(formatDuration(-5), '0:00');

assert.deepEqual(formatBytes(512 * 1024), { value: '512', unit: 'KB' });
assert.deepEqual(formatBytes(42.5 * 1024 ** 2), { value: '42.5', unit: 'MB' });
assert.deepEqual(formatBytes(2.5 * 1024 ** 3), { value: '2.50', unit: 'GB' });

console.log('format checks passed');
