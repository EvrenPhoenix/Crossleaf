import { passage, ref } from './kit.ts';

export const sixtyDayClock = passage({
  id: 'ps_seed_clock',
  slug: 'the-sixty-day-clock',
  author: 'record-office',
  published: '2026-12-15',
  title: 'The Sixty-Day Clock',
  standfirst: `In September 1960 a new medical officer in Washington is given an easy file: a sleeping pill already sold across
    Europe. If she does nothing for sixty days, it is approved.`,
  pillar: 'turning-points',
  domain: 'Medicines regulation',
  setting: 'Washington, September 1960 to April 1962',
  stamp: 'DOCUMENTED',
  state: [
    { key: 'letters', label: 'Refusals sent', kind: 'number', initial: 0, min: 0 },
    { key: 'pressure', label: 'Pressure', kind: 'number', initial: 1, min: 0, max: 5 },
    { key: 'known', label: 'Known harm', kind: 'text', initial: 'None reported' },
    { key: 'status', label: 'The drug', kind: 'text', initial: 'Pending' },
  ],
  citations: [
    {
      title: 'Autobiographical Reflections',
      publisher: 'Frances O. Kelsey; US Food and Drug Administration',
      url: 'https://www.fda.gov/media/89162/download',
      date: 'Undated transcript',
    },
    {
      title: 'The Woman Who Stood Between America and a Generation of ‘Thalidomide Babies’',
      publisher: 'Smithsonian Magazine',
      url: 'https://www.smithsonianmag.com/science-nature/woman-who-stood-between-america-and-epidemic-birth-defects-180963165/',
      date: '8 May 2017',
    },
    {
      title: 'The Devil in the Details, Chapter One: The Doctor Who Said No to Thalidomide',
      publisher: 'Scientific American and Lost Women of Science',
      url: 'https://www.scientificamerican.com/article/the-devil-in-the-details-chapter-one-the-doctor-who-said-no-to-thalidomide/',
      date: '12 September 2024',
    },
    {
      title: 'Was Thalidomide Safe? Frances Oldham Kelsey Was Not Convinced',
      publisher: 'Scientific American and Lost Women of Science',
      url: 'https://www.scientificamerican.com/article/was-thalidomide-safe-frances-oldham-kelsey-was-not-convinced/',
      date: '19 September 2024',
    },
    {
      title: 'How a courageous physician-scientist saved the U.S. from a birth-defects catastrophe',
      publisher: 'UChicago Medicine',
      url: 'https://www.uchicagomedicine.org/forefront/biological--sciences-articles/courageous-physician-scientist-saved-the-us-from-a-birth-defects--catastrophe',
      date: 'March 2020',
    },
  ],
  junctions: [
    {
      id: 'sd-1',
      title: 'An easy file',
      body: `Dr Frances Kelsey has been at the Food and Drug Administration for about a month. The application on her desk, only
        her second, is for a sedative called Kevadon. Its maker, the William S. Merrell Company of Cincinnati, has filed it on
        8 September 1960. The drug’s other name is thalidomide.[^2][^3]

        It has been sold in Europe for some three years. In animals it seems almost impossible to take too much of it. The
        company has supplied around thirty doctors’ reports, all of them warm.[^1]

        The law gives the agency sixty days. If it raises no objection, or simply forgets, approval is automatic and the pills
        may be sold.[^1]

        She reads the reports and finds many of them ‘more testimonials than scientific studies’.[^1] That is a judgement about
        paperwork. No one has been harmed, as far as she knows. Two colleagues are reading other parts of the file, a chemist
        and a pharmacologist, in separate offices.`,
      options: [
        {
          label: 'Accept Europe’s three years of use as the best evidence there is',
          outcome: `This is not what happened. Kelsey came to think that the drug’s success abroad was the reason the application
            was so poor: it had looked to the company like ‘a sort of pushover’. She and her colleagues read what was in the
            file.[^1]`,
          to: 'sd-2',
          split: 42,
        },
        {
          label: 'Ask each reviewer to set out exactly what is missing',
          onRecord: true,
          outcome: `All three found gaps. Lee Geismar, the chemist, read the German originals and found mistakes in the
            translation. The pharmacologist asked whether the animals had been unharmed only because they absorbed so little.
            Kelsey thought the claims too glowing for the evidence.[^1]`,
          to: 'sd-2',
          split: 116,
          change: { pressure: 1 },
        },
        {
          label: 'Telephone the company and settle the gaps informally',
          outcome: `This is not how it was settled. There were telephone calls, a great many of them, and nearly all came from the
            other side. The objections went out in writing, under her signature.[^1]`,
          to: 'sd-2',
          split: 31,
          change: { pressure: 1 },
        },
      ],
      links: [ref('bs-1')],
    },
    {
      id: 'sd-2',
      title: 'The fifty-ninth day',
      body: `On the fifty-ninth day after any application arrives, somebody at the agency gives the reviewer a prod. There is a
        standing fear of a file being forgotten and a drug approving itself. Kelsey understood that it had happened once.[^1]

        She cannot reject Kevadon for being dangerous, because she has nothing to show that it is. She can say that the
        application is incomplete. That stops the clock, and it runs again when the company answers.

        It is a tool that could be abused, and the reviewers know it. An objection must be specific. Holding one back and then,
        as she put it, to ‘sneak that incomplete in’ at the end was considered unsporting.[^1]

        The company has made plans for the winter. Doctors in Europe prescribe this pill every day. To send the letter is to say
        that thirty physicians and several governments have been less careful than you, three months into the job.`,
      options: [
        {
          label: 'Declare the application incomplete and list the deficiencies',
          onRecord: true,
          outcome: `The letter went on 10 November 1960. It said that the evidence of safety was incomplete and explained in what
            ways. Merrell collected more material and sent it in, and a new period of sixty days began.[^4][^1]`,
          to: 'sd-3',
          split: 137,
          change: { letters: 1, pressure: 1 },
        },
        {
          label: 'Let it through, on condition that better studies follow',
          outcome: `This is not what happened, and the law made it a poor bargain. Kelsey noted that withdrawing an application once
            it had been approved was ‘quite a tedious procedure’, and thought every problem should be ironed out first. The
            letter went out on 10 November.[^1][^4]`,
          to: 'sd-3',
          split: 22,
          change: { letters: 1 },
        },
        {
          label: 'Ask for a more experienced officer to take the file',
          outcome: `This is not what happened. She had been given Kevadon because her supervisors thought it ‘a very easy one’, and she kept
            it. The letter of 10 November was hers.[^1][^4]`,
          to: 'sd-3',
          split: 28,
          change: { letters: 1 },
        },
      ],
    },
    {
      id: 'sd-3',
      title: 'The season for sedatives',
      body: `Dr Joseph Murray speaks for Merrell. He is a bacteriologist, and his job is to get this approved. He telephones, he calls
        in person and in time he will complain to her supervisor.[^5]

        His frustration is real. The company had hoped to have the drug on sale by Christmas, which is apparently the season for
        sedatives, and Christmas has gone. In his view every question he answers leads to another.[^1]

        Kelsey is not hostile to him. Drug companies, she said later, often sincerely believe that they have something good. They
        have spent years getting there and ‘their hopes are riding high’.[^1]

        A new officer who holds up a popular drug for months, for want of better paperwork, will be talked about. She could ask
        her chiefs to take over the correspondence, so that the refusals no longer come from her. She could allow a limited
        release, to hospitals perhaps. Or she could go on picking up the telephone.`,
      options: [
        {
          label: 'Keep taking the calls, and keep asking for the studies',
          onRecord: true,
          outcome: `She took the calls. The company returned with more information, the reviewers still found it wanting and the
            application was sent back again. Asked long afterwards if the firms had had too much access to her, she said that
            one had to be fair and see their interests.[^1]`,
          to: 'sd-4',
          split: 109,
          change: { letters: 1, pressure: 1 },
        },
        {
          label: 'Ask her superiors to sign the refusals from now on',
          outcome: `This is not what happened. In those days the letters went out under the medical officer’s signature, and so
            they stayed hers. When Murray did complain, her supervisor, Dr Ralph Smith, told him that she had the agency’s
            backing.[^1][^5]`,
          to: 'sd-4',
          split: 44,
          change: { letters: 1 },
        },
        {
          label: 'Allow a limited release while the questions are settled',
          outcome: `This is not what she agreed to. It would emerge much later that something like it was going on in any case. The
            company was handing the tablets to doctors as an experimental drug, in numbers the agency did not know.[^1]`,
          to: 'sd-4',
          split: 33,
          change: { letters: 1 },
        },
      ],
      links: [ref('sc-2')],
    },
    {
      id: 'sd-4',
      title: 'A letter in the BMJ',
      body: `The journals are late. It is the end of January or the beginning of February 1961 before the *British Medical Journal*
        of 31 December reaches Washington, and Kelsey is leafing through it when she sees a letter from a Dr Leslie
        Florence.[^1]

        Some of the doctor’s patients have been taking thalidomide for a long time, and they have developed a painful tingling
        in the hands and feet. It is peripheral neuritis, which is damage to the nerves, and it may not be reversible.

        It is one letter about a few patients, and every one of them took the drug for months. Most people take a sleeping pill
        for a week or two. But it ‘did not seem the sort of side effect that should come from a simple sleeping pill’.[^1]

        Something else bothers her. Murray has telephoned several times lately and hasn’t mentioned it.`,
      options: [
        {
          label: 'Write to the company and ask what it knew, and since when',
          onRecord: true,
          outcome: `She asked for more information and more proof of safety. By about the third telephone call Murray agreed that he
            had seen the report. On 25 May 1961 she wrote that evidence of toxicity had apparently been known to the company
            without being ‘forthrightly disclosed’. He thought the letter slightly libellous.[^1]`,
          to: 'sd-5',
          split: 128,
          change: { pressure: 1, letters: 1, known: 'Nerve damage' },
        },
        {
          label: 'Accept a warning on the label against long use',
          outcome: `This is not what happened. The company was willing to print such a warning, but Kelsey said that it ‘never quite
            satisfied our demands’. She wanted to know how many people were affected and whether they recovered.[^1]`,
          to: 'sd-5',
          split: 39,
          change: { known: 'Nerve damage' },
        },
        {
          label: 'Wait for a proper study, since one letter proves little',
          outcome: `This is not what happened. A study would have had to come from the company, which had not mentioned the letter.
            Kelsey treated it as a question to be answered. She wrote straight away.[^1]`,
          to: 'sd-5',
          split: 18,
          change: { known: 'Nerve damage' },
        },
      ],
      links: [ref('ls-3')],
    },
    {
      id: 'sd-5',
      title: 'Two people',
      body: `The nerve damage sets Kelsey thinking along another line. If the drug can do this to an adult in three or four months,
        what might it do to someone exposed for nine?

        In wartime work on quinine she had found that embryo rabbits could not break the drug down at all, though adult rabbits did
        it easily. Colleagues at the agency are starting to ask such questions of many medicines. When you give a
        drug to a pregnant woman, as she put it, ‘you are exposing, in fact, two people’.[^1]

        A mild sedative is just what a pregnant woman might be offered. The company knows of no trouble. It has studied the drug
        only in late pregnancy, to help mothers sleep. It does not want to run another study, and offers a label saying that
        safety in pregnancy has not been established.

        There is no report of harm to any unborn child, from anywhere. She would be holding the drug back over a question.`,
      options: [
        {
          label: 'Insist on evidence that it is safe in pregnancy',
          onRecord: true,
          outcome: `She held out. In September 1961 the company brought in its own investigators to meet the agency. When somebody
            asked ‘Is thalidomide safe in pregnancy?’ the criticism stopped, because people in the room realised that the data
            did not exist.[^1]`,
          to: 'sd-6',
          split: 119,
          change: { pressure: 1 },
        },
        {
          label: 'Take the label: it is honest about what isn’t known',
          outcome: `This is not what happened, though it was discussed, and similar wording had been used for other drugs. The agency
            asked for case histories of women who had taken it throughout pregnancy. None had arrived by the end of
            November.[^1]`,
          to: 'sd-6',
          split: 46,
        },
        {
          label: 'Keep to the nerve damage, where there is evidence',
          outcome: `This is not what happened, though she did say that the agency was at the time ‘really more concerned’ about the
            nerve damage. The question about pregnancy was asked as well, and it was never answered.[^1]`,
          to: 'sd-6',
          split: 24,
        },
      ],
      links: [ref('wr-4', 'REFERENCES')],
    },
    {
      id: 'sd-6',
      title: 'The list',
      body: `On 30 November 1961 Murray telephones. The German manufacturer is taking the drug off the market because of a possible
        link with children born with severe deformities of the limbs. Kelsey was, she admitted, ‘very surprised’.[^1]

        Merrell suspends its trials. In December it writes to the thirty or forty investigators named in its application, and
        the agency takes it that these are all the doctors who have the drug. In March 1962 the application is formally
        withdrawn. As far as the file is concerned, the matter is closed.

        But the company’s letter mentions another, sent to *all* who had received the drug. The word suggests that December’s
        letter did not reach everyone. Then a children’s heart specialist, Dr Helen Taussig, comes back from Germany with
        photographs, and on 6 April Kelsey drives to Baltimore to see them.[^1]

        The drug was never approved. How many doctors still have some in a drawer?`,
      options: [
        {
          label: 'Require the company to name every doctor who was sent the drug',
          onRecord: true,
          outcome: `The agency wrote on 11 April 1962. The list that came back held more than a thousand names. Inspectors called on
            the doctors one by one. Kelsey recalled ten children in America harmed by tablets from those trials, and at least
            seven by tablets from abroad.[^1]`,
          to: null,
          split: 134,
          change: { status: 'Withdrawn', known: 'Birth defects' },
        },
        {
          label: 'Rely on the company’s letters, since the application is withdrawn',
          outcome: `This is what happened for about four months. The agency ‘felt that it was well under control by the sponsors’. In
            April it asked for the full list, and more than a thousand names came back.[^1]`,
          to: null,
          split: 17,
          change: { status: 'Withdrawn', known: 'Birth defects' },
        },
        {
          label: 'Warn the public directly, through the newspapers',
          outcome: `This is not what the agency did that spring. It was Dr Taussig who spoke in public, to physicians and to
            Congress. The agency asked for the list on 11 April and then sent its inspectors from door to door.[^1]`,
          to: null,
          split: 38,
          change: { status: 'Withdrawn', known: 'Birth defects' },
        },
      ],
      links: [ref('bs-6')],
    },
  ],
});
