import { passage, ref } from './kit.ts';

export const lastSailing = passage({
  id: 'ps_seed_sailing',
  slug: 'the-last-sailing',
  author: 'island-minutes',
  published: '2026-12-08',
  title: 'The Last Sailing',
  standfirst: `Nine councillors on a small island must decide the future of an evening ferry. On an average night, it
    carries nine people. You lead the meeting.`,
  pillar: 'turning-points',
  domain: 'Island transport',
  setting: 'A small island council, October to April',
  stamp: 'SCENARIO',
  state: [
    { key: 'reserve', label: 'Savings', kind: 'number', initial: 120, prefix: '£', suffix: ',000', min: 0 },
    { key: 'support', label: 'Public support', kind: 'number', initial: 3, min: 0, max: 5 },
    { key: 'evening', label: 'Evening boat', kind: 'text', initial: 'Daily' },
    { key: 'pupils', label: 'Pupils at the school', kind: 'number', initial: 31, min: 0 },
  ],
  junctions: [
    {
      id: 'sc-1',
      title: 'The new price',
      body: `The evening boat will now cost £140,000 a year. You have £120,000, and it is meant for the pier.

        Stop the boat, and nine people a night cannot get home.

        The ferry company’s letter is two pages long and very polite. The boat costs £85,000 now. New rules on rest mean
        that it needs a second crew from April.

        The clerk has added some numbers. Nine passengers is the average. In February it was four. That is about £43 for each
        person, each way. This council has just stopped cutting the grass in the cemetery to save money.

        The clerk is new and good at her job. But she does not know what everyone else at the table knows: who the nine
        people are.

        Two work late at the hospital on the mainland. One visits his wife in a care home. Several are children who stay for
        orchestra or football. Only six hundred people live here. An average is really a list of names.`,
      options: [
        {
          label: 'Run the evening boat only on Fridays and Sundays',
          outcome: `You save real money, and the pier is safe. By the next morning there is a sheet of paper on the shop
            door. It says ‘Who voted for this’, and it has nine empty lines.`,
          to: 'sc-2',
          leans: ['cautious'],
          change: { evening: 'Fri & Sun', support: -1 },
        },
        {
          label: 'Keep it for a year, and pay the extra from your savings',
          outcome: `People clap, and that worries you. The engineer who checks the pier asks if anyone has read his last
            letter.`,
          to: 'sc-3',
          leans: ['bold'],
          change: { reserve: -55, support: 1 },
        },
        {
          label: 'Keep it, and raise every fare, day and night, by a fifth',
          outcome: `Everyone pays a little more, and everyone notices. The driver who brings animal feed to the island
            asks for a public meeting.`,
          to: 'sc-2',
          change: { support: -1 },
        },
      ],
      links: [ref('bs-4')],
    },
    {
      id: 'sc-2',
      title: 'Nine passengers',
      body: `Two hundred people come to the school hall. That is a third of the island. They sit on the children’s
        small chairs with their knees up.

        A farmer says what others have been saying in the shop.

        The day boat brings his feed and takes his lambs. It pays for itself. He is tired of paying for other
        people’s orchestra lessons. Some people clap.

        Then a nurse stands up in her uniform, because she is going straight to work.

        She says that if the evening boat stops, she will move to the mainland and take her two boys with her.
        She is not angry. She is just telling you.

        The school has thirty-one pupils. If it has fewer than twenty-five, it loses a teacher.

        Someone asks for a vote now, with raised hands. You are leading the meeting, so you decide. A vote would
        give a clear answer. But the nurse’s neighbours would be voting about her, in front of her.`,
      options: [
        {
          label: 'Hold the vote tonight, with raised hands',
          outcome: `A hundred and four people want to keep some kind of evening boat. Eighty-one do not. That gives you an
            answer. The farmer and the nurse’s husband used to share a trailer. They stop sharing it.`,
          to: 'sc-3',
          leans: ['bold'],
          change: { support: 1, pupils: -1 },
        },
        {
          label: 'Refuse the vote, and ask people to write to you within two weeks',
          outcome: `Some people boo. When the letters come, they are longer and kinder than the meeting. One is from a
            girl of eleven. She has worked out the cost of a minibus.`,
          to: 'sc-3',
          leans: ['cautious'],
          change: { support: -1 },
        },
        {
          label: 'End the meeting, then publish who uses the boat and why, without names',
          outcome: `The clerk is careful, but it does not help. Everyone knows who ‘one passenger visits a relative in a
            care home’ is. He tells you that he does not mind. The list changes several people’s minds.`,
          to: 'sc-3',
          leans: ['improvise'],
          change: { support: 1 },
        },
      ],
    },
    {
      id: 'sc-3',
      title: 'The other boat',
      body: `A man who runs wildlife trips in summer makes you an offer. He will carry evening passengers in his small
        boat, when they ask, for £45,000 a year.

        It has twelve seats and a warm cabin. If nobody books, he does not sail and you do not pay.

        He is honest about the problems. His boat stops when the wind reaches force five. The ferry can sail up
        to force seven. Last winter, the wind was between those two on forty-one evenings.

        There is no ramp. Someone would have to lift a wheelchair on board, and he does not want to do that in
        the dark. He has one engine and one licence, and no one to replace him.

        The ferry company will not wait while you try this. If you stop the evening ferry, it will take a year
        to get it back.

        The man who visits his wife walks with two sticks. He says he could manage the step if someone gave him
        an arm.`,
      options: [
        {
          label: 'Take the small boat, and give up the evening ferry',
          outcome: `For six weeks it is better than the ferry. It leaves when people are ready, and he knows
            everyone’s name. Then winter comes, and people start every plan with the weather forecast.

            The ferry will still come for a large group, but you have to pay.`,
          to: 'sc-4',
          leans: ['bold', 'improvise'],
          change: { evening: 'Launch', reserve: 20 },
        },
        {
          label: 'Keep the ferry, but only on the evenings people need most',
          outcome: `You agree on four evenings, and spend a long night choosing which four. The orchestra moves to a
            Tuesday. The hospital does not move anything.`,
          to: 'sc-4',
          leans: ['cautious'],
          change: { evening: 'Four a week', reserve: -20 },
        },
        {
          label: 'Keep the ferry every evening, and delay the pier again',
          outcome: `The engineer sends a third letter with a photograph. He has put a ruler in the picture to show how
            wide the crack is.`,
          to: 'sc-4',
          leans: ['bold'],
          change: { evening: 'Daily', reserve: -45, support: 1 },
        },
      ],
    },
    {
      id: 'sc-4',
      title: 'Force six',
      body: `It is a Thursday in December. You are washing the dishes when the phone rings.

        Fourteen children and a teacher are waiting on the mainland after a concert. The wind has become strong
        faster than anyone expected.

        Tonight’s captain says it is right at the limit. He can sail in the next twenty minutes, or not at all.

        He is not asking for permission. By law, only the captain decides if a boat sails, and nobody would
        respect you for trying to decide for him.

        He has called because fifteen people will need a hotel, and only you can approve the money tonight.

        He does not seem to know who is waiting. He says ‘a group’.

        The teacher has told you that one of the younger children is crying. Parents keep calling her to ask if
        the boat is coming.

        Anything you tell him will be true. He will also be thinking about it when he looks at the water.`,
      options: [
        {
          label: 'Approve the hotel money, and say nothing else',
          outcome: `‘Right,’ he says. ‘Then I won’t go.’ He sounds relieved. The parents are not. In the morning the sea
            is flat and bright, and several of them mention it to you.`,
          to: 'sc-5',
          leans: ['cautious', 'rules'],
          change: { reserve: -2, support: -1 },
        },
        {
          label: 'Approve the money, and tell him that it is fourteen children',
          outcome: `He is silent for a moment. ‘You could have let me decide first,’ he says. He does not sail. In spring
            he tells you that he almost did, and that he still thinks about it.`,
          to: 'sc-5',
          leans: ['bold'],
          change: { reserve: -2 },
        },
        {
          label: 'Tell him the money is there either way, and ask how you can help',
          outcome: `‘Call the parents,’ he says, ‘so that nobody calls me.’ You make fifteen calls. He watches the water
            alone for ten more minutes. Then he ties up the boat.`,
          to: 'sc-5',
          leans: ['improvise'],
          change: { reserve: -2, support: 1 },
        },
      ],
      links: [ref('wr-5')],
    },
    {
      id: 'sc-5',
      title: 'The spring numbers',
      body: `In April the clerk brings new numbers. She has learned a lot over the winter, and this time there are
        fewer averages.

        Two families have left and one has arrived. Nobody can prove that the boat was the reason. One couple
        separated, and the other family had always planned to go.

        The school is closer to losing its teacher. The nurse is still here, for now. The pier needs work within
        three years.

        The ferry company offers two contracts. One is for seven years at a fixed price. The other is for two
        years at a lower price, with no promises after that.

        A group of islanders has another idea. They want to buy a used boat, train six local people and run the
        evening service themselves.

        It would use most of your savings. If the boat broke, it would be your problem.

        You will not lead this council in seven years. Someone who is fourteen now might.`,
      options: [
        {
          label: 'Sign for seven years at the fixed price',
          outcome: `Nobody has to come to another meeting in that hall for a long time. A family on the mainland reads the
            timetable and sees that it runs until 2034. They buy the old schoolhouse.`,
          to: 'sc-6',
          leans: ['bold'],
          change: { reserve: -30, pupils: 2, evening: 'Seven years' },
        },
        {
          label: 'Sign for two years, and save the difference for the pier',
          outcome: `It is a careful choice, and everyone can see that. People start to say ‘while we still have the boat’.
            They do not notice that they are saying it.`,
          to: 'sc-6',
          leans: ['cautious'],
          change: { reserve: 15, pupils: -2, evening: 'Two years' },
        },
        {
          label: 'Support the islanders’ own boat',
          outcome: `She is thirty years old and her name is *Margaret Ann*. Forty people come to paint her. On her second
            evening a part of the engine fails. Four of the forty know how to change it.`,
          to: 'sc-6',
          leans: ['bold', 'improvise'],
          change: { reserve: -60, support: 1, evening: 'Community' },
          requires: [
            { key: 'reserve', op: 'gte', value: 60 },
            { key: 'support', op: 'gte', value: 3 },
          ],
        },
      ],
    },
    {
      id: 'sc-6',
      title: 'What the minutes say',
      body: `The clerk sends you the minutes, the official record of every meeting from October to April. You must
        approve them before they go into the council’s book.

        They are correct. They are eleven pages long. A stranger could read them and never learn that anyone was
        upset.

        They record the proposal and the vote. They mention the nine passengers twice. The nurse is ‘a member of
        the public’. The night of the concert is one line about money: ‘emergency hotel rooms, £1,870’.

        The book goes back to 1894. When you were new, you looked up the winter when the island lost its
        steamship.

        You wanted to know how the council had decided. You found a proposal, a vote and the price of coal.

        One day someone will open this book for the same reason. They will probably have a similar problem.

        The clerk makes a fair point. Minutes record decisions, not feelings. And people can use anything you
        add against the council.`,
      options: [
        {
          label: 'Approve them as they are',
          outcome: `They go into a green book like all the others. In 2051 a councillor looks for the reasons. She finds a
            proposal, a vote and the price of a hotel.`,
          to: null,
          leans: ['rules'],
        },
        {
          label: 'Add a page with all the arguments, including the ones that lost',
          outcome: `The clerk makes you remove the emotional words. The farmer reads his own argument, explained fairly.
            He says that nobody has ever got it right before.`,
          to: null,
          leans: ['bold'],
          change: { support: 1 },
        },
        {
          label: 'Leave the minutes alone, and write your own account for the archive',
          outcome: `You write about the nurse’s uniform, the ruler in the photograph and the captain’s silence. You mark
            it private for thirty years. Then you wonder who you are protecting.`,
          to: null,
          leans: ['cautious', 'improvise'],
        },
      ],
    },
  ],
});
