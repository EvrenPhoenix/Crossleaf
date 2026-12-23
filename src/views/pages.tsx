import type { Child } from 'hono/jsx';
import type { Ctx } from '../context';
import { aiEnabled } from '../ai/service';
import { RATES } from '../config';
import { page } from './layout';
import { STAMP_INFO, StampMark } from './parts';
import { STAMPS } from '../lib/schema';

/** A short page with one thing to say and somewhere to go next. */
export const Message = (p: { title: string; children: Child }) => (
  <article class="column">
    <div class="lost">
      <h1>{p.title}</h1>
      {p.children}
    </div>
  </article>
);
const Home = () => <p><a class="btn" href="/">Back to the front page</a></p>;

export const notFound = (c: Ctx) =>
  page(
    c,
    { title: 'Not found', noindex: true, status: 404 },
    <Message title="We cannot find this page">
      <p>The writer may have removed the story, or the link may be wrong.</p>
      <p class="row"><a class="btn primary" href="/explore">Search all stories</a> <a class="btn" href="/today">Read today’s story</a></p>
    </Message>,
  );

export const forbidden = (c: Ctx, why: string) =>
  page(c, { title: 'Not allowed', noindex: true, status: 403 }, <Message title="You cannot open this page"><p>{why}</p><Home /></Message>);

export const badRequest = (c: Ctx, why: string) =>
  page(c, { title: 'That did not work', noindex: true, status: 400 }, <Message title="That did not work"><p>{why}</p><Home /></Message>);

export const serverError = (c: Ctx) =>
  page(
    c,
    { title: 'Something went wrong', noindex: true, status: 500 },
    <Message title="Something went wrong on our side">
      <p>We may not have saved your last choice. Please go back and try again.</p>
      <Home />
    </Message>,
  );

const Charter = ({ name, ai }: { name: string; ai: boolean }) => (
  <article class="column long">
    <h1>The Charter</h1>
    <p class="standfirst">What {name} is for, how to know what you are reading, and what we will never do.</p>

    <h2>One moment at a time</h2>
    <p>Every story here is made of <strong>steps</strong>. A step is one moment when somebody had to choose, and could not know what would happen. A <strong>Passage</strong> joins several steps into a story you can read in a few minutes. A <strong>Fork</strong> is another writer’s version. It says ‘in my case it went differently’, and it joins the story at the point where things changed.</p>
    <p>There are no comments. If you disagree with a result, write a Fork. Then other readers can follow your path too.</p>

    <h2>Three types of story</h2>
    <p>Every story has one of these labels. Each label also has its own line: solid, dashed or dotted.</p>
    <dl class="stamps">
      {STAMPS.map((s) => (
        <div>
          <dt><StampMark stamp={s} /></dt>
          <dd>{STAMP_INFO[s].meaning}</dd>
        </div>
      ))}
    </dl>
    <p>In a Documented story, only one thing really happened. If you choose something else, the story tells you, then brings you back to the facts. After you choose, we mark the real decision ‘What really happened’.</p>

    <h2>How choices are counted</h2>
    <p>The percentages only show each reader’s <em>first</em> choice at a step. If you go back, read a story again or sign in later, we do not count you twice. We always show how many readers the figures are based on, as <span class="n">n</span>. Until 20 readers have chosen, we show plain counts and no percentages. We never invent a vote.</p>
    <p>After you choose, we may ask what drove you. You can skip it. Other readers only ever see totals, never who said what.</p>

    <h2>Your Instinct Profile</h2>
    <p>We count your first choices along three lines: Cautious or Bold, Rules or Improvisation, and Majority or Contrarian. Only you can see the result, and <a href="/ledger">the page itself</a> explains the sums. It is a mirror, not a score.</p>

    <h2>A new story every day</h2>
    <p>Today’s Crossroads has a number and changes at midnight, UK time. Older stories stay open, so you never lose anything by missing a day.</p>

    <h2>AI</h2>
    <p>Writers must say how they used AI. A story is human-written, human-edited with AI assistance, or translated with AI. If a writer uses one of our AI tools on a draft, we add the label ourselves and they cannot remove it.</p>
    <p>AI helps here in small ways. It can ask an author questions, translate, explain words and look for risks. It never writes someone’s experience for them, never pretends to be a person and never decides what we publish. We label everything it writes. If it used the web, it says where. {ai ? 'These tools are switched on.' : 'These tools are switched off at the moment. The site works without them.'}</p>

    <h2>House rules</h2>
    <ul>
      <li>Write about decisions, not about people you want to expose. Do not give private names, small employers or any detail that shows who you mean.</li>
      <li>If you made it up, say so. Use the label Scenario.</li>
      <li>Do not send large amounts of text, or text you have not read yourself.</li>
      <li>Do not post anything illegal, hateful or sexual, or anything that helps people cause harm.</li>
    </ul>
    <p>New accounts can send {RATES.forksPerWeek.new} Forks and {RATES.passagesPerWeek.new} Passage a week. A person reads everything before we publish it. If we say no, we tell you why, and you can change it and try again.</p>

    <h2>If something is wrong</h2>
    <p>Every story has a Report link. You do not need an account to use it. We look first at illegal content and at private people who have been named.</p>

    <h2>What you will not find</h2>
    <p>There are no photographs, videos or sound. The only picture is on the front page, and our own code draws it. There is no endless feed, and there are no points, rankings or private messages. There are no adverts, and nothing follows you to other sites.</p>
  </article>
);

