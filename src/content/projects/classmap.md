---
title: Classmap
started: 2026-10-07
tint: ['#dfe8d3', '#3e5049']
summary: Maps all 87 official UCSC classrooms and routes students to a door near the room.
description: Puts a UC Santa Cruz class schedule on a campus map, with walking and bus directions that end at a door near each classroom.
result:
  value: 87 of 87
  label: official classrooms resolve to a building, a room and a position.
stack: [React Native, Expo, TypeScript, React, MapLibre, Swift, Kotlin]
code: https://github.com/JMBugarin/ucsc-campus-router-v2
live:
  label: Open the map
  url: https://jmbugarin.github.io/ucsc-campus-router-v2/
problem: A schedule says "Baskin Engr 152" and nothing about where that is. UCSC's campus is steep and wooded, buildings go by abbreviations and nicknames, and the big map apps usually stop at the building name, if they find it at all. For a new student, finding the right room, and the right bus, is a small cost that repeats every day.
solution: "Classmap imports a schedule by paste, photo, calendar file or hand, then shows each day's classes with the building, the room and, where a published UCSC source confirms it, the floor. Search forgives abbreviations and typos. The React Native app keeps the campus data on the phone, so search and schedules work offline with no account. It has the look of the web map and hands the walk or the bus ride to the system maps app. The web map is live and plans its own routes. They follow the real paths, account for slope and stairs, and end at the door nearest the room or one almost as close. It compares walking with the bus, using live METRO predictions from Classmap Transit when they are fresh and the published schedule when they aren't."
results:
  - "87 of 87 official classrooms resolve to a building, a room and a position."
  - "Routes end at the door nearest the room, or at one up to 15 m farther when it is quicker to reach. That is a median 13 m from the room, against 20 m for the main entrance the app used before. For 21 of the 87 rooms, the nearest door is at least 15 m closer than the main one."
  - "Routes follow the real path shapes: 2,592 of 2,594 walking edges matched. The old straight lines strayed up to 162 m from the path."
  - "42 classroom floors are confirmed from published UCSC floor plans and maps. The other 45 rooms show no floor instead of a guess."
  - "CI runs more than 1,400 mobile tests in each of two time zones, plus unit and browser tests for the web map and tests for the data pipeline."
  - "I checked the TypeScript port against recorded outputs from the original Flutter app."
struggles:
  - issue: "Students told me class locations weren't accurate. The web map opened the building for a room search and routed to whichever door was quickest, and the app always walked you to the main entrance."
    fix: "I measured it against the official room points, made all 87 classrooms searchable places on the web map, and ended every route at the nearest door or one almost as close, with the indoor stretch dotted. Room pages ask whether the route worked and take anonymous tips."
  - issue: "Floors were wrong. McHenry 1340 showed as floor 3 because the floor came from the campus map's level and a room-number rule. It is one floor below the main entrance."
    fix: "Floors now come only from a file of 42 rooms confirmed from published UCSC sources, each with its source. The room number and map level are no longer used."
  - issue: "The app depended on a server I hosted. A free host that sleeps made a first request fail or crawl, and with no connection there was no next class, no walk time and no route."
    fix: "I ported the schedule and search logic to Dart and pinned it to recorded outputs from the Python original. Today now works offline from the saved schedule and the clock, the phone's own maps app gives the directions, and that server is gone."
  - issue: "Photo import started as a cloud call. It needed an API key I couldn't test against, and it sent schedule images off the phone."
    fix: "I removed the route and the key and read the text on the device with Apple Vision on iOS and ML Kit on Android. A parser turns it into classes and marks the ones it isn't sure of. You can correct every class before anything is saved."
  - issue: "The campus is steep, so a flat walking speed gave bad times. Stairs and slopes made some routes unreasonable."
    fix: "I added USGS elevation to the routing graph, a grade-aware walking effort and an avoid-stairs option, and the web map now routes with those."
  - issue: "Time kept breaking things. A clock change shifted class minutes, and a new term or holiday broke the day picker."
    fix: "I count real minutes across a clock change, added regression tests around the November and March changes, moved term dates into a list of terms (with Winter and Spring 2027), and made the day-picker test time-zone proof."
  - issue: "The app and the web map looked like two different products. The app still had the navy and gold of its Flutter version, and a plainer map."
    fix: "I rebuilt every page of the app on the web map's design: one campus map behind everything, a glass panel you can pull up over it, and the same colors and category chips, in light and dark. The app builds its map from the web's own style code, and a test fails if the colors drift apart."
next:
  - "Walk the audit lists. No room has been checked on foot yet, and a student's tip only shows after someone has checked it there."
  - "Try live directions and the Bus hand-off on real walks. Both are tested in browsers and simulators, not on a phone in motion."
  - "Take the Expo app through my phone checklist, then get it onto other people's phones. On my iPhone the Flutter version passed everything but photo import. The hosted web map is the public version."
  - "Test photo import on physical iPhones and Android phones and the web reader on real MyUCSC screenshots."
  - "Add web push reminders, which need a push server, and automate term date updates. The web bus schedule already rebuilds twice daily."
