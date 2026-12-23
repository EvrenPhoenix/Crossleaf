import { passage, ref } from './kit.ts';

export const wordsInTheRoom = passage({
  id: 'ps_seed_words',
  slug: 'words-in-the-room',
  author: 'interpreters-table',
  published: '2026-12-04',
  title: 'Words in the Room',
  standfirst: `You are the only person in the doctor’s room who understands everything. Your job is to add nothing,
    leave nothing out and change nothing.`,
  pillar: 'trades',
  domain: 'Hospital interpreting',
  setting: 'A teaching hospital, a Thursday in spring',
  stamp: 'SCENARIO',
  state: [
    { key: 'minutes', label: 'Time left', kind: 'number', initial: 45, suffix: 'min', min: 0 },
    { key: 'family', label: 'Family’s trust', kind: 'number', initial: 3, min: 0, max: 5 },
    { key: 'clinic', label: 'Doctors’ trust', kind: 'number', initial: 3, min: 0, max: 5 },
    { key: 'reserves', label: 'Your energy', kind: 'number', initial: 4, min: 0, max: 5 },
  ],
  junctions: [
    {
      id: 'wr-1',
      title: 'Before the door',
      body: `‘They are going to say cancer,’ she says. ‘Please don’t say it.’

        Her father is behind that door, and he does not know. You are the interpreter. Your job is to say everything.

        She is about thirty. She saw your badge in the corridor and spoke quickly, in the language you share, before anyone
        else came. She has read the hospital’s letter, but he has not.

        ‘Say a growth,’ she says. ‘If he hears that word, he will give up. My uncle did.’

        She is not being silly. She has known him for thirty years. You have never met him.

        Your rules are short. You interpret everything that people say, and you do not take sides. The rules do not tell you
        what to do when a daughter is holding your sleeve.

        The doctor is late. Through the glass you can see a man in a clean, ironed shirt. His cap is on his knee.`,
      options: [
        {
          label: 'Tell her that you must interpret everything, but she can ask the doctor',
          outcome: `She takes her hand away. ‘Then why do they send you,’ she says, ‘and not a machine?’ She does not ask
            the doctor. She sits next to her father and looks at the floor.`,
          to: 'wr-2',
          leans: ['rules'],
          change: { family: -1 },
        },
        {
          label: 'Go in first, and tell the doctor what the daughter asked',
          outcome: `The doctor puts down her pen. ‘Right. Then I’ll start by asking him how much he wants to know.’ The
            daughter sees you come out, and understands that you have told.`,
          to: 'wr-3',
          leans: ['cautious'],
          change: { family: -1, clinic: 1, minutes: -5 },
        },
        {
          label: 'Say only that you have heard her, and go in',
          outcome: `She thinks that you have said yes. You know that she does, and you let the door close.`,
          to: 'wr-2',
          leans: ['improvise'],
          change: { family: 1, reserves: -1 },
        },
      ],
    },
    {
      id: 'wr-2',
      title: 'The word',
      body: `The doctor is kind, and she does not wait. ‘I’m sorry to tell you that it is cancer, and it has spread to
        the liver. We can’t cure it. I’d like to talk about palliative treatment.’

        The first part is easy to say, because your language has a simple word for it. The daughter closes her
        eyes. Her father nods.

        The second part is harder. Your language has no everyday word for ‘palliative’.

        The dictionary gives one, but people know it from the sign outside a hospice back home. To them it means
        ‘the place you go when the doctors have given up’.

        The doctor does not mean that. She means tablets, scans and perhaps two good years.

        She has stopped, and she is waiting for you. When an interpreter stops talking, everyone notices. Now
        the whole room is looking at you.`,
      options: [
        {
          label: 'Use the dictionary word, because it is the word she used',
          outcome: `It goes badly, as you knew it would. He asks how many weeks he has. The doctor is surprised. She
            spends five minutes correcting a word that she did not know she had said.`,
          to: 'wr-3',
          leans: ['rules'],
          change: { minutes: -10, reserves: -1 },
        },
        {
          label: 'Ask her, aloud, what she means by ‘palliative’',
          outcome: `‘Treatment that won’t cure it, but should give him more time, and better time,’ she says. You can say
            that. You only lose a little pride, because now everyone knows that you had to ask.`,
          to: 'wr-3',
          leans: ['cautious'],
          change: { minutes: -5, clinic: 1 },
        },
        {
          label: 'Explain it in your own words, then tell her what you said',
          outcome: `You say ‘medicine to slow it down and keep you comfortable’. Then you say in English: ‘The
            interpreter has explained the term.’

            She nods and continues. They were good words. But they were your words, not hers.`,
          to: 'wr-3',
          leans: ['bold', 'improvise'],
          change: { clinic: -1 },
        },
      ],
    },
    {
      id: 'wr-3',
      title: '‘What would you do?’',
      body: `He has been looking at the doctor’s hands. Now he turns his chair a little and speaks to you.

        ‘You are from the coast,’ he says. ‘I can hear it. My wife was from the coast.’

        Then he says, in the same voice: ‘You sit in these rooms every day. You have seen people who take the medicine and
        people who don’t. What would you do in my place?’

        The doctor hears a long sentence and waits for the English. The daughter is looking at you too.

        It is true that you have seen what happens. You have also learned a rule in your training. A patient may treat you
        like a friend, a niece or a doctor. You are none of these.

        But he has asked a human question. And you are the only person outside his family that he can really talk to in
        this room.`,
      options: [
        {
          label: 'Interpret the question aloud, as if he had asked everyone',
          outcome: `The doctor leans forward. ‘That’s a fair question. Shall I tell you what I would want to know?’

            She gives him a good answer. He listens to it through you. He is still looking at you, and he is
            a little disappointed.`,
          to: 'wr-4',
          leans: ['rules'],
          change: { clinic: 1, minutes: -5 },
        },
        {
          label: 'Tell him you cannot give advice, then tell the doctor what he asked',
          outcome: `‘Of course,’ he says. ‘You have your rules.’ You have done everything correctly. But he had started to
            open up, and now he has stopped.`,
          to: 'wr-4',
          leans: ['cautious', 'rules'],
          change: { family: -1, minutes: -5 },
        },
        {
          label: 'Answer him: ‘I would ask how I will feel, not only how long’',
          outcome: `He thinks about it, then asks the doctor exactly that. It is the best question of the afternoon. She
            tells him so, and you interpret her praise.`,
          to: 'wr-4',
          leans: ['bold', 'improvise'],
          change: { family: 1, reserves: -1 },
        },
      ],
      links: [ref('sc-4')],
    },
    {
      id: 'wr-4',
      title: 'Nodding',
      body: `A younger doctor comes in with a form. The father needs a small operation on Monday, and he has to sign
        for it.

        The doctor is in a hurry. Bleeding, infection, a small chance of a collapsed lung, any questions?

        The father nods at each one. He nodded in the same way when someone told him about the parking.

        You know that nod. Where you both grew up, it means ‘I am listening, please continue’.

        You give it to a teacher or an official. It does not mean ‘I agree’. It does not mean ‘I understand that
        my lung may collapse’.

        The doctor thinks it means yes. He has put the form and a pen in front of him.

        If you explain the nod, you are no longer interpreting. You are telling people what a man thinks, only
        because you grew up near him.

        You could be wrong. If you say nothing, nobody else will know that there is a problem.`,
      options: [
        {
          label: 'Say: ‘The interpreter would like to add that a nod may only mean he is listening’',
          outcome: `The doctor’s face goes red. He starts again, more slowly. The father watches with interest.

            ‘What did you tell him?’ he asks, and you tell him. He laughs for the first time. Then he asks
            what a collapsed lung is.`,
          to: 'wr-5',
          leans: ['bold', 'improvise'],
          change: { minutes: -10, clinic: 1 },
        },
        {
          label: 'Suggest that the doctor asks him to explain it in his own words',
          outcome: `He needs three tries. First he says, ‘They will take a photograph.’ By the third try he understands
            it. He also decides that he wants his daughter to sign with him, for company.`,
          to: 'wr-5',
          leans: ['cautious'],
          change: { minutes: -15 },
        },
        {
          label: 'Interpret the words, and leave the nod to the doctors',
          outcome: `He signs. His signature is beautiful. The daughter takes his arm, and they leave before the doctor has
            put the top back on his pen.`,
          to: 'wr-6',
          leans: ['rules'],
          change: { reserves: -1 },
        },
      ],
      links: [ref('ls-2')],
    },
    {
      id: 'wr-5',
      title: 'The lift',
      body: `The daughter goes ahead to find the car. You and her father wait for the lift together. You are not
        supposed to do this. Interpreters are told to leave alone.

        ‘The small tablets,’ he says. ‘For my heart. The young doctor asked if I take anything, and I said no.’
        He watches the numbers above the door.

        ‘I stopped them in January. Then I started again, because my daughter counts them. I didn’t want her to
        hear that I had stopped. Don’t tell them. It’s nothing.’

        You are not a nurse. But you have interpreted that question many times, and you know why doctors ask it.
        If those tablets thin his blood, he could bleed badly on Monday.

        He told you this outside the room, as one person to another. Your rules say that you must keep private
        what you hear.

        You may only break that rule to prevent serious harm, and you have to decide what ‘serious’ means.

        The lift is one floor away.`,
      options: [
        {
          label: 'Ask him to go back with you and tell them himself',
          outcome: `‘You are worse than my daughter,’ he says, and he comes. The nurse writes down the name of the tablet
            and tells him when to stop it. It takes four minutes. He makes you promise not to look pleased.`,
          to: 'wr-6',
          leans: ['cautious'],
          change: { minutes: -10, family: 1 },
          requires: [{ key: 'minutes', op: 'gte', value: 10 }],
        },
        {
          label: 'Say goodbye, then tell the nurse without his permission',
          outcome: `She calls him that evening with an interpreter on the phone. The operation is safe. At the next
            appointment, he asks for a different interpreter. He does not say why.`,
          to: 'wr-6',
          leans: ['bold'],
          change: { family: -2, clinic: 1 },
        },
        {
          label: 'Keep his secret, but tell him clearly why he should call them',
          outcome: `He listens to everything and says that he will call. You write the clinic’s number on the back of your
            card. The lift doors close while he is looking at it. You will never know if he called.`,
          to: 'wr-6',
          leans: ['rules'],
          change: { reserves: -2 },
        },
      ],
    },
    {
      id: 'wr-6',
      title: 'The next room',
      body: `Your phone shows the next job. It is on the maternity ward, on the third floor. A woman is starting to
        give birth, and she speaks no English. The job starts now.

        After a conversation like that one, doctors can sit in a quiet room with a kettle. Nobody has ever told
        you if you may use it. An agency pays you by the hour, and the hour is over.

        You are still thinking about him. Interpreters say ‘I’ when the doctor says ‘I’. So you were the one who
        said ‘I’m sorry, it is cancer’. In twenty minutes, you may be the one who says ‘push’.

        If you refuse the job, the ward will use an interpreter on the phone. It works. But in the most
        frightening hours of her life, she will hear a voice from a speaker on a trolley.

        You would also lose the money, and the agency would notice.

        The feedback form has a box: ‘Is there anything we should know?’`,
      options: [
        {
          label: 'Wash your face and take the job',
          outcome: `It is a girl, born at ten past nine. You are the one who says ‘she’s here’. On the bus home, you
            cannot remember which of today’s sentences were your own.`,
          to: null,
          leans: ['bold'],
          change: { reserves: -1 },
        },
        {
          label: 'Refuse the job, and go and sit somewhere quiet',
          outcome: `The ward manages. The agency sends you an automatic message about being reliable. You sit by the canal
            until it is nearly dark. The next day, you are good at your job.`,
          to: null,
          leans: ['cautious'],
          change: { reserves: 2 },
        },
        {
          label: 'Take the job, and fill in the box afterwards',
          outcome: `You write that interpreters need five minutes and a chair. Seven weeks later there is a new sign by
            the kettle: ‘Clinical staff and interpreters’. It is a small sign.`,
          to: null,
          leans: ['bold', 'rules'],
          change: { reserves: -1, clinic: 1 },
        },
      ],
    },
  ],
});
