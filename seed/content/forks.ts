import { fork, ref, type SeedFork } from './kit.ts';

export const forks: SeedFork[] = [
  fork({
    id: 'fk_seed_metre',
    author: 'spare-shift',
    published: '2026-12-05',
    parent: 'ls-5',
    choice: 1,
    type: 'FORKS_INTO',
    stamp: 'LIVED REPORT',
    title: 'I wrote down exactly where it was',
    domain: 'Water repairs',
    body: `In my case, the leak was a full metre inside the garden, under a widow’s roses. I could not pretend it was
      on our side. It was half past four in the morning.

      The hole was open and I had the new part in my hand. The month before, my manager had been angry with me for
      doing someone a favour. I had promised not to do it again.`,
    decision: `I fixed it. On the sheet I wrote ‘customer side, one metre, repaired’. I took a photograph with a tape
      measure in it, so that nobody could say I had been unclear.`,
    outcome: `The company sent her a bill for £312. I did not know that they could do that. I phoned to complain.

      A kind person told me that they could charge her because of my sheet. She paid it in instalments and sent me
      a Christmas card.

      The next year, the company stopped charging for repairs under two metres. Somebody told me that they had
      looked at my photograph in the meeting. I still do not know if I did the right thing for her.`,
    choices: [
      { label: 'Pay the bill yourself, and do not tell her', outcome: 'She finds out. That upsets her more than the bill did.' },
      { label: 'Help her to complain', outcome: 'It takes five months and three forms. They cut the bill in half.' },
    ],
  }),
  fork({
    id: 'fk_seed_loggers',
    author: 'second-opinion',
    published: '2026-12-07',
    parent: 'ls-1',
    type: 'CONTRADICTS',
    stamp: 'SCENARIO',
    title: 'Nobody should have to listen at all',
    domain: 'Water repairs',
    body: `Imagine that the company had spent the money. Every hydrant in the district has a small sensor inside it.
      At two each morning the sensors listen for leaks and send in what they hear.

      Nobody needs a van or a stick. Nobody closes a valve on a man with a kidney machine. At seven, a planner
      opens a map and sees a red dot.`,
    decision: `There are three hundred red dots across the region, and she only has enough crews for forty. She puts the
      leaks that lose the most water first.`,
    outcome: `The big leaks are fixed faster than ever. The leak in Tanner’s Lane is small, so it is number two
      hundred and eleven.

      It stays there for nine weeks, in exactly the right place on the list. In that time, a cellar next to the
      chemist’s fills with water up to the second stair.

      Nobody has made a mistake. In the old days, a person stood in the lane, and a neighbour could tell them
      about the cellar. The planner would have cared too. But her list had no space for it.`,
    choices: [
      { label: 'Add a space for the number of people affected', outcome: 'Streets that phone the company move up the list. Streets that do not phone move down.' },
      { label: 'Keep the list, and keep two vans as well', outcome: 'Every year but one, the vans look like a waste of money.' },
    ],
  }),
  fork({
    id: 'fk_seed_dry',
    author: 'night-notes',
    published: '2026-12-12',
    parent: 'fk_seed_loggers',
    type: 'CONTRADICTS',
    stamp: 'LIVED REPORT',
    title: 'The sensors found what I had missed',
    domain: 'Water repairs',
    body: `I did not want the sensors. I had used the listening stick for twenty-two years, and I said so at every
      meeting. Then they tested some sensors on an estate that I knew well.

      I had walked it three times that winter and said that it had no leaks.`,
    decision: `On the first night, a sensor reported a leak under the playing field. I told my manager that it was only a
      pump in the sports building. I offered to go out and prove it.`,
    outcome: `It was a leak. They thought it had been running into an old drain for four years, and the drain had
      carried the sound away.

      I stood exactly above it with my stick and heard nothing. So I would not say that nobody should listen.

      I would say that I only listened in the places where I expected to hear something. These days I fit the
      sensors. I also teach the younger workers where the sensors are likely to be wrong.`,
    links: [ref('ls-3')],
  }),
  fork({
    id: 'fk_seed_nod',
    author: 'second-opinion',
    published: '2026-12-09',
    parent: 'wr-4',
    choice: 0,
    type: 'CONTRADICTS',
    stamp: 'LIVED REPORT',
    title: 'I was wrong about the nod',
    domain: 'Community interpreting',
    body: `I did speak up once. It was at a housing office, not a hospital.

      An older man was nodding while someone read him the rules of his rental contract. I knew that nod from my
      grandfather. I felt sure what it meant.`,
    decision: `I stopped the meeting. I explained that in our culture a nod can just be polite, and that he might not
      understand. I chose my words carefully, and I was rather proud of them.`,
    outcome: `He asked me what I had said, so I told him. He had worked in a lawyer’s office for thirty years.

      He had understood every rule, and he disagreed with two of them. He was perfectly polite to me for the rest
      of the hour.

      I would have preferred him to shout. We came from towns forty miles apart, and I had treated him as if he
      were my grandfather.

      I still think that somebody should check. Now I ask the officer to ask, and I keep my guesses about people
      to myself.`,
  }),
  fork({
    id: 'fk_seed_consent',
    author: 'record-office',
    published: '2026-12-10',
    parent: 'wr-4',
    type: 'REFERENCES',
    stamp: 'DOCUMENTED',
    title: 'What a signature is worth',
    domain: 'Medical law',
    body: `In March 2015 the UK Supreme Court decided a case called *Montgomery v Lanarkshire Health Board*.

      A mother was at serious risk if she gave birth naturally, and nobody had told her. Her son was badly
      injured. The court had to decide what a doctor must tell a patient before treatment starts.[^1]`,
    decision: `The court said that doctors must take reasonable care to make sure that patients know about any
      important risks. This has to be a conversation.

      It ‘will only be performed effectively if the information provided is comprehensible’. In other words, the
      patient has to be able to understand it.[^1]`,
    outcome: `The court also said what is not enough. A doctor cannot just give a patient a lot of technical facts
      that she cannot be expected to understand, ‘let alone by routinely demanding her signature on a consent
      form’.[^1]

      This case was not about interpreters. It does not say who in the room should speak up.

      But it does tell us what the doctor with the pen needs to find out. A beautiful signature and a nod are not
      enough.`,
    citations: [
      {
        title: 'Montgomery v Lanarkshire Health Board [2015] UKSC 11, paragraphs 87 to 90',
        publisher: 'The National Archives, Find Case Law',
        url: 'https://caselaw.nationalarchives.gov.uk/uksc/2015/11',
        date: '11 March 2015',
      },
    ],
  }),
  fork({
    id: 'fk_seed_skipper',
    author: 'spare-shift',
    published: '2026-12-13',
    parent: 'sc-4',
    choice: 1,
    type: 'FORKS_INTO',
    stamp: 'LIVED REPORT',
    title: 'From the other end of the phone',
    domain: 'Small ferries',
    body: `I was the captain of a passenger boat for eleven years, and I once had a call very like that one. People
      think that the wind makes the decision.

      In fact, you have usually decided by the time you reach the end of the pier. After that, you are only
      looking for a reason to change your mind.`,
    decision: `Somebody told me who was waiting. It was a man who wanted to get home before his mother died. My hand was
      already on the door, and I was ready to go home.`,
    outcome: `I took him. We were never in danger, and I would say so to any official. But I would have refused that
      sea for a stranger, and I knew it all the way across. His mother lived until the Sunday.

      After that, I asked the office never to tell me who was waiting, only how many. They thought I was cold.

      The captain who replaced me likes to know. We have talked about it, and neither of us has changed his mind.`,
    links: [ref('wr-5')],
  }),
  fork({
    id: 'fk_seed_ballot',
    author: 'interpreters-table',
    published: '2026-12-14',
    parent: 'sc-2',
    choice: 0,
    type: 'FORKS_INTO',
    stamp: 'SCENARIO',
    title: 'Raise your hand if you understand this',
    domain: 'Public meetings',
    body: `Eleven people came to the island to work at the fish farm. They have lived here for four years. They use
      the evening boat more than anyone, and none of them has said a word.

      They are sitting together at the side of the hall. The chair is about to ask people to vote by raising their
      hands.`,
    decision: `You are here to interpret for them, and so far you have kept up. Now one of them whispers: ‘If we vote,
      will the farm hear how we voted?’ You interpret the question out loud, because that is your job.`,
    outcome: `The hall goes quiet. The farm manager is sitting two rows in front. He turns round and says that of
      course it makes no difference. But he turned round, and that is the real answer.

      The chair looks at the hands that were half raised. She decides on a secret vote on paper, and they have
      twenty minutes to find the paper.

      The result is almost the same. But eleven more people vote. So do some others who had not planned to raise
      their hands.`,
    links: [ref('wr-1')],
  }),
  fork({
    id: 'fk_seed_gullies',
    author: 'record-office',
    published: '2026-12-16',
    parent: 'bs-4',
    type: 'CONTRADICTS',
    stamp: 'DOCUMENTED',
    title: 'The inspectors who blamed the drains',
    domain: 'Public health',
    body: `In September 1854 the General Board of Health sent three inspectors to the same streets: Donald Fraser,
      Thomas Hughes and John Ludlow.

      They went from house to house, and they were careful. They heard about the widow in Hampstead and her bottle
      of pump water. They saw that the workhouse and the brewery had very few deaths.[^1]`,
    decision: `They wrote that there were some cases ‘which we find ourselves unable to explain upon any other
      hypothesis than that of the deleterious influence of this water’.

      In plain words, only bad water could explain them. Then they compared this with everything else that they
      had seen and smelled.[^1]`,
    outcome: `In the end, they decided that the outbreak ‘mainly arose from the multitude of untrapped and imperfectly
      trapped gullies and ventilating shafts’ in those streets.

      They meant the open drains, and the bad air that came out of them.[^1]

      The well had been checked, and nobody had found a fault. Some people who lived far from the pump had also
      become ill.

      The inspectors had much of the same evidence as Snow. They saw the pump as one more bad thing in a bad
      place. Their pages do not suggest that they were careless.`,
    citations: [
      {
        title: 'Report by the special investigators assigned to undertake house-to-house inquiries in the cholera outbreak area',
        publisher: 'General Board of Health; John Snow Archive, Michigan State University',
        url: 'https://johnsnow.matrix.msu.edu/documentUploads/15-78-2B3/15-78-2B3-22-Doc28-F,H,L-RptToHall.pdf',
        date: 'October 1854, published July 1855',
      },
    ],
    links: [ref('bs-1')],
  }),
  fork({
    id: 'fk_seed_noclock',
    author: 'record-office',
    published: '2026-12-17',
    parent: 'sd-2',
    type: 'FORKS_INTO',
    stamp: 'DOCUMENTED',
    title: 'A country with no clock',
    domain: 'Drug safety',
    body: `Britain had no sixty-day rule, because companies did not have to send an application at all.

      Family doctors could prescribe thalidomide from 1958, under the name Distaval. It was later withdrawn. In
      June 1962 a Member of Parliament asked in the House of Commons how this had happened.[^1]`,
    decision: `Edith Pitt answered for the Ministry of Health. She said that the company had ‘to decide on the extent
      of safety testing needed’.

      Then each doctor had to decide if that was enough. It was not the Minister’s job to judge.[^1]`,
    outcome: `She told the House that a new law would be needed ‘to require the safety testing or scrutiny of all new
      drugs’. In the same debate, someone read out a letter from a mother.

      She had taken Distaval to help her sleep during most of a pregnancy. Her baby died at two months.

      She still had some of the tablets at home, and said that she would certainly have used them again. She only
      learned of the danger by chance.[^1]`,
    citations: [
      {
        title: 'New Drugs (Testing), House of Commons debate, volume 661, columns 897 to 912',
        publisher: 'Hansard, UK Parliament',
        url: 'https://api.parliament.uk/historic-hansard/commons/1962/jun/08/new-drugs-testing',
        date: '8 June 1962',
      },
    ],
    links: [ref('sd-6')],
  }),
  fork({
    id: 'fk_seed_drawer',
    author: 'spare-shift',
    published: '2026-12-18',
    parent: 'sd-6',
    type: 'REFERENCES',
    stamp: 'LIVED REPORT',
    title: 'The box at the back of the cupboard',
    domain: 'Community pharmacy',
    body: `I was working in a pharmacy when a common inhaler was recalled. The instructions were clear.

      We checked the shelves, sent back what we had and filled in the form before lunch. According to the rules,
      our job was done.`,
    decision: `I kept thinking about the inhalers that people had already taken home. I asked if we could phone them.

      The manager said that patients had been told to check the website. He also said that forty prescriptions
      were waiting.`,
    outcome: `For a week, I phoned people during my own breaks. Most had finished their inhalers.

      Seven had not heard about the recall. One man had saved three for an emergency, in a tin on top of his
      wardrobe. He was very proud of his idea. None of them had been hurt.

      My manager told me that I had been kind, but that it was not our process. A recall brings back what is on
      the shelves. I do not know the word for bringing back the rest.`,
    links: [ref('ls-6')],
  }),
];
