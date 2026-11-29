'use strict';

const roster = require('../research/efl-championship.json');
const teamPalette = require('./team-palette.cjs');

function addChampionship(payload) {
  for (const club of roster.clubs) {
    const existing = payload.teams[club.key] || {};
    const chapters = new Map((existing.chapters || []).map(place => [place.id, place]));
    for (const place of club.chapters || []) chapters.set(place.id, place);

    payload.teams[club.key] = {
      ...existing,
      key: club.key,
      display: club.display,
      short: club.display.toUpperCase(),
      org: club.display + ' supporter community',
      category: 'Soccer',
      league: roster.league,
      alumni_url: club.website,
      searchAliases: club.searchAliases || [],
      chapters: [...chapters.values()],
      stadium: club.stadium
    };
    payload.stadiums[club.key] = {name: club.stadium, start: club.start, note: ''};
    payload.colors[club.key] = teamPalette(club.primary, club.secondary);
  }
  return payload;
}

module.exports = addChampionship;
