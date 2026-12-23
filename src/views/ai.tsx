import type { Child } from 'hono/jsx';
import type { z } from 'zod';
import type { AiCapability, Answer, WebSource } from '../ai/service';
import { DORMANT_NOTE, featureById } from '../ai/service';
import type * as desk from '../ai/features/desk';
import type * as writing from '../ai/features/writing';
import { formatDate } from '../lib/text';
import { Panel } from './parts';

type Out<F extends { schema: z.ZodType }> = z.output<F['schema']>;

/**
 * One AI tool: what it does, a button, and a place for its answer. While no key is configured the same panel is
 * shown with its button disabled, so the design does not shift on the day the tools are switched on.
 */
export const AiTool = (p: {
  ai: AiCapability;
  feature: string;
  fields: Record<string, string>;
  signedIn: boolean;
  open?: boolean;
  /** An answer already in the cache, shown without a further request. */
  cached?: Answer<unknown>;
}) => {
  const f = featureById(p.feature)!;
  const live = p.ai.enabled && p.signedIn;
  return (
    <Panel title={f.name} note={p.ai.enabled ? 'AI' : 'Inactive'} open={p.open}>
      <div data-ai-state={p.ai.enabled ? 'active' : 'dormant'}>
        {p.cached ? (
          <AiResult feature={p.feature} answer={p.cached} />
        ) : (
          <form method="post" action={`/api/ai/${f.id}`} data-ai>
            <p>{f.blurb}</p>
            {Object.entries(p.fields).map(([name, value]) => <input type="hidden" name={name} value={value} />)}
            <p class="row">
              <button class="btn" disabled={!live}>{f.action}</button>
              {!p.ai.enabled ? <span class="hint">{DORMANT_NOTE}</span> : !p.signedIn && <span class="hint"><a href="/sign-in">Sign in</a> to use this.</span>}
            </p>
            <div data-ai-output aria-live="polite"></div>
          </form>
        )}
      </div>
    </Panel>
  );
};

/** Every answer is labelled as machine-made, wherever it appears, and lists what it found on the web. */
export const AiResult = ({ feature, answer }: { feature: string; answer: Answer<unknown> }) => (
  <div class="ai-result">
    <p class="meta">Written by AI on {formatDate(answer.at)}. It can be wrong.</p>
    {body(feature, answer.result, answer.sources)}
    {answer.sources.length > 0 && (
      <section>
        <h3>Found on the web</h3>
        <ol class="sources">
          {answer.sources.map((x) => <li><a href={x.url} rel="noopener noreferrer nofollow">{x.title}</a>, {x.site}</li>)}
        </ol>
      </section>
    )}
  </div>
);

/** Marks beside a statement for the web results it rests on. Numbers that match nothing are dropped. */
const Refs = ({ web, sources }: { web: number[]; sources: WebSource[] }) => (
  <>
    {[...new Set(web)].filter((n) => sources[n - 1]).map((n) => (
      <a class="cite" href={sources[n - 1]!.url} rel="noopener noreferrer nofollow" aria-label={`Web source ${n}, ${sources[n - 1]!.site}`}>{n}</a>
    ))}
  </>
);

const Notes = ({ items }: { items: { head: string; tag?: string; lines: (string | false | undefined)[]; refs?: Child }[] }) => (
  <ul class="ai-notes">
    {items.map((i) => (
      <li>
        <p><strong>{i.head}</strong>{i.tag && <span class="tag">{i.tag}</span>}{i.refs}</p>
        {i.lines.filter(Boolean).map((l) => <p>{l}</p>)}
      </li>
    ))}
  </ul>
);
const Nothing = ({ list, children }: { list: unknown[]; children: string }) => (list.length ? null : <p>{children}</p>);

