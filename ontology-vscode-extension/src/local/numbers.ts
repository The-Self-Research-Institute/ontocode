export function count(value: number): string {
    return value.toLocaleString('en-US');
}

export function plural(value: number, one: string, many = one + 's'): string {
    return count(value) + ' ' + (value === 1 ? one : many);
}

export function pause(milliseconds: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, milliseconds));
}
