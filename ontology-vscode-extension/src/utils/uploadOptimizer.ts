

export function splitIntoChunks(data: Uint8Array, chunkSize: number): Uint8Array[] {
    const chunks: Uint8Array[] = [];
    let offset = 0;

    while (offset < data.length) {
        const end = Math.min(offset + chunkSize, data.length);
        chunks.push(data.slice(offset, end));
        offset = end;
    }

    return chunks;
}

export function shouldCompressFile(fileName: string): boolean {
    const compressibleExtensions = ['.owl', '.rdf', '.ttl', '.n3', '.nt', '.jsonld', '.xml', '.txt'];
    const extension = fileName.toLowerCase().substring(fileName.lastIndexOf('.'));
    return compressibleExtensions.includes(extension);
}
