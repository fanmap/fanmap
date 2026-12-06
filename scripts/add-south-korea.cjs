'use strict';

const groups = require('../research/south-korea-football.json');

module.exports = function addSouthKorea(teams) {
  for (const {league, entries} of groups) {
    for (const {key, display, aliases, chapters = []} of entries) {
      const existing = teams[key] || {};
      teams[key] = {
        ...existing, key, display, short: display.toUpperCase(), category: 'Soccer', league,
        org: league === 'Supporter Communities' ? display : display + ' supporter community',
        searchAliases: [...new Set([...(existing.searchAliases || []), ...aliases, 'South Korea', 'Korea Republic', 'Korean football', '대한민국', '한국'])],
        chapters: [...new Map([...chapters, ...(existing.chapters || [])].map(place => [place.id, place])).values()]
      };
    }
  }
};
