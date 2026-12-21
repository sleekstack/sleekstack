#!/usr/bin/env node
// `sleekstack check ...` and `sleekstack explain <CODE>` run src/check.ts; the `make:*` and app commands run
// src/commands.ts (TypeScript, via jiti). Exit codes are documented in check.ts.
const pkg = require('../package.json')
const args = process.argv.slice(2)
const jiti = () => require('jiti').createJiti(__filename)
const run = (file) =>
  jiti()
    .import(file)
    .then(async ({ main }) => {
      process.exitCode = await main(args)
    })
    .catch((err) => {
      console.error(err)
      process.exitCode = 2
    })

if (args[0] === 'check' || args[0] === 'explain') run('../src/check.ts')
else if (/^(make|db|jobs|schedule|routes):/.test(args[0] ?? '') || ['prerender', 'build', 'export'].includes(args[0]))
  run('../src/commands.ts')
else if (args[0] === '--version' || args[0] === '-v') console.log(pkg.version)
else
  jiti()
    .import('../src/commands.ts')
    .then(({ USAGE }) => {
      console.log(
        `${pkg.name} v${pkg.version}\n\nUsage: sleekstack <command>\n\nCommands:\n  check       Check components, Controllers, Layer Files and RPC Files (--project <tsconfig>, --json)\n  explain     Print an error code's rule, fixes and docs path (explain <CODE>)\n  --version   Show version\n  help        Show this help\n\n${USAGE}`,
      )
      if (args.length && args[0] !== 'help' && args[0] !== '--help') process.exitCode = 2
    })
