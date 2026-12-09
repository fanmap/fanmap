import test from 'node:test';
import assert from 'node:assert/strict';
import { createLimiter, createMatcher, fold, readRequest } from '../supabase/functions/team-news/match.mjs';

test('a team name must appear as whole words', () => {
  const ohio = createMatcher(['Ohio']);
  assert.equal(ohio('Ohio rallies late to win the MAC'), true);
  assert.equal(ohio('Ohioans line up for playoff tickets'), false);
  const seahawks = createMatcher(['Seattle Seahawks']);
  assert.equal(seahawks('Seattle Seahawks’ defense seals it'), true);
  assert.equal(seahawks('Seattle Seahawks-Rams preview: what to watch'), true);
  assert.equal(seahawks('Seattle Kraken sign a winger'), false);
});

test('longer names that contain the team name are set aside', () => {
  const georgia = createMatcher(['Georgia'], ['Georgia Tech', 'Georgia State', 'Georgia Southern']);
  assert.equal(georgia('Georgia holds off Alabama in overtime'), true);
  assert.equal(georgia('Georgia’s offense finds its stride'), true);
  assert.equal(georgia('Georgia Tech upsets Clemson'), false);
  assert.equal(georgia('Georgia State hires a new coach'), false);
  assert.equal(georgia('Georgia Tech, Georgia Tech and more Georgia Tech'), false);
  assert.equal(georgia('Georgia Tech falls to Georgia in rivalry game'), true);
  const texas = createMatcher(['Texas'], ['Texas Tech', 'Texas A&M', 'North Texas', 'Texas State']);
  assert.equal(texas('Texas A&M tops Texas Tech'), false);
  assert.equal(texas('North Texas wins bowl game'), false);
  assert.equal(texas('Texas beats Texas A&M'), true);
});

test('several terms and accents are handled for one team', () => {
  const arkansas = createMatcher(['arkansas', 'razorbacks', 'razorback', 'hogs'], ['Arkansas State']);
  assert.equal(arkansas('Hogs land a five-star recruit'), true);
  assert.equal(arkansas('Arkansas State wins at home'), false);
  assert.equal(arkansas('Razorbacks’ bullpen shuts the door'), true);
  assert.equal(createMatcher(['Atlético Madrid'])('Atletico Madrid draw in the derby'), true);
  assert.equal(fold('Hawai‘i  &  “Texas A&M’s”'), 'hawaii & texas a&m');
  assert.equal(createMatcher(['Hawai\'i'])('Hawaiʻi stuns Stanford on a late field goal'), true);
});

test('requests are validated before any lookup', () => {
  const ask = query => readRequest(new URLSearchParams(query));
  assert.deepEqual(ask('team=Chiefs&sport=rugby&strict=1&not=Kansas City Chiefs|Exeter Chiefs'),
    {team: 'Chiefs', sport: 'rugby', strict: true, ignore: ['Kansas City Chiefs', 'Exeter Chiefs']});
  assert.deepEqual(ask('team=Arkansas'), {team: 'Arkansas', sport: '', strict: false, ignore: []});
  assert.equal(ask(''), null);
  assert.equal(ask('team=A'), null);
  assert.equal(ask('team=<script>'), null);
  assert.equal(ask('team=Arkansas&sport=' + 'x'.repeat(61)), null);
  assert.equal(ask('team=Arkansas&not=' + Array(26).fill('Team').join('|')), null);
  assert.equal(ask('team=Arkansas&not=ok|https://evil.example'), null);
});

test('each member gets a limited number of lookups per minute', () => {
  const allow = createLimiter({limit: 3, windowMs: 60000, maxKeys: 2});
  assert.deepEqual([1, 2, 3, 4].map(() => allow('a', 1000)), [true, true, true, false]);
  assert.equal(allow('b', 1000), true);
  assert.equal(allow('a', 61000), true);
  assert.equal(allow('c', 61000), true);
  assert.equal(allow('c', 61001), true);
});
