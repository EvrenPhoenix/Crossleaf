import { passage, ref } from './kit.ts';

export const broadStreet = passage({
  id: 'ps_seed_broad',
  slug: 'broad-street-september-1854',
  author: 'record-office',
  published: '2026-12-11',
  title: 'Broad Street, September 1854',
  standfirst: `More than five hundred people died of cholera around one street in Soho. This story follows the decisions
    behind the most famous water pump in medicine. The truth is less simple than the legend.`,
  pillar: 'turning-points',
  domain: 'Public health',
  setting: 'Soho, London, September 1854 to July 1855',
  stamp: 'DOCUMENTED',
  state: [
    { key: 'evidence', label: 'Pieces of evidence', kind: 'number', initial: 0, min: 0 },
    { key: 'pump', label: 'The pump', kind: 'text', initial: 'In use' },
    { key: 'claim', label: 'How strong the case is', kind: 'text', initial: 'A guess' },
  ],
  citations: [
    {
      title: 'On the Mode of Communication of Cholera, second edition (extract, with notes)',
      publisher: 'John Snow; John Snow Archive, Michigan State University',
      url: 'https://johnsnow.matrix.msu.edu/documentUploads/15-78-2BB/15-78-2BB-22-Doc26-II-MCC2.pdf',
      date: 'January 1855',
    },
    {
      title: 'Special Investigation of Broad Street',
      publisher: 'Rev. Henry Whitehead; John Snow Archive, Michigan State University',
      url: 'https://johnsnow.matrix.msu.edu/documentUploads/15-78-2AD/15-78-2AD-22-Doc30-II-HW.pdf',
      date: 'June 1855',
    },
    {
      title: 'Report on the Cholera Outbreak in the Parish of St James, Westminster: General Report',
      publisher: 'Cholera Inquiry Committee; John Snow Archive, Michigan State University',
      url: 'https://johnsnow.matrix.msu.edu/documentUploads/15-78-2AE/15-78-2AE-22-Doc30-IV-GeneralRpt.pdf',
      date: 'July 1855',
    },
    {
      title: 'Letter to the Medical Times and Gazette (extract)',
      publisher: 'John Snow; John Snow Archive, Michigan State University',
      url: 'https://johnsnow.matrix.msu.edu/broadstpump/snow-the-pump-handle/',
      date: '23 September 1854',
    },
  ],
  junctions: [
    {
      id: 'bs-1',
      title: 'A clear glass of water',
      body: `Whole families are dying in the streets around this pump.

        Dr John Snow thinks the water is killing them. But the glass in his hand looks clean.[^1]

        It is the evening of Sunday 3 September. The cholera began on Thursday night, and everyone who can leave Soho is
        leaving.

        Snow believes that people swallow cholera and do not breathe it in. His idea only works if this water is dirty. He
        later wrote that he found ‘so little impurity in it of an organic nature that I hesitated to come to a
        conclusion’.[^1]

        Most doctors think that cholera comes from bad air, and there is plenty of bad air here. If he blames the pump now,
        he only has an idea and a clear glass of water.

        If he trusts the glass, he has nothing. There is a third way, but it is slow, and people are dying.`,
      options: [
        {
          label: 'Ask the parish to close the pump tonight, because of his idea',
          outcome: `This is not what happened. Snow never wrote that he went to the parish on 3 September, and he had
            little to show them. He went to look for evidence that did not depend on his eyes.[^1]`,
          to: 'bs-2',
          leans: ['bold'],
          change: { claim: 'An idea' },
        },
        {
          label: 'Set the water aside and ask what else the dead people shared',
          onRecord: true,
          outcome: `Snow found ‘no other circumstance or agent common to the circumscribed locality’ except the pump.
            In plain words, only the pump linked these people.

            Over the next two days the water changed, and he saw small white pieces in it. He asked the
            General Register Office for its list of the dead.[^1]`,
          to: 'bs-2',
          leans: ['cautious'],
          change: { evidence: 1 },
        },
        {
          label: 'Trust the clear glass, and look for a cause in the air and drains',
          outcome: `Snow did not do this, but other people did. Government inspectors went from house to house that
            month, and they mostly blamed the drains.

            Snow kept thinking about the water, and went to find out who had died.[^1]`,
          to: 'bs-2',
          leans: ['rules'],
        },
      ],
      links: [ref('ls-3')],
    },
    {
      id: 'bs-2',
      title: 'Eighty-three doors',
      body: `The Register Office lets Snow copy its list. In the week ending Saturday 2 September, eighty-nine people
        died of cholera in three small districts.

        Six died in the first four days. Four died on Thursday. Seventy-nine died on Friday and Saturday.
        Something began on Thursday, so he looks at the eighty-three deaths from the last three days.[^1]

        A list gives addresses, but it does not say what people drank. To learn that, he has to knock on each
        door in the week of the funeral.

        Then he has to ask a question that sounds foolish: where did you get your water? In some homes, there is
        nobody left to ask.

        He is a busy doctor. He is already doing another study, about water companies south of the river.

        He could publish these numbers now, because they are shocking enough. He could give the list to the
        parish, because this is their job. Or he could go and knock.`,
      options: [
        {
          label: 'Go to the doors and ask each family about their water',
          onRecord: true,
          outcome: `Nearly all the deaths were close to the pump. Only ten were nearer to another one. In five of
            those ten, the family said they sent someone to Broad Street because they preferred its water.

            In sixty-one cases, people told him that the dead had drunk from the pump. In six cases they had
            not. In six more, nobody was left who knew.[^1]`,
          to: 'bs-3',
          leans: ['improvise'],
          change: { evidence: 1, claim: 'A link' },
        },
        {
          label: 'Give the list to the parish and go back to his other study',
          outcome: `This is not what happened, although his other study did need him. That is why he stopped at these
            eighty-three deaths.

            When he came back two or three weeks later, the families had moved away. But that week, he went
            to the doors.[^1]`,
          to: 'bs-3',
          leans: ['rules'],
        },
        {
          label: 'Publish the numbers at once, before anyone else dies',
          outcome: `This is not what happened. The numbers alone could mean bad air just as easily as bad water.

            Snow’s letter to the *Medical Times and Gazette* came out on 23 September. By then it included
            what he had learned at the doors.[^4]`,
          to: 'bs-3',
          leans: ['bold'],
        },
      ],
      links: [ref('sc-1')],
    },
    {
      id: 'bs-3',
      title: 'The people who did not get ill',
      body: `The eighty-three deaths are almost enough to prove the case. But two buildings do not fit.

        The first is the workhouse in Poland Street. On three sides, people in the houses around it are dying. It holds
        five hundred and thirty-five people, and only five have died.

        The second is the brewery in Broad Street. It is close to the pump and has more than seventy workers. Snow cannot
        find a single one of them on the list of the dead.[^1]

        If the poison is in the air, these people were breathing it. If it is in the pump, he has to explain why they were
        not drinking from it. Anyone who disagrees with him will ask about this first.

        There is something stranger too. A widow has died of cholera in Hampstead, miles from Soho. Nobody else there is
        ill.

        Each of these cases will take days to check. Any one of them could destroy his argument.`,
      options: [
        {
          label: 'Check the cases that do not fit, whatever he finds',
          onRecord: true,
          outcome: `The workhouse had its own well. The brewer, Mr Huggins, said that his men were given beer, and he
            believed they drank no water at all.

            The widow in Hampstead had liked the Broad Street water, so a cart brought her a bottle of it.
            Snow thought that her case was perhaps the strongest of all.[^1]`,
          to: 'bs-4',
          leans: ['cautious'],
          change: { evidence: 3, claim: 'A strong case' },
        },
        {
          label: 'Leave them out and say so, because sixty-one cases are enough',
          outcome: `This is not what happened. Snow gave the workhouse, the brewery and the widow their own numbered
            paragraphs. The people who had not died became the best part of his argument.[^1]`,
          to: 'bs-4',
          leans: ['improvise'],
        },
        {
          label: 'Go to the parish now, and check these cases later',
          outcome: `This is close to what happened. Other doctors told him about some of these cases later.

            But the most important point was the difference between people who drank the water and people
            who did not, and he kept working on it.[^1]`,
          to: 'bs-4',
          leans: ['bold'],
          change: { evidence: 1 },
        },
      ],
    },
    {
      id: 'bs-4',
      title: 'The Board of Guardians',
      body: `On the evening of Thursday 7 September, Snow meets the Board of Guardians of St James’s parish.[^1] Now
        the decision is theirs.

        Imagine that you are sitting at that table. Your parish has been burying people for a week. The worst
        may be over, or perhaps there are just fewer people left to get ill.

        A doctor asks you to close a pump. Most other doctors think his idea is wrong.

        People walk past other pumps to use this one, and it is busier than most in London. His only evidence is
        what families told him at their doors.

        Nobody has found anything wrong with the well. If he is wrong, you take water away from poor families
        during an epidemic. If he is right, people are drinking poison while you talk.

        You do not have to believe him. You only have to ask which mistake would do less harm.`,
      options: [
        {
          label: 'Take the handle off the pump tomorrow',
          onRecord: true,
          outcome: `Snow wrote: ‘In consequence of what I said, the handle of the pump was removed on the following day.’
            It was easy to put back, and that may have made it easier to say yes.[^1]`,
          to: 'bs-5',
          leans: ['bold'],
          change: { pump: 'Handle off' },
        },
        {
          label: 'Leave the pump open, and put up a warning so people can decide',
          outcome: `This is not what happened. A sign would have asked frightened families to judge an argument
            between doctors.

            It would also have been useless to anyone who could not read. The guardians had the handle taken
            off on Friday 8 September.[^1]`,
          to: 'bs-5',
          leans: ['improvise'],
          change: { pump: 'Handle off' },
        },
        {
          label: 'Open the well and inspect it first',
          outcome: `This is not the order in which it happened. The handle came off first. Later the well was opened,
            and Snow was told that there was no hole in the bricks where dirt could get in.

            If they had inspected it first, they would have decided that the pump was safe.[^1]`,
          to: 'bs-5',
          leans: ['cautious', 'rules'],
          change: { pump: 'Handle off' },
        },
      ],
      links: [ref('sd-2')],
    },
    {
      id: 'bs-5',
      title: 'After the handle',
      body: `The handle is off, and fewer people are dying. By the end of the month the outbreak is over. Snow is
        preparing a new edition of his book.

        He could write one very powerful sentence: they closed the pump, and the cholera stopped.

        Everyone who doubts him would read it. It would help his idea more than any number of paragraphs about
        breweries. It might even help other towns to get cleaner water.

        But he has the numbers in front of him. The number of new cases was already falling for days before 8
        September.

        Most people who could run away had gone. And when the well was opened, nobody found anything wrong with
        it.[^1]

        He could put the two facts next to each other: the pump closed, the deaths stopped. Readers would
        connect them without his help. Every word would be true.`,
      options: [
        {
          label: 'Write that closing the pump ended the outbreak',
          outcome: `Snow did not write this, although many people have written it since. He wrote the opposite. The number
            of cases had already fallen so far before the pump was closed that ‘it is impossible to decide’.[^1]`,
          to: 'bs-6',
          leans: ['bold'],
          change: { claim: 'A legend' },
        },
        {
          label: 'Give both facts in order, and do not explain them',
          outcome: `This is close to what he did at first. His letter of 23 September said that cases were already
            falling. It also said that they ‘became very few’ within two or three days of the closure.

            By January he went further. He told readers that the timing could not prove anything.[^4][^1]`,
          to: 'bs-6',
          leans: ['improvise'],
        },
        {
          label: 'Say clearly that closing the pump proves nothing either way',
          onRecord: true,
          outcome: `Snow wrote that the attacks had ‘so far diminished before the use of the water was stopped that it
            is impossible to decide’ if the well was still poisonous by then.

            In the same paragraph, he said that the well had been opened and looked clean.[^1]`,
          to: 'bs-6',
          leans: ['cautious'],
          change: { evidence: 1, claim: 'A careful case' },
        },
      ],
      links: [ref('ls-6')],
    },
    {
      id: 'bs-6',
      title: 'Number forty',
      body: `The parish sets up a committee to study the outbreak. One member is the Reverend Henry Whitehead, a young
        priest who knows these families by name.

        At first he did not believe Snow. By the next spring he does, although he changed his mind ‘slowly and I
        may add reluctantly’.

        He now thinks that the water caused the outbreak. But nobody can say how the well became dirty.[^2]

        One day he is looking for something else in the official records. He sees an entry for 40 Broad Street.
        A baby girl, five months old, had died of exhaustion after diarrhoea.

        Number 40 is the house closest to the pump. He had seen her name before and moved on. He thinks he did
        so because she was a baby.[^2]

        He visits her mother. The baby became ill on 28 August, three days before the outbreak.

        Her dirty nappies were washed in buckets. Some of that water went into a waste pit in front of the
        house, very close to the well.[^2]

        His report is already written.`,
      options: [
        {
          label: 'Tell the committee at once, and ask them to dig up the ground',
          onRecord: true,
          outcome: `Whitehead ‘lost no time’. They dug up the ground, and found that liquid could pass from the waste
            pit into the well.

            In July 1855 every member of the committee agreed: the water from the Broad Street well had, in
            some way, caused the outbreak.[^2][^3]`,
          to: null,
          leans: ['bold'],
          change: { evidence: 2, claim: 'A cause' },
        },
        {
          label: 'Add a note about the baby, and let others work it out',
          outcome: `This is not what happened. People might have missed the note, just as he had once missed the entry
            in the records.

            Whitehead told the committee at once, and they dug up the ground. In July 1855 every member
            blamed the well.[^2][^3]`,
          to: null,
          leans: ['cautious'],
          change: { claim: 'A cause' },
        },
        {
          label: 'Protect the mother, and only say that the cause was nearby',
          outcome: `This is not what happened. Whitehead gave the address and the dates.

            The mother had lost her baby on 2 September, and her husband in the same outbreak. Her answers
            led the committee to the cause. These pages do not say if anyone ever told her that.[^2]`,
          to: null,
          leans: ['improvise'],
          change: { claim: 'A cause, partly told' },
        },
      ],
    },
  ],
});
