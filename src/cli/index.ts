import { parseArgs } from 'node:util';
import { runBuild, runInit, runValidate } from './commands.js';
import { startDev } from './dev.js';

const HELP = `mockitup: convert a Markdown design plan into an interactive Three.js visual narrative.

Usage:
  mockitup init [target-path] [--force]       Copy the starter plan template (default ./plan.md)
  mockitup validate <plan.md> [--json]        Check the plan. Exit code 1 on errors.
  mockitup dev <plan.md> [--port 4173]        Serve the viewer and reload on plan or audio edits
  mockitup build <plan.md> --out <dir>        Write a self-contained static bundle

Options:
  -h, --help     Show this help
  -v, --version  Show the version`;

export async function main(argv: string[]): Promise<number> {
  const [command, ...rest] = argv;
  if (!command || command === '-h' || command === '--help' || command === 'help') {
    console.log(HELP);
    return 0;
  }
  if (command === '-v' || command === '--version') {
    console.log('0.1.0');
    return 0;
  }
  try {
    switch (command) {
      case 'init': {
        const { values, positionals } = parseArgs({ args: rest, allowPositionals: true, options: { force: { type: 'boolean', short: 'f' } } });
        return runInit(positionals[0], { force: values.force });
      }
      case 'validate': {
        const { values, positionals } = parseArgs({ args: rest, allowPositionals: true, options: { json: { type: 'boolean' } } });
        if (!positionals[0]) return usage('validate requires <plan.md>');
        return runValidate(positionals[0], { json: values.json });
      }
      case 'build': {
        const { values, positionals } = parseArgs({ args: rest, allowPositionals: true, options: { out: { type: 'string', short: 'o' } } });
        if (!positionals[0]) return usage('build requires <plan.md>');
        if (!values.out) return usage('build requires --out <dir>');
        return runBuild(positionals[0], { out: values.out });
      }
      case 'dev': {
        const { values, positionals } = parseArgs({
          args: rest,
          allowPositionals: true,
          options: { port: { type: 'string', short: 'p' }, host: { type: 'string' } },
        });
        if (!positionals[0]) return usage('dev requires <plan.md>');
        const port = values.port ? Number(values.port) : 4173;
        if (!Number.isInteger(port) || port < 0 || port > 65535) return usage(`invalid --port "${values.port}"`);
        const server = await startDev(positionals[0], { port, host: values.host });
        await new Promise<void>((resolve) => {
          const stop = () => void server.close().then(resolve);
          process.once('SIGINT', stop);
          process.once('SIGTERM', stop);
        });
        return 0;
      }
      default:
        return usage(`unknown command "${command}"`);
    }
  } catch (e) {
    console.error(`error: ${(e as Error).message}`);
    return 1;
  }
}

function usage(message: string): number {
  console.error(`error: ${message}\n\n${HELP}`);
  return 1;
}

main(process.argv.slice(2)).then((code) => {
  process.exitCode = code;
});
