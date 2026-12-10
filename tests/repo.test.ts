import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { VERSION } from '../src/version.js';

const root = path.resolve(__dirname, '..');
const read = (p: string) => readFileSync(path.join(root, p), 'utf8');

describe('repository consistency', () => {
  it('root action.yml is identical to action/action.yml', () => {
    expect(read('action.yml')).toBe(read('action/action.yml'));
  });

  it('VERSION matches package.json', () => {
    expect(VERSION).toBe(JSON.parse(read('package.json')).version);
  });
});
