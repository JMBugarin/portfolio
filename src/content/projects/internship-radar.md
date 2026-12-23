---
title: Internship Radar
order: 5
letter: 9
short: finds new internships and ranks them
description: Checks two public internship lists through the day, keeps the software roles that fit, ranks them against a résumé profile and can alert your phone. It's a template anyone can copy.
result:
  value: 29 scans
  label: a day, from 8:00 AM to 9:45 PM Pacific, on two free plans.
stack: [TypeScript, Preact, Vite, Vercel Functions, Upstash Redis, Web Push]
code: https://github.com/JMBugarin/internship-radar-template
art:
  scene: radar
  alt: A paper lighthouse. Its beam opens onto a blue bay and picks out four small sailboats.
  caption: A lighthouse picking boats out of the bay.
problem: The public lists that track internships are long. On December 9, 2026, the two this reads held 22,907 rows between them, and about two thirds were already closed or hidden. The rest mixed in other countries, other years and other kinds of work, and the same job could appear on both.
solution: The radar fetches both lists on a schedule and keeps open US software roles for 2027, plus listings that give no year. It merges the duplicates and ranks what is left against a résumé profile. Each card says why it matched and what to check, such as a graduation window the listing never mentions. With alerts turned on, a strong new match goes to your phone. The profile stays in the host's encrypted settings and never goes in the repository.
results:
  - "Runs on Vercel's Hobby plan and one free Upstash database. A scheduled scan takes a mean of 67 Redis commands when neither list has changed, and the store enforces the budget."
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
    src: media/internship-radar/list-desktop-1560.webp
    alt: Internship Radar on a desktop, with filters for specialty, state and platform above a made-up opening.
    caption: The same made-up opening on a desktop, with filters for specialty, state and platform.
    width: 1560
    height: 1360
---
### Decisions

- **Say why.** The score is a weight for the role's specialty, plus bonuses for skills named in the title and for watchlist companies. The card gives the résumé evidence behind it.
- **Flag, don't hide.** Citizenship, sponsorship and a missing degree requirement show up as notes to check. A note never hides an opening.
- **Read two files and nothing else.** The radar never visits an employer's site. Those links are for the person applying.

### Limits

- Out of the box it covers US software internships. The repo includes a guide for converting it to other fields.
- Openings come only from those two lists, so anything they miss, it misses.
