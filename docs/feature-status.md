# Fan Map feature and release tracker

The screen numbers follow the uploaded Fan Map Wireframes & UI Specifications. The technical specification and vision update define the underlying services. The owner's three-team maximum applies to both clients.

| Wireframe | Website | iOS and Android source | Remaining acceptance work |
| --- | --- | --- | --- |
| 1. Welcome and sign-in | Email signup, verification, sign-in and session restoration. Google and Facebook controls read live provider availability. | Email signup, sign-in and secure session restoration. | Verify signup email delivery with a fresh external inbox, enable production social providers, implement and verify native social callbacks. |
| 2. Team selection | Searchable catalog, primary team and server-enforced three-sport cap. | Search, browse, choose a primary team and synchronize with the website. | Confirm two real devices see the same saved choices. |
| 3. Optional donation | Program and foundation links where directory records contain them. | Pending. | Optional onboarding screen, participating recipients, checkout, receipts and transaction reconciliation. |
| 4. Permissions | User-initiated foreground location with a city-search fallback. | User-initiated foreground location. | Notification and contact consent flows, preference editing and device permission testing. |
| 5. Home and team news | Team headlines, publisher links, upcoming gatherings and saved-team navigation. | Team headlines, upcoming gatherings and directory browsing. | Verify signed-in feeds on physical devices, article bookmarks and feed preferences. |
| 6. Map and discovery | Address maps, directions, city search and approximate 5/10/25/50-mile filters for coordinate-bearing listings. | City search, radius filters and directions. | Multi-marker event map, native map view and additional verified coordinates. |
| 7. Event detail | Dated host events, attendance totals, three RSVP choices, directions and SMS invitations. | Event list, details, cancellation status and RSVPs. | Calendar export, controlled attendee visibility, reporting, reminders and physical-device sharing tests. |
| 8. Create an event | Verified members with accounts at least 24 hours old can create, edit and cancel their own gatherings. | Displays website-created events. | Native host tools, photos, capacity limits, organizer verification and change notifications. |
| 9. Stadium and tailgates | Stadium basemap, member meeting pins, share links and a downloadable text guide and a U.S. aerial pin map with meeting notes. | Pending native stadium screen. | Offline turn-by-turn routing and field testing without reception. |
| 10. Profile | Private account saves and team preferences. Signup captures display name. | Account-backed saves and primary team. | Profile editing, photo, visibility, optional alumni verification, friends and check-ins. |
| 11. Settings | Sign-out and password management. | Sign-out and secure session storage. | Privacy controls, account deletion, notification preferences, support and in-app blocking. |
| 12. Venue subscriptions | Pending. | Pending. | Venue claims, tier entitlements, live billing, cancellation and venue-owner dashboard. |

## Cross-screen services

- **Organizer and alumni tools.** Chapter claims, administrator roles, bulk invitations, consent/unsubscribe records and attendance analytics remain open.
- **Notifications.** The website opens the fan's SMS composer for an invitation. Scheduled SMS, native push, opt-out handling and delivery reporting remain open.
- **Revenue.** Outbound merchandise, ticket and university links exist. Affiliate attribution, paid venue subscriptions and processed donations still need provider onboarding and end-to-end settlement tests.
- **Release.** Builds and automated browser tests cover the first member journeys. Physical-device QA, store signing and submission, accessibility and load testing, moderation operations and production monitoring remain open.
