const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const CHECKER = path.join(__dirname, '..', 'checker');
const libraries = path.join(CHECKER, 'lib');
const host = `${process.platform}-${process.arch}`;
const target = process.env.CHECKER_TARGET || host;
const [platform, processor] = target.split('-');
const java = path.join(CHECKER, 'java', 'bin', platform === 'win32' ? 'java.exe' : 'java');

function programTarget() {
  if (!fs.existsSync(java)) { return ''; }
  const head = Buffer.alloc(20);
  const file = fs.openSync(java, 'r');
  fs.readSync(file, head, 0, head.length, 0);
  fs.closeSync(file);
  if (head.toString('latin1', 0, 2) === 'MZ') { return 'win32'; }
  if (head.toString('latin1', 1, 4) === 'ELF') { return `linux-${{ 0x3e: 'x64', 0xb7: 'arm64' }[head.readUInt16LE(18)]}`; }
  if (head.readUInt32LE(0) === 0xfeedfacf) { return `darwin-${{ 0x01000007: 'x64', 0x0100000c: 'arm64' }[head.readUInt32LE(4)]}`; }
  return '';
}

const jars = fs.existsSync(libraries) ? fs.readdirSync(libraries).filter((name) => name.endsWith('.jar')) : [];
const complete = jars.some((name) => name.startsWith('local-check'))
  && programTarget() === (platform === 'win32' ? 'win32' : target)
  && (target !== host || spawnSync(java, ['-version']).status === 0);
if (!complete) {
  console.error(`The local checker for ${target} is missing or incomplete. Run: npm run package -- --target ${target}`);
  process.exit(1);
}
