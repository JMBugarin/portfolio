---
title: Classmap
order: 3
letter: 3
short: your class schedule on the campus map
description: Puts a UC Santa Cruz class schedule on a campus map, with walking and bus directions that end at the door nearest each classroom.
result:
  value: 87 of 87
  label: official classrooms resolve to a building, a room and a position.
stack: [Flutter, Dart, Swift, TypeScript, React, MapLibre, React Native]
code: https://github.com/JMBugarin/ucsc-campus-router-v2
live:
  label: Open the map
  url: https://jmbugarin.github.io/ucsc-campus-router-v2/
art:
  scene: classmap
  alt: A map pin filled with paper terraces that follow the terrain of the UC Santa Cruz campus. A red line walks from Stevenson College to Baskin Engineering.
  caption: The real terrain of campus in roughly 13-meter steps, with a walking route from Stevenson College to Baskin Engineering.
problem: A schedule says "Baskin Engr 152" and nothing about where that is. UCSC's campus is steep and wooded, buildings go by abbreviations and nicknames, and the big map apps usually stop at the building name, if they find it at all. For a new student, finding the right room, and the right bus, is a small cost that repeats every day.
solution: "Classmap imports a schedule by paste, photo, calendar file or hand, then shows each day's classes with the building, the room and, where a published UCSC source confirms it, the floor. Search forgives abbreviations and typos. The Flutter app keeps the campus data on the phone, so search and schedules work offline with no account. It hands the walk or the bus ride to the system maps app. The web map is live and plans its own routes. They follow the real paths, account for slope and stairs, and end at the door nearest the room. It compares walking with the bus, using live METRO predictions from Classmap Transit when they are fresh and the published schedule when they aren't. A React Native port in TypeScript lives in the same repo."
results:
  - "87 of 87 official classrooms resolve to a building, a room and a position."
  - "Routes end at the door nearest the room, a median 11 m away. The main entrance the app used before was a median 20 m away, and 22 of the 87 rooms were 15 m or more off."
  - "Routes follow the real path shapes: 2,592 of 2,594 walking edges matched. The old straight lines strayed up to 162 m from the path."
  - "42 classroom floors are confirmed from published UCSC floor plans and maps. The other 45 rooms show no floor instead of a guess."
  - "CI runs 434 Flutter tests, 684 for the React Native port, 165 unit and 58 browser tests for the web map, and 60 for the data pipeline."
  - "The Dart search, schedule reader and calendar reader are pinned to recorded outputs from the original Python version, and the web map's TypeScript port is checked against the app's fixtures."
struggles:
  - issue: "Students told me class locations weren't accurate. The web map opened the building for a room search and routed to whichever door was quickest, and the app always walked you to the main entrance."
    fix: "I measured it against the official room points, made all 87 classrooms searchable places on the web map, and ended every route at the one or two doors nearest the room, with the indoor stretch dotted. Room pages ask whether the route worked and take anonymous tips."
  - issue: "Floors were wrong. McHenry 1340 showed as floor 3 because the floor came from the campus map's level and a room-number rule. It is one floor below the main entrance."
    fix: "Floors now come only from a file of 42 rooms confirmed from published UCSC sources, each with its source. The room number and map level are no longer used."
  - issue: "The app depended on a server I hosted. A free host that sleeps made a first request fail or crawl, and with no connection there was no next class, no walk time and no route."
    fix: "I ported the schedule and search logic to Dart and pinned it to recorded outputs from the Python original. Today now works offline from the saved schedule and the clock, the phone's own maps app gives the directions, and that server is gone."
  - issue: "Photo import started as a cloud call. It needed an API key I couldn't test against, and it sent schedule images off the phone."
    fix: "I removed the route and the key and read the text on the device with Apple's Vision framework. A parser turns it into classes, and a review step lets you fix headings and letters it read wrongly."
  - issue: "The campus is steep, so a flat walking speed gave bad times. Stairs and slopes made some routes unreasonable."
    fix: "I added USGS elevation to the routing graph, a grade-aware walking effort and an avoid-stairs option, and the web map now routes with those."
  - issue: "Time kept breaking things. A clock change shifted class minutes, and a new term or holiday broke the day picker."
    fix: "I count real minutes across a clock change, added regression tests around the November and March changes, moved term dates into a list of terms (with Winter and Spring 2027), and made the day-picker test time-zone proof."
