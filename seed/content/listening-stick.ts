import { passage, ref } from './kit.ts';

export const listeningStick = passage({
  id: 'ps_seed_listening',
  slug: 'the-listening-stick',
  author: 'night-notes',
  published: '2026-12-01',
  title: 'The Listening Stick',
  standfirst: `Water is escaping under a sleeping town and nobody has noticed but the meter. You have a van, a stick and
    until six in the morning.`,
  pillar: 'trades',
  domain: 'Water leakage',
  setting: 'A market town, one night in February',
  stamp: 'SCENARIO',
  state: [
    { key: 'hours', label: 'Hours left', kind: 'number', initial: 5, min: 0, max: 5 },
    { key: 'loss', label: 'Still escaping', kind: 'number', initial: 14, suffix: 'm³/h', min: 0 },
    { key: 'digs', label: 'Digs left', kind: 'number', initial: 2, min: 0 },
    { key: 'street', label: 'Street’s patience', kind: 'number', initial: 3, min: 0, max: 5 },
  ],
  junctions: [
    {
      id: 'ls-1',
      title: 'The night line',
      body: `At one in the morning a town should be using almost no water. A few cisterns fill, someone runs a bath after a late
        shift, and the meter at the edge of the district settles to a low, flat line. Tonight the line sits fourteen cubic
        metres an hour too high. Nothing is showing on the surface, so the water has found a drain or a gravel bed and is
        leaving quietly.

        There are eleven hundred properties and nine miles of main. You have Dil in the second van, a digging crew on call and
        a listening stick: a steel rod with an earpiece, not much changed in a century. At six the town gets up, the taps open
        and every small sound you need is buried.

        You can shut streets off one at a time and watch the meter for a drop. You can walk and listen at every fitting. Or
        you can turn down the pressure across the district, which slows any leak at once and also makes it harder to hear.`,
      options: [
        {
          label: 'Shut the streets off in turn and watch the meter',
          outcome: `By the ninth valve the line falls off a ledge. The leak is in Weir Street or Tanner’s Lane. You have narrowed
            nine miles to four hundred yards, and woken some old iron in the process.`,
          to: 'ls-2',
          split: 71,
          change: { hours: -1 },
        },
        {
          label: 'Walk it, listening at every stop tap and hydrant',
          outcome: `Nobody loses a drop and nobody wakes. It is slow, cold work. When you do hear something at the bottom of
            Tanner’s Lane, most of the night has gone.`,
          to: 'ls-3',
          split: 64,
          change: { hours: -3, street: 1 },
        },
        {
          label: 'Turn the pressure down first, then start looking',
          outcome: `The loss drops by a third in ten minutes. So does the sound. You and Dil stand on the same hydrant and
            disagree about whether there is anything to hear, and it takes an hour to settle on Tanner’s Lane.`,
          to: 'ls-3',
          split: 45,
          change: { hours: -2, loss: -5 },
        },
      ],
    },
    {
      id: 'ls-2',
      title: 'Brown water',
      body: `The valve at the top of Weir Street had not been turned for years. It moved in jerks, and each jerk shook rust from
        the inside of the main. The street is now shut off, and whatever is standing in its pipes is the colour of tea.

        Control rings. A man at number 31 dialyses at home overnight. His machine has lost its supply and stopped itself, as it
        is built to. He is safe, and he is off treatment. The list of customers who must be warned before a shut-off was a
        month old, and he was not on it.

        Your test needs the street closed for twenty more minutes to tell Weir Street from Tanner’s Lane. Open the valve now
        and the reading is worthless. Open it without flushing and the first thing through the pipe is rust, which is no use to
        a dialysis machine either. Flushing properly means running a hydrant into the gutter for most of an hour.`,
      options: [
        {
          label: 'Open the valve and flush the street until it runs clear',
          outcome: `You stand in the noise of the hydrant with a jar and a torch, holding water up to the light. At the fourth
            jar it is clear. He restarts his treatment. You never get the reading, so you will have to use your ears.`,
          to: 'ls-3',
          split: 88,
          change: { hours: -1, street: 1 },
        },
        {
          label: 'Hold it shut for twenty minutes and go to his door yourself',
          outcome: `He is in a dressing gown and polite about it, which is worse. You explain, he telephones his renal nurse, and
            between them they agree to cut tonight’s session short. The reading is unambiguous: Tanner’s Lane.`,
          to: 'ls-3',
          split: 52,
          change: { hours: -1, street: -1 },
        },
        {
          label: 'Open the valve, ask him to wait for clear water and move on',
          outcome: `It clears by itself in about two hours. He sits up and watches the tap. Two neighbours find brown water in the
            kettle and photograph it.`,
          to: 'ls-3',
          split: 31,
          change: { street: -2 },
        },
      ],
      links: [ref('bs-4')],
    },
    {
      id: 'ls-3',
      title: 'Two sounds',
      body: `Tanner’s Lane is short and steep. With the stick on the stop tap outside the chemist’s you hear a hiss, steady as a
        gas ring. Forty paces down, by the garden wall of number 8, there is something lower, more of a thud than a note, and
        it comes and goes.

        Dil sets a sensor at each end of the lane and the correlator compares when the noise reaches each one. It puts the leak
        twenty-three metres from the top, give or take one, which is the chemist’s. That sum depends on knowing what the pipe is
        made of. The map says iron all the way. But there is a square of newer tarmac by number 8, about the size of a plastic
        repair, and plastic swallows sound. If someone mended this main and never told the map, the machine is confidently
        wrong.

        Each hole costs a crew, a permit and a road plate. You are allowed two.`,
      options: [
        {
          label: 'Dig where the correlator says',
          outcome: `The crew break the surface outside the chemist’s. A metre down there is a sound iron main, bone dry, humming
            with a noise it has carried from somewhere else.`,
          to: 'ls-4',
          split: 58,
          change: { hours: -1, digs: -1 },
        },
        {
          label: 'Dig by number 8, where your ear says',
          outcome: `The foreman asks what the machine said, and writes down your answer. Two feet from the wall the spoil turns
            from brown to grey, then to running water.`,
          to: 'ls-5',
          split: 79,
          change: { hours: -1, digs: -1 },
        },
        {
          label: 'Drill a line of narrow test holes before committing',
          outcome: `You sweep for cables, then sink a steel bar every two metres and listen down each hole. It takes an hour and
            a half. The seventh comes up wet.`,
          to: 'ls-5',
          split: 43,
          change: { hours: -2 },
          requires: [{ key: 'hours', op: 'gte', value: 3 }],
        },
      ],
    },
    {
      id: 'ls-4',
      title: 'A dry hole',
      body: `There is a particular silence around a dry hole. The foreman leans on his shovel and does not say anything, and Dil
        finds something to do in the van. One dig is left.

        A woman comes out of the house beside the chemist’s with a coat over her nightdress. She is not angry. She wants to know
        if this is about her cellar. It has been damp since before Christmas, and she has been moving boxes up the stairs one at
        a time.

        It may be the leak. Water runs downhill and along trenches and turns up in places that surprise people. It may also be a
        failing joint on her own supply pipe, in which case it is hers to mend at her own cost, and you will be the one who
        told her. Or it may be a damp cellar. Looking properly takes time you were going to spend on the thud by number 8. You
        could also stop here, leave the pressure turned down and hand a tidy half-answer to the day shift.`,
      options: [
        {
          label: 'Go down and look at the cellar',
          outcome: `The wall is wet to the height of your knee and the wet has a direction. It is coming from the uphill side of
            number 8. She holds the torch while you mark the line in chalk, and thanks you for believing her.`,
          to: 'ls-5',
          split: 66,
          change: { hours: -1, street: 1 },
        },
        {
          label: 'Promise her a visit and use the last dig by number 8',
          outcome: `You write her number on your hand because the job sheet is wet. The second hole fills before the crew have
            finished opening it.`,
          to: 'ls-5',
          split: 61,
          change: { hours: -1, digs: -1 },
        },
        {
          label: 'Stop, keep the pressure low and hand over to the day shift',
          outcome: `You plate the hole and write it up. Upstairs flats at the top of the hill will have thin showers until
            someone finds it. The leak goes on, more slowly.`,
          to: 'ls-6',
          split: 22,
          change: { loss: -3, street: -1 },
        },
      ],
    },
    {
      id: 'ls-5',
      title: 'Whose pipe',
      body: `It is a clean break and a good one: a fan of clear water where an old lead pipe meets the stop tap for number 8. You
        could mend it in forty minutes with what is on the van.

        The trouble is where it is. The company looks after everything up to the boundary. Past it, the pipe belongs to the
        house. This joint is on the garden side of the wall by about the length of your hand.

        The owner is in his eighties and has come out with a tray of tea. He has no cover for this and says so without being
        asked. There is a scheme for one free repair, which the office approves in about ten working days, and until then the
        water keeps going. A private plumber might come tomorrow and might charge him nine hundred pounds.

        The crew are here and the hole is open. Dil says, to nobody in particular, that a hand’s width is hard to measure in the
        dark.`,
      options: [
        {
          label: 'Mend it now and record it as the company’s side',
          outcome: `The fan of water folds up and stops, and the lane goes quiet. On the sheet you write ‘at boundary’. Nobody
            will ever check. You notice that you have thought about that.`,
          to: 'ls-6',
          split: 74,
          change: { hours: -1, loss: -11, street: 1 },
        },
        {
          label: 'Mend it now and record exactly where it was',
          outcome: `The water stops. The sheet says ‘customer side, 0.15 m, repaired without authority’. Someone in an office will
            have to decide whether to bill him, and whether to have a word with you.`,
          to: 'ls-6',
          split: 81,
          change: { hours: -1, loss: -11 },
        },
        {
          label: 'Turn him off, run a hose from next door and use the scheme',
          outcome: `The stop tap closes and the leak dies with his supply. His neighbour, woken, agrees to a hose through the
            hedge. It is all correct. He asks whether he may still flush.`,
          to: 'ls-6',
          split: 29,
          change: { loss: -11, street: -1 },
        },
      ],
      links: [ref('bs-6')],
    },
    {
      id: 'ls-6',
      title: 'The morning sheet',
      body: `Kitchen lights are coming on up the hill. You sit in the van with the heater going and the job sheet on the wheel.

        Two things are true. Whatever you have and have not mended, the night line will not come back to where it should be:
        there is a second, smaller loss somewhere that you never got near. And the map is wrong. Someone replaced part of this
        main in plastic and did not record it, and the next person to trust the drawing will dig where the machine tells them.

        The region counts jobs. A closed one is a find and goes on the board. An open one is a query. If you report the map, the
        lane is flagged for survey and the job stays open under your name, perhaps for months. You did not see the whole repair,
        only the edges of its tarmac, so you could not swear to where the plastic begins.

        There is one box for ‘status’ and one for ‘remarks’, and the remarks box is the size of a stamp.`,
      options: [
        {
          label: 'Close the job and tell the mapping team in person',
          outcome: `You catch someone from mapping at half past eight. She says to put it in writing. You mean to. Four months
            later another crew opens a dry hole outside the chemist’s.`,
          to: null,
          split: 47,
        },
        {
          label: 'Leave it open and report the map as wrong',
          outcome: `Your name sits at the top of the overdue list until May, when two people with a ground radar confirm sixty
            metres of unrecorded plastic. The second leak turns up in the same week, at the far end of it.`,
          to: null,
          split: 83,
          change: { loss: -2 },
        },
        {
          label: 'Close it, and redraw the map yourself from what you saw',
          outcome: `You sketch the plastic where you believe it starts. It is a good guess, and it goes into the system looking
            exactly like a fact. It is out by nine metres.`,
          to: null,
          split: 36,
        },
      ],
      links: [ref('sc-6')],
    },
  ],
});
