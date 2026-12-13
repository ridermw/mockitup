# Pocket Arcade, reproduced in the mockitup lexicon

This plan reproduces the Pocket Arcade handheld from `pocket.openai.chatgpt.site` as an interactive 3D product page. One ```` ```mockitup ```` block declares the console as physical parts: a beveled blue shell, a live 10:9 screen, a D-pad, orange A and B buttons, Start and Select pills, a speaker grille, a mainboard with a system chip, a display ribbon, a battery, a cartridge slot, and a cartridge.

The viewer renders the parts as one handheld. A visitor can press the 3D buttons to steer the ship on the live screen, swap cartridges, and explode the console front to back along Z. The plan also adds what the site does not have: a narrated walkthrough from the closed console to the open blueprint and back.

```mockitup
%% Pocket Arcade: a declarative 3D reproduction with a narrated walkthrough.

world "Pocket Arcade"
subtitle "A cyanotype handheld you can press, open, and play"
status observed
stage assembly
explode_axis z
theme cyanotype-blueprint
style drafting

scope:
  This plan reproduces the look and the interaction model of the Pocket Arcade handheld: a vertical blue console drawn like a blueprint, with a live game on its screen. The visitor can press the controls, swap cartridges, and open the console to see its parts.

  The reproduction is declarative. Every part, color, and screen comes from this Markdown block. The live screen runs procedural canvas mini-games from the mockitup viewer. It does not run a Game Boy Color ROM or the binjgb WebAssembly emulator that the real site uses.

  nongoal "No copy of the site HTML, scripts, images, or game ROMs."
  nongoal "No claims about frame rate, load time, or input latency. These values were not measured."
  nongoal "No reproduction of all ten real cartridges. The viewer ships three procedural mini-games."

layer display  "Display & Bezel"
layer shell    "Front Shell & Controls"
layer board    "Mainboard & System Chip"
layer power    "Power Cell & Cartridge"

%% Display & Bezel (front)
part bezel   "Bezel"        @ display shape bezel  size 2.7,2.6,0.08 at 0,1.2,0.42 fill #0E2A5C : "Recessed dark frame around the screen, with corner ticks and a POCKET mark."
part screen  "Live Screen"  @ display shape screen size 1.9,1.71,0.05 at 0,1.38,0.4 screen space-arcade action btn:a : "A 160 by 144 pixel canvas on the console face. Press A to fire."

%% Front Shell & Controls
part chassis "Front Shell"  @ shell shape chassis size 3.2,5.3,0.9 at 0,0,-0.1 fill #3D6FB8 : "Beveled handheld casing with a raised lip on the front face."
part dpad    "D-Pad"        @ shell shape dpad    size 0.95,0.95,0.12 at -0.82,-0.95,0.42 fill #10264F action dpad:up : "Click an arm of the cross to steer the ship. Keys: I, J, K, L."
part btn-a   "A Button"     @ shell shape button  size 0.46,0.46,0.12 at 1.0,-0.72,0.42 fill #F28C38 action btn:a : "Fires a pulse on the live screen. Key: Enter."
part btn-b   "B Button"     @ shell shape button  size 0.46,0.46,0.12 at 0.42,-1.08,0.42 fill #F28C38 action btn:b : "Boosts the ship for one second."
part start   "Start"        @ shell shape pill    size 0.5,0.16,0.06 at 0.3,-1.95,0.4 rot 0,0,-25 fill #10264F action btn:start : "Loads the next cartridge."
part select  "Select"       @ shell shape pill    size 0.5,0.16,0.06 at -0.35,-1.95,0.4 rot 0,0,-25 fill #10264F action btn:select : "Loads the next cartridge."
part grille  "Speaker"      @ shell shape grille  size 0.8,0.7,0.04 at 1.0,-2.05,0.38 : "Diagonal speaker slots in the shell."

%% Mainboard & System Chip
part pcb     "Mainboard"    @ board shape pcb     size 2.9,4.8,0.08 at 0,-0.1,-0.25 : "Circuit board with bus traces, vias, test pads, and gold contacts."
part soc     "System Chip"  @ board shape chip    size 0.85,0.85,0.08 at 0.25,0.55,-0.17 : "The system chip. It reads input and the cartridge, then draws frames."
part ribbon  "Display Ribbon" @ board shape ribbon size 1.1,0.55,0.03 at -0.6,1.95,-0.18 : "Flex cable from the mainboard to the screen."
part slot    "Cartridge Slot" @ board shape slot  size 2.0,0.32,0.3 at 0,2.25,-0.42 : "Edge connector for the cartridge."

