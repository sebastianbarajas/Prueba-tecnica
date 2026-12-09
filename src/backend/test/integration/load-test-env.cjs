/* eslint-disable @typescript-eslint/no-require-imports -- Jest loads this file outside ts-jest. */
const { existsSync, readFileSync } = require('node:fs');
const { resolve } = require('node:path');

const repoRoot = resolve(__dirname, '../../../..');

function loadDotEnv(filePath) {
  if (!existsSync(filePath)) {
    return;
  }

  for (const line of readFileSync(filePath, 'utf8').split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) {
      continue;
    }

    const separator = trimmed.indexOf('=');
    if (separator <= 0) {
      continue;
    }

    const key = trimmed.slice(0, separator).trim();
    let value = trimmed.slice(separator + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

function applyTestDatabaseUrl() {
  loadDotEnv(resolve(repoRoot, '.env'));

  const testUrl = process.env.DATABASE_URL_TEST;
  if (!testUrl) {
    throw new Error(
      'DATABASE_URL_TEST is required for integration and concurrency tests',
    );
  }

  let databaseName;
  try {
    databaseName = decodeURIComponent(
      new URL(testUrl).pathname.replace(/^\//, ''),
    );
  } catch {
    throw new Error('DATABASE_URL_TEST is not a valid URL');
  }

  if (databaseName !== 'tickets_test') {
    throw new Error(
      `Refusing to run tests against "${databaseName}". DATABASE_URL_TEST must point at tickets_test.`,
    );
  }

  process.env.DATABASE_URL = testUrl;
}

applyTestDatabaseUrl();

module.exports = { applyTestDatabaseUrl, repoRoot };
