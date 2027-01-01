---
title: Classmap
started: 2026-10-07
tint: ['#dfe8d3', '#3e5049']
summary: Maps all 87 official UCSC classrooms and routes students to a door near the room.
description: Puts a UC Santa Cruz class schedule on a campus map, with walking, bus and driving directions that end at a door near each classroom.
result:
  value: 87 of 87
  label: official classrooms resolve to a building, a room and a position.
stack: [React Native, Expo, TypeScript, React, MapLibre, Swift, Kotlin]
code: https://github.com/JMBugarin/ucsc-campus-router-v2
live:
  label: Open the map
  url: https://jmbugarin.github.io/ucsc-campus-router-v2/
problem: A schedule says "Baskin Engr 152" and nothing about where that is. UCSC's campus is steep and wooded, buildings go by abbreviations and nicknames, and the big map apps usually stop at the building name, if they find it at all. For a new student, finding the right room, and the right bus, is a small cost that repeats every day.
solution: "Classmap imports a schedule by paste, photo, calendar file or hand, then shows each day's classes with the building, the room and, where a published UCSC source confirms it, the floor. Search forgives abbreviations and typos. The React Native app keeps the campus data on the phone, so search and schedules work offline with no account. It plans walks, scheduled METRO trips and drives to a parking lot on the phone itself, and keeps a card for each quarter with its classes, holidays and finals. The web map is live and has the same design. Its walking routes follow the real paths, account for slope and stairs, and end at the door nearest the room or one almost as close. It compares walking with the bus, using live METRO predictions from Classmap Transit when they are fresh and the published schedule when they aren't."
results:
  - "87 of 87 official classrooms resolve to a building, a room and a position."
  - "Routes end at the door nearest the room, or at one up to 15 m farther when it is quicker to reach. That is a median 13 m from the room, against 20 m for the main entrance that the app used at first. For 21 of the 87 rooms, the nearest door is at least 15 m closer than the main one."
  - "Routes follow the real path shapes: 2,592 of 2,594 walking edges matched. The old straight lines strayed up to 162 m from the path."
  - "42 classroom floors are confirmed from published UCSC floor plans and maps. The other 45 rooms show no floor instead of a guess."
  - "CI runs more than 2,400 mobile tests in each of two time zones, plus more than 1,100 unit tests and 65 browser tests for the web map, and tests for the data pipeline."
  - "Photo import read 2,032 of 2,127 classes right on 400 invented MyUCSC pages, up from 438, marked 82 of the others, and got 12 wrong without a warning. I haven't tried it on a real schedule."
  - "On 14 days it had not seen, the highway speed estimate had 31% less error than the usual speeds alone. Those days were in winter break."
  - "I checked the TypeScript port against recorded outputs from the original Flutter app."
struggles:
  - issue: "Students told me class locations weren't accurate. The web map opened the building for a room search and routed to whichever door was quickest, and the app always walked you to the main entrance."
    fix: "I measured it against the official room points, made all 87 classrooms searchable places on the web map, and ended every route at the nearest door or one almost as close, with the indoor stretch dotted. Room pages ask whether the route worked and take anonymous tips."
  - issue: "Floors were wrong. McHenry 1340 showed as floor 3 because the floor came from the campus map's level and a room-number rule. It is one floor below the main entrance."
    fix: "Floors now come only from a file of 42 rooms confirmed from published UCSC sources, each with its source. The room number and map level are no longer used."
  - issue: "The app depended on a server I hosted. A free host that sleeps made a first request fail or crawl, and with no connection there was no next class, no walk time and no route."
    fix: "I ported the schedule and search logic to Dart and pinned it to recorded outputs from the Python original. The schedule now works offline from what is saved and the clock, and that server is gone."
  - issue: "Photo import started as a cloud call. It needed an API key I couldn't test against, and it sent schedule images off the phone."
    fix: "I removed the route and the key and read the text on the device with Apple Vision on iOS and ML Kit on Android. A parser turns it into classes and marks the ones it isn't sure of. You can correct every class before anything is saved."
  - issue: "The campus is steep, so a flat walking speed gave bad times. Stairs and slopes made some routes unreasonable."
    fix: "I added USGS elevation to the routing graph, a grade-aware walking effort and an avoid-stairs option, and the web map now routes with those."
  - issue: "Time kept breaking things. A clock change shifted class minutes, and a new term or holiday broke the day picker."
    fix: "I count real minutes across a clock change, added regression tests around the November and March changes, moved term dates into a list of terms (with Winter and Spring 2027), and made the day-picker test time-zone proof."
  - issue: "The app and the web map looked like two different products. The app still had the navy and gold of its Flutter version, and a plainer map."
    fix: "I rebuilt every page of the app on the web map's design: one campus map behind everything, a glass panel you can pull up over it, and the same colors and category chips, in light and dark. The app builds its map from the web's own style code, and a test fails if the colors drift apart."
  - issue: "The app handed every trip to Apple Maps or Google Maps, which don't know the rooms, the doors or which lot a student may park in."
    fix: "The app now plans trips itself with the web map's route planner. It compares walking with the METRO schedule, or drives to a lot that fits your permit and class and walks from there, with spoken turns in the car. You can still open the destination in a maps app."
  - issue: "With location on, the web map asked for a precise position about once a second, even with no route open. That drains a phone."
    fix: "It now does that only while you follow a route. Elsewhere on the map it asks for one rough position a minute, and it asks for nothing on Schedule or in the background."
