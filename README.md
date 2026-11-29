# Fan Map

Find Your Fanhood. The website at [fanmap.com](https://fanmap.com/) and the React Native app in [mobile](mobile/) use the same Supabase accounts, team directory, saved places, team news, gatherings and RSVP service. The public website opens on the member welcome screen.

## Website

New fans register with an email address, display name and password, confirm their email, and select their first team. Returning fans sign in to their account. Each account can have three teams across three sports. College football and the NFL share the football slot. The homepage checks which social providers the project has enabled.

Members can find venues by city or distance, read team headlines, save places, host gatherings and respond to invitations. Signed-in fans can import earlier browser saves from Saved. Native apps use foreground location when requested and keep the session refresh token in device secure storage.

## Development

- Build the website with `node scripts/build-public.cjs`. GitHub Pages serves the member site from main using the exclusions in `_config.yml`.
- Run the account checks with `node --test tests/account-api.mjs tests/account-session.mjs`.
- Generate the browser-test directory with `node scripts/build-member-data.cjs`, serve the built website, then run `python tests/account-browser.py`. The member browser test uses a simulated sign-in and a real built directory. The live release check verifies deployed files and guest restrictions.
- In `mobile/`, run `npm ci` and `npm start` for development. Run `npx expo export --platform all` to build the iOS and Android JavaScript bundles. Device signing and store distribution are separate release steps.
- The web and mobile configurations contain a publishable key. The account service performs member authorization. The directory source in this public GitHub repository remains publicly accessible.

See the [feature and release tracker](docs/feature-status.md) for implementation coverage against the uploaded specification and wireframes.
