---
title: Internship Radar
started: 2026-12-11
tint: ['#e2deec', '#474763']
summary: Scans 2 public internship lists 29 times a day and ranks openings against a résumé.
description: Checks two public internship lists through the day, keeps the software roles that fit, ranks them against a résumé profile and can alert your phone. A second board lists business internships from nine more lists. It's a template anyone can copy.
result:
  value: 29 scans
  label: a day, from 8:00 AM to 9:45 PM Pacific, on two free plans.
stack: [TypeScript, Preact, Vite, Vercel Functions, Upstash Redis, Web Push]
code: https://github.com/JMBugarin/internship-radar-template
problem: The public lists that track internships are long. On December 9, 2026, the two this reads held 22,907 rows between them, and about two thirds were already closed or hidden. The rest mixed in other countries, other years and other kinds of work, and the same job could appear on both.
solution: The radar fetches both lists on a schedule and keeps open US software roles for 2027, plus listings that give no year. It merges the duplicates and ranks what is left against a résumé profile. Each card says why it matched and what to check, such as a graduation window the listing never mentions. With alerts turned on, a strong new match goes to your phone. A separate Business tab reads nine more lists seven times a day, and guests with their own passphrase see only that tab. The profile stays in the host's encrypted settings and never goes in the repository.
results:
  - "Runs on Vercel's Hobby plan and one free Upstash database. A scheduled software scan takes a mean of 67 Redis commands when neither list has changed, and the store enforces the budget."
  - "The role filter is tested against 336 real job titles from both lists, each reviewed by hand."
  - "Fetches are conditional, so an unchanged 13.5 MB list comes back as an empty 304."
struggles:
  - issue: "The two lists describe the same job differently, and one hides every link behind a shortener whose robots.txt asks bots to stay out. There is no shared ID to match on."
    fix: "The radar never follows those links. It matches on company, title words, location, season and posting date. A row that could belong to more than one opening is left out instead of guessed."
  - issue: "A public list can break. One bad publish could make most of the openings vanish, and a naive scan would delete them all."
    fix: "If the open count falls below half of the last accepted list, the radar keeps the old data until three matching low counts arrive over at least an hour."
  - issue: "A free schedule can fire late or twice, and a stalled scan could publish old data over new."
    fix: "Each scan holds a lease and commits everything in one fenced write. A duplicate finds its slot already covered, and a scan that outlives its lease can't publish."
media:
  - kind: image
    group: interface
    src: media/internship-radar/list-phone-780.webp
    alt: Internship Radar on a phone, showing a made-up Backend Go Engineer Intern role marked Strong with the reasons it matched.
    caption: On a phone. The opening and the profile are made up.
    width: 780
    height: 1522
  - kind: image
    group: interface
    src: media/internship-radar/business-desktop-1560.webp
    alt: The Business tab of Internship Radar on a desktop, with the Finance & banking filter on and two made-up openings below it.
    caption: The Business tab on a desktop, filtered to finance and banking. These openings are made up too.
    width: 1560
    height: 1360
---
### Decisions

- **Say why.** The score is a weight for the role's specialty, plus bonuses for skills named in the title and for watchlist companies. The card gives the résumé evidence behind it.
- **Flag, don't hide.** Citizenship, sponsorship and a missing degree requirement show up as notes to check. A note never hides an opening.
- **Read only the lists.** The radar never visits an employer's site or a job page. Those links are for the person applying.

### Limits

- Only US software internships are ranked and send alerts. The Business tab is a plain list with filters. The repo includes a guide for ranking business roles instead.
- Openings come only from public lists, so anything they miss, it misses.
