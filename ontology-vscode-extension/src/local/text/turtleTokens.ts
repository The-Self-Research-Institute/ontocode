export type TurtleTokenKind = 'iri' | 'string' | 'at' | 'number' | 'name' | '^^' | '.' | ';' | ',' | '[' | ']' | '(' | ')';

export interface TurtleToken {
    kind: TurtleTokenKind;
    value: string;
    raw: string;
    start: number;
    end: number;
    quotes: number;
}

const PATTERNS = {
    space: /(?:\s+|#[^\n]*)+/y,
    iri: /<((?:[^\x00-\x20<>"{}|^`\\]|\\u[0-9A-Fa-f]{4}|\\U[0-9A-Fa-f]{8})*)>/y,
    longString: /"""(?:(?:"|"")?(?:[^"\\]|\\[\s\S]))*"""|'''(?:(?:'|'')?(?:[^'\\]|\\[\s\S]))*'''/y,
    string: /"(?:[^"\\\r\n]|\\.)*"|'(?:[^'\\\r\n]|\\.)*'/y,
    at: /@[A-Za-z]+(?:-[A-Za-z0-9]+)*/y,
    number: /[+-]?(?:\d+\.\d*|\.\d+|\d+)(?:[eE][+-]?\d+)?/y,
    name: /(?:[^\s<>"'\[\](){},;#\\.@^]|\\.|\.+(?=[^\s<>"'\[\](){},;#.]))+/y
};
const ESCAPES: Record<string, string> = { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f' };

export class TurtleTokens {
    private at = 0;

    constructor(private readonly text: string) { }

    next(): TurtleToken | null {
        this.match('space');
        if (this.at >= this.text.length) { return null; }
        const first = this.text[this.at];
        if (first === '<') { return this.expect('iri', this.match('iri')); }
        if (first === '"' || first === '\'') { return this.string(); }
        if (first === '@') { return this.expect('at', this.match('at')); }
        if (';,[]()'.includes(first) || (first === '.' && !/\d/.test(this.text[this.at + 1] ?? ''))) {
            return this.fixed(first as TurtleTokenKind);
        }
        if (first === '^') { return this.fixed('^^'); }
        if ('{}'.includes(first)) { throw new Error('graph blocks'); }
        const number = /[+\-.\d]/.test(first) ? this.match('number') : null;
        return number ? this.token('number', number) : this.expect('name', this.match('name'));
    }

    private string(): TurtleToken {
        const long = this.match('longString');
        const token = this.expect('string', long ?? this.match('string'));
        return { ...token, quotes: long ? 3 : 1 };
    }

    private fixed(kind: TurtleTokenKind): TurtleToken {
        const start = this.at;
        this.at += kind.length;
        return { kind, value: kind, raw: kind, start, end: this.at, quotes: 0 };
    }

    private expect(kind: TurtleTokenKind, match: RegExpExecArray | null): TurtleToken {
        if (!match) { throw new Error('unexpected ' + this.text[this.at]); }
        return this.token(kind, match);
    }

    private token(kind: TurtleTokenKind, match: RegExpExecArray): TurtleToken {
        const raw = kind === 'iri' ? match[1] : match[0];
        const value = kind === 'iri' ? decodeUnicode(raw) : raw;
        return { kind, value, raw, start: match.index, end: this.at, quotes: 0 };
    }

    private match(name: keyof typeof PATTERNS): RegExpExecArray | null {
        const pattern = PATTERNS[name];
        pattern.lastIndex = this.at;
        const match = pattern.exec(this.text);
        if (match) { this.at = pattern.lastIndex; }
        return match;
    }
}

export function stringValue(token: TurtleToken, text: string): string {
    const inside = text.slice(token.start + token.quotes, token.end - token.quotes);
    return decodeUnicode(inside).replace(/\\(.)/g, (_, char: string) => ESCAPES[char] ?? char);
}

function decodeUnicode(text: string): string {
    return text.replace(/\\u([0-9A-Fa-f]{4})|\\U([0-9A-Fa-f]{8})/g,
        (_, short: string, long: string) => String.fromCodePoint(parseInt(short || long, 16)));
}
