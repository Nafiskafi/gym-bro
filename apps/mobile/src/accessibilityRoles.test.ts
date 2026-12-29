import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { expect, it } from 'vitest';

// React Native accepts any string here, but Android closes the app on one it does not know.
const supportedOnAndroid = [
  'none',
  'button',
  'link',
  'search',
  'image',
  'text',
  'header',
  'summary',
  'alert',
  'checkbox',
  'menu',
  'menuitem',
  'progressbar',
  'radio',
  'radiogroup',
  'switch',
  'tab',
  'tablist',
  'list',
];

it('uses only accessibility roles that Android supports', () => {
  const root = fileURLToPath(new URL('.', import.meta.url));
  const roles = readdirSync(root, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.tsx'))
    .flatMap((file) =>
      [
        ...readFileSync(join(root, file), 'utf8').matchAll(
          /accessibilityRole="([^"]+)"/g,
        ),
      ].map(([, role]) => role),
    );
  expect(roles.length).toBeGreaterThan(0);
  expect(roles.filter((role) => !supportedOnAndroid.includes(role))).toEqual([]);
});
