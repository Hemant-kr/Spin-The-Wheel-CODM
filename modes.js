// GAME MODES. Add a new mode by adding a block here; it appears in the navbar dropdown by itself.
// Steps run in order:
//   'type'      one spin picks a gun type for everyone
//   'gun-each'  every player spins for their own gun
//   'gun-all'   one spin, and everybody plays with that gun
// Example of another mode: steps: ['type', 'gun-all']
module.exports = [
  { id: 'ffa', steps: ['gun-each'],
    name: { en: 'Free for all', hi: 'फ़्री फ़ॉर ऑल' },
    help: { en: 'Everyone spins once and plays with their own random gun.', hi: 'हर कोई एक बार घुमाता है और अपनी मिली हुई गन से खेलता है।' } },
  { id: 'one', steps: ['gun-all'],
    name: { en: 'One for all', hi: 'सबकी एक गन' },
    help: { en: 'Anyone spins once. Everybody plays with that same gun.', hi: 'कोई भी एक बार घुमाए। सब उसी एक गन से खेलेंगे।' } },
  { id: 'type', steps: ['type', 'gun-each'],
    name: { en: 'Type, then guns', hi: 'पहले टाइप, फिर गन' },
    help: { en: 'The first spin picks a gun type. Then everyone spins for their own gun of that type.', hi: 'पहला स्पिन गन का टाइप चुनता है। फिर हर कोई उसी टाइप की अपनी गन के लिए घुमाता है।' } },
];
