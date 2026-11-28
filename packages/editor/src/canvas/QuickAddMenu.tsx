/**
 * Dropping a dragged wire on empty canvas offers a node to finish it with: a
 * search bar over the catalogue, every non-formula kind with a compatible
 * port for the wire being dragged, and — since a graph of any size has nodes a
 * student has simply forgotten they already placed — every existing node on
 * the canvas that has a port fitting the drag, found by typing its name.
 *
 * A dragged **output** needs a node with an input to receive it; a dragged
 * **input** needs a node with an output to fill it. Canvas asks the kernel
 * about each prospective edge, so this menu has no parallel list of which
 * formula, computation, routing, and output kinds happen to work.
 *
 * All three lists are ranked by `fuzzySearch` (model/fuzzy.ts) — a
 * subsequence match, so "pdwd" finds "Pad width d" without needing the exact
 * substring.
 */

import { useMemo, useState, type ReactElement } from 'react';

import { localize, soleExpression, type Catalogue, type CoreNode, type Formula, type GraphNode } from '@joveworks/schema';
import { parseExpression, toLatex } from '@joveworks/kernel';

import { editorNodes, editorOutputs } from '../domain/registry';
import { entries, search } from '../model/catalogues';
import { fuzzySearch } from '../model/fuzzy';
import { Equation } from '../Equation';
import { Symbol } from '../Symbol';
import { TitleText } from './TitleField';
import { phrase } from '../i18n';
import { useSettings } from '../settings-context';
import { useEscapeToClose } from '../useEscapeToClose';
import type { QuickAddCandidate, QuickAddChoice } from './quickAdd';

/** How many ranked formula matches the menu shows — and the cap on how many pay for a kernel compatibility check. */
const MAX_FORMULA_RESULTS = 30;

/**
 * Compile-time guarantee that every node kind the schema knows about (besides
 * `formula`, which the catalogue search above already covers) has a
 * `QuickAddChoice` — the exact gap Monte Carlo nodes fell into: they existed
 * in the schema and the palette for a while with no corresponding entry
 * here, and nothing forced anyone to notice. If this stops compiling, a new
 * schema node kind needs a `QuickAddChoice` variant and a `possibleSpecials`
 * entry below, not just a palette action.
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
type AssertEveryNodeKindIsQuickAddable<T extends QuickAddChoice['kind']> = T;
// eslint-disable-next-line @typescript-eslint/no-unused-vars
type _EveryNodeKindIsQuickAddable = AssertEveryNodeKindIsQuickAddable<
  // `file`, `table` and `lut` are the other exclusions, and for a reason
  // this menu cannot work around: none declares a port until it has been
  // given its content — a file actually read, a catalogue table chosen and a
  // column projected off it, a lookup table's columns typed in — so there is
  // never a port for the dragged wire to land on. All three are added from
  // the palette, filled in, and wired after.
  // A domain's kinds come from its registration instead (`domainNode`).
  Exclude<CoreNode['kind'], 'formula' | 'file' | 'table' | 'lut'>
>;

/** An already-placed node the menu can offer, worked out by Canvas.tsx from the drag's direction. */
export interface ExistingCandidate {
  readonly nodeId: string;
  /** What to search and display by — `nodeLabel`, not the raw id. */
  readonly label: string;
  /** A short second line — the node kind, or a formula's citation. */
  readonly subtitle: string;
  /** The port this pick would wire the dragged endpoint onto. */
  readonly port: string;
  /**
   * What is already wired to `port`, if anything — picking this candidate
   * silently replaces it (Canvas.tsx's `occupantOf`). Shown so a click meant
   * as "give me a fresh node" doesn't land here without warning: an uncited
   * base formula's subtitle is its bare id, which reads identically to what
   * a *new* instance of that same formula would show below.
   */
  readonly replaces?: string;
}

