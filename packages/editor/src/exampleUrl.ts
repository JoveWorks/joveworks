export const EXAMPLE_IDS = [
  'platform-footprint',
  'pad-pressure',
  'monte-carlo-clearance',
  'reliability-load-strength',
  'belt-lab',
  'pressfit-lab',
  'cantilever-hollow-sections',
  'milling-power-envelope',
  'depth-of-field',
  'zoom-depth-of-field',
  'aperture-decision',
  'wildlife-camera-comparison',
] as const;

/** A built-in example's id. A domain's sample has its own (`model/domainSamples.ts`). */
export type ExampleId = (typeof EXAMPLE_IDS)[number];

/** The example `?example=` names: a built-in one, or one of `samples` — the domains' sample ids. */
export function exampleIdFromUrl(url: URL, samples: readonly string[] = []): string | undefined {
  const value = url.searchParams.get('example');
  return [...EXAMPLE_IDS, ...samples].find((id) => id === value);
}

/** Whether an example id is a built-in one rather than a domain's sample. */
export function isBuiltInExample(id: string): id is ExampleId {
  return (EXAMPLE_IDS as readonly string[]).includes(id);
}

/** Keep the deployment path and any unrelated query parameters intact. */
export function urlForExample(url: URL, example: string): URL {
  const next = new URL(url);
  next.searchParams.set('example', example);
  return next;
}
