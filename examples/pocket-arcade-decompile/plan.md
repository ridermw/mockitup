# Pocket Arcade, decompiled into the mockitup lexicon

This plan decompiles the public Pocket Arcade site (`pocket.openai.chatgpt.site`) into a mockitup world. The site shows an exploded blue handheld console and plays ten cartridge games in the browser. The site does not tell the story of how its parts connect. This plan adds that story as a narrated walkthrough from start to finish.

All facts come from a read-only inspection of the page HTML, its inline scripts, and its style sheet. The handheld layers are a visual metaphor for the web system. Runtime values that were not measured stay `[UNMEASURED]`.

```mockitup
%% Pocket Arcade: from a static product showcase to a narrated system walkthrough.

world "Pocket Arcade, Decompiled"
subtitle "An exploded handheld console as a map of a single-URL browser arcade"
status observed
theme cyanotype-blueprint
style anthropomorphic

scope:
  This plan explains how the Pocket Arcade web page works, as observed in its public HTML, inline scripts, and style sheet. The page shows a blueprint drawing of a handheld console, a shelf of ten cartridges, and a player that runs Game Boy Color ROMs in WebAssembly.

  The four handheld layers (display, controls, mainboard, power) are a teaching metaphor. Each layer holds the web parts that do the same job as that part of a real handheld. This plan does not describe the source code of the site beyond what the page delivers to the browser.

  nongoal "No claims about frame rate, load time, or download size. These values were not measured."
  nongoal "No description of the content of the ten games."
  nongoal "No change to the Pocket Arcade site."

layer display "Display & Bezel"
layer controls "Controls & Cartridge Slot"
layer mainboard "Mainboard & WASM Emulator Core"
layer power "Power Cell & Shell"

%% Display & Bezel
actor   visitor     "Visitor"                      @ display : "A person who opens pocket.openai.chatgpt.site in a browser."
service showcase    "Blueprint showcase"           @ display : "The landing view: a blue drawing of a handheld console with a yellow spaceship and an orange planet on its screen."
service lcd         "LCD frame (.p-frame)"         @ display absent : "The player screen. A canvas with pixelated image rendering and a 10:9 aspect ratio."
service bezel       "Edition skin"                 @ display absent : "The page theme. The blueprint edition uses a #00216d player background and a 15px / 75px drafted grid."
%% Controls & Cartridge Slot
compute dpad        "D-pad + A/B/Start/Select"     @ controls absent : "On-screen hit buttons in the player. They send input to the emulator."
storage shelf       "Cartridge shelf (10 carts)"   @ controls absent : "A 3D CSS shelf of ten cartridges with a perspective of 1550px. A selected cartridge spins under a loupe."
service router      "Single-URL view router"       @ controls absent : "Keeps the room, the library, and the game in history.state at one URL. Views match #/blueprint, /library, and /play/1 to /play/10."
%% Mainboard & WASM Emulator Core
compute emulator    "binjgb.wasm emulator"         @ mainboard absent : "A WebAssembly Game Boy Color emulator. The page preloads @engine/binjgb.wasm on play URLs."
storage rom         "Cartridge ROM (.gbc)"         @ mainboard absent : "The game image. The page preloads @engine/pocket-411e50c17c51.gbc on play URLs."
storage cache       "ARCADE_BINARY fetch cache"    @ mainboard absent : "Caches same-origin .bin, .gbc, and .wasm files. Serves application/wasm. Evicts and reloads an asset after a failure."
%% Power Cell & Shell
service host        "Static page + run/ modules"   @ power : "One HTML page that loads run/arcade, run/blueprint, and run/play script modules."
service editions    "Edition loader (5 worlds)"    @ power absent : "Five visual editions: vector, blueprint, spectrum, peel, and night. Each has its own loader colors."

group handheld-front "Front of the handheld" { lcd, bezel, dpad }
group emulator-core "Emulator core" { emulator, rom, cache }

visitor  --> showcase : "Opens the page" control
host     --> showcase : "HTML + run/blueprint module" data
visitor  --> router   : "Picks a cartridge" control
router   --> shelf    : "#/blueprint/library" control
shelf    --> rom      : "Cartridge choice" data
router   --> lcd      : "#/blueprint/play/N" control
cache    --> emulator : "binjgb.wasm (application/wasm)" io
rom      --> emulator : "ROM bytes" io
host     --> cache    : "Same-origin fetch" io
dpad     --> emulator : "Button input" event
emulator --> lcd      : "Video frames" data
editions --> bezel    : "Edition colors + grid" data
host     --> editions : "Edition choice" control

before:
  The baseline is the site as a visitor sees it today. The landing view is a strong product showcase: a blue exploded drawing of a handheld console. The page plays real games. But no part of the page explains how the drawing, the shelf, the router, and the emulator connect.

  A visitor can play. A visitor cannot follow the system from the first click to the running game. That is the gap this plan fills.

  metric "Cartridge games on the shelf" = 10 "games" (observed, source: "Page meta description: Explore the handheld console and play ten cartridge games.")
  metric "Narrated system walkthroughs on the site" = 0 "walkthroughs" (observed, source: "Read-only inspection of the page HTML and inline scripts")
  metric "Time to first playable frame" = [UNMEASURED] "s" (unmeasured)

scene static-showcase "A Showcase Without a Story"
  phase before
  claim observed
  duration 30
  camera overview focus visitor, showcase, host
  state visitor=active showcase=bottleneck
  flow visitor->showcase active
  flow host->showcase active
  callout showcase "A drawing with no system story" warning cue no-story
  callout host "One page, three run/ modules" info cue one-page
  metric "Narrated system walkthroughs on the site" = 0 "walkthroughs" (observed, source: "Read-only inspection of the page HTML and inline scripts")
  surface ui "pocket.openai.chatgpt.site"
    | Pocket Arcade
    | [blue handheld console drawing]
    | Screen: a yellow spaceship and an orange planet
    | Explore the handheld console and play ten cartridge games.
  say:
    This is Pocket Arcade as a visitor first sees it. <mark:one-page/>One page loads a few script modules and draws a blue handheld console.

    The drawing is clear and the games are real. <mark:no-story/>But the page does not explain the system. A visitor cannot see how a click becomes a running game. The next scenes open the handheld, one layer at a time.

scene casing-bezel "The Casing and the Bezel"
  phase transition
  claim observed
  duration 34
  camera focus lcd, bezel
  tooltip lcd "A canvas in .p-frame. Pixelated rendering keeps the Game Boy pixels sharp at any size."
  tooltip bezel "The blueprint edition paints the player #00216d with a 15px and 75px grid."
  state showcase=muted lcd=added bezel=added visitor=active
  flow visitor->showcase idle
  flow host->showcase idle
  callout lcd "Pixelated canvas, 10:9 aspect" change cue screen
  callout bezel "Blueprint skin: #00216d + drafted grid" change cue skin
  metric "LCD aspect ratio" = "10:9" (observed, source: "Site style sheet: .p-frame aspect-ratio")
  surface ui "Player screen (blueprint edition)"
    | [LCD frame: 10:9 canvas, pixelated]
    | Background #00216d with a 15px / 75px grid
    | Font: Arcade Sans (Inter Tight)
  say:
    The first layer is the display and the bezel. <mark:screen/>The screen is a canvas inside a frame with a ten to nine aspect ratio. Pixelated rendering keeps each game pixel sharp.

    <mark:skin/>The bezel is the edition skin. In the blueprint edition, the player has a deep blue background and a drafted grid, like a technical drawing.

scene cartridge-runtime "A Live Cartridge and the WASM Runtime"
  phase transition
  claim observed
  duration 40
  camera focus router, shelf, rom, emulator, cache
  tooltip router "A single URL. history.state.view holds #/blueprint, /library, or /play/1 to /play/10. cleanAddress removes the hash."
  tooltip emulator "binjgb compiled to WebAssembly. It runs the Game Boy Color ROM in the browser."
  tooltip cache "ARCADE_BINARY: a fetch cache for .bin, .gbc, and .wasm. It retries a failed asset."
  state router=added shelf=added rom=added emulator=added cache=added lcd=normal bezel=normal visitor=active
  flow visitor->router active
  flow router->shelf active
  flow shelf->rom active
  flow host->cache active
  flow cache->emulator active
  flow rom->emulator active
  callout router "One URL holds room, library, game" change cue router
  callout emulator "binjgb.wasm preloaded on play URLs" change cue wasm
  callout cache "Evicts and reloads a failed asset" info cue cache
  metric "Cartridge games on the shelf" = 10 "games" (observed, source: "Page meta description")
  metric "WASM emulator download size" = [UNMEASURED] "KB" (unmeasured)
  surface ui "Cartridge shelf"
    | #/blueprint/library
    | [10 cartridges on a 3D shelf, one spins under the loupe]
    | > select cartridge 1
    | #/blueprint/play/1
    | preload: @engine/binjgb.wasm, @engine/pocket-411e50c17c51.gbc
  say:
    The visitor picks a cartridge from a shelf of ten. <mark:router/>The router keeps the room, the library, and the game in the browser history at one address.

    <mark:wasm/>On a play address, the page preloads the WebAssembly emulator and the cartridge ROM. <mark:cache/>A small fetch cache serves these files. If an asset fails, the cache removes it and loads it again.

scene exploded-io "The Exploded Mainboard and Its I/O Flows"
  phase transition
  claim observed
  duration 40
  camera isometric focus dpad, emulator, lcd, rom
  animate explode
  tooltip dpad "Hit buttons for the D-pad, A, B, Start, and Select."
  state dpad=added emulator=active lcd=active router=normal shelf=normal cache=normal
  flow visitor->router idle
  flow router->shelf idle
  flow router->lcd active
  flow dpad->emulator active
  flow rom->emulator active
  flow emulator->lcd active
  flow cache->emulator idle
  flow host->cache idle
  callout dpad "Input: D-pad, A, B, Start, Select" change cue input
  callout emulator "ROM in, frames out" info cue loop
  callout lcd "Frames drawn to the canvas" info cue frames
  metric "Frame time" = [UNMEASURED] "ms" (unmeasured)
  metric "Input latency" = [UNMEASURED] "ms" (unmeasured)
  surface output "Game loop (cartridge 1)"
    | input  : D-pad / A / B / Start / Select
    | core   : binjgb.wasm + pocket-411e50c17c51.gbc
    | output : canvas frames in .p-frame
    | frame time: [UNMEASURED] ms | input latency: [UNMEASURED] ms
  say:
    Now the layers come apart. <mark:input/>The buttons on the front send input down to the emulator on the mainboard.

    <mark:loop/>The emulator reads the ROM, runs the game, and makes frames. <mark:frames/>The frames go up to the screen canvas. The user view at the left stays pinned while the layers explode. We did not measure frame time or input latency.

scene edition-worlds "Five Edition Worlds"
  phase transition
  claim observed
  duration 34
  camera focus editions, bezel, host
  animate assemble
  tooltip editions "vector, blueprint, spectrum, peel, night. Each edition has its own loader colors."
  state editions=added bezel=active dpad=normal emulator=normal lcd=normal
  flow dpad->emulator idle
  flow emulator->lcd idle
  flow router->lcd idle
  flow host->editions active
  flow editions->bezel active
  callout editions "5 editions, one machine" change cue editions
  callout bezel "Blueprint: #e7f1ff on #022475" info cue blueprint
  metric "Visual editions" = 5 "editions" (observed, source: "Inline loader styles for vector, blueprint, spectrum, peel, night")
  surface output "Edition loader colors"
    | vector    : #73ff95 on #010503
    | blueprint : #e7f1ff on #022475
    | peel      : #ffdb24 on #00778b
    | night     : #ffcf88 on #100b09
    | spectrum  : [colors not inspected]
  say:
    The same machine wears five skins. <mark:editions/>The page defines vector, blueprint, spectrum, peel, and night editions.

    <mark:blueprint/>The blueprint edition uses pale blue ink on deep blue paper. The world selector in this viewer uses the same idea: one system, several visual worlds.

scene narrated-walkthrough "A Narrated Walkthrough, Exported"
  phase after
  claim observed
  duration 40
  camera overview
  animate assemble
  state visitor=active showcase=normal router=active emulator=active lcd=active editions=normal bezel=normal
  flow visitor->showcase active
  flow visitor->router active
  flow router->lcd active
  flow emulator->lcd active
  flow dpad->emulator active
  flow editions->bezel idle
  callout visitor "From first click to running game" change cue story
  callout emulator-core "One story across all 4 layers" info cue layers
  metric "Narrated system walkthroughs" = 1 "walkthrough" (observed, source: "This plan; mockitup export --format audio-manifest writes per-scene SSML and captions.vtt")
  metric "Export targets" = 5 "formats" (observed, source: "mockitup export --format web, script, audio-manifest, slides, video")
  surface terminal "Terminal: mockitup"
    | $ mockitup validate examples/pocket-arcade-decompile/plan.md
    | $ mockitup export examples/pocket-arcade-decompile/plan.md --format all --out out/pocket
    | Exported web, script, audio-manifest, video, slides to out/pocket/
  say:
    <mark:story/>This is the missing story. A visitor opens the page, picks a cartridge, and the router opens the player. The emulator runs the ROM and draws frames. The edition skin paints the result.

    <mark:layers/>One plan now describes all four layers. The same plan exports a web walkthrough, a script, a voice manifest with captions, a slide deck, and a video plan.

after observed:
  verify "`mockitup validate examples/pocket-arcade-decompile/plan.md` reports 0 errors."
  verify "`mockitup export examples/pocket-arcade-decompile/plan.md --format all --out out/pocket` writes the web bundle, script.md, audio-manifest.json, captions.vtt, deck.pptx, and video-plan.json."
  verify "In Playback mode with Narration on, the viewer reads each scene and highlights the callout linked to the current cue."
  verify "Every fact in the plan matches the public page HTML, inline scripts, or style sheet of pocket.openai.chatgpt.site."

  The end state is one Markdown plan that turns the Pocket Arcade page into a narrated system walkthrough. It covers the showcase, the screen and the skin, the router and the cartridge shelf, the WebAssembly emulator and its cache, the input and output loop, and the five editions.

  Truth boundary:
  - Observed: the page structure, the router views, the preloaded engine files, the cache behavior, the player frame, the controls, and the edition colors.
  - Unmeasured: load time, download size, frame time, and input latency.

constraints:
  constraint "The handheld layers are a metaphor. The site is a web page, not hardware."
  constraint "All facts come from a read-only inspection of the public page. No source repository of the site was read."
  constraint "The spectrum edition colors were not inspected. The plan names the edition only."
  constraint "Runtime performance values are `[UNMEASURED]`. Measure them in a browser before you claim them."
  constraint "This plan is not affiliated with the Pocket Arcade site."
```
