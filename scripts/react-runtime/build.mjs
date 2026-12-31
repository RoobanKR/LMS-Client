// Builds the two ready-made files the React preview uses:
//   public/react-runtime/react.js   React + ReactDOM (development build)
//   public/react-runtime/babel.js   Babel, which turns JSX into JavaScript
// They are committed, so the website needs no extra npm install.
//
// Only needed when a version or a package changes. In an empty folder:
//   npm i react@19.2 react-dom@19.2 @babel/standalone@7 esbuild
//   node <client>/scripts/react-runtime/build.mjs .
import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const work = path.resolve(process.argv[2] || '.');
const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.resolve(here, '../../public/react-runtime');
const require = createRequire(pathToFileURL(path.join(work, 'index.js')));
const esbuild = require('esbuild');
fs.mkdirSync(out, { recursive: true });

const version = (name) => require(`${name}/package.json`).version;
const common = {
  bundle: true, minify: true, format: 'iife', platform: 'browser', target: 'es2020', write: false,
  legalComments: 'none', nodePaths: [path.join(work, 'node_modules')], logLevel: 'warning',
};

// The names each package exports, so a wrong import can be explained.
process.env.NODE_ENV = 'development';
const listFile = path.join(work, '__packages.cjs');
fs.copyFileSync(path.join(here, 'packages.cjs'), listFile);
const packages = require(listFile);
const names = Object.fromEntries(Object.entries(packages).map(([k, v]) => [k, Object.keys(v).filter((n) => !n.startsWith('__'))]));
fs.unlinkSync(listFile);

const react = await esbuild.build({
  ...common,
  stdin: { contents: `globalThis.__lmsPackages = require(${JSON.stringify(path.join(here, 'packages.cjs'))});`, resolveDir: work },
  define: { 'process.env.NODE_ENV': '"development"' },
});
const babel = await esbuild.build({
  ...common,
  stdin: { contents: `const B = require('@babel/standalone'); globalThis.__lmsBabel = { transform: B.transform, version: B.version };`, resolveDir: work },
});

const info = JSON.stringify({ react: version('react'), packages: names });
// The React file is placed inside a <script> tag of the preview page.
const inline = (code) => code.replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--');
fs.writeFileSync(path.join(out, 'react.js'), `/*lms-react ${info}*/\n/* React ${version('react')}, ReactDOM ${version('react-dom')} - MIT License, Copyright (c) Meta Platforms, Inc. */\n${inline(react.outputFiles[0].text)}`);
fs.writeFileSync(path.join(out, 'babel.js'), `/* @babel/standalone ${version('@babel/standalone')} - MIT License, Copyright (c) Sebastian McKenzie and contributors */\n${babel.outputFiles[0].text}`);
for (const f of ['react.js', 'babel.js']) console.log(f, Math.round(fs.statSync(path.join(out, f)).size / 1024), 'KB');
console.log(info);
