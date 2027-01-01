import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

export class TemporaryFolder {
    private readonly folder = fs.mkdtempSync(path.join(os.tmpdir(), 'ontocode-'));

    write(name: string, content: string | Buffer): string {
        const file = path.join(this.folder, name);
        fs.writeFileSync(file, content);
        return file;
    }

    remove(): void {
        fs.rmSync(this.folder, { recursive: true, force: true });
    }
}
