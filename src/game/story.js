/**
 * Handcrafted narrative catalog for Campus Escape UPM: After Dark - "Project Nocturne (1998)".
 * Contains Prologue slides, Relic lore dossiers, World Notice logs, Landmark triggers,
 * live SMS notifications, PA broadcasts, Clock Tower final choice, and enriched ending epilogues.
 */

export const PROLOGUE_SLIDES = [
  {
    stamp: '11:58 PM · FSKTM COMPUTER LAB B',
    title: 'One Last Compile Before Midnight',
    body: 'The monsoon rain hammers the concrete louvers outside Faculty of Computer Science. Everyone else left hours ago. Only the pale hum of your monitor—and a stubborn final-year project bug—kept you asleep at Desk 4.',
    quote: 'Aina sent a text at 11:42 PM: "Bro, Pak Mat is locking Block B early tonight. Don’t stay past midnight."',
    accent: '#38bdf8',
  },
  {
    stamp: '11:59 PM · CAMPUS POWER SURGE',
    title: 'The Lights Went Out. The Locks Clicked.',
    body: 'A deep thud rolled across the hallway. Every monitor flashed amber static—printing a timestamp from October 1998—before the magnetic exit door slammed shut behind you.',
    quote: 'A single buzzing message hit your phone from an unknown number: "Bring the backup disk before 6:00 AM. Don’t enter the Server Room empty-handed."',
    accent: '#f59e0b',
  },
  {
    stamp: '12:00 AM · 10% BATTERY REMAINING',
    title: 'Escape Before Dawn',
    body: 'You jolt awake alone inside the darkened lab. Security guards patrol outside, the campus gates are sealed until 6:00 AM, and something older than the building is waiting beneath the Clock Tower.',
    quote: 'Check the Whiteboard (E), unlock the Instructor PC, and follow the remnants of Batch ’98.',
    accent: '#ef4444',
  },
];

export const RELIC_LORE = {
  col_student_id: {
    id: 'col_student_id',
    stamp: 'ARTIFACT 01 · RECOVERED 1998',
    title: '1998 Student ID Card',
    subtitle: 'Daniel Hakim bin Rashid · Matric #980417',
    location: 'FSKTM Computer Lab',
    accent: '#38bdf8',
    excerpt:
      'Tucked behind the dusty back wall of Lab B. The photo is faded blue from fluorescent light, stamped "Batch 1998 — Computer Science." On the reverse, hurried red ballpoint reads: "IF THE POWER DROPS, DO NOT TRUST THE PA SPEAKER."',
    hint: 'Daniel never checked out of Block B on the night of October 14, 1998.',
  },
  col_floppy_disk: {
    id: 'col_floppy_disk',
    stamp: 'ARTIFACT 02 · SUBMISSION BACKUP',
    title: 'Old Floppy Disk',
    subtitle: '3.5" Magnetic Disk · Label: FYP_FINAL_V3.BAK',
    location: 'Cafeteria Maintenance Crate',
    accent: '#f59e0b',
    excerpt:
      'Wrapped tightly inside a weathered plastic bag beneath the cafeteria crates. Attached is a stained napkin note: "Grabbed teh tarik before the upload finished. If the lights fail, bring this disk to the Server Room so the system lets you out."',
    hint: 'Carrying this disk disarms the Server Room lockdown trap!',
  },
  col_convocation_photo: {
    id: 'col_convocation_photo',
    stamp: 'ARTIFACT 03 · PERSONAL MEMORY',
    title: 'Faded Convocation Photo',
    subtitle: 'Campus Lake Bridge · October 1998',
    location: 'Campus Lake Bridge',
    accent: '#14b8a6',
    excerpt:
      'Four smiling students standing on the wooden bridge at twilight, holding rolled thesis binders. One face on the far right is circled gently in silver ink beside the words: "Daniel missed the rehearsal. We waited at the bridge until midnight."',
    hint: 'Even after twenty-eight years, the lake still feels strangely quiet at night.',
  },
  col_library_card: {
    id: 'col_library_card',
    stamp: 'ARTIFACT 04 · BORROWER RECORD',
    title: '1998 Library Card',
    subtitle: 'Perpustakaan Sultan Abdul Samad · Overdue Log',
    location: 'University Library Porch',
    accent: '#a855f7',
    excerpt:
      'Found resting on the brick colonnade steps. Every checkout line between August and October 1998 lists a single title: "Fault-Tolerant Distributed Archives" — followed by a handwritten margin note: "Clock Tower basement holds the offline master terminal."',
    hint: 'All five 1998 artifacts together unlock the sealed chamber beneath the Clock Tower.',
  },
  col_handwritten_note: {
    id: 'col_handwritten_note',
    stamp: 'ARTIFACT 05 · FINAL MESSAGE',
    title: 'Handwritten Note',
    subtitle: 'Torn Lab Notebook Page · 11:57 PM',
    location: 'FCS Server Room',
    accent: '#ef4444',
    excerpt:
      '"To whoever wakes up in Lab B after midnight—I only wanted to finish Project Nocturne before morning. My loop got stuck in the campus PA and gate relays. Bring all five pieces beneath the Clock Tower and decide: finish my upload, or erase me for good."',
    hint: 'You now have the truth of Batch ’98. Check the Clock Tower door—or escape via the Main Gate.',
  },
};

