const { execFileSync, execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const EXTENSION = path.join(__dirname, '..');
const REPOSITORY = path.join(EXTENSION, '..');
const BUILT = path.join(REPOSITORY, 'local-check', 'target', 'checker', 'lib');
const CHECKER = path.join(EXTENSION, 'checker');
const MAX_LIBRARIES_MB = 60;
const MAX_JAVA_MB = 45;
const MODULES = [
  'java.base',
  'java.desktop',
  'java.logging',
  'java.management',
  'java.naming',
  'java.net.http',
  'java.prefs',
  'java.security.sasl',
  'java.sql',
  'java.xml',
  'jdk.unsupported',
];

const windows = process.platform === 'win32';
const host = `${process.platform}-${process.arch}`;
const target = process.env.CHECKER_TARGET || host;

function buildLibraries() {
  fs.rmSync(BUILT, { recursive: true, force: true });
  const offline = process.argv.includes('--offline') ? '-o ' : '';
  execSync(`mvn -q ${offline}-Plocal-check -pl local-check -am package -DskipTests -Dspring-boot.repackage.skip=true`, {
    cwd: REPOSITORY,
    stdio: 'inherit',
  });
}

function buildJava() {
  const home = process.env.JAVA_HOME;
  if (!home) { throw new Error('Set JAVA_HOME to the JDK that builds this repository.'); }
  const jlink = path.join(home, 'bin', windows ? 'jlink.exe' : 'jlink');
  execFileSync(jlink, [
    ...otherPlatform(),
    '--add-modules', MODULES.join(','),
    '--strip-debug', '--no-header-files', '--no-man-pages', '--compress', 'zip-0',
    '--output', path.join(CHECKER, 'java'),
  ], { stdio: 'inherit' });
}

function otherPlatform() {
  if (target === host) { return []; }
  const modules = path.join(process.env.JDK_TARGETS || '', target, 'jmods');
  if (!process.env.JDK_TARGETS || !fs.existsSync(modules)) {
    throw new Error(`Set JDK_TARGETS to the folder that holds ${target}/jmods, from the same JDK version as JAVA_HOME.`);
  }
  return ['--module-path', modules];
}

function compressedMegabytes(folder) {
  let bytes = 0;
  for (const entry of fs.readdirSync(folder, { recursive: true, withFileTypes: true })) {
    if (entry.isFile()) {
      bytes += zlib.deflateRawSync(fs.readFileSync(path.join(entry.parentPath, entry.name))).length;
    }
  }
  return bytes / 1e6;
}

function checkSize(name, folder, limit) {
  const size = compressedMegabytes(folder);
  console.log(`${name}: ${size.toFixed(1)} MB compressed (limit ${limit} MB)`);
  if (size > limit) { throw new Error(`${name} is larger than ${limit} MB. Look for a new library that the checks do not need.`); }
}

buildLibraries();
fs.rmSync(CHECKER, { recursive: true, force: true });
fs.cpSync(BUILT, path.join(CHECKER, 'lib'), { recursive: true });
buildJava();
checkSize('Libraries', path.join(CHECKER, 'lib'), MAX_LIBRARIES_MB);
checkSize('Java', path.join(CHECKER, 'java'), MAX_JAVA_MB);
