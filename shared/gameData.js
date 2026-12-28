/**
 * Static game data used by BOTH the browser and the server.
 * The server copies it into the database on start-up (see server/db/database.js).
 */

export const GAME_LIMITS = {
  maxMinutes: 360, // 6:00 AM
  maxBattery: 15, // starts at 10; the power bank and wall chargers can go above that
  speedrunMinutes: 180, // 3:00 AM
  batterySaverPercent: 5,
};

export const PUZZLE_DEFS = [
  { id: 'lab_pc', title: 'Instructor PC Override' },
  { id: 'fuse_box', title: 'Campus Power Fuse Box' },
  { id: 'server_keypad', title: '8-Bit Binary Keypad' },
];

export const COLLECTIBLE_DEFS = [
  {
    id: 'col_student_id',
    name: '1998 Student ID Card',
    location: 'Faculty of Computer Science Lab',
    position: [-50.5, 1.15, -48.5],
  },
  {
    id: 'col_floppy_disk',
    name: 'Old Floppy Disk',
    location: 'Cafeteria Maintenance Crate',
    position: [56.0, 1.15, 39.0],
  },
  {
    id: 'col_convocation_photo',
    name: 'Faded Convocation Photo',
    location: 'Campus Lake Bridge',
    position: [88.0, 1.65, -4.0],
  },
  {
    id: 'col_library_card',
    name: '1998 Library Card',
    location: 'University Library Porch',
    position: [44.0, 1.15, -45.0],
  },
  {
    id: 'col_handwritten_note',
    name: 'Handwritten Note',
    location: 'FCS Server Room',
    position: [-61.0, 1.15, -42.0],
  },
];

export const ENDINGS_META = {
  morning_light: {
    id: 'morning_light',
    title: 'Morning Light',
    subtitle: 'Happy Ending · Escaped Before Dawn',
    tone: 'happy',
    description:
      'You leave campus before 6:00 AM with nothing following you. There is more than one way out, and more than one person who can help.',
    epilogue:
      'Exhausted but relieved, you make it out onto the main avenue just as morning traffic begins. You even catch breakfast before your 8:00 AM class.',
  },
  locked_in: {
    id: 'locked_in',
    title: 'Locked In',
    subtitle: 'Bad Ending · Game Over',
    tone: 'bad',
    description:
      'Either 6:00 AM struck with the campus sealed, or you followed the speaker voice into the Server Room without the 1998 floppy disk.',
    epilogue:
      'The heavy magnetic doors lock down across Block B. Every streetlamp outside flickers out at once, leaving only the cold hum of the servers.',
  },
  who_was_that: {
    id: 'who_was_that',
    title: 'Who Was That?',
    subtitle: 'Cliffhanger Ending · Unknown Sender',
    tone: 'cliffhanger',
    description:
      'You get out of campus, but you leave something unfinished behind you. It has your number.',
    epilogue:
      'Your phone vibrates with its final 1% battery. An unknown number sends a photo of you asleep inside the computer lab at 11:58 PM: "See you tomorrow night."',
  },
  the_lost_batch: {
    id: 'the_lost_batch',
    title: 'The Lost Batch',
    subtitle: 'Secret Ending · 1998 Mystery Solved',
    tone: 'secret',
    description:
      'With all 5 artifacts in hand, the hidden chamber beneath the Main Hall Clock Tower opens. You help finish the 1998 student’s lost final-year project.',
    epilogue:
      'As the dusty 1998 terminal prints "SUBMISSION COMPLETE", the eerie voice softens into a quiet thank-you. All gates across campus unseal in peace.',
  },
};

export const ACHIEVEMENTS_META = [
  {
    id: 'night_owl',
    title: 'Night Owl',
    description: 'Finish Campus Escape UPM: After Dark for the first time.',
    icon: '🦉',
  },
  {
    id: 'speedrunner',
    title: 'Speedrunner',
    description: 'Escape the campus before 3:00 AM.',
    icon: '⚡',
  },
  {
    id: 'battery_saver',
    title: 'Battery Saver',
    description: 'Finish a run with more than 5% battery remaining.',
    icon: '🔋',
  },
  {
    id: 'collector',
    title: 'Collector',
    description: 'Find all 5 hidden 1998 UPM items.',
    icon: '🗂️',
  },
  {
    id: 'ending_hunter',
    title: 'Ending Hunter',
    description: 'Unlock all 4 endings.',
    icon: '🏆',
  },
];