export const WORLD_NOTICES = {
  aina_memo: {
    id: 'aina_memo',
    stamp: 'CAMPUS MEMO · DESK 4',
    title: "Aina's Sticky Note",
    subtitle: 'Course Mate · Tonight, 11:40 PM',
    accent: '#38bdf8',
    body: [
      'Left my jacket by the door because Pak Mat looked nervous tonight. He kept muttering about the old 1998 power breaker tripping again whenever the October rain gets heavy.',
      'If you finish your code late, DO NOT wander into the Server Room alone. I swear I heard typing from behind that steel door even when the room was empty.',
    ],
  },
  clock_plaque: {
    id: 'clock_plaque',
    stamp: 'MEMORIAL PLAQUE · 1998',
    title: 'Main Hall Clock Tower Dedication',
    subtitle: 'Sealed Maintenance Chamber',
    accent: '#fbbf24',
    body: [
      'Beneath this tower stood the original 1998 university telemetry archive used by final-year engineering and computing cohorts.',
      'Following an unexplained midnight surge on 14 October 1998, the chamber door was bolted shut and tied to five physical verification keys scattered across campus.',
      'Smallest brass engraving below: "5/5 — For Daniel Hakim, whose bell never rang."',
    ],
  },
  guardhouse_log: {
    id: 'guardhouse_log',
    stamp: 'SECURITY SHIFT LOG · MAIN GATE',
    title: "Pak Mat's Night Notebook",
    subtitle: 'Senior Guard · Post A (1998–Present)',
    accent: '#f59e0b',
    body: [
      '00:05 AM — Gate boom locked automatically. Power flicker near FSKTM again. Same exact pattern as ’98.',
      '01:12 AM — Heard the Clock Tower PA crackle softly with a boy’s voice asking for a floppy disk. Told Razak and Lim to stay sharp near the Main Hall.',
      'If a student actually finds the Faculty Keycard in Block B, let them out fast before 6:00 AM.',
    ],
  },
  lib_ledger: {
    id: 'lib_ledger',
    stamp: 'LIBRARY ARCHIVE · OCT 1998',
    title: 'Midnight Checkout Ledger',
    subtitle: 'Circulation Desk · Ground Floor',
    accent: '#14b8a6',
    body: [
      'Between 1 and 14 October 1998, Daniel Hakim (#980417) checked out the same three server recovery manuals fourteen nights in a row.',
      'The final entry—dated 14 Oct, 11:18 PM—is smudged with rainwater and ends with: "Took key copy for upper Restricted Stacks. If I miss tomorrow’s demo, check the bench upstairs."',
    ],
  },
  lib_upper_memo: {
    id: 'lib_upper_memo',
    stamp: 'RESTRICTED STACKS · 2ND FLOOR',
    title: 'Librarian’s Incident Memo',
    subtitle: 'Private Study Desk · Mezzanine',
    accent: '#a855f7',
    body: [
      'CONFIDENTIAL (15 Oct 1998): After last night’s power trip, the Clock Tower telemetry beacon began pinging the Library reading lamps every minute on the hour.',
      'Students are advised not to stay alone on the upper mezzanine after 11:30 PM. Use the wooden study booths if security sweeps the lower hall.',
    ],
  },
  lecture_draft: {
    id: 'lecture_draft',
    stamp: 'SEMINAR GALLERY · 2ND FLOOR',
    title: 'Project Nocturne Draft Proposal',
    subtitle: 'Dewan Kuliah · Batch ’98',
    accent: '#38bdf8',
    body: [
      'Team Members: Daniel Hakim, Farid, Mei Ling. Objective: Build an autonomous campus backup daemon that refuses to power down until morning verification completes.',
      'Red marginalia in shaky ink: "The daemon latched onto the magnetic door relays. It thinks every midnight since ’98 is still October 14."',
    ],
  },
  cafe_receipt: {
    id: 'cafe_receipt',
    stamp: 'KAFETERIA · OCT 14, 1998 · 10:52 PM',
    title: 'Mak Cik’s Midnight Receipt',
    subtitle: 'Warung Teh Tarik Counter',
    accent: '#f59e0b',
    body: [
      'Order: 1x Teh Tarik Kurang Manis, 1x Roti Bakar — RM 2.40. Hand-scribbled on the back: "Wait for me at the wooden bridge at midnight! Putting the backup floppy inside the supply crate in the corner so it stays dry."',
      'Faint coffee ring stains the corner right beside a tiny sketched arrow pointing to the crates in the southeast corner.',
    ],
  },
};

