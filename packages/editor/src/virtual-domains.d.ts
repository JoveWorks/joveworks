// The virtual modules `domain-selection.ts` writes for the domains a build includes.

declare module 'virtual:joveworks-domains' {
  /** The domains the build includes, by folder name. */
  export const DOMAINS: readonly string[];
}

declare module 'virtual:joveworks-domains/kernel' {}

declare module 'virtual:joveworks-domains/editor' {}

declare module 'virtual:joveworks-domains/catalogues' {
  const files: readonly {
    readonly domain: string;
    readonly path: string;
    readonly format: 'json' | 'yaml';
    readonly text: string;
  }[];
  export default files;
}

declare module 'virtual:joveworks-domains/samples' {
  const files: readonly {
    readonly domain: string;
    readonly id: string;
    readonly notebook: string;
    /** The sample's `.sample.json`, when it has one. */
    readonly sample: string | undefined;
    /** Its domain's `samples/translations.json`, when it has one. */
    readonly translations: string | undefined;
  }[];
  export default files;
  /** Every chosen domain in build order, with its `domain.json` when it has one. */
  export const domains: readonly { readonly domain: string; readonly description: string | undefined }[];
}