function body(feature: string, raw: unknown, sources: WebSource[]) {
  switch (feature) {
    case 'editor': {
      const r = raw as Out<typeof writing.editor>;
      return (
        <>
          <p>{r.summary}</p>
          <Notes items={r.notes.slice(0, 8).map((n) => ({ head: n.where, tag: n.kind, lines: [n.concern, n.question] }))} />
          {r.strongest && <p>Best part: {r.strongest}</p>}
        </>
      );
    }
    case 'consistency': {
      const r = raw as Out<typeof writing.consistency>;
      return (
        <>
          <p>{r.summary}</p>
          <Notes items={r.findings.slice(0, 12).map((n) => ({ head: n.where, tag: n.severity, lines: [n.problem, n.reason] }))} />
          <Nothing list={r.findings}>We found no contradictions.</Nothing>
        </>
      );
    }
    case 'privacy': {
      const r = raw as Out<typeof writing.privacy>;
      return (
        <>
          <p><strong>{{ low: 'Low', medium: 'Medium', high: 'High' }[r.risk]} risk.</strong> {r.summary}</p>
          <Notes items={r.findings.slice(0, 12).map((n) => ({ head: n.where, tag: n.kind, lines: [`‘${n.excerpt}’`, n.advice] }))} />
          <p class="meta">This is not legal advice.</p>
        </>
      );
    }
    case 'citations': {
      const r = raw as Out<typeof writing.citations>;
      return (
        <>
          <p><strong>{{ fits: 'The type of story fits.', doubtful: 'The type of story may be wrong.', 'does not fit': 'The type of story does not fit.' }[r.stampVerdict]}</strong> {r.summary}</p>
          <Notes items={r.claims.slice(0, 14).map((n) => ({ head: n.where, tag: n.status, lines: [n.claim, n.advice], refs: <Refs web={n.web} sources={sources} /> }))} />
          {r.sourceProblems.length > 0 && <ul>{r.sourceProblems.slice(0, 8).map((s) => <li>{s}</li>)}</ul>}
        </>
      );
    }
    case 'translate': {
      const r = raw as Out<typeof writing.translate>;
      return (
        <>
          <p>Translated from {r.sourceLanguage}.</p>
          <p><strong>{r.title}</strong></p>
          {r.body.split(/\n{2,}/).map((p) => <p>{p}</p>)}
          <Notes items={r.choices.map((c) => ({ head: c.label, lines: [c.outcome] }))} />
          {r.notes.length > 0 && <><p>To check:</p><ul>{r.notes.slice(0, 8).map((s) => <li>{s}</li>)}</ul></>}
        </>
      );
    }
    case 'crosslinks': {
      const r = raw as { suggestions: { id: string; type: string; reason: string; title?: string }[] };
      return (
        <>
          <ul class="ai-notes">
            {r.suggestions.map((s) => (
              <li>
                <p><strong><a href={`/j/${s.id}`}>{s.title ?? s.id}</a></strong><span class="tag">{s.type}</span></p>
                <p>{s.reason}</p>
              </li>
            ))}
          </ul>
          <Nothing list={r.suggestions}>We found no similar stories yet.</Nothing>
        </>
      );
    }
    case 'debrief': {
      const r = raw as Out<typeof desk.debrief>;
      return (
        <>
          <p>{r.pattern}</p>
          <ul>{r.tradeOffs.slice(0, 4).map((t) => <li>You kept {lower(t.gained)}, and gave up {lower(t.gaveUp)}.</li>)}</ul>
          {r.divergence && <p>{r.divergence}</p>}
          {r.question && <p><em>{r.question}</em></p>}
        </>
      );
    }
    case 'glossary': {
      const r = raw as Out<typeof desk.glossary>;
      return (
        <>
          <dl class="glossary">{r.terms.slice(0, 6).map((t) => <><dt>{t.term}</dt><dd>{t.meaning}<Refs web={t.web} sources={sources} /></dd></>)}</dl>
          {r.context && <p>{r.context}</p>}
        </>
      );
    }
    case 'triage': {
      const r = raw as Out<typeof desk.triage>;
      return (
        <>
          <p><strong>{r.priority[0]!.toUpperCase() + r.priority.slice(1)}.</strong> {r.summary}</p>
          <Notes items={r.signals.slice(0, 8).map((s) => ({ head: s.kind, tag: `${s.confidence} confidence`, lines: [s.evidence] }))} />
          <ul>{r.questions.slice(0, 6).map((q) => <li>{q}</li>)}</ul>
        </>
      );
    }
    default:
      return null;
  }
}
const lower = (s: string) => (s ? s[0]!.toLowerCase() + s.slice(1).replace(/\.$/, '') : s);
