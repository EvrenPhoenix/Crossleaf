import type { Ledger } from '../db/ledger';
import { type Axis, REASONS } from '../lib/instinct';
import { plural } from '../lib/text';

/** Fewer marks than this say nothing about anybody, so the line stays empty. */
const FEW = 3;

const AxisLine = ({ axis }: { axis: Axis }) => {
  const [l, r] = axis.counts;
  const total = l + r;
  const ready = total >= FEW;
  const [side, n] = r > l ? [axis.right, r] : [axis.left, l];
  return (
    <li>
      <p class="ends"><span>{axis.left}</span><span>{axis.right}</span></p>
      <span class={`axis${ready ? ` set w-${Math.round((r / total) * 100)}` : ''}`} aria-hidden="true"></span>
      <p class="meta">{!ready ? 'Needs a few more choices' : l === r ? `Even, over ${total} choices` : `${side} in ${n} of ${total} choices`}</p>
    </li>
  );
};

export const Profile = ({ ledger: g }: { ledger: Ledger }) => (
  <>
    <dl class="tally">
      <div><dt>Stories finished</dt><dd>{g.finished}</dd></div>
      <div><dt>Reading rhythm</dt><dd>{g.rhythm ? plural(g.rhythm, 'day') : 'At rest'}</dd></div>
    </dl>
    <ul class="axes">{g.axes.map((a) => <AxisLine axis={a} />)}</ul>
  </>
);

/** The reader's own page. It also opens in the side drawer from the menu and from the end of a story. */
export const LedgerView = (p: { ledger: Ledger; signedIn: boolean }) => (
  <article class="column page">
    <div class="page-head">
      <div>
        <h1 tabindex={-1} data-focus>Your Instinct Profile</h1>
        <p class="meta">Only you can see this.</p>
      </div>
    </div>
    <Profile ledger={p.ledger} />
    {!p.ledger.finished && <div class="onward"><a class="btn primary" href="/today">Read today’s story</a></div>}
    <section class="long">
      <h2>How this is worked out</h2>
      <ul>
        <li><strong>Only your first choice counts.</strong> Going back or reading again changes nothing here.</li>
        <li><strong>Cautious or Bold, Rules or Improvisation.</strong> The writer can mark a choice as one or the other. If you tell us what drove you, your answer counts instead. ‘{REASONS.risk}’ and ‘{REASONS.proof}’ count as Cautious, ‘{REASONS.rules}’ as Rules and ‘{REASONS.gut}’ as Improvisation.</li>
        <li><strong>Majority or Contrarian.</strong> We compare you with other readers, but only at steps where 20 or more have chosen.</li>
        <li><strong>Reading rhythm.</strong> This is how many days in a row you finished a story. One missed day in any seven never breaks it.</li>
      </ul>
      <p>This is a mirror, not a test. No side is better than the other.</p>
      {!p.signedIn && <p>This browser keeps your place. <a href="/register">Create an account</a> to keep it everywhere.</p>}
    </section>
  </article>
);
