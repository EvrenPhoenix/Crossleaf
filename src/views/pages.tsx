import type { Ctx } from '../context';
import { aiEnabled } from '../ai/service';
import { RATES } from '../config';
import { page } from './layout';
import { STAMP_INFO, stampClass, StampMark } from './parts';
import { STAMPS } from '../lib/schema';

export const notFound = (c: Ctx) =>
  page(
    c,
    { title: 'Not found', noindex: true, status: 404 },
    <article class="column">
      <h1>There is nothing at this address</h1>
      <p>The entry may have been withdrawn by its author, or the link may have lost a few letters on the way.</p>
      <p><a href="/">Read today’s Passage</a> or <a href="/explore">search everything</a>.</p>
    </article>,
  );

export const forbidden = (c: Ctx, why: string) =>
  page(c, { title: 'Not allowed', noindex: true, status: 403 }, <article class="column"><h1>That is not open to you</h1><p>{why}</p></article>);

export const badRequest = (c: Ctx, why: string) =>
  page(c, { title: 'That did not go through', noindex: true, status: 400 }, <article class="column"><h1>That did not go through</h1><p>{why}</p><p><a href="/">Back to the front page</a></p></article>);

export const serverError = (c: Ctx) =>
  page(
    c,
    { title: 'Something went wrong', noindex: true, status: 500 },
    <article class="column">
      <h1>Something went wrong at our end</h1>
      <p>Your last choice may not have been saved. Going back and trying again usually works.</p>
      <p><a href="/">Back to the front page</a></p>
    </article>,
  );

export const Charter = ({ name, ai }: { name: string; ai: boolean }) => (
  <article class="column long">
    <h1>The Charter</h1>
    <p class="standfirst">What {name} is for, how to tell what you are reading, and what we will not do.</p>

    <h2>One moment at a time</h2>
    <p>Everything here is built from <strong>Junctions</strong>: a single moment when somebody had to choose and could not know how it would turn out. A <strong>Passage</strong> links several Junctions into a walk of five to ten minutes. A <strong>Fork</strong> is another author saying ‘in my case it went differently’, attached to the exact point where the stories part.</p>
    <p>There are no comments. If you disagree with an outcome, write the Fork. Disagreement becomes somewhere to go.</p>

    <h2>Three stamps</h2>
    <p>Every Passage and Fork carries one. Each also has its own line, so you can recognise it at the edge of a page.</p>
    <dl class="stamps">
      {STAMPS.map((s) => (
        <div class={stampClass(s)}>
          <dt><StampMark stamp={s} /></dt>
          <dd>{STAMP_INFO[s].meaning}</dd>
        </div>
      ))}
    </dl>
    <p>In a DOCUMENTED Passage history took one route. If you choose another, the outcome tells you so and returns you to what is known. The option that was really taken is marked ‘On record’ once you have chosen.</p>

    <h2>How choices are counted</h2>
    <p>The percentages show each reader’s <em>first</em> choice at a Junction, and nothing else. Rewinding, walking a Passage again or signing in later never adds a second count. The sample size is always printed as <span class="mono">n</span>. Entries supplied at launch include illustrative figures; where they do, the number is stated beside the total.</p>

    <h2>AI</h2>
    <p>Authors must say whether a piece is human-written, human-edited with AI assistance, or translated with AI. When one of our own AI tools has worked on a draft, that disclosure is set automatically and cannot be lowered.</p>
    <p>AI here is an editor, an archivist, a translator and a safety desk. It never writes testimony, never poses as a person and never decides what is published. Anything it produces is labelled, and where it has looked something up on the web it says where. {ai ? 'These tools are switched on.' : 'These tools are switched off on this site at present, and nothing depends on them.'}</p>

    <h2>House rules</h2>
    <ul>
      <li>Write about decisions, not about people you want to expose. Leave out private names, small employers and anything that would let a stranger work out who you mean.</li>
      <li>Do not present invention as experience. Use SCENARIO.</li>
      <li>Do not submit text in bulk, or text you have not read.</li>
      <li>Nothing unlawful, hateful, sexual or designed to help anyone cause harm.</li>
    </ul>
    <p>New accounts may submit {RATES.forksPerWeek.new} Forks and {RATES.passagesPerWeek.new} Passage a week. A person reads every submission before it appears. Decisions come with a reason, and you may revise and submit again.</p>

    <h2>If something is wrong</h2>
    <p>Every entry has a Report link. You do not need an account to use it. Reports of illegal content and of private people being identified are looked at first.</p>

    <h2>What you will not find</h2>
    <p>No images, video or audio. No infinite feed, streaks, scores or leaderboards. No direct messages. No advertising and no tracking pixels.</p>
  </article>
);