interface Props {
  readonly x: number;
  readonly y: number;
  readonly catalogues: readonly Catalogue[];
  readonly existing: readonly ExistingCandidate[];
  /** Whether a plot has a range to plot against (Canvas already knows). */
  readonly canPlot: boolean;
  /**
   * The dragged endpoint's own port name — `H` for a wire pulled out of a
   * `dof.limits` node's unwired hyperfocal-distance input, say. A formula
   * that would land on a port of this same name is its obvious producer (or
   * consumer), so it is worth surfacing first rather than wherever the
   * fuzzy ranking of an empty query happens to place it.
   */
  readonly preferredPort: string;
  /** Returns the fresh node port that can complete this drag, or no port when it cannot. */
  readonly compatiblePort: (choice: QuickAddCandidate) => string | undefined;
  readonly onPick: (choice: QuickAddChoice) => void;
  readonly onClose: () => void;
}

export function QuickAddMenu({
  x,
  y,
  catalogues,
  existing,
  canPlot,
  preferredPort,
  compatiblePort,
  onPick,
  onClose,
}: Props): ReactElement {
  const { locale } = useSettings();
  const t = (english: string): string => phrase(locale, english);
  const [query, setQuery] = useState('');
  useEscapeToClose(onClose);

  // The catalogue's own `search` reads ports and descriptions too, which a
  // name-only fuzzy match would not replicate — kept as the formula list's
  // first pass, with fuzzy ranking only re-ordering what it already found.
  //
  // `compatiblePort` asks the kernel about a prospective edge — a document
  // clone plus a full `resolveGraph`/`canConnect` — so it must only run on
  // what the menu can actually show (`MAX_FORMULA_RESULTS`, matching the
  // render slice below), not on every fuzzy match. Running it on every match
  // was the quick-add slowdown: a common query matches most of the
  // catalogue, and each one was paying for a full graph resolution.
  // A formula that lands on the dragged port's own name — hyperfocal
  // distance's `H` for a wire pulled out of a `dof.limits` node's unwired
  // `H` input, say — is split into its own `preferredFormulas` list and
  // rendered ahead of *everything* else in "Add new", specials included:
  // sorting it to the top of `formulas` alone was not enough, since every
  // special node kind (`input`, `equation`, …) still rendered above the
  // whole formula list regardless.
  //
  // It is found by scanning the *full*, unsliced catalogue rather than the
  // `formulas` list below — an empty query leaves `search` unranked
  // (`fuzzySearch`'s own doc comment: "unfiltered and unranked when blank"),
  // so a formula named exactly `preferredPort` could sit anywhere in
  // catalogue order and easily miss `MAX_FORMULA_RESULTS`'s cutoff before
  // ever reaching the boost that was meant to surface it. Cheap regardless
  // of catalogue size: the port-name filter narrows to a handful of
  // candidates with no kernel call at all, before `compatiblePort` (a full
  // `resolveGraph`) ever runs on any of them.
  const { preferredFormulas, formulas } = useMemo(() => {
    const all = entries(catalogues);
    const preferredFormulas = search(
      all.filter(
        ({ formula }) =>
          formula.inputs.some((port) => port.name === preferredPort) ||
          formula.outputs.some((port) => port.name === preferredPort),
      ),
      query,
    ).flatMap(({ formula, ...match }) => {
      const port = compatiblePort({ kind: 'formula', formula });
      return port === preferredPort ? [{ formula, ...match, port }] : [];
    });
    const preferredIds = new Set(preferredFormulas.map((entry) => entry.formula.id));

    const formulas = search(all, query)
      .slice(0, MAX_FORMULA_RESULTS)
      .flatMap(({ formula, ...match }) => {
        if (preferredIds.has(formula.id)) return [];
        const port = compatiblePort({ kind: 'formula', formula });
        return port === undefined ? [] : [{ formula, ...match, port }];
      });
    return { preferredFormulas, formulas };
  }, [catalogues, compatiblePort, preferredPort, query]);
  const matchingExisting = useMemo(
    () => fuzzySearch(query, existing, (candidate) => candidate.label),
    [existing, query],
  );

  const possibleSpecials: readonly {
    readonly label: string;
    readonly choice: Exclude<QuickAddCandidate, { readonly kind: 'formula' }>;
    readonly disabled?: boolean;
  }[] = [
      { label: t('input'), choice: { kind: 'input' } },
      { label: t('range'), choice: { kind: 'range' } },
      { label: t('Monte Carlo generator'), choice: { kind: 'monteCarloGenerator' } },
      { label: t('equation'), choice: { kind: 'closure' } },
      { label: t('waypoint'), choice: { kind: 'waypoint' } },
      { label: t('pack'), choice: { kind: 'pack' } },
      { label: t('unpack'), choice: { kind: 'unpack' } },
      { label: t('zip'), choice: { kind: 'zip' } },
      { label: t('compare'), choice: { kind: 'compare' } },
      // Four entries, one node kind — the same one-node-several-entries
      // shape `input` uses for scalar/range/list. Mode is switchable on the
      // node afterwards; the entry only saves the first click.
      { label: t('threshold crossing'), choice: { kind: 'select', mode: 'crossing' } },
      { label: t('first passing size'), choice: { kind: 'select', mode: 'firstPassing' } },
      { label: t('smallest at'), choice: { kind: 'select', mode: 'argMin' } },
      { label: t('largest at'), choice: { kind: 'select', mode: 'argMax' } },
      { label: t('statistic over sweep'), choice: { kind: 'statistic' } },
      { label: t('interpolate'), choice: { kind: 'interpolate' } },
      { label: t('print output'), choice: { kind: 'output', outputKind: 'print' } },
      { label: t('check output'), choice: { kind: 'output', outputKind: 'check' } },
      {
        label: t('plot output'),
        choice: { kind: 'output', outputKind: 'plot' },
        disabled: !canPlot,
      },
      { label: t('table output'), choice: { kind: 'output', outputKind: 'table' } },
      { label: t('distribution output'), choice: { kind: 'output', outputKind: 'distribution' } },
      { label: t('Monte Carlo receiver'), choice: { kind: 'monteCarloReceiver' } },
      // `feasibility` is deliberately excluded — it has no port for a
      // dragged wire to complete (it references existing Check nodes by
      // id, never by wire), unlike `sensitivity`, which has a `VALUE_PORT`
      // like print/check/plot.
      { label: t('sensitivity output'), choice: { kind: 'output', outputKind: 'sensitivity' } },
      { label: t('assumption stress output'), choice: { kind: 'output', outputKind: 'stress' } },
      // Unlike `feasibility`, this one *does* have a wire to complete — the
      // objective it ranks candidates by.
      { label: t('best design output'), choice: { kind: 'output', outputKind: 'bestDesign' } },
      // Two wires to complete, but only the first can come from the drag — the
      // second objective is drawn afterwards, which is why `x` is the landing port.
      { label: t('pareto output'), choice: { kind: 'output', outputKind: 'pareto' } },
      // Every domain's node and output kinds, named in the app's language.
      ...editorNodes().map((definition) => ({
        label: localize(definition.name, locale),
        choice: { kind: 'domainNode' as const, nodeKind: definition.kind },
      })),
      ...editorOutputs().map((definition) => ({
        label: localize(definition.name, locale),
        choice: { kind: 'domainOutput' as const, outputKind: definition.kind },
      })),
  ];
  const specials = possibleSpecials.filter(({ choice }) => compatiblePort(choice) !== undefined);
  const matchingSpecials = fuzzySearch(query, specials, (entry) => entry.label);

  const pick = (choice: QuickAddChoice) => {
    onPick(choice);
    onClose();
  };

  const formulaButton = (formula: Formula, port: string): ReactElement => (
    <button
      key={formula.id}
      type="button"
      className={
        'quick-add-formula' + (selected?.kind === 'formula' && selected.key === formula.id ? ' selected' : '')
      }
      onClick={() => pick({ kind: 'formula', formula, port })}
    >
      <span className="quick-add-formula-heading">
        <span className="entry-id">{formula.citation ?? formula.id}</span>
        <span className="entry-output">
          {formula.outputs.map((output, i) => (
            <span key={output.name}>
              {i === 0 ? null : ', '}
              <Symbol name={output.name} />
            </span>
          ))}
        </span>
      </span>
      {/* Only where there is one: a record answering with several has no
          single equation to preview, and the output symbols above already
          say what it produces. */}
      {soleExpression(formula) === undefined ? null : (
        <Equation latex={toLatex(parseExpression(soleExpression(formula) as string))} displayMode={false} />
      )}
    </button>
  );

  // What Enter would pick — the preferred formula, then "Add new", then "On
  // this canvas", matching this menu's own render order — so the same row
  // can be highlighted as selected.
  const topPreferred = preferredFormulas[0];
  const topSpecial = matchingSpecials.find((entry) => entry.disabled !== true);
  const topFormula = formulas[0];
  const topExisting = matchingExisting[0];
  const selected: { readonly kind: 'special' | 'formula' | 'existing'; readonly key: string } | undefined =
    topPreferred !== undefined
      ? { kind: 'formula', key: topPreferred.formula.id }
      : topSpecial !== undefined
        ? { kind: 'special', key: topSpecial.label }
        : topFormula !== undefined
          ? { kind: 'formula', key: topFormula.formula.id }
          : topExisting !== undefined
            ? { kind: 'existing', key: topExisting.nodeId }
            : undefined;

  return (
    <>
      <div className="context-menu-backdrop" onClick={onClose} onContextMenu={onClose} />
      <div className="quick-add" style={{ left: x, top: y }}>
        <input
          className="search"
          autoFocus
          placeholder={t('add a node, or find one already on the canvas…')}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              // Picking with Enter lands on whichever row is highlighted as
              // `selected` above.
              if (topPreferred !== undefined) {
                pick({ kind: 'formula', formula: topPreferred.formula, port: topPreferred.port });
              } else if (topSpecial !== undefined) pick(topSpecial.choice);
              else if (topFormula !== undefined) pick({ kind: 'formula', formula: topFormula.formula, port: topFormula.port });
              else if (topExisting !== undefined) {
                pick({ kind: 'existing', nodeId: topExisting.nodeId, port: topExisting.port });
              }
            }
          }}
        />
        <div className="quick-add-list">
          {preferredFormulas.length === 0 && matchingSpecials.length === 0 && formulas.length === 0 ? null : (
            <>
              <div className="quick-add-heading">{t('Add new')}</div>
              {preferredFormulas.map(({ formula, port }) => formulaButton(formula, port))}
              {matchingSpecials.map(({ label, choice, disabled }) => (
                <button
                  key={label}
                  type="button"
                  className={selected?.kind === 'special' && selected.key === label ? 'selected' : undefined}
                  disabled={disabled ?? false}
                  title={
                    disabled === true ? t('Needs a range input somewhere in the graph to plot against') : undefined
                  }
                  onClick={() => pick(choice)}
                >
                  {label}
                </button>
              ))}
              {formulas.map(({ formula, port }) => formulaButton(formula, port))}
            </>
          )}
          {matchingExisting.length === 0 ? null : (
            <>
              <div className="quick-add-heading">{t('On this canvas')}</div>
              {matchingExisting.slice(0, 20).map((candidate) => (
                <button
                  key={candidate.nodeId}
                  type="button"
                  className={
                    selected?.kind === 'existing' && selected.key === candidate.nodeId ? 'selected' : undefined
                  }
                  title={
                    candidate.replaces === undefined
                      ? undefined
                      : t(`Replaces the wire from ${candidate.replaces} — that input takes one connection.`)
                  }
                  onClick={() => pick({ kind: 'existing', nodeId: candidate.nodeId, port: candidate.port })}
                >
                  <span className="entry-id"><TitleText value={candidate.label} /></span>
                  <span className="entry-output">
                    {candidate.subtitle}
                    {candidate.replaces === undefined ? null : (
                      <span className="replaces"> {t('replaces')} <TitleText value={candidate.replaces} /></span>
                    )}
                  </span>
                </button>
              ))}
            </>
          )}
          {matchingSpecials.length === 0 && matchingExisting.length === 0 && formulas.length === 0 ? (
            <p className="empty">{t(`Nothing matches "${query}".`)}</p>
          ) : null}
        </div>
      </div>
    </>
  );
}
