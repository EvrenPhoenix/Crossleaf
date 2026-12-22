import { passage, ref } from './kit.ts';

export const wordsInTheRoom = passage({
  id: 'ps_seed_words',
  slug: 'words-in-the-room',
  author: 'interpreters-table',
  published: '2026-12-04',
  title: 'Words in the Room',
  standfirst: `You are the only person in the consulting room who understands everything that is said. Your job is to add nothing,
    leave nothing out and change nothing.`,
  pillar: 'trades',
  domain: 'Hospital interpreting',
  setting: 'A teaching hospital, a Thursday in spring',
  stamp: 'SCENARIO',
  state: [
    { key: 'minutes', label: 'Until next booking', kind: 'number', initial: 45, suffix: 'min', min: 0 },
    { key: 'family', label: 'Family’s trust', kind: 'number', initial: 3, min: 0, max: 5 },
    { key: 'clinic', label: 'Clinic’s trust', kind: 'number', initial: 3, min: 0, max: 5 },
    { key: 'reserves', label: 'Your reserves', kind: 'number', initial: 4, min: 0, max: 5 },
  ],
  junctions: [
    {
      id: 'wr-1',
      title: 'Before the door',
      body: `The booking says ‘results, 45 minutes’. In the corridor a woman of about thirty stands up when she sees your badge.
        She has worked out who you are, and she speaks quickly in your shared language before anyone else can arrive.

        Her father is inside. She has read the letter and he has not. ‘They are going to say cancer,’ she says. ‘Please don’t
        say it. Say a growth. If he hears that word he will turn his face to the wall. My uncle did.’ She isn’t being foolish.
        She has known him for thirty years and you have known him for none.

        Your code of practice is short. You interpret what is said, all of it, and you do not take sides. It says nothing about
        what to do with a daughter’s hand on your sleeve. The consultant is running late, and through the glass you can see a man
        in a pressed shirt with his cap on his knee.`,
      options: [
        {
          label: 'Tell her you must interpret everything, and that she can ask the doctor herself',
          outcome: `She takes her hand away. ‘Then why do they send you,’ she says, ‘and not a machine?’ She does not ask the
            doctor. She sits beside her father and looks at the floor.`,
          to: 'wr-2',
          split: 69,
          change: { family: -1 },
        },
        {
          label: 'Go in ahead and tell the consultant what the daughter has asked',
          outcome: `The consultant puts down her pen. ‘Right. Then I’ll begin by asking him how much he wants to know.’ The
            daughter sees you come out and understands that you have told.`,
          to: 'wr-3',
          split: 92,
          change: { family: -1, clinic: 1, minutes: -5 },
        },
        {
          label: 'Say only that you have heard her, and go in',
          outcome: `She takes it for a yes. You know she has, and you let the door close on it.`,
          to: 'wr-2',
          split: 27,
          change: { family: 1, reserves: -1 },
        },
      ],
    },
    {
      id: 'wr-2',
      title: 'The word',
      body: `The consultant is kind and does not dawdle. ‘I’m sorry to tell you that it is cancer, and it has spread to the liver.
        We can’t cure it. I’d like to talk about palliative treatment.’

        You say the first part plainly, because there is a plain word for it. The daughter shuts her eyes. Her father nods.

        The second part is harder. Your language has no everyday word for ‘palliative’. The dictionary offers one that people know
        from the sign over a hospice gate at home, and what it says to anyone who hears it is ‘the place you go when they have
        given up’. That is not what the consultant means. She means tablets, scans, perhaps two decent years.

        She has stopped and is waiting for you. A pause from an interpreter is loud. Everyone in the room is now looking at your
        mouth.`,
      options: [
        {
          label: 'Use the dictionary word, because it is the word she used',
          outcome: `It lands as you knew it would. He asks how many weeks. The consultant, startled, spends five minutes undoing a
            word she did not know she had said.`,
          to: 'wr-3',
          split: 38,
          change: { minutes: -10, reserves: -1 },
        },
        {
          label: 'Ask her, aloud, to say what she means by ‘palliative’',
          outcome: `‘Treatment that won’t cure it but should give him more time, and better time,’ she says. You can say that. It
            costs you nothing except the small pride of having seemed fluent.`,
          to: 'wr-3',
          split: 104,
          change: { minutes: -5, clinic: 1 },
        },
        {
          label: 'Put it in your own words, then tell her what you said',
          outcome: `You say ‘medicine to hold it back and keep you comfortable’. Then, in English: ‘The interpreter has explained
            the term.’ She nods and moves on. It was a good phrase. It was also yours.`,
          to: 'wr-3',
          split: 51,
          change: { clinic: -1 },
        },
      ],
    },
    {
      id: 'wr-3',
      title: '‘What would you do?’',
      body: `He has been looking at the consultant’s hands. Now he turns his chair a few degrees, and it is you he speaks to.

        ‘You are from the coast,’ he says. ‘I can hear it. My wife was from the coast.’ Then, in the same tone: ‘You sit in these
        rooms every day. You have seen how it goes with the ones who take the medicine and the ones who don’t. What would you do,
        in my place?’

        The consultant hears a long sentence and waits for the English. The daughter has turned to you as well.

        You have in fact seen how it goes. You have also been told, in training, that the patient may treat you as a friend, a
        niece or a doctor, and that you are none of these. But he has asked a human question, and he has asked it of the only
        person in the room he can talk to.`,
      options: [
        {
          label: 'Interpret the question aloud, as though he had asked the room',
          outcome: `The consultant leans in. ‘That’s a fair thing to ask. Shall I tell you what I’d want to know?’ She answers him
            well. He listens to her through you, still looking at you, a little let down.`,
          to: 'wr-4',
          split: 87,
          change: { clinic: 1, minutes: -5 },
        },
        {
          label: 'Tell him you may not advise, then tell the doctor what he asked',
          outcome: `‘Of course,’ he says. ‘You have your rules.’ It is correct and complete, and something he had begun to unfold
            is folded up again.`,
          to: 'wr-4',
          split: 63,
          change: { family: -1, minutes: -5 },
        },
        {
          label: 'Answer him: ‘I would ask how I will feel, not only how long’',
          outcome: `He considers it, then asks the consultant exactly that. It is the best question of the afternoon. She
            compliments him on it, and you interpret the compliment.`,
          to: 'wr-4',
          split: 44,
          change: { family: 1, reserves: -1 },
        },
      ],
      links: [ref('sc-4')],
    },
    {
      id: 'wr-4',
      title: 'Nodding',
      body: `A registrar comes in with the consent form for a biopsy on Monday. He is young and fast. Bleeding, infection, a small
        chance of a collapsed lung, any questions? The father nods at each one. He nodded in the same way when he was told about
        the parking.

        You know that nod. Where you both grew up it means ‘I am listening, please go on’. It is what you give a teacher or an
        official. It does not mean ‘I agree’, and it certainly does not mean ‘I have understood that my lung may collapse’.

        The registrar is reading it as consent. He has turned the form round and put a pen on it.

        If you say what you think the nod means, you are no longer interpreting. You are giving evidence about a man’s mind on
        the strength of having grown up near him, and you might be wrong. If you say nothing, you are the only one in the room
        who knows there is something to say.`,
      options: [
        {
          label: 'Say: ‘The interpreter would like to add that a nod may only mean he is listening’',
          outcome: `The registrar goes pink and starts again, slower. The father watches this with interest. ‘What did you tell
            him?’ he asks. You tell him. He laughs for the first time, and then asks what a collapsed lung is.`,
          to: 'wr-5',
          split: 97,
          change: { minutes: -10, clinic: 1 },
        },
        {
          label: 'Suggest that the registrar ask him to say it back in his own words',
          outcome: `It takes three goes. The first is ‘they will take a photograph’. By the third he has it, and has decided he
            wants his daughter to sign as well, for company.`,
          to: 'wr-5',
          split: 71,
          change: { minutes: -15 },
        },
        {
          label: 'Interpret the words and leave the nod to the doctors',
          outcome: `He signs. It is a beautiful signature. The daughter takes his arm, and they are gone before the registrar has
            capped his pen.`,
          to: 'wr-6',
          split: 26,
          change: { reserves: -1 },
        },
      ],
      links: [ref('ls-2')],
    },
    {
      id: 'wr-5',
      title: 'The lift',
      body: `The daughter goes ahead to find the car. You and he wait for the lift, which you are not supposed to do. Interpreters
        are advised to leave separately.

        ‘The thin tablets,’ he says. ‘For my heart. The young one asked if I take anything, and I said no.’ He is watching the
        numbers over the door. ‘I stopped them in January and then I started again, because my daughter counts them. I didn’t
        want her to hear that I had stopped. Don’t tell them. It’s nothing.’

        You are not a nurse, but you have interpreted the question often enough to know why it is asked before a needle goes in.
        If those tablets thin his blood, somebody needs to know by Monday.

        He told you outside the room, as one person to another. Your code says that what you hear is confidential. It has an
        exception for serious harm, and leaves you to decide what serious means. The lift is one floor away.`,
      options: [
        {
          label: 'Ask him to come back up with you and say it himself',
          outcome: `‘You are worse than my daughter,’ he says, and comes. The nurse writes down the name of the tablet and gives
            him a date to stop it. It takes four minutes and he makes you promise not to look pleased.`,
          to: 'wr-6',
          split: 101,
          change: { minutes: -10, family: 1 },
          requires: [{ key: 'minutes', op: 'gte', value: 10 }],
        },
        {
          label: 'See him off, then tell the nurse without his agreement',
          outcome: `She rings him that evening through a telephone interpreter. The biopsy is safe. At the next appointment he
            asks for someone else, and does not say why.`,
          to: 'wr-6',
          split: 58,
          change: { family: -2, clinic: 1 },
        },
        {
          label: 'Keep his confidence, and tell him plainly why he should ring them',
          outcome: `He listens to all of it and says he will. You write the clinic’s number on the back of your card. The lift
            doors close on him looking at it. You will not find out whether he rang.`,
          to: 'wr-6',
          split: 47,
          change: { reserves: -2 },
        },
      ],
    },
    {
      id: 'wr-6',
      title: 'The next room',
      body: `Your telephone has the next job on it: maternity, third floor, a woman in early labour who speaks no English. It
        starts more or less now.

        Doctors here have a room where they can sit down after a consultation like that one. It has a kettle and a sign asking
        people to be quiet. You have never been told whether you are allowed in it. You are paid by the hour, by an agency, and
        the hour is up.

        You are still carrying him. You have said ‘I’m sorry, it is cancer’ in the first person, because that is how it is done,
        and in twenty minutes you may be saying ‘push’. If you hand the job back, the ward will use the telephone service, which
        works, and which will be a voice from a speaker on a trolley during the most frightening hours of someone’s life. You
        would also lose the fee, and the agency notices.

        The feedback form has a box marked ‘Anything we should know?’`,
      options: [
        {
          label: 'Wash your face and take the booking',
          outcome: `A girl, at ten past nine. You say ‘she’s here’ in the first person too. On the bus home you find that you
            cannot remember which of today’s sentences were yours.`,
          to: null,
          split: 78,
          change: { reserves: -1 },
        },
        {
          label: 'Hand it back and go and sit somewhere quiet',
          outcome: `The ward manages. The agency sends an automated message about reliability. You sit by the canal until it is
            nearly dark, and you are good at your job the next day.`,
          to: null,
          split: 54,
          change: { reserves: 2 },
        },
        {
          label: 'Take it, and afterwards fill in the box',
          outcome: `You write that interpreters need five minutes and a chair. Seven weeks later a laminated notice goes up by
            the kettle: ‘Clinical staff and interpreters’. It is a small notice.`,
          to: null,
          split: 84,
          change: { reserves: -1, clinic: 1 },
        },
      ],
    },
  ],
});
