/**
 * Builds the demo into three files that need no server: `pnpm demo:build`.
 *
 * The app's own source goes in as it is. What talks to a server is swapped at
 * bundle time for the stand-ins in demo/src, and a swap that no longer matches
 * a file in the app stops the build rather than letting the real one through.
 *
 * esbuild and postcss come along with tsx and Tailwind, which the app already
 * depends on. They are resolved through those so the demo adds no dependency.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';

const DEMO = import.meta.dirname;
const APP = dirname(DEMO);
const OUT = resolve(process.argv[2] ?? join(DEMO, 'dist'));

const require = createRequire(join(APP, 'package.json'));
const esbuild = createRequire(require.resolve('tsx/package.json'))('esbuild');
const postcss = createRequire(require.resolve('@tailwindcss/postcss'))('postcss');
const tailwind = require('@tailwindcss/postcss');

const SWAPS = {
  'backend.ts': [
    'features/plans/queries.ts', 'features/plans/actions.ts',
    'features/chat/queries.ts', 'features/chat/actions.ts',
    'features/reliability/queries.ts', 'features/reliability/actions.ts',
    'features/safety/queries.ts', 'features/safety/actions.ts',
    'features/profile/actions.ts', 'features/profile/photo.ts',
    'features/onboarding/actions.ts',
  ],
  'supabase.ts': ['lib/supabase/server.ts', 'lib/supabase/client.ts', 'lib/supabase/env.ts'],
  'stand-ins.tsx': [
    'components/venue-map.tsx', 'components/venue-map-picker.tsx',
    'features/plans/share-button.tsx', 'features/auth/sign-out-button.tsx',
    'features/account/account-panel.tsx', 'features/push/push-panel.tsx',
    'features/push/forget-device.ts', 'features/pwa/install-prompt.tsx',
    'features/verification/verification-panel.tsx',
  ],
};
const swapFor = new Map(
  Object.entries(SWAPS).flatMap(([ours, theirs]) =>
    theirs.map((file) => [join(APP, file), join(DEMO, 'src', ours)]),
  ),
);
for (const file of swapFor.keys()) {
  if (!existsSync(file)) throw new Error(`the app no longer has ${file}: update SWAPS`);
}

/** `@/x` and `./x` to a file, then to whatever stands in for it. */
function locate(path, importer) {
  const base = path.startsWith('@/') ? join(APP, path.slice(2)) : resolve(dirname(importer), path);
  const file = ['', '.ts', '.tsx'].map((end) => base + end).find((f) => /\.\w+$/.test(f) && existsSync(f));
  return file && { path: swapFor.get(file) ?? file };
}

const { metafile } = await esbuild.build({
  entryPoints: [join(DEMO, 'src/shell.tsx')],
  outfile: join(OUT, 'demo.js'),
  bundle: true,
  minify: true,
  metafile: true,
  format: 'iife',
  target: 'es2020',
  jsx: 'automatic',
  charset: 'utf8',
  legalComments: 'none',
  nodePaths: [join(APP, 'node_modules')],
  define: {
    'process.env.NODE_ENV': '"production"',
    'process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY': '""',
  },
  plugins: [
    {
      name: 'demo',
      setup(build) {
        const next = { path: join(DEMO, 'src/next.tsx') };
        build.onResolve({ filter: /^next\/(link|navigation)$/ }, () => next);
        build.onResolve({ filter: /^(@\/|\.\.?\/)/ }, ({ path, importer, kind }) =>
          kind === 'entry-point' ? undefined : locate(path, importer),
        );
      },
    },
  ],
});

// A server module in the bundle means a screen has found a way round the swaps.
const strays = Object.keys(metafile.inputs).filter((file) => /server-only|@supabase|next\/dist/.test(file));
if (strays.length > 0) throw new Error(`not for a browser: ${strays.join(', ')}`);

const globals = join(APP, 'app/globals.css');
const css = [
  readFileSync(globals, 'utf8'),
  `@source "${join(DEMO, 'src')}";`,
  readFileSync(join(DEMO, 'demo.css'), 'utf8'),
].join('\n');
const styled = await postcss([tailwind({ base: APP })]).process(css, { from: globals });

mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, 'demo.css'), styled.css);
copyFileSync(join(DEMO, 'index.html'), join(OUT, 'index.html'));
console.log(`demo built in ${OUT}`);
