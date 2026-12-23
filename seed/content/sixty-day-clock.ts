import { passage, ref } from './kit.ts';

export const sixtyDayClock = passage({
  id: 'ps_seed_clock',
  slug: 'the-sixty-day-clock',
  author: 'record-office',
  published: '2026-12-15',
  title: 'The Sixty-Day Clock',
  standfirst: `It is September 1960. A new medical officer in Washington receives an easy file. It is for a sleeping
    pill that is already sold across Europe. If she does nothing for sixty days, it is approved.`,
  pillar: 'turning-points',
  domain: 'Drug safety',
  setting: 'Washington, September 1960 to April 1962',
  stamp: 'DOCUMENTED',
  state: [
    { key: 'clock', label: 'Time to decide', kind: 'text', initial: '60 days' },
    { key: 'letters', label: 'Refusals sent', kind: 'number', initial: 0, min: 0 },
    { key: 'pressure', label: 'Pressure on her', kind: 'number', initial: 1, min: 0, max: 5 },
    { key: 'known', label: 'Known harm', kind: 'text', initial: 'None reported' },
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
      body: `If Dr Frances Kelsey says nothing for sixty days, the law approves this drug.[^1]

        About thirty doctors’ reports praise it. She finds them ‘more testimonials than scientific studies’.[^1]

        The drug is a sleeping pill called Kevadon. Its other name is thalidomide. The William S. Merrell Company of
        Cincinnati sent it to the Food and Drug Administration on 8 September 1960.[^2][^3]

        It has been on sale in Europe for three years. In animals, it seems almost impossible to take too much of it.[^1]

        Kelsey has been at the agency for about a month, and this is only her second application. All she knows is that the
        paperwork is weak. As far as she can tell, the drug has hurt nobody.

        Two colleagues, a chemist and a pharmacologist, are reading other parts of the file in separate offices. The clock
        is already running.`,
      options: [
        {
          label: 'Trust the three years of use in Europe',
          outcome: `This is not what happened. Kelsey later thought that success in Europe was the reason the
            application was so poor.

            The company had expected ‘a sort of pushover’. She and her colleagues read what was really in
            the file.[^1]`,
          to: 'sd-2',
          leans: ['bold'],
          change: { clock: '1 day' },
        },
        {
          label: 'Ask each reviewer to list exactly what is missing',
          onRecord: true,
          outcome: `All three found gaps. Lee Geismar, the chemist, read the original German papers and found mistakes
            in the translation. The pharmacologist had another question.

            Were the animals unharmed only because their bodies took in so little of the drug? Kelsey
            thought the company’s claims were too good for the evidence.[^1]`,
          to: 'sd-2',
          leans: ['cautious', 'rules'],
          change: { clock: '1 day', pressure: 1 },
        },
        {
          label: 'Phone the company and fix the gaps informally',
          outcome: `This is not how it happened. There were many phone calls, but nearly all of them came from the
            company. The agency sent its objections in writing, and Kelsey signed them.[^1]`,
          to: 'sd-2',
          leans: ['improvise'],
          change: { clock: '1 day', pressure: 1 },
        },
      ],
      links: [ref('bs-1')],
    },
    {
      id: 'sd-2',
      title: 'The fifty-ninth day',
      body: `On the fifty-ninth day, somebody at the agency always reminds the reviewer.

        Everyone is afraid that a file will be forgotten and a drug will approve itself. Kelsey understood that
        this had happened once.[^1]

        She cannot say that Kevadon is dangerous, because she has no proof. She can say that the application is
        incomplete. That stops the clock. It starts again when the company answers.

        The reviewers know that this power could be misused. An objection has to be specific. It was also
        thought unfair to keep one back and then ‘sneak that incomplete in’ at the end.[^1]

        The company already has plans for the winter. Doctors in Europe prescribe this pill every day.

        If Kelsey sends the letter, she is saying something difficult. She is saying that thirty doctors and
        several governments were less careful than she is. She has been in the job for three months.`,
      options: [
        {
          label: 'Say the application is incomplete, and list the problems',
          onRecord: true,
          outcome: `The letter went out on 10 November 1960. It said that the evidence of safety was incomplete, and
            explained why. Merrell collected more material and sent it in. A new period of sixty days began.[^4][^1]`,
          to: 'sd-3',
          leans: ['cautious', 'rules'],
          change: { clock: '60 days', letters: 1, pressure: 1 },
        },
        {
          label: 'Approve it, if the company promises better studies later',
          outcome: `This is not what happened, and the law made it a bad deal. Once a drug was approved, taking the
            approval back was ‘quite a tedious procedure’.

            Kelsey thought every problem should be solved first. The letter went out on 10 November.[^1][^4]`,
          to: 'sd-3',
          leans: ['bold'],
          change: { clock: '60 days', letters: 1 },
        },
        {
          label: 'Ask for someone with more experience to take the file',
          outcome: `This is not what happened. Her managers had given her Kevadon because they thought it was ‘a very easy
            one’. She kept it, and the letter of 10 November was hers.[^1][^4]`,
          to: 'sd-3',
          leans: ['cautious'],
          change: { clock: '60 days', letters: 1 },
        },
      ],
    },
    {
      id: 'sd-3',
      title: 'The season for sleeping pills',
      body: `Dr Joseph Murray works for Merrell. He is a bacteriologist, and his job is to get this drug approved. He
        phones, he visits, and later he will complain to her manager.[^5]

        He is truly frustrated. The company wanted the drug on sale by Christmas, which is apparently the best
        season for sedatives.

        Christmas has now passed. Every time he answers one question, he feels that she asks another.[^1]

        Kelsey does not see him as an enemy. She said later that drug companies often honestly believe they have
        something good. They have worked on it for years and ‘their hopes are riding high’.[^1]

        But people will talk about a new officer who delays a popular drug for months because of paperwork.

        She could ask her managers to sign the letters, so that the refusals no longer come from her. She could
        allow a small release, perhaps only to hospitals. Or she could keep answering the phone.`,
      options: [
        {
          label: 'Keep answering his calls, and keep asking for the studies',
          onRecord: true,
          outcome: `She answered the calls. The company sent more information. The reviewers still found it too weak,
            and they sent the application back again.

            Many years later, someone asked if the companies had had too much access to her. She said that
            you had to be fair and see their side too.[^1]`,
          to: 'sd-4',
          leans: ['cautious'],
          change: { letters: 1, pressure: 1 },
        },
        {
          label: 'Ask her managers to sign the refusals from now on',
          outcome: `This is not what happened. At that time the medical officer signed the letters, so they stayed hers.
            When Murray complained, her supervisor, Dr Ralph Smith, told him that the agency supported her.[^1][^5]`,
          to: 'sd-4',
          leans: ['rules'],
          change: { letters: 1 },
        },
        {
          label: 'Allow a small release while she waits for answers',
          outcome: `She did not agree to this. But much later, people learned that something like it was already
            happening.

            The company was giving the tablets to doctors as an experimental drug. The agency did not know
            how many.[^1]`,
          to: 'sd-4',
          leans: ['bold', 'improvise'],
          change: { letters: 1 },
        },
      ],
      links: [ref('sc-2')],
    },
    {
      id: 'sd-4',
      title: 'A letter in the BMJ',
      body: `Medical journals arrive late. The *British Medical Journal* of 31 December only reaches Washington at the
        end of January or the start of February 1961.

        Kelsey is turning the pages when she sees a letter from a Dr Leslie Florence.[^1]

        Some of the doctor’s patients have taken thalidomide for a long time. Now they have a painful tingling
        in their hands and feet. The drug has damaged their nerves, and the damage may never heal.

        It is one letter about a few patients. All of them took the drug for months, and most people take a
        sleeping pill for only a week or two.

        But to Kelsey it ‘did not seem the sort of side effect that should come from a simple sleeping
        pill’.[^1]

        Something else worries her. Murray has phoned several times recently, and he has not mentioned this.`,
      options: [
        {
          label: 'Ask the company what it knew, and when it knew it',
          onRecord: true,
          outcome: `She asked for more information and more proof of safety. By about the third phone call, Murray
            agreed that he had seen the report.

            On 25 May 1961 she wrote to the company. She said that it seemed to know about the harm, but had
            not ‘forthrightly disclosed’ it. Murray thought the letter was close to libel.[^1]`,
          to: 'sd-5',
          leans: ['bold'],
          change: { pressure: 1, letters: 1, known: 'Nerve damage' },
        },
        {
          label: 'Accept a warning on the label against long use',
          outcome: `This is not what happened. The company was willing to print a warning, but Kelsey said that it
            ‘never quite satisfied our demands’.

            She wanted to know how many people were affected, and if they got better.[^1]`,
          to: 'sd-5',
          leans: ['improvise'],
          change: { known: 'Nerve damage' },
        },
        {
          label: 'Wait for a proper study, because one letter proves little',
          outcome: `This is not what happened. The study would have had to come from the company, and the company had not
            even mentioned the letter. Kelsey saw it as a question that needed an answer. She wrote at once.[^1]`,
          to: 'sd-5',
          leans: ['cautious', 'rules'],
          change: { known: 'Nerve damage' },
        },
      ],
      links: [ref('ls-3')],
    },
    {
      id: 'sd-5',
      title: 'Two people',
      body: `The nerve damage makes Kelsey think about something else. This drug can hurt an adult in three or four
        months. What could it do to an unborn child in nine?

        During the war she worked on quinine. She found that adult rabbits could break the drug down easily, but
        unborn rabbits could not do it at all.

        Her colleagues are starting to ask the same question about many medicines. When a pregnant woman takes a
        drug, she said, ‘you are exposing, in fact, two people’.[^1]

        A doctor might easily give a mild sleeping pill to a pregnant woman.

        The company says it knows of no problem. But it has only studied the drug in late pregnancy, to help
        mothers sleep.

        It does not want to run another study. It offers a label that says safety in pregnancy is not proven.

        Nobody, anywhere, has reported harm to an unborn child. She would be stopping the drug because of a
        question.`,
      options: [
        {
          label: 'Insist on proof that it is safe in pregnancy',
          onRecord: true,
          outcome: `She did not give way. In September 1961 the company brought its own researchers to meet the
            agency.

            Somebody asked, ‘Is thalidomide safe in pregnancy?’ The criticism stopped. The people in the
            room realised that nobody had the data.[^1]`,
          to: 'sd-6',
          leans: ['cautious'],
          change: { pressure: 1 },
        },
        {
          label: 'Accept the label, because it is honest about what nobody knows',
          outcome: `This is not what happened, although they discussed it. Other drugs had used similar words.

            The agency asked for the records of women who had taken the drug all through pregnancy. By the
            end of November, none had arrived.[^1]`,
          to: 'sd-6',
          leans: ['bold'],
        },
        {
          label: 'Talk only about the nerve damage, where there is evidence',
          outcome: `This is not what happened. She did say that the agency was ‘really more concerned’ about the nerve
            damage at that time. But it asked about pregnancy too, and it never got an answer.[^1]`,
          to: 'sd-6',
          leans: ['rules'],
        },
      ],
      links: [ref('wr-4', 'REFERENCES')],
    },
    {
      id: 'sd-6',
      title: 'The list',
      body: `On 30 November 1961 Murray phones. The German company has stopped selling the drug. There may be a link
        with babies born with badly damaged arms and legs. Kelsey said that she was ‘very surprised’.[^1]

        Merrell stops its trials. In December it writes to the thirty or forty doctors named in its application.

        The agency believes that only these doctors have the drug. In March 1962 Merrell formally withdraws the
        application. On paper, the case is closed.

        But the company also mentions another letter, sent to *all* the doctors who received the drug. That word
        matters. It suggests that December’s letter did not reach everyone.

        Then Dr Helen Taussig, a children’s heart specialist, comes back from Germany with photographs. On 6
        April Kelsey drives to Baltimore to see them.[^1]

        The drug was never approved. So how many doctors still have some in a drawer?`,
      options: [
        {
          label: 'Make the company name every doctor who received the drug',
          onRecord: true,
          outcome: `The agency wrote on 11 April 1962. The list that came back had more than a thousand names.
            Inspectors visited the doctors one by one.

            Kelsey remembered ten American children who were harmed by tablets from those trials, and at
            least seven who were harmed by tablets from abroad.[^1]`,
          to: null,
          leans: ['cautious'],
          change: { clock: 'Case closed', known: 'Birth defects' },
        },
        {
          label: 'Trust the company’s letters, because the application is withdrawn',
          outcome: `This is what happened for about four months. The agency ‘felt that it was well under control by the
            sponsors’. In April it asked for the full list, and more than a thousand names came back.[^1]`,
          to: null,
          leans: ['rules'],
          change: { clock: 'Case closed', known: 'Birth defects' },
        },
        {
          label: 'Warn the public through the newspapers',
          outcome: `The agency did not do this in the spring. It was Dr Taussig who spoke in public, to doctors and to
            Congress. The agency asked for the list on 11 April, and then sent its inspectors from door to door.[^1]`,
          to: null,
          leans: ['bold', 'improvise'],
          change: { clock: 'Case closed', known: 'Birth defects' },
        },
      ],
      links: [ref('bs-6')],
    },
  ],
});
