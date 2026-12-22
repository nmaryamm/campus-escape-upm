/**
 * Conversation text for Aina, Pak Mat and Daniel.
 *
 * Each scene is a set of nodes. An option either moves to another node (`next`)
 * or makes a story choice (`choice`). A choice leads to the node with the same
 * name, which ends the conversation. The effects live in shared/storyRules.js.
 */
import {
  AINA_ARRIVES,
  AINA_STOPS_CALLING,
  isAinaWaiting,
  isChoiceUnlocked,
} from '../../shared/storyRules.js';

const PAK_MAT_DECISION = [
  { text: 'I fell asleep in Lab B, and the door locked by itself.', choice: 'truth' },
  {
    text: 'What happened to Daniel Hakim?',
    choice: 'ask_1998',
    lockedHint: 'You do not know enough about 1998 yet',
  },
  { text: "I'm a technician. I'm here for the servers.", choice: 'lie' },
];

export const DIALOGUES = {
  aina_call: {
    speaker: 'Aina',
    setting: 'Phone call',
    accent: '#38bdf8',
    nodes: {
      start: {
        lines: ['Finally! I have called you four times. Why does your location still say Block B?'],
        options: [
          { text: 'I fell asleep in the lab. The door locked by itself.', next: 'worried' },
          { text: 'Why are you still awake?', next: 'awake' },
        ],
      },
      awake: {
        lines: [
          'Because at 11:58 you sent me "1998". Eleven times in a row.',
          "That wasn't you, was it?",
        ],
        options: [{ text: 'No. I was asleep.', next: 'worried' }],
      },
      worried: {
        lines: [
          'Okay. Okay. Pak Mat is on patrol and the gates are shut until six.',
          'Tell me what you need.',
        ],
        options: [
          { text: 'Can you drive here? Meet me at the back fence.', choice: 'meet_fence' },
          { text: 'Look up 1998 for me. Something happened in this lab.', choice: 'research' },
          { text: "I'm fine. Go back to sleep.", choice: 'alone' },
        ],
      },
      meet_fence: {
        lines: [
          'My brother has the car, so give me until 3:00 AM. Back fence, west side, headlights off.',
          "Don't climb out before I get there. I don't like that road.",
        ],
        effect: 'Aina will wait at the Back Fence from 3:00 AM. Leave that way with her for a safe escape.',
      },
      research: {
        lines: [
          'Give me a second... here. October 1998. A final-year student, Daniel Hakim, was working late in Lab B. He never signed out.',
          "The guard on duty that night was Pak Mat. Ask him. It also says a backup disk was left in the crates beside the Cafeteria.",
        ],
        effect: 'You can now ask Pak Mat about Daniel.',
      },
      alone: {
        lines: ['You are a terrible liar. Fine. Text me when you get home.', "I'm leaving my phone on anyway."],
        effect: 'Nobody outside campus knows you need help.',
      },
    },
  },

  pak_mat: {
    speaker: 'Pak Mat',
    setting: 'Senior guard · On patrol',
    accent: '#f59e0b',
    nodes: {
      start: {
        lines: ['Eh! Stop there. Who is that?', 'An FSKTM student. Do you know what time it is?'],
        options: [
          { text: "Sorry, Pak Mat. Please don't report me.", next: 'report' },
          { text: 'You look scared, Pak Mat.', next: 'scared' },
        ],
      },
      report: {
        lines: ['I have to write something down. So give me a reason, and think before you answer.'],
        options: PAK_MAT_DECISION,
      },
      scared: {
        lines: [
          'I have walked this campus since 1998. I know every sound it makes.',
          'Tonight it is making one I hoped I would never hear again. So. Why are you here?',
        ],
        options: PAK_MAT_DECISION,
      },
      truth: {
        lines: [
          'By itself. On a night like this, I believe you.',
          'Go on. I never saw you. And stay out of that Server Room unless you are carrying the old disk. If the door shuts on you, shout. I still have a key.',
        ],
        effect:
          'Pak Mat will no longer chase you. If the Server Room locks you in, he will let you out once.',
      },
      ask_1998: {
        lines: [
          '...Where did you hear that name?',
          'I did the last round that night. I heard knocking from Lab B and told myself it was the storm. I locked up and went home. In the morning there was only his bag.',
          'If he can still hear anyone, tell him I came back. Every night since, I came back. Go on, dik. I will not stop you.',
        ],
        effect:
          'Pak Mat will no longer chase you, and will let you out of the Server Room once. You can carry his message to Daniel.',
      },
      lie: {
        lines: [
          'A technician. At this hour, with no pass, and keyboard marks on your face.',
          'All posts, this is Post A. Unknown person on campus. Keep your eyes open.',
        ],
        effect: 'Every guard is on alert. They see further and run faster.',
      },
    },
  },

  daniel_terminal: {
    speaker: 'Unknown user',
    setting: '1998 terminal · Server Room',
    accent: '#34d399',
    terminal: true,
    nodes: {
      start: {
        lines: ['> HELLO, DESK 4.', '> YOU TOOK THE KEYCARD. THEY ALWAYS TAKE THE KEYCARD.'],
        options: [
          { text: 'Who is this?', next: 'who' },
          { text: 'What is following me out there?', next: 'phantom' },
        ],
      },
      who: {
        lines: ['> DANIEL HAKIM. 980417. FINAL YEAR.', '> I ONLY NEEDED ONE MORE HOUR.'],
        options: [{ text: 'What do you want from me?', next: 'request' }],
      },
      phantom: {
        lines: ['> THE PART OF ME THAT IS STILL KNOCKING ON THE LAB DOOR.', '> I AM DANIEL.'],
        options: [{ text: 'What do you want from me, Daniel?', next: 'request' }],
      },
      request: {
        lines: [
          '> MY PROJECT STOPPED AT 99%. IT NEEDS FIVE PIECES AND THE TERMINAL UNDER THE CLOCK TOWER.',
          '> WILL YOU FINISH IT? OR WILL YOU LEAVE, LIKE EVERYONE ELSE?',
        ],
        options: [
          { text: "I'll finish it. I promise.", choice: 'promise' },
          { text: "I'm not your courier. Let me go.", choice: 'refuse' },
          {
            text: 'Pak Mat heard you knocking. He came back every night.',
            choice: 'forgive',
            lockedHint: 'Someone else on campus knows more about that night',
          },
        ],
      },
      promise: {
        lines: [
          '> THEN I WILL STOP FOLLOWING YOU.',
          '> PLEASE DO NOT WALK OUT OF THE GATE FIRST. SOMEONE DID THAT ONCE.',
        ],
        effect:
          'The Phantom will leave you alone. Bring all 5 items to the Clock Tower. Leaving campus first breaks your promise.',
      },
      refuse: {
        lines: ['> I KNOCKED FOR SIX HOURS.', '> NOW I WILL KNOCK FOR YOU.'],
        effect: 'The Phantom is angry and moves faster.',
      },
      forgive: {
        lines: [
          '> HE CAME BACK?',
          '> ALL THIS TIME I THOUGHT NOBODY HEARD ME.',
          '> TELL HIM THE DOOR IS OPEN NOW. GO HOME, DESK 4.',
        ],
        effect: 'The Phantom is gone. Every way out of campus is safe now.',
      },
    },
  },
};