next:
  - "Walk the audit lists. No room has been checked on foot yet, and a student's tip only shows after someone has checked it there."
  - "Try the directions on real walks, bus rides and drives. They are tested in browsers and simulators, not on a phone in motion."
  - "Take the Expo app through my phone checklist, then get it onto other people's phones. On my iPhone the Flutter version passed everything but photo import. The hosted web map is the public version."
  - "Test photo import on physical iPhones and Android phones and the web reader on real MyUCSC screenshots."
  - "Add web push reminders, which need a push server, and automate term date updates. The web bus schedule already rebuilds twice daily."
media:
  - kind: video
    group: demo
    src: media/classmap/classmap-app.mp4
    poster: media/classmap/app-07-demo-900.webp
    alt: Recording of the Classmap app in the iOS Simulator. A search finds room BE 152, directions from home compare the walk, the bus and the drive, the quarter opens as a week calendar, and the app turns dark
    caption: The app in the iOS Simulator with invented classes, December 31, 2026. One take, 29 seconds.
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
    alt: Classmap on an iPhone, a green campus map with four classes as blue pins, buttons for the next class and home at the top, and a search field at the bottom.
    caption: The quarter's classes on the map, with the next class and home one tap away. The app in the iOS Simulator, December 31, 2026, with invented classes.
    width: 804
    height: 1748
  - kind: image
    group: interface
    src: media/classmap/app-02-room-804.webp
    alt: Classmap showing Jack Baskin Engineering 152 on the map, with a Directions button in the glass panel below it.
    caption: A room on the map. Directions plans the way there on the phone.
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
    src: media/classmap/app-04-directions-804.webp
    alt: Classmap directions to Jack Baskin Engineering 152, with the drive to a parking lot as a purple line, the walk from there in dots, and a choice of Walk, Bus or Drive.
    caption: Directions. Drive goes to a parking lot, then the dots show the walk to class.
    width: 804
    height: 1748
  - kind: image
    group: interface
    src: media/classmap/app-05-day-804.webp
    alt: Classmap Schedule page with the Winter 2027 quarter open on one day. Three classes with the breaks between them, each with a button for directions.
    caption: One day of the quarter, with the time between classes.
    width: 804
    height: 1748
  - kind: image
    group: interface
    src: media/classmap/app-06-calendar-804.webp
    alt: Classmap Schedule page with a week in January as a calendar, each class a colored block with its time and room.
    caption: A week of the quarter as a calendar. It can also be a list, and holidays and finals appear in it.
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
- **One route planner.** The app and the web map share the same routing code, and it runs on the device. A maps app is still one tap away.
- **Be precise about verification.** A room page says "Not checked on foot yet" unless someone has walked it or UCSC publishes directions to it. A floor is shown only when a published source or a visit confirms it.

### Limits

- I ran the November 17 Flutter build on my iPhone Air. Everything on my checklist worked except photo import, which read 4 of 6 classes from a photographed schedule. I haven’t repeated that test on a physical phone with the Expo app.
- I tested the Expo app in the iOS Simulator and Android Emulator. A signed build starts on my iPhone Air, but it hasn’t been through the checklist there yet, and it isn’t on an app store.
- The app knows measured speeds on Highway 1 and part of Highway 17 only, about 14 minutes late. It doesn't know other traffic, closed roads or how full a lot is. I haven't tried it in a car yet.
- The web map reads photos in the browser, and it plans no drives.
- Not affiliated with UC Santa Cruz.
