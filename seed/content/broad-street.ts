import { passage, ref } from './kit.ts';

export const broadStreet = passage({
  id: 'ps_seed_broad',
  slug: 'broad-street-september-1854',
  author: 'record-office',
  published: '2026-12-11',
  title: 'Broad Street, September 1854',
  standfirst: `More than five hundred people died of cholera around one Soho street. This follows the decisions behind the most
    famous pump in medicine, and it is less tidy than the legend.`,
  pillar: 'turning-points',
  domain: 'Public health',
  setting: 'Soho, London, September 1854 to July 1855',
  stamp: 'DOCUMENTED',
  state: [
    { key: 'evidence', label: 'Lines of evidence', kind: 'number', initial: 0, min: 0 },
    { key: 'pump', label: 'The pump', kind: 'text', initial: 'In use' },
    { key: 'claim', label: 'What can be claimed', kind: 'text', initial: 'A suspicion' },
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
      body: `It is the evening of Sunday 3 September. Since Thursday night cholera has been killing people in the streets around
        Golden Square, whole households at a time. Those who can leave are leaving.

        Dr John Snow, who believes that cholera is swallowed and not breathed, has come to look at the public pump in Broad
        Street. He draws some water and examines it. He would later write that he found ‘so little impurity in it of an organic
        nature that I hesitated to come to a conclusion’.[^1]

        His theory needs this water to be foul, and to the eye it is almost clean. Most of his profession holds that cholera
        rises from bad air, and there is plenty of that here. If he accuses the pump now, he has a theory and a clear glass. If
        he accepts the glass, he has nothing. The third course is slow, and it is a bad week to be slow.`,
      options: [
        {
          label: 'Ask the parish to close the pump tonight, on the strength of the theory',
          outcome: `This is not what happened. Nothing Snow wrote suggests that he went to the parish on 3 September, and it is hard
            to see what he could have shown them. He went to look for evidence that did not depend on his eyes.[^1]`,
          to: 'bs-2',
          split: 57,
          change: { claim: 'A theory' },
        },
        {
          label: 'Set the water aside and ask what else the dead had in common',
          onRecord: true,
          outcome: `Snow found ‘no other circumstance or agent common to the circumscribed locality’ except the pump. Over the
            next two days the water changed, and he could see small white flocculent particles in it. He asked the General
            Register Office for its list of the dead.[^1]`,
          to: 'bs-2',
          split: 99,
          change: { evidence: 1 },
        },
        {
          label: 'Accept what the glass shows and look for a cause in the air and drains',
          outcome: `This is not what Snow did, though others did. Government inspectors who went house to house that month came
            down mainly on the side of the drains. Snow kept to the water and went to find out who had died.[^1]`,
          to: 'bs-2',
          split: 24,
        },
      ],
      links: [ref('ls-3')],
    },
    {
      id: 'bs-2',
      title: 'Eighty-three doors',
      body: `The Register Office lets Snow copy its list. Eighty-nine deaths from cholera were registered in three subdistricts in
        the week ending Saturday 2 September. Six fell in the first four days, four on the Thursday and seventy-nine on the
        Friday and Saturday. Something began on the Thursday, and he fixes on the eighty-three deaths of the last three days.[^1]

        A list has addresses and no water in it. To learn what these people drank he would have to knock at each house in the
        week of the funeral and put a question that will sound absurd: where did you fetch your water? Some households have
        nobody left to ask.

        He is a busy doctor with another inquiry open, comparing water companies south of the river. He could publish the
        cluster as it stands, for it is striking enough. He could give the list to the parish, whose job this is. Or he can go
        and knock.`,
      options: [
        {
          label: 'Go to the doors and ask each family about water',
          onRecord: true,
          outcome: `Nearly all the deaths lay close to the pump. Only ten were nearer to another, and in five of those the family
            said they sent to Broad Street because they preferred the water. In sixty-one cases he was told that the dead had
            drunk from the pump, in six that they had not, and in six there was nobody left who knew.[^1]`,
          to: 'bs-3',
          split: 124,
          change: { evidence: 1, claim: 'An association' },
        },
        {
          label: 'Give the list to the parish and return to the southern inquiry',
          outcome: `This is not what happened, although the southern inquiry did pull at him. It is why he stopped at these
            eighty-three, and when he came back two or three weeks later the households had scattered. That week, he went to
            the doors.[^1]`,
          to: 'bs-3',
          split: 21,
        },
        {
          label: 'Publish the cluster at once, before anyone else dies',
          outcome: `This is not what happened. A cluster would have fitted bad air just as well as bad water. Snow’s letter to
            the *Medical Times and Gazette* came out on 23 September, with the answers from the doors in it.[^4]`,
          to: 'bs-3',
          split: 35,
        },
      ],
      links: [ref('sc-1')],
    },
    {
      id: 'bs-3',
      title: 'Those who did not fall ill',
      body: `The eighty-three are nearly enough to persuade anyone who is ready to be persuaded. But two buildings do not fit.

        The workhouse in Poland Street is surrounded on three sides by houses where people are dying. It holds five hundred and
        thirty-five inmates and has lost five. The brewery in Broad Street itself stands close to the pump and employs over
        seventy men, and Snow can find no brewer’s man on the register at all.[^1]

        If the poison is in the air, these people were breathing it. If it is in the pump, somebody has to explain why they were
        not drinking from it. An opponent will raise both buildings in the first minute.

        There is something odder, further off. A widow has died of cholera at Hampstead, miles from Soho, in a place with no
        other case. Exceptions like these take days to run down, and each could turn out to be the fact that ruins the case.`,
      options: [
        {
          label: 'Follow the exceptions, whichever way they turn out',
          onRecord: true,
          outcome: `The workhouse had its own well. The brewer, Mr Huggins, said his men were allowed malt liquor and he believed
            they drank no water at all. The Hampstead widow had liked the Broad Street water and had a bottle of it brought to
            her by cart. Snow thought hers perhaps the most conclusive case of all.[^1]`,
          to: 'bs-4',
          split: 118,
          change: { evidence: 3, claim: 'A strong case' },
        },
        {
          label: 'Leave them out, and say so, because sixty-one cases are enough',
          outcome: `This is not what happened. Snow gave the workhouse, the brewery and the widow numbered paragraphs of their
            own. The people who had not died turned out to be the better half of the argument.[^1]`,
          to: 'bs-4',
          split: 19,
        },
        {
          label: 'Take the case to the parish now and look into them afterwards',
          outcome: `This is close to what happened, since some of these cases reached him only later, from other doctors. But the
            heart of the argument was the contrast between those who drank and those who did not, and he pursued it.[^1]`,
          to: 'bs-4',
          split: 43,
          change: { evidence: 1 },
        },
      ],
    },
    {
      id: 'bs-4',
      title: 'The Board of Guardians',
      body: `On the evening of Thursday 7 September the Board of Guardians of St James’s parish gives Snow an interview.[^1] The
        decision now belongs to them.

        Put yourself at that table. The parish has been burying its people for a week. The worst seems to be passing, or else
        there are fewer people left to fall ill. A doctor whose theory most of his colleagues reject is asking you to disable
        a pump that is busier than most in London, one that people pass others to use. He is asking on the strength of
        conversations at doors.

        Nobody has found anything wrong with the well. If he is mistaken, you will have taken water from poor households in the
        middle of an epidemic, because of an idea. If he is right, every hour of discussion is being drunk.

        You need not believe him to do as he asks. You might only think that being wrong in one direction would cost less.`,
      options: [
        {
          label: 'Take the handle off the pump tomorrow',
          onRecord: true,
          outcome: `‘In consequence of what I said,’ Snow wrote, ‘the handle of the pump was removed on the following day.’ It
            could be put back in a few minutes, which may have made it easier to agree to.[^1]`,
          to: 'bs-5',
          split: 131,
          change: { pump: 'Handle off' },
        },
        {
          label: 'Leave it working and post a warning for people to judge by',
          outcome: `This is not what happened. A notice would have asked frightened families to weigh up a medical dispute, and
            would have missed anyone who could not read. The guardians had the handle taken off on Friday 8 September.[^1]`,
          to: 'bs-5',
          split: 26,
          change: { pump: 'Handle off' },
        },
        {
          label: 'Have the well opened and inspected first',
          outcome: `This is not the order in which it happened. The handle came off first. When the well was opened, Snow was told
            that there was no hole or crevice in the brickwork by which any impurity might enter. An inspection first would
            have cleared the pump.[^1]`,
          to: 'bs-5',
          split: 28,
          change: { pump: 'Handle off' },
        },
      ],
      links: [ref('sd-2')],
    },
    {
      id: 'bs-5',
      title: 'After the handle',
      body: `The handle is off and the deaths fall away. By the end of the month the outbreak is over, and Snow is preparing a new
        edition of his book.

        There is a sentence waiting to be written, and it would be a very good one: the pump was stopped and the cholera ceased.
        It would be read by everyone who doubts him. It would do more for his theory, and perhaps for the water of other towns,
        than any number of paragraphs about breweries.

        He has the figures in front of him. The attacks had been falling for days before 8 September. Most of those who could
        flee had fled. And the well has been opened and no fault found in it.[^1]

        He might let the two facts stand side by side and leave readers to join them up. He would not have to say a single thing
        that was untrue.`,
      options: [
        {
          label: 'Write that removing the handle ended the outbreak',
          outcome: `This is not what Snow wrote, though it is what a great many people have written since. He set down the
            opposite: that the attacks had so far diminished before the water was stopped that ‘it is impossible to
            decide’.[^1]`,
          to: 'bs-6',
          split: 16,
          change: { claim: 'A legend' },
        },
        {
          label: 'Give both facts in order and draw no conclusion',
          outcome: `This is close to what he did at first. His letter of 23 September said that attacks had been falling already, and also that
            within two or three days of the closure they ‘became very few’. By January he had gone further, and told readers that
            the timing could not settle it.[^4][^1]`,
          to: 'bs-6',
          split: 48,
        },
        {
          label: 'Say plainly that the closure proves nothing either way',
          onRecord: true,
          outcome: `Snow wrote that the attacks had ‘so far diminished before the use of the water was stopped that it is
            impossible to decide’ whether the well was still poisonous by then. He put the opened, blameless well in the same
            paragraph.[^1]`,
          to: 'bs-6',
          split: 121,
          change: { evidence: 1, claim: 'A careful case' },
        },
      ],
      links: [ref('ls-6')],
    },
    {
      id: 'bs-6',
      title: 'Number forty',
      body: `The parish sets up a committee of inquiry. One member is the Reverend Henry Whitehead, a curate who knows these
        families by name. He began as a doubter. By the following spring he has reached a conviction, ‘slowly and I may add
        reluctantly adopted’, that the water was to blame. What nobody can say is how the well was fouled.[^2]

        One day, looking for something else in the registrar’s returns, he sees an entry for 40 Broad Street: a daughter, aged
        five months, exhaustion, after an attack of diarrhoea. Number 40 is the house nearest the pump. He had seen that death
        before and passed over it, he supposes, because it was an infant’s.[^2]

        He goes to the mother. The child fell ill on 28 August, three days before the outbreak. The napkins were steeped in
        pails, and some of that water went into the cesspool at the front of the house, dangerously near the well.[^2]

        His report is already written.`,
      options: [
        {
          label: 'Take it to the committee at once and ask for the ground to be opened',
          onRecord: true,
          outcome: `Whitehead ‘lost no time’. The ground was opened, and it was established that fluid passed from the cesspool into the well.
            In July 1855 the committee was unanimous that the outbreak was in some manner attributable to the water of the
            well in Broad Street.[^2][^3]`,
          to: null,
          split: 113,
          change: { evidence: 2, claim: 'A cause' },
        },
        {
          label: 'Add a note about the infant and leave others to draw the inference',
          outcome: `This is not what happened. A note might have gone as unnoticed as the entry in the register had. Whitehead told
            the committee straight away, the ground was opened, and in July 1855 it found unanimously against the
            well.[^2][^3]`,
          to: null,
          split: 25,
          change: { claim: 'A cause' },
        },
        {
          label: 'Spare the mother, and say only that a source was found close by',
          outcome: `This is not what happened. Whitehead gave the address and the dates. She had lost her child on 2 September and
            her husband in the same outbreak, and through her answers the inquiry found its cause. Whether anyone told her so
            is not recorded in these pages.[^2]`,
          to: null,
          split: 47,
          change: { claim: 'A cause, half told' },
        },
      ],
    },
  ],
});
