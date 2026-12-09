# Fan Map

Find Your Fanhood. The website at [fanmap.com](https://fanmap.com/) and the React Native app in [mobile](mobile/) use the same Supabase accounts, team directory, saved places, team news, gatherings and RSVP service. The public website opens on the member welcome screen.

## Website

New fans register with an email address, display name and password, confirm their email, and select their first team. Returning fans sign in to their account. Each account can have three teams across three sports. College football and the NFL share the football slot. The homepage checks which social providers the project has enabled.

Members can find venues by city or distance, read team headlines, save places, host gatherings and respond to invitations. Signed-in fans can import earlier browser saves from Saved. Native apps use foreground location when requested and keep the session refresh token in device secure storage.

## Development

- Run `npm ci` once, then `npm test`. It builds the website into `public-build/` and runs the unit, account API and database tests. GitHub Pages serves the member site from main using the exclusions in `_config.yml`.
- The database tests apply every file in `supabase/migrations/` to an in-process Postgres and run the SQL suites in `tests/local-network.sql` and `supabase/tests/`. Migration file names match the versions recorded in the live project. After applying a new migration, name its file with the version the project recorded.
- For the browser tests, serve the built website with `python -m http.server 8765 --directory public-build`, then run `python tests/account-browser.py`. They use a simulated sign-in and the real built directory. The live release check verifies deployed files and guest restrictions.
- The live directory is imported from `_private/member-payload.json`, which `node scripts/build-member-data.cjs` writes. From a trusted machine, `node scripts/import-member-data.mjs` uploads it and verifies the result. It needs `FANMAP_SUPABASE_URL` and a server-only key in `FANMAP_SUPABASE_SERVER_KEY`. Never commit that key. `node scripts/directory-fingerprint.cjs` prints a checksum and the query that shows whether the live directory matches the build.
- Server functions live in `supabase/functions/`. Deploy both after changing either one, then sign in and check that the home page, a saved place and team news load.
- In `mobile/`, run `npm ci` and `npm start` for development. Run `npx expo export --platform all` to build the iOS and Android JavaScript bundles. Device signing and store distribution are separate release steps.
- The web and mobile configurations contain a publishable key. The account service performs member authorization. The directory source in this public GitHub repository remains publicly accessible.

See the [feature and release tracker](docs/feature-status.md) for implementation coverage against the uploaded specification and wireframes.
