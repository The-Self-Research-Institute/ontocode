const fs = require('fs');
const path = require('path');

const EXTENSION = path.join(__dirname, '..');
const REPOSITORY = path.join(EXTENSION, '..');

for (const name of ['THIRD_PARTY_NOTICES.md', 'licenses']) {
  const source = path.join(REPOSITORY, name);
  if (!fs.existsSync(source)) {
    console.error(`${source} is missing. The extension must ship the third-party notices and licence texts.`);
    process.exit(1);
  }
  const target = path.join(EXTENSION, name);
  fs.rmSync(target, { recursive: true, force: true });
  fs.cpSync(source, target, { recursive: true });
}
