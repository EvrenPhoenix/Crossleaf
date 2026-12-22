import { passage, ref } from './kit.ts';

export const lastSailing = passage({
  id: 'ps_seed_sailing',
  slug: 'the-last-sailing',
  author: 'island-minutes',
  published: '2026-12-08',
  title: 'The Last Sailing',
  standfirst: `An island council of nine must decide the future of an evening ferry that carries, on average, nine people. You
    chair the meeting.`,
  pillar: 'turning-points',
  domain: 'Island transport',
  setting: 'A small island council, October to April',
  stamp: 'SCENARIO',
  state: [
    { key: 'reserve', label: 'Reserve', kind: 'number', initial: 120, prefix: '£', suffix: ',000', min: 0 },
    { key: 'support', label: 'Public support', kind: 'number', initial: 3, min: 0, max: 5 },
    { key: 'evening', label: 'Evening boat', kind: 'text', initial: 'Daily' },
    { key: 'pupils', label: 'School roll', kind: 'number', initial: 31, min: 0 },
  ],
  junctions: [
    {
      id: 'sc-1',
      title: 'The quotation',
      body: `The ferry company’s letter is two pages long and very courteous. From April the evening sailing will cost the council
        £140,000 a year, up from £85,000. The boat needs a second crew under the new rest rules and there is no way round that.

        The clerk has added a table. The evening boat carries nine passengers on an average night. In February it carried four.
        That is about £43 a head, each way, for a council that has just stopped mowing the cemetery.

        The clerk is new and good at her job, and does not know what everyone at the table knows, which is who the nine are. Two
        work late shifts at the mainland hospital. One visits his wife in a care home. Several are children who stay on for
        orchestra or football. On an island of six hundred, an average is a list of names.

        You have £120,000 in reserve, meant for the pier.`,
      options: [
        {
          label: 'Cut the evening boat to Fridays and Sundays',
          outcome: `The saving is real and the pier is safe. By the next morning there is a sheet of paper on the shop door
            headed ‘Who voted for this’, with nine lines ruled on it.`,
          to: 'sc-2',
          split: 49,
          change: { evening: 'Fri & Sun', support: -1 },
        },
        {
          label: 'Keep it for a year and pay the difference from the reserve',
          outcome: `There is applause, which makes you uneasy. The engineer who inspects the pier asks whether anyone has read
            his last letter.`,
          to: 'sc-3',
          split: 86,
          change: { reserve: -55, support: 1 },
        },
        {
          label: 'Keep it and raise every fare, day and night, by a fifth',
          outcome: `The cost is spread thinly over everybody and everybody feels it. The haulier who brings the island’s feed
            asks for a public meeting.`,
          to: 'sc-2',
          split: 61,
          change: { support: -1 },
        },
      ],
      links: [ref('bs-4')],
    },
    {
      id: 'sc-2',
      title: 'Nine passengers',
      body: `Two hundred people come to the school hall, a third of the island. The chairs are the children’s, so everyone sits
        with their knees up.

        A farmer says what others have been saying in the shop. The day boat brings his feed and takes his lambs, the day boat
        pays its way, and he is tired of buying orchestra lessons. Some people clap. The nurse who works lates stands up in her
        uniform, because she is going straight to the pier. She says that if the evening boat goes she will take a flat on the
        mainland, and her two boys will go with her. She says it without heat, as information.

        The school has thirty-one pupils. Below twenty-five it loses a teacher.

        Someone calls for a show of hands, now, tonight. You are chairing, so it is in your gift. A vote would be clear. It would
        also be taken in front of the nurse, by her neighbours, about her.`,
      options: [
        {
          label: 'Take the vote tonight',
          outcome: `A hundred and four to eighty-one for keeping an evening boat of some kind. It settles the matter. The farmer
            and the nurse’s husband, who used to share a trailer, stop sharing it.`,
          to: 'sc-3',
          split: 48,
          change: { support: 1, pupils: -1 },
        },
        {
          label: 'Refuse the vote and ask for written views within a fortnight',
          outcome: `There is some booing. The letters, when they come, are longer and kinder than the meeting. One is from a girl
            of eleven who has costed a minibus.`,
          to: 'sc-3',
          split: 77,
          change: { support: -1 },
        },
        {
          label: 'Adjourn, and publish who uses the boat and why, without names',
          outcome: `The clerk is careful. It makes no difference: ‘one passenger visits a relative in residential care’ is a name.
            He tells you that he does not mind. The list changes several people’s views.`,
          to: 'sc-3',
          split: 71,
          change: { support: 1 },
        },
      ],
    },
    {
      id: 'sc-3',
      title: 'The other boat',
      body: `A man who runs wildlife trips in summer has an offer. He will take evening passengers in his launch, on request, for
        £45,000 a year. It has twelve seats and a cabin with a heater. If nobody books, it doesn’t sail and you don’t pay.

        He is honest about the rest. The launch stops at force five, where the ferry goes on to seven. Last winter there were
        forty-one evenings between those two numbers. There is no ramp, so a wheelchair would have to be lifted, and he would
        rather not do that in the dark. He has one engine and one licence, and both are his own.

        The ferry company says it will not hold the evening slot open while you experiment. If you let it go, the crew are
        reassigned, and getting it back would take a year and a new tender.

        The man who visits his wife uses two sticks. He says he could manage the step if someone gave him an arm.`,
      options: [
        {
          label: 'Take the launch and give up the ferry’s evening slot',
          outcome: `For six weeks it is better than the ferry. It leaves when people are ready and he knows everyone’s name. Then
            the clocks go back and people start with the forecast. The ferry will still come out for a large party, at a price.`,
          to: 'sc-4',
          split: 57,
          change: { evening: 'Launch', reserve: 20 },
        },
        {
          label: 'Keep the ferry, but only on the evenings people depend on most',
          outcome: `You settle on four evenings and spend a long night choosing which four. The orchestra moves to a Tuesday. The
            hospital does not move anything.`,
          to: 'sc-4',
          split: 82,
          change: { evening: 'Four a week', reserve: -20 },
        },
        {
          label: 'Keep the ferry every evening and delay the pier again',
          outcome: `The engineer sends a third letter. It has a photograph in it, and the photograph has a ruler in it, to show
            the width of the crack.`,
          to: 'sc-4',
          split: 45,
          change: { evening: 'Daily', reserve: -45, support: 1 },
        },
      ],
    },
    {
      id: 'sc-4',
      title: 'Force six',
      body: `It is a Thursday in December and you are washing up when the telephone goes. Fourteen children and a teacher are on
        the mainland quay after a concert. The wind has got up faster than forecast. The skipper on tonight says it is right on
        the line. He could go now, within the next twenty minutes, or not at all.

        He isn’t asking permission. Whether to sail is his decision alone, in law and by long custom, and nobody would respect
        you for trying to take it from him. He has rung because putting fifteen people in a hotel costs money that only you can
        release tonight.

        He does not seem to know who is waiting. He says ‘a party’. The teacher has told you that one of the younger ones is
        crying, and that the parents are ringing her one after another to ask if the boat is coming.

        Anything you add will be true, and he will be carrying it when he looks at the water.`,
      options: [
        {
          label: 'Release the money for the hotel and say nothing else',
          outcome: `‘Right,’ he says. ‘Then I’ll not go.’ He sounds relieved. The parents are not. In the morning the sea is flat
            and shining and several of them mention it to you.`,
          to: 'sc-5',
          split: 81,
          change: { reserve: -2, support: -1 },
        },
        {
          label: 'Release the money, and tell him it is fourteen children',
          outcome: `A long breath on the line. ‘You might have let me decide first,’ he says. He doesn’t sail. He tells you in
            spring that he very nearly did, and that he thinks about it.`,
          to: 'sc-5',
          split: 66,
          change: { reserve: -2 },
        },
        {
          label: 'Tell him the money is there either way, and ask what he needs from you',
          outcome: `‘Ring the parents,’ he says, ‘so that nobody rings me.’ You make fifteen calls. He watches the water for ten
            more minutes, by himself, and ties up.`,
          to: 'sc-5',
          split: 72,
          change: { reserve: -2, support: 1 },
        },
      ],
      links: [ref('wr-5')],
    },
    {
      id: 'sc-5',
      title: 'The spring ledger',
      body: `In April the clerk brings a new table. She has learnt a great deal over the winter and this one has fewer averages in
        it.

        Two families have left, and one has come. Nobody can say that the boat did it: one couple separated, and one had always
        meant to go. The school is nearer to losing its teacher. The nurse is still here, for the moment. The pier will need
        something done within three years.

        The ferry company, asked to tender afresh, offers a seven-year contract at a fixed price, or two years at a lower price with no promises after
        that. And a group has met in the back room of the hotel with a different idea: buy a second-hand boat, train six
        islanders and run the evening service as a community company. It would take most of what you have, and it would be yours
        when it broke down.

        You will not be in the chair in seven years. Someone in this room who is now fourteen might be.`,
      options: [
        {
          label: 'Sign for seven years at the fixed price',
          outcome: `Nobody has to come to another meeting in that hall for a long time. A family from the mainland reads the
            timetable, sees that it runs to 2034 and buys the old schoolhouse.`,
          to: 'sc-6',
          split: 76,
          change: { reserve: -30, pupils: 2, evening: 'Seven years' },
        },
        {
          label: 'Sign for two years and keep the difference for the pier',
          outcome: `It is prudent and everyone can see that it is. People begin to say ‘while we’ve still got the boat’, without
            noticing that they say it.`,
          to: 'sc-6',
          split: 58,
          change: { reserve: 15, pupils: -2, evening: 'Two years' },
        },
        {
          label: 'Back the community boat',
          outcome: `She is thirty years old and called *Margaret Ann*. Forty people turn up to paint her. On her second evening an
            injector fails, and four of the forty know how to change it.`,
          to: 'sc-6',
          split: 69,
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
      body: `The clerk sends you the draft minutes for the whole business, October to April, to approve before they go into the
        bound book. They are accurate. They run to eleven pages, and a stranger could read them without learning that anyone had
        been upset.

        The motion is there and so is the vote. The figure of nine passengers is there, twice. The nurse appears as ‘a member of
        the public’. The night of the concert is a line under Finance: ‘emergency accommodation, £1,870’.

        The book goes back to 1894. You have used it yourself. When you were new you looked up the winter the steamer was
        withdrawn, hoping to find out how they had decided, and found a motion, a vote and the price of coal.

        Someone will open this one in the same spirit. They will probably be facing something like it. The clerk says, fairly,
        that minutes record decisions and are not a memoir, and that anything you add can be quoted against the council.`,
      options: [
        {
          label: 'Approve them as they stand',
          outcome: `They are bound in green like the others. In 2051 a councillor looks for the reasoning and finds a motion, a
            vote and the price of a hotel.`,
          to: null,
          split: 34,
        },
        {
          label: 'Add a page setting out the arguments, including those that lost',
          outcome: `The clerk makes you cut the adjectives. The farmer reads his own case, fairly put, and says it is the first
            time anyone has got it right.`,
          to: null,
          split: 107,
          change: { support: 1 },
        },
        {
          label: 'Leave the minutes alone and write your own account for the archive',
          outcome: `You put in the nurse’s uniform, the ruler and the skipper’s long breath. You mark it closed for thirty years,
            and then wonder whom you are protecting.`,
          to: null,
          split: 62,
        },
      ],
    },
  ],
});
