'use strict';

const directory = require('../research/college-watch-map.json');

// The source listing must still describe the reviewed venue. A venue or address
// change in the alumni feed invalidates its previous coordinate match.
module.exports = function applyCollegeMap(teams) {
  for (const entry of directory.locations) {
    const team = teams[entry.team];
    if (team?.category !== 'College') continue;
    const index = team.chapters.findIndex(venue => venue.id === entry.id);
    const venue = team.chapters[index];
    if (!venue || venue.venue !== entry.venue || venue.city !== entry.city || venue.addr !== entry.addr) continue;
    if (entry.retiredSource) {
      team.chapters.splice(index, 1);
    } else if (!Number.isFinite(venue.lat) || !Number.isFinite(venue.lng) ||
               (entry.previousPoint && venue.lat === entry.previousPoint[0] && venue.lng === entry.previousPoint[1])) {
      Object.assign(venue, entry.data);
    }
  }

  for (const {team: key, listing} of directory.newLocations) {
    const team = teams[key];
    if (team?.category !== 'College') continue;
    if (!team.chapters.some(venue => venue.id === listing.id || (venue.venue === listing.venue && venue.addr === listing.addr))) {
      team.chapters.push({...listing});
    }
  }
};