export const Privacy = ({ name, ai }: { name: string; ai: { provider: string | null; search: boolean } }) => (
  <article class="column long">
    <h1>Privacy</h1>
    <p class="standfirst">{name} stores what it needs to remember your place. We store nothing for advertisers.</p>
    <h2>If you only read</h2>
    <p>We set no cookie and store nothing about you. If you change the theme or text size, we set one cookie, <span class="n">cl_prefs</span>. It only holds those settings.</p>
    <h2>When you make a choice</h2>
    <p>We set a cookie named <span class="n">run_token</span>. It lets you continue a story, go back a step and be counted only once. It is a random number that expires after 180 days. We store a scrambled copy of it with your choices, which cannot be turned back into the number. We also keep the reasons you give, the days you finish a story and any story you follow for new Forks. We do not store your IP address with them.</p>
    <h2>If you write without an account</h2>
    <p>Your story stays in your own browser, and we do not receive it. When you create an account or sign in, it moves to your account and leaves the browser. Until then, anyone who uses the same browser can see it. You can delete it under ‘More tools’.</p>
    <h2>If you create an account</h2>
    <p>We store your username, your name on the site and what you write, save and choose. We also store the public half of each passkey and a scrambled copy of your recovery key. There is no password. Your fingerprint, face or screen lock stays on your device and we never receive it. You can add an email address if you want the weekly digest. We use it for nothing else.</p>
    <p>A cookie named <span class="n">cl_session</span> keeps you signed in. It ends if you do not visit for 30 days, and always after 90 days. For each device where you are signed in, we keep the browser, the type of device and the country, but not the IP address. This helps you to recognise your devices and sign them out.</p>
    <p>When you sign in, we add the choices you made before to your account. If there are two choices for the same step, we keep the earlier one and delete the other.</p>
    <h2>Limits on abuse</h2>
    <p>We need to slow down robots and people who guess keys. To do that, we store a scrambled copy of your IP address, mixed with a random value. We throw that value away each day, and after that nobody can turn the copy back into an address. Our host, Cloudflare, also counts sign-ins, searches and changes from each address for one minute at a time.</p>
    <h2>AI tools</h2>
    {ai.provider ? (
      <p>We send nothing until you press a button in one of these tools. Then the story you are looking at, or the search you typed, goes to {ai.provider}, which runs the AI model. We do not send your username, email address or IP address.</p>
    ) : (
      <p>These tools are switched off at the moment, so we send nothing to anyone. If we switch them on, this page will say where your text goes.</p>
    )}
    {ai.search && (
      <p>Two of them, Reading Notes and ‘Check my sources’, can also look things up on the web. They use a search company called Tavily, which only receives a few search words. We never search for a draft marked as a Lived Report.</p>
    )}
    <p>We keep each answer for a while, so we do not have to ask the same question twice. We also count how often you use each tool.</p>
    <h2>Your rights</h2>
    <p>You can export everything as JSON or Markdown, clear your reading history and delete your account at any time from your <a href="/account">account page</a>. We delete it at once.</p>
  </article>
);

export const Terms = ({ name }: { name: string }) => (
  <article class="column long">
    <h1>Terms</h1>
    <p class="standfirst">This is a short version in plain English. The site’s owner should ask a lawyer to check it before a full public launch.</p>
    <h2>Your writing stays yours</h2>
    <p>You keep the copyright in everything you write. When you publish here, you give {name} a free, non-exclusive licence. This means we can store your writing, show it on this site and let people link to it, and you can still publish it anywhere else. If you take your writing down, the licence ends.</p>
    <h2>What you promise</h2>
    <p>You promise that the work is yours, or that you have the right to use it. You promise that its labels are honest, that it does not break the law and that it does not identify private people.</p>
    <h2>What we may do</h2>
    <p>We can refuse a story, hide it or send it back to you, and we will say why. We can also suspend accounts that ignore the Charter.</p>
    <h2>No advice</h2>
    <p>Nothing here is medical, legal, financial or engineering advice. Scenarios are invented. Documented stories are only a starting point, so please read the sources too.</p>
    <h2>Which law</h2>
    <p>The law of England and Wales applies to these terms.</p>
  </article>
);

export const charterPage = (c: Ctx) =>
  page(c, { title: 'The Charter', description: 'The three types of story, how we count choices and the rules of the site.' }, <Charter name={c.get('site').name} ai={aiEnabled(c.env)} />);