next:
  - "Walk the audit lists. No room has been checked on foot yet, and a student's tip only shows after someone has checked it there."
  - "Try live directions and the Bus hand-off on real walks. Both are tested in browsers and simulators, not on a phone in motion."
  - "Get the app onto real phones. It has only run in simulators so far, and the hosted web map is the public version."
  - "Bring on-device photo import to the Android app, and test the web reader on real MyUCSC screenshots."
  - "Add web push reminders, which need a push server, and update term dates and bus schedules each term automatically."
media:
  - kind: video
    group: demo
    src: media/classmap/classmap-ios.mp4
    poster: media/classmap/ios-03-room-900.webp
    alt: Recording of the Classmap app in the iOS Simulator searching for a room and viewing a schedule
    caption: The app in the iOS Simulator with an invented schedule. Real time, 49 seconds.
    width: 1080
    height: 1920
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
    src: media/classmap/ios-01-map-900.webp
    alt: Classmap iOS app, the Map tab showing the UCSC campus with a search box.
    caption: Map. It needs no schedule to be useful.
    width: 900
    height: 1957
  - kind: image
    group: interface
    src: media/classmap/ios-02-search-900.webp
    alt: Classmap search for "BE 152" suggesting Jack Baskin Engineering 152.
    caption: Search resolves "BE 152" to Jack Baskin Engineering 152.
    width: 900
    height: 1957
  - kind: image
    group: interface
    src: media/classmap/ios-03-room-900.webp
    alt: Classmap showing Jack Baskin Engineering 152 on the map with a Walk there button.
    caption: A room on the map, with a button that hands the walk to the system maps app.
    width: 900
    height: 1957
  - kind: image
    group: interface
    src: media/classmap/ios-04-schedule-900.webp
    alt: Classmap Schedule tab with buttons to paste from MyUCSC, import a calendar file, read a photo or add a class.
    caption: Schedule import by paste, calendar file, photo or by hand.
    width: 900
    height: 1957
  - kind: image
    group: interface
    src: media/classmap/ios-05-day-900.webp
    alt: Classmap Today tab listing two classes on Thursday with the gap between them.
    caption: Today, with the gap between classes.
    width: 900
    height: 1957
  - kind: image
    group: interface
    src: media/classmap/ios-06-class-on-map-900.webp
    alt: Classmap showing Thimann Labs 101 on the map.
    caption: A class shown on the map from the Today list.
    width: 900
    height: 1957
  - kind: image
    group: interface
    src: media/classmap/ios-07-week-900.webp
    alt: Classmap Week view listing each day with its class count and first start time.
    caption: Week view, with holidays and weekends called out.
    width: 900
    height: 1957
  - kind: image
    group: interface
    src: media/classmap/web-10-walk-or-bus-1600.webp
    alt: The Classmap web map with directions from Kresge College to Jack Baskin Engineering 152, comparing an 8-minute walk with a Route 19 bus that arrives 2 minutes sooner.
    caption: Walk and bus side by side, with the route ending at the door nearest the room. The live site, November 20, 2026.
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
    src: media/classmap/web-01-home-1600.webp
    alt: The Classmap web map with a search box, category filters and a list of popular places.
    caption: The web map, with rooms, buildings and stops in one search.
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

- The app has been tested in the iOS Simulator, not on a physical phone, and isn't on an app store.
- Photo import in the app is iOS only. The web map reads photos in the browser.
- Not affiliated with UC Santa Cruz.
