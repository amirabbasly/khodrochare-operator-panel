'use strict';

const { randomBytes } = require('node:crypto');
const sources = process.argv.slice(2).length ? process.argv.slice(2) : ['website', 'app', 'safir'];
for (const source of sources) {
  if (!/^[a-z0-9_-]{2,40}$/.test(source)) throw new Error(`Invalid source name: ${source}`);
  process.stdout.write(`${source}:${randomBytes(32).toString('base64url')}${source === sources.at(-1) ? '' : ','}`);
}
process.stdout.write('\n');