export const LANDMARK_ZONES = [
  {
    id: 'zone_library',
    x: 52,
    z: -45,
    radius: 17,
    sender: 'Unknown (1998)',
    message: 'Check the Library brick porch. My overdue card is still sitting where I dropped it.',
  },
  {
    id: 'zone_main_hall',
    x: 0,
    z: -68,
    radius: 16,
    sender: 'Campus Archive',
    message: 'You are beneath the Clock Tower. Five 1998 artifacts unseal the hidden terminal below.',
  },
  {
    id: 'zone_lake',
    x: 88,
    z: -4,
    radius: 18,
    sender: 'Unknown (1998)',
    message: 'We always met on this bridge after night labs. Look closely near the middle planks.',
  },
  {
    id: 'zone_cafe',
    x: 50,
    z: 36,
    radius: 16,
    sender: 'Pak Mat (Security)',
    message: 'Careful around the Cafeteria crates. Something metallic has been glinting there since the storm.',
  },
  {
    id: 'zone_lecture',
    x: -58,
    z: 34,
    radius: 18,
    sender: 'Aina',
    message: 'Hey, are you still at UPM?! Saw a green emergency power bank left outside the Lecture Hall!',
  },
  {
    id: 'zone_sports',
    x: -82,
    z: 88,
    radius: 24,
    sender: 'Pak Mat (Security)',
    message: 'Sports field floodlights stay on all night. Good place to catch your breath away from patrol cones.',
  },
];

export const CLOCK_TERMINAL_CHOICE = {
  stamp: 'OFFLINE MASTER TERMINAL · OCT 14, 1998 · 11:59 PM',
  title: 'Project Nocturne — Final Prompt',
  logLines: [
    '> MOUNTING 5/5 VERIFICATION ARTIFACTS... OK',
    '> USER DETECTED: DANIEL HAKIM (#980417)',
    '> STATUS: SUBMISSION HALTED FOR 28 YEARS',
    '> LAST UNSENT NOTE: "If I finish tonight, maybe the campus can finally sleep."',
  ],
  submitLabel: 'Complete Submission (Help Batch ’98)',
  submitDesc: 'Upload FYP_FINAL_V3.BAK and let Daniel finish his degree in peace.',
  purgeLabel: 'Purge Corrupted Loop (Erase 1998)',
  purgeDesc: 'Wipe the master server loop forever so no future student gets trapped.',
};

export const ENRICHED_ENDING_VARIANTS = {
  morning_light: {
    description:
      'You swipe the Faculty Keycard and the Main Gate boom rises with a warm metallic sigh. Behind you, one by one, the campus lights stop flickering.',
    epilogue:
      'You step onto the main avenue just as early buses pull past the roundabout. Checking your phone, the midnight texts are gone—only a receipt remains: "CHECK-OUT COMPLETE · 2 BADGES RECORDED."',
  },
  morning_light_aina: {
    description:
      'A car waits on the dark road with its headlights off. Aina leans across and throws the passenger door open before your feet touch the ground. "Get in. Don’t look back at the fence. Just get in."',
    epilogue:
      'She drives for ten minutes before either of you speaks. Over roti canai at a 24-hour mamak, you tell her everything, and she believes all of it. Your phone stays silent until morning.',
  },
  morning_light_fence: {
    description:
      'You climb the back fence without hurrying. Nothing follows you. Somewhere behind you a door that has been shut since 1998 swings open, and stays open.',
    epilogue:
      'You walk home along the empty road. When your phone buzzes, it is an unknown number, one last time: "Goodnight, Desk 4."',
  },
  locked_in: {
    description:
      'Either 6:00 AM struck with the campus still sealed, or you stepped into the Server Room after the PA call without Daniel’s 1998 backup disk. Every magnetic lock across Block B snaps shut in unison.',
    epilogue:
      'Your phone dims to 0%. Across the glass rack door, an amber terminal blinks slowly: "PROJECT NOCTURNE — COURIER #2 REGISTERED." Outside, the streetlamps die one by one.',
  },
  who_was_that: {
    description:
      'Breathless, you vault the rusted back fence onto the dark road beyond campus. The howling static fades behind the rain trees, replaced by the quiet hum of distant highway lamps.',
    epilogue:
      'On your final 1% battery, an unknown number sends a surveillance photo of Desk 4 from 11:58 PM: you, asleep over your keyboard. Underneath it is a single line.',
    phoneQuote: 'You ran before hearing my side. See you tomorrow night.',
  },
  who_was_that_promise: {
    description:
      'You are outside. Nobody stopped you, and that is the worst part. Behind you, every screen in Block B lights up green at the same moment, showing the same number: 99%.',
    epilogue:
      'You are almost home when your phone wakes at 1% battery. An unknown number sends a photo of Desk 4 from 11:58 PM, with you asleep over your keyboard. Underneath it is a single line.',
    phoneQuote: 'You promised. I will see you tomorrow night.',
  },
  the_lost_batch_submit: {
    description:
      'You insert Daniel Hakim’s floppy disk and press ENTER. Cooling fans spin up gently beneath the Clock Tower as decades of stalled logs cascade into green text: "FYP_FINAL_V3.BAK — SUBMISSION COMPLETE."',
    epilogue:
      'The heavy midnight fog lifts instantly. Above you, the Clock Tower bell chimes softly once—clear and warm for the first time since 1998. Through the fading PA speaker comes a whisper like a sigh: "Thank you… my graduation can finally begin." Every gate across UPM unlocks into dawn.',
  },
  the_lost_batch_purge: {
    description:
      'Your finger hovers, then presses PURGE. Crimson sparks hiss inside the ancient chassis as Project Nocturne dissolves into silent blank sectors. The haunting red shimmer vanishes across the campus corridors.',
    epilogue:
      'The gates roll open into cool blue morning air—safe forever for future batches. Yet as you glance back at the Main Hall Clock Tower, the painted plaque beneath it looks faintly worn away, as if 1998 never existed at all.',
  },
};

