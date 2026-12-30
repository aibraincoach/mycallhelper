import { test, expect } from './fixtures';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

test('browser source parses on Safari without regex lookbehind', () => {
  const forbidden = new RegExp('\\(\\?<[' + '=!' + ']');
  const failures: string[] = [];
  function scan(directory: string) {
    for (const item of readdirSync(directory, { withFileTypes: true })) {
      const file = join(directory, item.name);
      if (item.isDirectory()) scan(file);
      else if (/\.[cm]?[jt]sx?$/.test(file) && forbidden.test(readFileSync(file, 'utf8'))) failures.push(file);
    }
  }
  for (const directory of ['app', 'components', 'lib']) scan(directory);
  expect(failures).toEqual([]);
});