export const Privacy = ({ name, ai }: { name: string; ai: { provider: string | null; search: boolean } }) => (
  <article class="column long">
    <h1>Privacy</h1>
    <p class="standfirst">{name} keeps what it needs to remember your place, and nothing for advertisers.</p>
    <h2>If you only read</h2>
    <p>No cookie is set and nothing about you is stored. Changing the theme or text size sets one cookie, <span class="mono">cl_prefs</span>, which holds only those settings.</p>
    <h2>When you make a choice</h2>
    <p>A cookie named <span class="mono">run_token</span> is set so you can carry on, Rewind and be counted once. It is a random number that expires after 180 days. We store a one-way digest of it beside your choices. We do not store your IP address with them.</p>
    <h2>If you create an account</h2>
    <p>We store your username, display name, the public half of each passkey, a one-way digest of your recovery key, and what you write, save and choose. There is no password. Your fingerprint, face or screen lock stays on your device and never reaches us. An email address is optional and is used only for the weekly digest if you ask for it.</p>
    <p>A cookie named <span class="mono">cl_session</span> keeps you signed in. It ends after 30 days without a visit, and after 90 days in any case. So that you can recognise your sessions and end them, we keep the browser, type of device and country of each, but not its IP address.</p>
    <p>Signing in joins your anonymous path to your account. Where both hold a choice at the same Junction, the earlier one is kept and the other deleted.</p>
    <h2>Limits on abuse</h2>
    <p>To slow down automated sign-ups and guessing, we keep a digest of your IP address mixed with a random value that is thrown away each day. It cannot be turned back into an address afterwards. Our host, Cloudflare, also counts sign-ins, searches and changes from each address for a minute at a time.</p>
    <h2>AI tools</h2>
    {ai.provider ? (
      <p>Nothing is sent unless you press a button in one of these tools. Then the entry you are looking at, or the search you typed, goes to {ai.provider}, which runs the model. Your username, email address and IP address are not included.</p>
    ) : (
      <p>These are switched off on this site at present, so nothing is sent to anyone. If its owner switches them on, this page will say where your text goes.</p>
    )}
    {ai.search && (
      <p>Two of them, Reading Notes and the Citation Checker, may also look things up through a search company called Tavily. It receives only the short search query. A draft stamped LIVED REPORT is never searched for.</p>
    )}
    <p>We keep each answer for a while so that the same question need not be asked twice, and a count of how often you use each tool.</p>
    <h2>Your rights</h2>
    <p>You can export everything as JSON or Markdown, clear your reading history and delete your account at any time from your <a href="/account">account page</a>. Deletion is immediate.</p>
  </article>
);

export const Terms = ({ name }: { name: string }) => (
  <article class="column long">
    <h1>Terms</h1>
    <p class="standfirst">A short, plain version. The site’s owner should have it reviewed before a public launch.</p>
    <h2>Your writing stays yours</h2>
    <p>You keep the copyright in everything you write. By publishing here you give {name} a free, non-exclusive licence to store, display and let people link to it on this site, for as long as you leave it up. Withdraw it and that licence ends.</p>
    <h2>What you promise</h2>
    <p>That the work is your own or that you may use it, that its stamp and AI disclosure are honest, and that it does not break the law or identify private people.</p>
    <h2>What we may do</h2>
    <p>We may decline, hide or return an entry with a reason, and suspend accounts that ignore the Charter.</p>
    <h2>No advice</h2>
    <p>Nothing here is medical, legal, financial or engineering advice. SCENARIO entries are invented. Even DOCUMENTED ones are a starting point; follow the sources.</p>
    <h2>Which law</h2>
    <p>These terms are governed by the law of England and Wales.</p>
  </article>
);

export const charterPage = (c: Ctx) =>
  page(c, { title: 'The Charter', description: 'How to read the three stamps, how choices are counted, and the house rules.' }, <Charter name={c.get('site').name} ai={aiEnabled(c.env)} />);
