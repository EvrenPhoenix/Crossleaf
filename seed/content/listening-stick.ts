import { passage, ref } from './kit.ts';

export const listeningStick = passage({
  id: 'ps_seed_listening',
  slug: 'the-listening-stick',
  author: 'night-notes',
  published: '2026-12-01',
  title: 'The Listening Stick',
  standfirst: `Water is escaping under a sleeping town, and only the meter has noticed. You have a van, a listening
    stick and until six in the morning.`,
  pillar: 'trades',
  domain: 'Water repairs',
  setting: 'A market town, one night in February',
  stamp: 'SCENARIO',
  state: [
    { key: 'hours', label: 'Hours left', kind: 'number', initial: 5, min: 0, max: 5 },
    { key: 'loss', label: 'Water escaping', kind: 'number', initial: 14, suffix: 'm³/h', min: 0 },
    { key: 'digs', label: 'Digs left', kind: 'number', initial: 2, min: 0 },
    { key: 'street', label: 'Neighbours’ patience', kind: 'number', initial: 3, min: 0, max: 5 },
  ],
  junctions: [
    {
      id: 'ls-1',
      title: 'The night line',
      body: `Under this sleeping town, a pipe is losing water by the tonne. You have until six to find it.

        After six the town wakes up, the taps open and you will hear nothing.

        It is one in the morning. The meter at the edge of the district should be low and steady. It is too high, by fourteen
        cubic metres an hour. There is no water on the streets. It has probably found a drain, and it is escaping quietly
        underground.

        There are eleven hundred homes here and nine miles of pipe. Dil is in the second van, and a digging crew is ready to
        come.

        You also have a listening stick. It is a steel rod with an earpiece, and it has hardly changed in a hundred years.

        You can close one street at a time and watch the meter. You can walk and listen at every tap. Or you can lower the
        water pressure. That slows the leak at once, but it also makes the leak harder to hear.`,
      options: [
        {
          label: 'Shut the streets off in turn and watch the meter',
          outcome: `When you close the ninth valve, the line on the meter suddenly drops. The leak is in Weir Street
            or Tanner’s Lane.

            You now have four hundred yards to search and not nine miles. But you have also shaken some very
            old pipes.`,
          to: 'ls-2',
          leans: ['bold'],
          change: { hours: -1 },
        },
        {
          label: 'Walk the streets and listen at every tap and hydrant',
          outcome: `Nobody loses any water and nobody wakes up. It is slow, cold work. At last you hear something at the
            bottom of Tanner’s Lane, but most of the night has gone.`,
          to: 'ls-3',
          leans: ['cautious'],
          change: { hours: -3, street: 1 },
        },
        {
          label: 'Lower the pressure first, then start looking',
          outcome: `The leak slows by a third in ten minutes. The sound gets quieter too. You and Dil listen at the same
            hydrant and cannot agree if there is a noise. It takes an hour to decide on Tanner’s Lane.`,
          to: 'ls-3',
          leans: ['improvise'],
          change: { hours: -2, loss: -5 },
        },
      ],
    },
    {
      id: 'ls-2',
      title: 'Brown water',
      body: `Nobody had turned the valve in Weir Street for years. It moved in jumps, and each jump shook rust loose
        inside the pipe. The street is now closed, and the water in its pipes is the colour of tea.

        The control room calls you. A man at number 31 uses a kidney machine at home at night. His machine has
        lost its water and has stopped, as it should.

        He is safe, but his treatment has stopped too. He should have had a warning. The list was a month old,
        and his name was not on it.

        You need the street closed for twenty more minutes. Then you will know if the leak is here or in
        Tanner’s Lane.

        If you open the valve now, you lose that answer. The first water through the pipe will also be full of
        rust, and his machine cannot use it.

        To clean the pipe, you must let water run into the street for most of an hour.`,
      options: [
        {
          label: 'Open the valve and run the water until it is clean',
          outcome: `You stand by the noisy hydrant with a jar and a torch, and hold each jar up to the light.

            The fourth one is clear. He starts his treatment again. You never get your answer from the
            meter, so now you have to use your ears.`,
          to: 'ls-3',
          leans: ['cautious'],
          change: { hours: -1, street: 1 },
        },
        {
          label: 'Keep it closed for twenty minutes, and go to his door yourself',
          outcome: `He opens the door in his dressing gown. He is polite, and that makes it harder.

            You explain. He phones his kidney nurse, and they agree to make tonight’s treatment shorter. The
            meter gives you a clear answer: Tanner’s Lane.`,
          to: 'ls-3',
          leans: ['bold'],
          change: { hours: -1, street: -1 },
        },
        {
          label: 'Open the valve, ask him to wait for clean water and move on',
          outcome: `The water takes about two hours to clear by itself. He sits up and watches the tap. Two neighbours
            find brown water in their kettles and take photographs.`,
          to: 'ls-3',
          change: { street: -2 },
        },
      ],
      links: [ref('bs-4')],
    },
    {
      id: 'ls-3',
      title: 'Two sounds',
      body: `Tanner’s Lane is short and steep. You put the stick on the tap outside the chemist’s shop and hear a
        steady hiss.

        Forty steps down the hill, by the garden wall of number 8, there is another sound. It is lower, more
        like a thud, and it comes and goes.

        Dil puts a sensor at each end of the lane. A machine compares when the noise reaches each one. It says
        that the leak is twenty-three metres from the top, outside the chemist’s.

        But the machine needs to know what the pipe is made of. The map says iron all the way. Yet by number 8
        there is a square of newer road, about the size of a repair.

        Repairs are often plastic, and plastic hides sound. If someone fixed this pipe and never changed the
        map, the machine is wrong and does not know it.

        Each hole needs a crew and a permit. You can only dig two.`,
      options: [
        {
          label: 'Dig where the machine says',
          outcome: `The crew open the road outside the chemist’s. One metre down they find a good iron pipe. It is
            completely dry. It is humming with a noise that comes from somewhere else.`,
          to: 'ls-4',
          leans: ['rules'],
          change: { hours: -1, digs: -1 },
        },
        {
          label: 'Dig by number 8, where your ear says',
          outcome: `The crew leader asks what the machine said, and writes down your answer. Close to the wall, the earth
            turns from brown to grey. Then the water comes.`,
          to: 'ls-5',
          leans: ['bold', 'improvise'],
          change: { hours: -1, digs: -1 },
        },
        {
          label: 'Drill a line of small test holes before you decide',
          outcome: `First you check for cables. Then you push a steel bar into the ground every two metres and listen at
            each hole. It takes an hour and a half. The seventh hole is wet.`,
          to: 'ls-5',
          leans: ['cautious'],
          change: { hours: -2 },
          requires: [{ key: 'hours', op: 'gte', value: 3 }],
        },
      ],
    },
    {
      id: 'ls-4',
      title: 'A dry hole',
      body: `A dry hole makes everyone quiet. The crew leader leans on his shovel and says nothing. Dil finds a job to
        do in the van. You can only dig one more.

        A woman comes out of the house next to the chemist’s, with a coat over her nightdress. She is not angry.

        She asks if this is about her cellar. It has been wet since before Christmas, and she has been carrying
        boxes up the stairs one at a time.

        It may be your leak. Water runs downhill and comes out in surprising places. Or it may be a leak on her
        own pipe.

        Then she will have to pay for it, and you will be the person who told her. Or it may just be a damp
        cellar.

        If you look properly, you lose time that you need for the sound by number 8. You could also stop now,
        keep the pressure low and leave the problem for the day team.`,
      options: [
        {
          label: 'Go down and look at the cellar',
          outcome: `The wall is wet up to your knee, and you can see where the water comes from. It is coming from the
            side near number 8.

            She holds the torch while you mark the line in chalk. She thanks you for believing her.`,
          to: 'ls-5',
          leans: ['improvise'],
          change: { hours: -1, street: 1 },
        },
        {
          label: 'Promise to visit her, and use the last dig by number 8',
          outcome: `The job sheet is wet, so you write her number on your hand. The second hole fills with water before
            the crew have finished opening it.`,
          to: 'ls-5',
          leans: ['bold'],
          change: { hours: -1, digs: -1 },
        },
        {
          label: 'Stop, keep the pressure low and leave it for the day team',
          outcome: `You cover the hole and write your report. People in the flats at the top of the hill will have weak
            showers until someone finds the leak. The water keeps escaping, but more slowly.`,
          to: 'ls-6',
          leans: ['cautious', 'rules'],
          change: { loss: -3, street: -1 },
        },
      ],
    },
    {
      id: 'ls-5',
      title: 'Whose pipe?',
      body: `You have found it. An old lead pipe joins the tap for number 8, and clear water is spraying out of the
        joint. You could fix it in forty minutes with the tools in your van.

        The problem is where it is. The company looks after every pipe up to the edge of the garden.

        After that, the pipe belongs to the owner of the house. This joint is on his side of the wall, by the
        width of your hand.

        The owner is in his eighties. He has come out with a tray of tea. He tells you, before you ask, that he
        has no insurance for this.

        The company offers one free repair, but the office needs about ten working days to approve it.

        Until then, the water keeps running. A private plumber might come tomorrow and charge nine hundred
        pounds.

        The crew is here and the hole is open. Dil says, to nobody in particular, that it is hard to measure a
        hand’s width in the dark.`,
      options: [
        {
          label: 'Fix it now, and write that it was on the company’s side',
          outcome: `The water slows and stops, and the lane goes quiet. On the sheet you write ‘at the boundary’. Nobody
            will ever check. You notice that you have already thought about that.`,
          to: 'ls-6',
          leans: ['bold', 'improvise'],
          change: { hours: -1, loss: -11, street: 1 },
        },
        {
          label: 'Fix it now, and write down exactly where it was',
          outcome: `The water stops. Your sheet says ‘customer side, 0.15 m, repaired without permission’. Someone in an
            office will have to decide if he should pay, and if they need to speak to you.`,
          to: 'ls-6',
          leans: ['bold'],
          change: { hours: -1, loss: -11 },
        },
        {
          label: 'Turn off his water, borrow a hose from next door and use the scheme',
          outcome: `You close the tap. The leak stops, and so does his water. You wake his neighbour, who agrees to pass a
            hose through the hedge. You have followed every rule. He asks if he can still flush the toilet.`,
          to: 'ls-6',
          leans: ['cautious', 'rules'],
          change: { loss: -11, street: -1 },
        },
      ],
      links: [ref('bs-6')],
    },
    {
      id: 'ls-6',
      title: 'The morning sheet',
      body: `Lights are coming on in the kitchens up the hill. You sit in the van with the heater on and write your
        report.

        You know two things. First, the meter will still be a little too high, whatever you fixed tonight. There
        is a second, smaller leak somewhere, and you never got near it.

        Second, the map is wrong. Someone replaced part of this pipe with plastic and did not write it down. The
        next person who trusts the map will dig in the wrong place.

        Your managers count finished jobs. A closed job looks good. An open job looks like a problem.

        If you report the map, the job stays open under your name, perhaps for months. And you did not see the
        whole repair.

        You only saw the edges of the new road, so you cannot say exactly where the plastic starts.

        The form has one box for ‘status’ and a tiny box for ‘remarks’.`,
      options: [
        {
          label: 'Close the job, and tell the map team in person',
          outcome: `You speak to someone from the map team at half past eight. She asks you to put it in writing. You plan
            to do it. Four months later, another crew digs a dry hole outside the chemist’s.`,
          to: null,
          leans: ['improvise'],
        },
        {
          label: 'Leave the job open, and report that the map is wrong',
          outcome: `Your name is at the top of the late list until May. Then two people with ground radar find sixty
            metres of plastic pipe that nobody had recorded.

            In the same week they find the second leak, at the far end of it.`,
          to: null,
          leans: ['rules'],
          change: { loss: -2 },
        },
        {
          label: 'Close the job, and correct the map yourself from what you saw',
          outcome: `You draw the plastic pipe where you think it starts. It is a good guess, but on the map it looks
            exactly like a fact. It is wrong by nine metres.`,
          to: null,
          leans: ['bold', 'improvise'],
        },
      ],
      links: [ref('sc-6')],
    },
  ],
});