/** True while this conversation can be started in the current run. */
export function isSceneAvailable(sceneId, state) {
  if (state.mode !== 'story' || state.choices[sceneId]) return false;
  if (sceneId === 'aina_call') return state.labDoorUnlocked && state.minutesElapsed < AINA_STOPS_CALLING;
  if (sceneId === 'pak_mat') return state.labDoorUnlocked;
  return state.serverDoorUnlocked && state.hasKeycard;
}

export function isOptionUnlocked(option, state) {
  return (
    !option.choice ||
    isChoiceUnlocked(option.choice, state.choices, state.collectibles.includes('col_student_id'))
  );
}

/** A last warning before the player leaves in a way that goes against an earlier choice. */
export function getExitWarning(exit, choices, minutes) {
  if (choices.daniel_terminal === 'promise') {
    return 'You promised Daniel you would finish his project first. Interact again to leave anyway.';
  }
  if (
    exit === 'back_fence' &&
    choices.aina_call === 'meet_fence' &&
    choices.daniel_terminal !== 'forgive' &&
    !isAinaWaiting(choices, minutes)
  ) {
    return 'Aina will not be here until 3:00 AM. Interact again to climb out alone.';
  }
  return null;
}

/** Short reminders shown under the main objective. */
export function getSideObjectives(state) {
  if (state.mode !== 'story' || !state.labDoorUnlocked) return [];
  const { choices } = state;
  const list = [];
  if (choices.daniel_terminal === 'promise') {
    list.push(`Your promise: take all 5 items (${state.collectibles.length}/5) to the Clock Tower before you leave.`);
  }
  if (isSceneAvailable('daniel_terminal', state)) list.push('The old terminal in the Server Room is on. Read it.');
  if (choices.aina_call === 'meet_fence') {
    list.push(
      isAinaWaiting(choices, state.minutesElapsed)
        ? 'Aina is waiting at the Back Fence (West).'
        : 'Aina reaches the Back Fence (West) at 3:00 AM.'
    );
  }
  if (isSceneAvailable('pak_mat', state)) list.push('Optional: speak to Pak Mat (white dot on the radar).');
  return list;
}

