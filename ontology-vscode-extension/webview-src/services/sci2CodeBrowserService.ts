
import { localStorage } from "../utils/appStorage";
import { citationMetaFrom, renderCitation } from '../utils/citationMeta';
import { isDesktop, isRealVSCode } from '../utils/desktop';
export interface CitationItem {
  key: string;
  title: string;
  creators: Array<{ firstName: string; lastName: string; creatorType: string }>;
  date: string;
  doi?: string;
  url?: string;
  itemType: string;
  abstractNote?: string;
  publicationTitle?: string;
  volume?: string;
  issue?: string;
  pages?: string;
  publisher?: string;
  tags?: Array<{ tag: string }>;
}

export interface ZoteroItem {
  key: string;
  version: number;
  data: {
    key: string;
    version: number;
    itemType: string;
    title: string;
    creators: Array<{ creatorType: string; firstName: string; lastName: string }>;
    abstractNote?: string;
    date?: string;
    DOI?: string;
    url?: string;
    publicationTitle?: string;
    volume?: string;
    issue?: string;
    pages?: string;
    publisher?: string;
    tags?: Array<{ tag: string }>;
  };
}

interface ZoteroConfig {
  apiKey: string;
  userId: string;
  libraryType: 'user' | 'group';
  groupId?: string;
}

const STORAGE_KEY_API = 'zoteroApiKey'; const STORAGE_KEY_USER = 'zoteroUserId';
const STORAGE_KEY_LIB_TYPE = 'zoteroLibraryType';
const STORAGE_KEY_GROUP = 'zoteroGroupId';

function desktopKeyApi(): {
  getZoteroKey(): Promise<{ value: string }>;
  setZoteroKey(key: string): Promise<{ stored: boolean }>;
  clearZoteroKey(): Promise<unknown>;
} | undefined {
  return (window as any).electronAPI;
}

class Sci2CodeBrowserService {
  private baseUrl = 'https://api.zotero.org';
  private cachedItems: ZoteroItem[] | null = null;

  getConfig(): ZoteroConfig | null {
    const apiKey = localStorage.getItem(STORAGE_KEY_API);
    const userId = localStorage.getItem(STORAGE_KEY_USER);
    if (!apiKey || !userId) return null;
    return {
      apiKey,
      userId,
      libraryType: (localStorage.getItem(STORAGE_KEY_LIB_TYPE) as 'user' | 'group') || 'user',
      groupId: localStorage.getItem(STORAGE_KEY_GROUP) || undefined,
    };
  }

  isConfigured(): boolean {
    return this.getConfig() !== null;
  }

  async loadConfig(): Promise<ZoteroConfig | null> {
    if (!isDesktop()) return this.getConfig();
    await this.migrateLegacyKey();
    const apiKey = (await desktopKeyApi()?.getZoteroKey())?.value;
    const userId = localStorage.getItem(STORAGE_KEY_USER);
    if (!apiKey || !userId) return null;
    return {
      apiKey,
      userId,
      libraryType: (localStorage.getItem(STORAGE_KEY_LIB_TYPE) as 'user' | 'group') || 'user',
      groupId: localStorage.getItem(STORAGE_KEY_GROUP) || undefined,
    };
  }

  async migrateLegacyKey(): Promise<void> {
    const legacy = localStorage.getItem(STORAGE_KEY_API);
    if (!legacy) return;
    if (isDesktop()) {
      const saved = await desktopKeyApi()?.setZoteroKey(legacy);
      if (saved?.stored) localStorage.removeItem(STORAGE_KEY_API);
    } else if (isRealVSCode()) {
      localStorage.removeItem(STORAGE_KEY_API);
    }
  }

  async saveConfig(cfg: { apiKey: string; userId?: string; libraryType?: string; groupId?: string }) {
    if (isDesktop()) {
      await desktopKeyApi()?.setZoteroKey(cfg.apiKey);
      localStorage.removeItem(STORAGE_KEY_API);
    } else if (!isRealVSCode()) {
      localStorage.setItem(STORAGE_KEY_API, cfg.apiKey);
    }
    if (cfg.userId) localStorage.setItem(STORAGE_KEY_USER, cfg.userId);
    if (cfg.libraryType) localStorage.setItem(STORAGE_KEY_LIB_TYPE, cfg.libraryType);
    if (cfg.groupId) localStorage.setItem(STORAGE_KEY_GROUP, cfg.groupId);
    this.cachedItems = null; // bust cache
  }

