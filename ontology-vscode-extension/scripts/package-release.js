const { execFileSync } = require('child_process');
const path = require('path');

const EXTENSION = path.join(__dirname, '..');
const args = process.argv.slice(2);
const given = args.indexOf('--target');
const target = given < 0 ? `${process.platform}-${process.arch}` : args.splice(given, 2)[1];
const env = { ...process.env, CHECKER_TARGET: target };
const node = (...command) => execFileSync(process.execPath, command, { cwd: EXTENSION, stdio: 'inherit', env });

node(path.join(__dirname, 'build-checker.js'));
node(require.resolve('@vscode/vsce/vsce'), 'package', '--target', target, ...args);
