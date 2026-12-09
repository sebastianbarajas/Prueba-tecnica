/* eslint-disable @typescript-eslint/no-require-imports -- Jest loads globalSetup outside ts-jest. */
const { execFileSync } = require('node:child_process');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { repoRoot } = require('./load-test-env.cjs');

module.exports = function globalSetup() {
  const sqlPath = resolve(repoRoot, 'src/database/init/create-test-db.sql');
  execFileSync(
    'docker',
    [
      'compose',
      'exec',
      '-T',
      'db',
      'psql',
      '-U',
      'tickets',
      '-d',
      'tickets',
      '-v',
      'ON_ERROR_STOP=1',
      '-f',
      '-',
    ],
    {
      cwd: repoRoot,
      input: readFileSync(sqlPath),
      stdio: ['pipe', 'inherit', 'inherit'],
    },
  );

  execFileSync(
    resolve(repoRoot, 'node_modules/.bin/prisma'),
    ['migrate', 'deploy', '--schema', 'src/database/schema.prisma'],
    {
      cwd: repoRoot,
      env: process.env,
      stdio: 'inherit',
    },
  );
};
