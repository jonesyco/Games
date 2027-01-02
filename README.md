# Frame Games

Six wireframe 3D games that run in the browser, plus Doom Driver, a drive through a ruined Portland. Each Frame game is a single HTML file, and none of them need installing.

**[Play them in your browser](https://jonesyco.github.io/Games/)**

| Game | What it is |
| --- | --- |
| [PhaseFrame](#phaseframe) | A puzzle about finding the right point of view |
| [SkyFrame](#skyframe) | Defend a city from the air raid overhead |
| [StarFrame](#starframe) | Man the turrets of a space station that is definitely no moon |
| [SeaFrame](#seaframe) | Be the gunner on the last battleship afloat |
| [DeepFrame](#deepframe) | Command a submarine and hunt by sound |
| [BattleFrame](#battleframe) | Fight a hover tank campaign from inside the cockpit |
| [Doom Driver](#doom-driver) | Haul supplies through zombie-ridden Portland, on its real streets |

## How to play

[Play online](https://jonesyco.github.io/Games/), or download the repository and open any of the `.html` files in a modern desktop browser. You need an internet connection either way, because the games load [three.js](https://threejs.org/) from a CDN. The exception is BattleFrame, which has it built in, so a downloaded copy works offline. Doom Driver is a folder, not a single file, and only runs from a web server, so play that one online.

SkyFrame, StarFrame, SeaFrame and DeepFrame also have on-screen buttons for touch screens.

## PhaseFrame

![PhaseFrame: a pulse of energy travelling from the start through a network of wireframe cubes](screenshots/phaseframe.png)

Carry a pulse of energy from START to GOAL. Links open and close depending on which nodes line up with their floating anchors from where you are looking, so the way through depends on your view. Relays store energy between pulses. There are 15 levels.

| Control | Action |
| --- | --- |
| Drag | Orbit |
| Scroll | Zoom |
| Space or the TRANSMIT button | Send a pulse |
| R | Reset the level |

**[Play](https://jonesyco.github.io/Games/phaseframe.html)** · **File:** [`phaseframe.html`](phaseframe.html)

## SkyFrame

![SkyFrame: twin guns aiming at a bomber, fighters and missiles above a wireframe city](screenshots/skyframe.png)

Defend the city against waves of drones, missiles, fighters, bombers and gunships. Hold a contact in view to identify it, line your barrels up with its lead diamond, and fire. The game ends if every city block falls or you shoot down three friendly aircraft.

Flak unlocks at wave 3 and the railgun at wave 5.

**[Play](https://jonesyco.github.io/Games/skyframe.html)** · **File:** [`skyframe.html`](skyframe.html) · [Controls](#gunner-controls)

## StarFrame

![StarFrame: station turrets firing at approaching starfighters with a wireframe planet behind](screenshots/starframe.png)

"That is no moon, it is your workplace." A space parody of SkyFrame: protect the station's shield generators from Exx-Wings, Why-Wings and the Millennial Falcon, and try not to hit the Tie-Dye Fighters on your own side.

Flak unlocks at wave 3 and the superlaser at wave 5.

**[Play](https://jonesyco.github.io/Games/starframe.html)** · **File:** [`starframe.html`](starframe.html) · [Controls](#gunner-controls)

## SeaFrame

![SeaFrame: a battleship's guns facing torpedo planes, a destroyer and a whale at sunset](screenshots/seaframe.png)

Hold off torpedo boats, planes, destroyers and submarines from the deck of a battleship. Shells arc, so aim high, and use homing torpedoes on submarines when they dive. Watch out for the whales: most are friendly, but not all.

Flak unlocks at wave 3 and the main battery at wave 5.

**[Play](https://jonesyco.github.io/Games/seaframe.html)** · **File:** [`seaframe.html`](seaframe.html) · [Controls](#gunner-controls)

## DeepFrame

![DeepFrame: a submarine's sonar ring showing the sound of a whale, a destroyer and a patrol boat](screenshots/deepframe.png)

You are alone in the dark, and so are they. Every vessel has its own sound, which is also drawn as a waveform, so you can play with the sound off. Aim at a sound and hold still to work out what it is, then send a torpedo. A ping lights up the whole sea, but it tells every enemy where you are.

Go deep to hide, or surface to spot ships by eye and reload faster. Between waves, choose one of three refits for your boat.

| Control | Action |
| --- | --- |
| Mouse or arrow keys | Aim |
| Click or Space | Fire a torpedo |
| W / S | Ahead / astern |
| A / D | Steer |
| Q / Z | Rise / dive (Q again at 40 m to surface) |
| Right-click or E | Ping |
| F | Drop a decoy |
| 1 / 2 / 3 | Choose a refit between waves |
| P | Pause |

**[Play](https://jonesyco.github.io/Games/deepframe.html)** · **File:** [`deepframe.html`](deepframe.html)

## BattleFrame

![BattleFrame: a hover tank cockpit with radar, weapon and armor displays, firing at a support drone in a neon industrial zone](screenshots/battleframe.png)

Drive a hover tank through a branching campaign to the heart of the enemy network. Every campaign is different: choose your route, earn salvage, and spend it on eight weapons and eleven upgrades, nearly all of which cost you something elsewhere. Shields recharge, but armor damage follows you to the next mission.

There are seven kinds of mission, two bosses and six landscapes, each with its own hazard. Progress is saved after every mission. Instant Action gives you a single battle with every weapon.

![The tank selection screen, comparing the Fighter, Paladin and Goliath](screenshots/battleframe-tanks.png)

| Tank | Class | Handling | Starts with |
| --- | --- | --- | --- |
| Fighter | Light | Fast and quick to aim, but fragile | Pulse Cannon, Guided Missiles |
| Paladin | Medium | Balanced, with some weight to it | Pulse Cannon, Heavy Plasma |
| Goliath | Heavy | Slow to move and turn, with twice the armor | Heavy Plasma, Rocket Barrage |

| Control | Action |
| --- | --- |
| Mouse or arrow keys | Aim |
| Click or Space | Fire |
| W / S | Forward / back |
| A / D | Strafe |
| Q / E | Turn the hull |
| Left Shift | Boost |
| 1 to 8 or scroll | Change weapon |
| R | Reload |
| C (hold) | Look around |
| P or Esc | Pause |

Most keys can be changed in the game. It needs a keyboard, so there are no touch controls.

**[Play](https://jonesyco.github.io/Games/battleframe.html)** · **File:** [`battleframe.html`](battleframe.html) · **Source:** [`battleframe/`](battleframe/README.md)

## Doom Driver

![Doom Driver: a truck with its headlights on, driving down a dark, rainy downtown street past a wreck](screenshots/doom-driver.png)

Drive, scavenge and deliver supplies across about 92 square kilometres of Portland, Oregon after the outbreak. Streets, buildings, hills and bridges come from real map and survey data. Pick a neighborhood to start in, get out on foot to search buildings, and watch the weather.

| Control | Action |
| --- | --- |
| W A S D | Drive, or walk when on foot |
| Space | Handbrake |
| F or left click | Fire |
| E | Load, deliver or search |
| G | Get in or out |
| Shift | Sprint on foot |
| H | Use medicine |
| Right drag, Q / Z | Turn the camera |
| Scroll | Zoom |
| C | Camera mode |
| M | Map |
| R | Recover the vehicle |
| Esc | Settings |

It needs a keyboard and mouse. If it runs slowly, lower the graphics quality in Settings.

Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0. Elevation from the U.S. Geological Survey. Full credits are in [`doom-driver/credits.txt`](doom-driver/credits.txt).

**[Play](https://jonesyco.github.io/Games/doom-driver/)** · **Folder:** [`doom-driver/`](doom-driver)

## Gunner controls

SkyFrame, StarFrame and SeaFrame share the same controls.

| Control | Action |
| --- | --- |
| Mouse or arrow keys | Aim |
| Click or Space | Fire |
| Right-click or F | Launch a heat-seeker (a homing torpedo in SeaFrame) |
| 1 / 2 / 3 or Q | Change gun |
| Scroll or Z | Zoom |
| P | Pause |

In these three games and DeepFrame, the menu lets you choose between capturing the mouse and dragging to aim. If you drag to aim, fire with Space.