media:
  - kind: video
    group: demo
    src: media/classmap/classmap-app.mp4
    poster: media/classmap/app-07-demo-900.webp
    alt: Recording of the Classmap app in the iOS Simulator. Today slides up over the map, a class opens on it, searches find room BE 152 and the buses at a stop, and the app turns dark
    caption: The app in the iOS Simulator with invented classes and bus times. One take, 30 seconds.
    width: 900
    height: 1956
  - kind: video
    group: demo
    src: media/classmap/classmap-web.mp4
    poster: media/classmap/web-01-home-1600.webp
    alt: Recording of the Classmap web map finding room BE 152, drawing the walk from Kresge College and rerouting around the stairs
    caption: The live web map. It finds a room, walks there from Kresge College, then avoids the stairs. Recorded in headless Chrome, 23 seconds.
    width: 1600
    height: 900
  - kind: image
    group: interface
    src: media/classmap/app-01-map-804.webp
    alt: Classmap on an iPhone, a green campus map with the day's three classes as blue pins and a glass panel for Today pulled down at the bottom.
    caption: The day's classes on the map. The app in the iOS Simulator, December 28, 2026, with invented classes.
    width: 804
    height: 1748
  - kind: image
    group: interface
    src: media/classmap/app-02-room-804.webp
    alt: Classmap showing Kresge College Academic Building 3201 on the map, with Walk there and Bus buttons in the glass panel below it.
    caption: A room on the map. Walk there and Bus open the system maps app, headed for the door nearest the room.
    width: 804
    height: 1748
  - kind: image
    group: interface
    src: media/classmap/app-03-photo-review-804.webp
    alt: Classmap listing the classes it read from a picture, with one room marked as unknown and a suggested replacement.
    caption: Photo import. The phone reads the picture itself, marks what it isn't sure of and saves nothing until you say so.
    width: 804
    height: 1748
  - kind: image
    group: interface
    src: media/classmap/app-04-schedule-804.webp
    alt: Classmap Schedule page with buttons to read a picture, paste from MyUCSC, open a calendar file or add a class, above the classes of each weekday.
    caption: Schedule import by paste, calendar file, photo or by hand.
    width: 804
    height: 1748
  - kind: image
    group: interface
    src: media/classmap/app-05-today-804.webp
    alt: Classmap Today page with three classes on a Monday. One is over, one is on now, and the next has buttons to walk there or take the bus.
    caption: Today, with the time between classes and the way home after the last one.
    width: 804
    height: 1748
  - kind: image
    group: interface
    src: media/classmap/app-06-week-804.webp
    alt: Classmap Week page listing the classes of each day with their times and rooms.
    caption: The week, day by day.
    width: 804
    height: 1748
  - kind: image
    group: interface
    src: media/classmap/web-10-walk-or-bus-1600.webp
    alt: The Classmap web map with directions from Kresge College to Jack Baskin Engineering 152, comparing an 8-minute walk with a Route 19 bus that arrives 2 minutes sooner.
    caption: Walk and bus side by side, with the route ending at a door near the room. The live site, November 20, 2026.
    width: 1600
    height: 900
  - kind: image
    group: interface
    src: media/classmap/web-09-room-door-1600.webp
    alt: The Classmap web map showing Jack Baskin Engineering 152 with its closest mapped door, nearby rooms and a feedback prompt.
    caption: A room page with the closest door, the building's other rooms, and a prompt for students to say whether it got them there.
    width: 1600
    height: 900
  - kind: image
    group: interface
    src: media/classmap/web-07-route-dark-1600.webp
    alt: The Classmap web map in dark mode showing a route from Quarry Plaza to McHenry Library.
    caption: A walking route in dark mode, drawn along the real path. December 23, 2026.
    width: 1600
    height: 900
---
### Decisions

- **No account.** Campus data ships with the app and schedules stay on the device. The web map calls Classmap Transit for live buses, room feedback and an opt-in usage count, and public map services for tiles and address search. Schedules and walking routes work without Transit.
- **Hand off navigation on the phone.** The app passes the destination to the system maps app rather than rebuilding turn-by-turn directions. The web map, with no maps app to lean on, routes itself.
- **Be precise about verification.** A room page says "Not checked on foot yet" unless someone has walked it or UCSC publishes directions to it. A floor is shown only when a published source or a visit confirms it.

### Limits

- I ran the November 17 Flutter build on my iPhone Air. Everything on my checklist worked except photo import, which read 4 of 6 classes from a photographed schedule. I haven’t repeated that test on a physical phone with the Expo app.
- I tested the Expo app in the iOS Simulator and Android Emulator. A signed build starts on my iPhone Air, but it hasn’t been through the checklist there yet, and it isn’t on an app store.
- The web map reads photos in the browser.
- Not affiliated with UC Santa Cruz.