%% Power Cell & Cartridge (back)
part battery "Battery"      @ power shape battery   size 2.2,1.5,0.16 at 0,-1.3,-0.5 : "Flat lithium cell."
part cart    "Cartridge"    @ power shape cartridge size 1.9,2.1,0.24 at 0,2.25,-0.48 action cart:next : "Click to swap the cartridge. The sticker and the screen change together."

group controls "Controls" { dpad, btn-a, btn-b, start, select }
group display-stack "Display stack" { bezel, screen }

dpad    --> soc    : "Direction input" control
btn-a   --> soc    : "Fire" event
btn-b   --> soc    : "Boost" event
cart    --> slot   : "Game data" io
slot    --> soc    : "Cartridge bus" io
soc     --> ribbon : "Frames" data
ribbon  --> screen : "Pixels" data
battery --> pcb    : "Power" io

before:
  The baseline is the Pocket Arcade site as a visitor sees it. A blue blueprint handheld fills the page, and its screen plays a game. The console is a strong product showcase. It does not walk a visitor through its parts or tell one story from start to finish.

  metric "Cartridge games on the real site" = 10 "games" (observed, source: "Page meta description of pocket.openai.chatgpt.site: Explore the handheld console and play ten cartridge games.")
  metric "Narrated walkthroughs on the real site" = 0 "walkthroughs" (observed, source: "Read-only inspection of the page HTML and inline scripts")
  metric "Time to first playable frame" = [UNMEASURED] "s" (unmeasured)

scene closed "The Closed Handheld"
  phase before
  claim observed
  duration 30
  camera hero
  state screen=active chassis=active
  callout screen "Live game on the console face" info cue live
  callout chassis "A showcase with no guided story" warning cue no-story
  metric "Narrated walkthroughs on the real site" = 0 "walkthroughs" (observed, source: "Read-only inspection of the page HTML and inline scripts")
  say:
    This is the handheld, closed. <mark:live/>The screen is live. A yellow ship flies past an orange planet, and you can steer it right now.

    <mark:no-story/>A product page like this one shows the object well. It does not tell you how the parts fit together. This walkthrough opens the console, one layer at a time.

scene face "Front Casing, Bezel and Live Display"
  phase transition
  claim observed
  duration 32
  camera front focus bezel, screen
  state bezel=active screen=active chassis=normal
  tooltip screen "160 by 144 pixels, drawn on a canvas texture on the front face of the part."
  callout bezel "Recessed bezel with registration ticks" change cue bezel
  callout screen "10:9 display keeps running" info cue ratio
  metric "Screen aspect ratio" = "10:9" (observed, source: "Site style sheet: .p-frame aspect-ratio")
  say:
    The first layer is the face. <mark:bezel/>A dark bezel sits in the beveled shell and frames the screen.

    <mark:ratio/>The screen has a ten to nine ratio, like the original handheld. The game keeps running while we look.

scene controls "Tactile Controls and the Signal Path"
  phase transition
  claim observed
  duration 36
  camera focus dpad, btn-a, btn-b, soc
  state dpad=active btn-a=active btn-b=active soc=active bezel=normal
  flow dpad->soc active
  flow btn-a->soc active
  flow btn-b->soc active
  flow soc->ribbon active
  flow ribbon->screen active
  callout controls "Press the D-pad, A, or B" change cue press
  callout dpad->soc "Input travels to the system chip" info cue signal
  callout ribbon->screen "Frames return to the screen" info cue frames
  surface ui "Try it"
    | Click the D-pad arms, or press I, J, K, L
    | Click A, or press Enter, to fire
    | Click B to boost
  say:
    Now the controls. <mark:press/>Click an arm of the D-pad and the ship moves. Click A and it fires.

    <mark:signal/>Each press travels down to the system chip. <mark:frames/>The chip draws a new frame and sends it up the ribbon to the screen.