  async saveConfigAutoResolve(cfg: { apiKey: string; libraryType?: string; groupId?: string }): Promise<string | null> {
    const userId = await this.fetchUserIdFromApiKey(cfg.apiKey);
    if (!userId) return null;
    await this.saveConfig({ ...cfg, userId });
    return userId;
  }

  clearConfig() {
    void desktopKeyApi()?.clearZoteroKey();
    localStorage.removeItem(STORAGE_KEY_API);
    localStorage.removeItem(STORAGE_KEY_USER);
    localStorage.removeItem(STORAGE_KEY_LIB_TYPE);
    localStorage.removeItem(STORAGE_KEY_GROUP);
    this.cachedItems = null;
  }

  async fetchUserIdFromApiKey(apiKey: string): Promise<string | null> {
    let resp: Response;
    try {
      resp = await fetch(`${this.baseUrl}/keys/${encodeURIComponent(apiKey)}`, {
        headers: { 'Zotero-API-Version': '3' },
      });
    } catch (err: any) {
      throw new Error(`Could not reach Zotero to verify the key (${err?.message || 'network error'}).`);
    }
    if (!resp.ok) {
      throw new Error(`Zotero rejected this API key (${resp.status} ${resp.statusText}). Verify it at zotero.org/settings/keys.`);
    }
    const data = await resp.json();
    return data.userID ? String(data.userID) : null;
  }

  async fetchLibraryPage(
    start: number = 0,
    pageSize: number = 100,
    opts?: { q?: string }
  ): Promise<{ items: ZoteroItem[]; totalResults: number }> {
    const cfg = this.getConfig();
    if (!cfg) throw new Error('Zotero not configured');

    const libraryPath =
      cfg.libraryType === 'group' && cfg.groupId
        ? `groups/${cfg.groupId}`
        : `users/${cfg.userId}`;

    const u = new URL(`${this.baseUrl}/${libraryPath}/items`);
    u.searchParams.set('limit', String(pageSize));
    u.searchParams.set('start', String(start));
    u.searchParams.set('format', 'json');
    u.searchParams.set('include', 'data');
    u.searchParams.set('itemType', '-attachment');
    const qt = opts?.q?.trim();
    if (qt) u.searchParams.set('q', qt);

    const resp = await fetch(u.toString(), {
        headers: {
          'Zotero-API-Key': cfg.apiKey,
          'Zotero-API-Version': '3',
        },
      }
    );

    if (!resp.ok) {
      if (resp.status === 403) throw new Error('Invalid Zotero API key');
      if (resp.status === 404) throw new Error('Zotero user/group not found');
      throw new Error(`Zotero API error: ${resp.status}`);
    }

    const totalResults = parseInt(resp.headers.get('Total-Results') || '0', 10);
    const items: ZoteroItem[] = await resp.json();
    return { items, totalResults };
  }

  async fetchLibrary(limit: number = 10000, start: number = 0): Promise<ZoteroItem[]> {
    const cfg = this.getConfig();
    if (!cfg) throw new Error('Zotero not configured');

    const PAGE_SIZE = 100;
    const allItems: ZoteroItem[] = [];
    let currentStart = start;

    while (allItems.length < limit) {
      const { items, totalResults } = await this.fetchLibraryPage(currentStart, PAGE_SIZE);
      if (!items || items.length === 0) break;

      allItems.push(...items);
      currentStart += items.length;

      if (allItems.length >= totalResults || items.length < PAGE_SIZE) break;
    }

    this.cachedItems = start === 0 ? allItems : [...(this.cachedItems || []), ...allItems];
    return allItems;
  }

  async fetchItem(itemKey: string): Promise<ZoteroItem | null> {
    const cfg = this.getConfig();
    if (!cfg) return null;

    const libraryPath = cfg.libraryType === 'group' && cfg.groupId
      ? `groups/${cfg.groupId}`
      : `users/${cfg.userId}`;

    const resp = await fetch(
      `${this.baseUrl}/${libraryPath}/items/${itemKey}?format=json&include=data`,
      {
        headers: {
          'Zotero-API-Key': cfg.apiKey,
          'Zotero-API-Version': '3',
        },
      }
    );

    if (!resp.ok) return null;
    return resp.json();
  }