/** One line per character for the ending screen, showing what each choice led to. */
export function getAftermath({ choices, activeEnding, exit, endingVariant, minutesElapsed }) {
  const aina = {
    meet_fence:
      exit === 'back_fence' && isAinaWaiting(choices, minutesElapsed)
        ? 'You asked for help, and Aina drove across the city at 3:00 AM to give it.'
        : minutesElapsed < AINA_ARRIVES
        ? 'Aina was still on the road when your night ended. She drove all that way for nothing.'
        : 'Aina waited at the back fence until sunrise. You never came.',
    research: 'Aina spent the night reading about Daniel Hakim. She will not forget his name either.',
    alone:
      activeEnding === 'locked_in'
        ? 'You told Aina you were fine, so nobody came looking.'
        : 'You told Aina you were fine. She left her phone on all night, just in case.',
  };
  const pakMat = {
    truth: 'You told Pak Mat the truth. Your name never appeared in his report.',
    ask_1998: 'You asked Pak Mat about 1998. After twenty-eight years, he finally said it out loud.',
    lie: 'You lied to Pak Mat. A disciplinary letter is waiting for you at the faculty office.',
  };
  const promiseResult = {
    submit: 'You promised Daniel you would finish his project, and you did.',
    purge: 'You promised Daniel you would finish his project. Then you erased it.',
  };
  const daniel = {
    promise:
      promiseResult[activeEnding === 'the_lost_batch' ? endingVariant : null] ??
      'You promised Daniel you would finish his project. He is still waiting.',
    refuse:
      endingVariant === 'submit'
        ? 'You told Daniel no, then finished his project anyway.'
        : 'You refused to help Daniel. The knocking has not stopped.',
    forgive: "You gave Daniel Pak Mat's message. It was all he had been waiting for.",
  };
  return [
    { name: 'Aina', text: aina[choices.aina_call] ?? 'You never answered when Aina called.' },
    { name: 'Pak Mat', text: pakMat[choices.pak_mat] ?? 'You never spoke to Pak Mat. He had something to tell you.' },
    { name: 'Daniel', text: daniel[choices.daniel_terminal] ?? 'You never answered the terminal in the Server Room.' },
  ];
}