scene exploded "Exploded Mainboard and Blueprint Cutaway"
  phase transition
  claim observed
  duration 40
  camera cutaway
  animate explode
  state pcb=active soc=active ribbon=active dpad=normal btn-a=normal btn-b=normal
  flow dpad->soc idle
  flow btn-a->soc idle
  flow btn-b->soc idle
  flow soc->ribbon active
  flow ribbon->screen active
  flow battery->pcb active
  callout pcb "Traces, vias, and gold contacts" change cue board
  callout soc "System chip" info cue chip
  callout battery "Flat cell powers the board" info cue power
  metric "Assembly layers" = 4 "layers" (observed, source: "This plan: display, shell, board, power")
  metric "Frame time" = [UNMEASURED] "ms" (unmeasured)
  say:
    The console comes apart along its depth. Dashed rails keep each layer aligned. <mark:board/>Behind the shell is the mainboard, with its traces and contacts.

    <mark:chip/>The system chip sits at the center. <mark:power/>Behind the board, a flat cell powers everything. The screen stays live in front. We did not measure frame time.

scene cartridge "Cartridge Bay and Swappable Editions"
  phase transition
  claim observed
  duration 34
  camera back focus cart, slot, battery
  screen_preset orbital-dash
  state cart=active slot=active pcb=normal ribbon=normal
  flow cart->slot active
  flow slot->soc active
  flow battery->pcb idle
  callout cart "Click to swap cartridges" change cue swap
  callout slot "Edge connector" info cue slot
  metric "Mini-games in this reproduction" = 3 "games" (observed, source: "src/viewer/live-screen.ts CARTRIDGES: Space Arcade, Orbital Dash, Signal Maze")
  say:
    Turn the console around. <mark:swap/>The cartridge sits at the back. Click it and a new game loads. The sticker and the screen change together.

    <mark:slot/>The cartridge plugs into an edge connector on the board. Press W to change the edition of the whole console: cyanotype, paper, or slate.

scene product "Interactive Product with a Guided Walkthrough"
  phase after
  claim observed
  duration 36
  camera hero
  animate explode
  screen_preset space-arcade
  state screen=active soc=active cart=normal slot=normal
  flow cart->slot idle
  flow slot->soc idle
  flow dpad->soc active
  flow soc->ribbon active
  flow ribbon->screen active
  callout screen "Play, open, and listen" change cue play
  callout display-stack "One plan, all four layers" info cue plan
  metric "Narrated walkthroughs" = 1 "walkthrough" (observed, source: "This plan; mockitup export --format audio-manifest writes SSML and captions.vtt")
  metric "Export targets" = 5 "formats" (observed, source: "mockitup export --format web, script, audio-manifest, slides, video")
  say:
    <mark:play/>This is the end state. You can orbit the console, press its buttons, swap cartridges, and open it.

    <mark:plan/>One Markdown plan describes every part and every scene. The same plan exports a web page, a script, a voice manifest with captions, a slide deck, and a video plan.

after observed:
  verify "`mockitup validate examples/pocket-arcade-decompile/plan.md` reports 0 errors."
  verify "`mockitup export examples/pocket-arcade-decompile/plan.md --format all --out out/pocket` writes every export target."
  verify "In the viewer, clicking the 3D D-pad, A, B, or cartridge changes the live screen state."
  verify "Explode moves the front layers to +Z and the back layers to -Z, with dashed alignment rails."

  The end state is one Markdown plan that renders an interactive 3D reproduction of the Pocket Arcade handheld, plus a narrated walkthrough of its parts from the closed console to the exploded blueprint.

  Truth boundary:
  - Observed: the console shape, the blue blueprint style, the 10:9 screen, and the ten cartridges on the real site.
  - Reproduced: the parts and the mini-games are procedural mockitup geometry and canvas drawings.
  - Unmeasured: load time and frame time.

constraints:
  constraint "This plan reproduces the look of pocket.openai.chatgpt.site. It does not copy site assets, scripts, or ROMs."
  constraint "The live screen runs procedural canvas mini-games, not a Game Boy Color ROM in the binjgb WebAssembly emulator."
  constraint "The internal parts (mainboard, chip, ribbon, battery, slot) are an illustration of a handheld. They are not a teardown of real hardware."
  constraint "Runtime performance values are `[UNMEASURED]`. Measure them in a browser before you claim them."
  constraint "This plan is not affiliated with the Pocket Arcade site."
```