  async testConnection(explicit?: ZoteroConfig): Promise<boolean> {
    const cfg = explicit ?? this.getConfig();
    if (!cfg) return false;

    const libraryPath = cfg.libraryType === 'group' && cfg.groupId
      ? `groups/${cfg.groupId}`
      : `users/${cfg.userId}`;

    const resp = await fetch(
      `${this.baseUrl}/${libraryPath}/items?limit=1&format=json`,
      {
        headers: {
          'Zotero-API-Key': cfg.apiKey,
          'Zotero-API-Version': '3',
        },
      }
    );
    return resp.ok;
  }

  zoteroItemToCitationItem(zi: ZoteroItem): CitationItem {
    return {
      key: zi.data.key || zi.key,
      title: zi.data.title || '',
      creators: (zi.data.creators || []).map(c => ({
        firstName: c.firstName || '',
        lastName: c.lastName || '',
        creatorType: c.creatorType || 'author',
      })),
      date: zi.data.date || '',
      doi: zi.data.DOI,
      url: zi.data.url,
      itemType: zi.data.itemType || 'journalArticle',
      abstractNote: zi.data.abstractNote,
      publicationTitle: zi.data.publicationTitle,
      volume: zi.data.volume,
      issue: zi.data.issue,
      pages: zi.data.pages,
      publisher: zi.data.publisher,
      tags: zi.data.tags,
    };
  }

  async getCitationMetadata(key: string): Promise<CitationItem | null> {

    if (this.cachedItems) {
      const found = this.cachedItems.find(i => (i.data?.key || i.key) === key);
      if (found) return this.zoteroItemToCitationItem(found);
    }
    const item = await this.fetchItem(key);
    return item ? this.zoteroItemToCitationItem(item) : null;
  }

  formatCitationForOntology(item: CitationItem, format: 'turtle' | 'rdfxml' = 'turtle'): string {
    const rendered = renderCitation(format, citationMetaFrom(item.key.replace(/[^a-zA-Z0-9]/g, ''), item));
    if (format === 'turtle') {
      return rendered;
    }
    const root = [
      '<?xml version="1.0"?>',
      '<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"',
      '         xmlns:rdfs="http://www.w3.org/2000/01/rdf-schema#"',
      '         xmlns:owl="http://www.w3.org/2002/07/owl#"',
      '         xmlns:xsd="http://www.w3.org/2001/XMLSchema#">',
    ];
    return `${root.join('\n')}\n\n${rendered}\n</rdf:RDF>`;
  }

  convertToBibTeX(item: CitationItem): string {
    const key = item.key.replace(/[^a-zA-Z0-9]/g, '');
    const year = item.date ? (item.date.match(/\d{4}/)?.[0] || '2025') : '2025';
    const authors = item.creators?.map(c => `${c.lastName}, ${c.firstName}`).join(' and ') || 'Unknown';

    let bib = `@${item.itemType === 'journalArticle' ? 'article' : 'misc'}{${key}${year},\n`;
    bib += `  title = {${item.title}},\n`;
    bib += `  author = {${authors}},\n`;
    if (year) bib += `  year = {${year}},\n`;
    if (item.publicationTitle) bib += `  journal = {${item.publicationTitle}},\n`;
    if (item.doi) bib += `  doi = {${item.doi}},\n`;
    if (item.url) bib += `  url = {${item.url}},\n`;
    bib += `}\n`;
    return bib;
  }

  convertToCFFReference(item: CitationItem): Record<string, unknown> {
    const year = item.date ? parseInt(item.date.match(/\d{4}/)?.[0] || '2025') : 2025;
    return {
      type: item.itemType === 'journalArticle' ? 'article' : 'generic',
      title: item.title,
      authors: item.creators?.map(c => ({
        'family-names': c.lastName,
        'given-names': c.firstName,
      })) || [],
      year,
      doi: item.doi,
      url: item.url,
    };
  }
}

export const sci2CodeBrowserService = new Sci2CodeBrowserService();

void sci2CodeBrowserService.migrateLegacyKey().catch(() => undefined);