export const NPC_DIALOGUES = {
  librarian: {
    id: 'librarian',
    name: 'Puan Rahmah',
    role: 'Night Librarian · Library Desk',
    accent: '#5eead4',
    greeting:
      'Waalaikumussalam, still studying this late? Keep your voice down after midnight—the guards check outside, and the 1998 archive still hums upstairs.',
    topics: [
      {
        id: 'lib_archives',
        label: '1998 Archives',
        reply:
          'Daniel Hakim (#980417) rushed out during the October ’98 blackout and dropped his overdue Library Card right on our brick porch outside. Check the checkout ledger on this desk too.',
        clueId: 'npc_librarian_archives',
      },
      {
        id: 'lib_2f',
        label: '2nd Floor Stacks',
        reply:
          'Take the timber stairs along the north wall to the Restricted Stacks. There is an old librarian memo on the desk and a quiet archive locker if you need to hide and catch your breath.',
        clueId: 'npc_librarian_2f',
      },
      {
        id: 'lib_charger',
        label: 'Low Battery Help',
        reply:
          'Plug into the green wall outlet along our south wall for +3% emergency charge. Turn off your torch (F) whenever you hide—it keeps your heart steadier and saves battery.',
        clueId: null,
      },
    ],
  },
  lecturer: {
    id: 'lecturer',
    name: 'Dr. Faizal',
    role: 'Senior Lecturer · Lecture Hall',
    accent: '#7dd3fc',
    greeting:
      'Ah, you missed the last bus too? I stayed behind updating the CS301 slides. If you are trying to open the Server Room, pay attention to the binary racks.',
    topics: [
      {
        id: 'lec_binary',
        label: 'Binary Keypad Hint',
        // The racks are different in every game
        reply: ({ racks }) => {
          const [a, b] = racks.map((n) => n.toString(2).padStart(4, '0'));
          return `Four bits per rack! Rack A shows ${racks[0]} (${a} in binary) and Rack B shows ${racks[1]} (${b} in binary). Put them together cleanly: ${[...a, ...b].join('-')}. Just grab the Cafeteria floppy disk first!`;
        },
        clueId: 'npc_lecturer_binary',
      },
      {
        id: 'lec_nocturne',
        label: 'Project Nocturne ’98',
        reply:
          'The university officially shelved Daniel’s final-year project after the power surge. Yet the old projector still flickers his diagram every night at midnight. My rough draft is upstairs.',
        clueId: 'npc_lecturer_nocturne',
      },
      {
        id: 'lec_gallery',
        label: '2F Seminar Gallery',
        reply:
          'Use the concrete staircase along the south wall to reach the Seminar Gallery. There is a wall charger behind me and emergency cabinets on both floors if security walks past.',
        clueId: null,
      },
    ],
  },
};

/** The 5 relics, every notice, and every topic that adds to the 1998 mystery. */
export const TOTAL_STORY_CLUES =
  5 +
  Object.keys(WORLD_NOTICES).length +
  Object.values(NPC_DIALOGUES).flatMap((npc) => npc.topics).filter((topic) => topic.clueId).length;
