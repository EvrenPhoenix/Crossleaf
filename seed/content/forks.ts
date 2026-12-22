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
    domain: 'Water leakage',
    body: `Ours was a full metre inside the boundary, under a widow’s rose bed, so there was no pretending. It was half past four,
      the ground was open and the fitting was in my hand. I had been told off the month before for doing a favour and had
      promised not to do another.`,
    decision: `I fixed it, and I wrote ‘customer side, one metre, repaired’ on the sheet. I took a photograph with a tape measure in
      it so that nobody could say I had been vague.`,
    outcome: `She was billed £312. I had not known that they could do that. I rang to complain and was told, quite kindly, that my
      sheet was the reason they could. She paid it in instalments and sent me a Christmas card. The charge was dropped for
      repairs under two metres the following year, and somebody told me that my photograph was in the meeting. I have never
      worked out whether I did right by her.`,
    choices: [
      { label: 'Pay the bill quietly yourself', outcome: 'She finds out, and is more upset by that than by the bill.' },
      { label: 'Help her to appeal', outcome: 'It takes five months and three forms. They halve it.' },
    ],
  }),
  fork({
    id: 'fk_seed_loggers',
    author: 'second-opinion',
    published: '2026-12-07',
    parent: 'ls-1',
    type: 'CONTRADICTS',
    stamp: 'SCENARIO',
    title: 'Nobody should be listening at all',
    domain: 'Network operations',
    body: `Suppose the company had spent the money. Every hydrant in the district has a sensor the size of a jam jar bolted inside,
      and each night at two they listen for you and send in what they heard. No van, no stick and no valve shut on a man at
      dialysis. At seven a planner opens a map with a red dot on it.`,
    decision: `The planner has three hundred red dots across the region and crews enough for forty. She sorts them by litres lost.`,
    outcome: `The big leaks are mended sooner than ever. Tanner’s Lane, at its modest rate, is two hundred and eleventh. It stays
      there for nine weeks, correctly ranked, while a cellar beside the chemist’s fills to the second stair. Nobody has
      made a mistake. In the old way of working there was a person standing in the lane who could be told about the cellar.
      The planner would have cared about it too. It was not a column.`,
    choices: [
      { label: 'Add a column for people affected', outcome: 'Streets that ring up rise in the list. Streets that don’t, sink.' },
      { label: 'Keep the ranking and keep two vans', outcome: 'The vans look like waste in every annual review but one.' },
    ],
  }),
  fork({
    id: 'fk_seed_dry',
    author: 'night-notes',
    published: '2026-12-12',
    parent: 'fk_seed_loggers',
    type: 'CONTRADICTS',
    stamp: 'LIVED REPORT',
    title: 'The jam jars found what I had walked past',
    domain: 'Water leakage',
    body: `I was against the sensors. I had twenty-two years on the stick and I said so at every meeting. Then they fitted a trial
      set on an estate that I had walked three times that winter and signed off as clear.`,
    decision: `The first night, one of them reported a leak under the playing field. I told my manager that it was a pump in the
      sports pavilion, and I offered to go out and prove it.`,
    outcome: `It was a leak. It had been running into an old land drain for what they reckoned was four years, and the drain had
      carried the sound off with it. I stood on the spot with my stick and could hear nothing, and I knew that I was right
      above it. So I would not say nobody should listen. I would say that I had been listening to the places where I expected
      to hear something. These days I fit the sensors, and I tell the young ones where they are likely to be wrong.`,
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
    body: `I did speak up once, in a housing case and not a hospital. An older man was nodding through his tenancy conditions, and I
      knew that nod from my grandfather. I felt sure of it.`,
    decision: `I stopped the meeting and explained that in our culture a nod could be a courtesy and might not mean that he
      understood. I was careful and rather proud of how I put it.`,
    outcome: `He asked me what I had said, so I told him. He had been a solicitor’s clerk for thirty years. He had understood every
      clause and disagreed with two. He was perfectly polite to me for the rest of the hour, and I would have preferred him to
      shout. We came from towns forty miles apart and I had turned him into my grandfather. I still think that somebody should
      check. Now I ask the officer to ask, and I leave my theories about people out of it.`,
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
    body: `In March 2015 the UK Supreme Court gave judgment in *Montgomery v Lanarkshire Health Board*. A mother had not been told of
      a serious risk of vaginal birth in her circumstances, and her son was gravely injured. The court had to say what a
      doctor owes a patient before treatment begins.[^1]`,
    decision: `It held that a doctor must take reasonable care to see that the patient is aware of any material risks. The doctor’s
      role involves dialogue, and ‘will only be performed effectively if the information provided is comprehensible’.[^1]`,
    outcome: `The duty is not met, the court said, by bombarding a patient with technical information that she cannot reasonably be
      expected to grasp, ‘let alone by routinely demanding her signature on a consent form’.[^1] The case was not about
      interpreters, and it does not say who in the room should speak up. But it does settle what the registrar with the pen is
      there to find out. A beautiful signature and a nod are not it.`,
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
    title: 'From the other end of the telephone',
    domain: 'Small ferries',
    body: `I ran a passenger boat for eleven years, and I had that call, or one very like it. People think the wind makes the
      decision. In fact you have usually decided by the time you have walked down the pier, and after that you are only
      looking for permission to change your mind.`,
    decision: `Somebody told me who was waiting. It was a man trying to get back before his mother died. I already had my hand on the
      door to go home.`,
    outcome: `I took him. We were never in danger, and I would say so to any inquiry. But I went at a sea that I would have refused
      for a stranger, and I knew it all the way over. His mother lived until the Sunday. Afterwards I asked the office never to
      tell me who was on the quay, only how many. They thought it cold. A new man took over from me and he likes to be told. We
      have talked about it, and neither of us has budged.`,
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
    title: 'Hands up, if you can follow this',
    domain: 'Public meetings',
    body: `Eleven people on the island came to work at the fish farm. They have been here for four years, they use the evening boat
      more than anyone and none of them has said a word. They are sitting together by the wall bars. The chair is about to call
      for a show of hands.`,
    decision: `You were asked to come and interpret for them. You have kept up so far. Now one of them whispers: ‘If we vote, will the
      farm hear how we voted?’ You interpret the question out loud, because that is the job.`,
    outcome: `The hall goes quiet. The farm manager, two rows in front, turns round to say that of course it makes no difference, and
      the turning round is the answer. The chair looks at the hands that were half raised and moves to a paper ballot, with
      twenty minutes to find paper. The result is nearly the same. The turnout is higher by eleven, and also by a number of
      other people who had not been going to put their hands up either.`,
    links: [ref('wr-1')],
  }),
  fork({
    id: 'fk_seed_gullies',
    author: 'record-office',
    published: '2026-12-16',
    parent: 'bs-4',
    type: 'CONTRADICTS',
    stamp: 'DOCUMENTED',
    title: 'The inspectors who blamed the gullies',
    domain: 'Public health',
    body: `In September 1854 the General Board of Health sent three inspectors, Donald Fraser, Thomas Hughes and John Ludlow, from
      house to house through the same streets. They were thorough. They heard about the Hampstead widow and her bottle of pump
      water. They noted that the workhouse and the brewery had been spared.[^1]`,
    decision: `They wrote that there were some cases ‘which we find ourselves unable to explain upon any other hypothesis than that of
      the deleterious influence of this water’. Then they weighed it against everything else that they had seen and
      smelt.[^1]`,
    outcome: `They could not help thinking, they concluded, that the outbreak ‘mainly arose from the multitude of untrapped and
      imperfectly trapped gullies and ventilating shafts’ in those streets.[^1] The well had been examined and no defect found,
      and people had fallen ill who lived beyond its reach. They had much of the evidence that Snow had. They treated the pump as
      one more bad thing in a bad place, and it is not obvious from their pages that they were being careless.`,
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
    domain: 'Medicines regulation',
    body: `In Britain there was no sixty-day rule, because there was no file. Thalidomide was made available to general practitioners
      in 1958, with the brand name Distaval. In June 1962, after it had been withdrawn, a Member of Parliament asked in the
      Commons how that had come about.[^1]`,
    decision: `Edith Pitt, for the Ministry of Health, set out the position. It was the manufacturer’s responsibility ‘to decide on the
      extent of safety testing needed’, and the doctor’s to decide whether he was satisfied. It was not for the Minister to
      judge.[^1]`,
    outcome: `New legislation, she told the House, would be needed ‘to require the safety testing or scrutiny of all new drugs’. In
      the same debate a letter was read out from a mother who had taken Distaval for insomnia during most of a pregnancy. Her
      baby had died at two months. She still had some of the tablets in the house, and said that she would undoubtedly have used
      them again. She had learnt of the danger by chance.[^1]`,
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
    body: `I worked behind a pharmacy counter when a recall came through for a common inhaler. The notice was clear. We checked the
      shelves, sent back what we had and filled in the form before lunch. By the measure we were given, we had done it.`,
    decision: `I kept thinking about the ones that had already gone out. I asked if we could ring round. The manager said that patients
      had been told to look at the website, and that we had forty prescriptions waiting.`,
    outcome: `I rang people on my own breaks for a week. Most had finished theirs. Seven had not heard. One man had three put by for
      an emergency, in a tin on top of the wardrobe, and was very pleased with himself for having thought of it. Nothing had gone
      wrong for any of them. I was told that it had been kind of me and that it was not a process. A recall gets the stock back.
      I am not sure what the word is for the rest.`,
    links: [ref('ls-6')],
  }),
];
