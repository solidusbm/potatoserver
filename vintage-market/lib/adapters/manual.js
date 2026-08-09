// No external system: the website IS the system of record.
//
// This is the right answer if East End Vintage is running on paper tags and a
// card reader. Instead of buying a POS, staff list from their phone in the
// booth, and the site's own "sold in store" button is the source of truth.
//
// It is also the honest fallback for every other adapter: any item created in
// the admin gets external_source = 'manual' and is never touched by a sync,
// so a POS import can never overwrite something staff typed by hand.

export default {
  id: 'manual',
  label: 'No system yet — the site is the source of truth',
  tagline: 'Staff list from their phone in the booth.',
  description:
    'Nothing to integrate. Items are created in the admin, photographed on a phone, ' +
    'and marked sold with one tap at the register. Adopt a real POS later and the ' +
    'sync will layer on top without re-keying anything.',
  effort: 'Nothing to set up.',
  capabilities: {
    pull: false,
    pushSold: false,
    webhook: false,
    realtime: true,      // there is no lag when there is no second system
    images: 'upload',
    incremental: false
  },
  setupFields: [],

  async pull() {
    return { rows: [], meta: { note: 'Manual mode has no upstream to pull from.' } };
  }
};
