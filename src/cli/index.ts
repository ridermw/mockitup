import { parseArgs } from 'node:util';
import { runBuild, runExport, runInit, runValidate } from './commands.js';
import { startDev } from './dev.js';

const HELP = `mockitup: convert a Markdown design plan into an interactive Three.js visual narrative.

Usage:
  mockitup init [target-path] [--force] [--lexicon]
                                              Copy the starter plan template (default ./plan.md).
                                              --lexicon writes the mockitup lexicon template.
  mockitup validate <plan.md> [--json]        Check the plan. Exit code 1 on errors.
  mockitup dev <plan.md> [--port 4173]        Serve the viewer and reload on plan or audio edits
  mockitup build <plan.md> --out <dir>        Write a self-contained static bundle
  mockitup export <plan.md> --format <fmt> --out <dir> [--render-frames]
                                              Write the plan in a different format

Export formats:
  web             Self-contained viewer bundle (same as build)
  script          Presenter cue sheet: script.md and script.json
  audio-manifest  Narration text and SSML per scene for a text-to-speech engine
  slides          PowerPoint deck.pptx with speaker notes
  video           video-plan.json, frames.txt, and assemble.sh (needs ffmpeg to run).
                  --render-frames also captures one PNG per scene (needs Playwright).
  all             Every format, each in <dir>/<format>/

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
        const { values, positionals } = parseArgs({ args: rest, allowPositionals: true, options: { force: { type: 'boolean', short: 'f' }, lexicon: { type: 'boolean' } } });
        return runInit(positionals[0], { force: values.force, lexicon: values.lexicon });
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
      case 'export': {
        const { values, positionals } = parseArgs({
          args: rest,
          allowPositionals: true,
          options: { format: { type: 'string', short: 'f' }, out: { type: 'string', short: 'o' }, 'render-frames': { type: 'boolean' } },
        });
        if (!positionals[0]) return usage('export requires <plan.md>');
        if (!values.format) return usage('export requires --format <fmt>');
        if (!values.out) return usage('export requires --out <dir>');
        return await runExport(positionals[0], { format: values.format, out: values.out, renderFrames: values['render-frames'] });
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
