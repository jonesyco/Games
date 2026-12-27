# Frame Games

Five wireframe 3D games that run in the browser. Each game is a single HTML file with nothing to install or build.

| Game | What it is |
| --- | --- |
| [PhaseFrame](#phaseframe) | A puzzle about finding the right point of view |
| [SkyFrame](#skyframe) | Defend a city from the air raid overhead |
| [StarFrame](#starframe) | Man the turrets of a space station that is definitely no moon |
| [SeaFrame](#seaframe) | Be the gunner on the last battleship afloat |
| [DeepFrame](#deepframe) | Command a submarine and hunt by sound |

## How to play

Download or clone the repository, then open any of the `.html` files in a modern desktop browser. You need an internet connection, because the games load [three.js](https://threejs.org/) from a CDN.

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

**File:** [`phaseframe.html`](phaseframe.html)

## SkyFrame

![SkyFrame: twin guns aiming at a bomber, fighters and missiles above a wireframe city](screenshots/skyframe.png)

Defend the city against waves of drones, missiles, fighters, bombers and gunships. Hold a contact in view to identify it, line your barrels up with its lead diamond, and fire. The game ends if every city block falls or you shoot down three friendly aircraft.

Flak unlocks at wave 3 and the railgun at wave 5.

**File:** [`skyframe.html`](skyframe.html) · [Controls](#gunner-controls)

## StarFrame

![StarFrame: station turrets firing at approaching starfighters with a wireframe planet behind](screenshots/starframe.png)

"That is no moon, it is your workplace." A space parody of SkyFrame: protect the station's shield generators from Exx-Wings, Why-Wings and the Millennial Falcon, and try not to hit the Tie-Dye Fighters on your own side.

Flak unlocks at wave 3 and the superlaser at wave 5.

**File:** [`starframe.html`](starframe.html) · [Controls](#gunner-controls)

## SeaFrame

![SeaFrame: a battleship's guns facing torpedo planes, a destroyer and a whale at sunset](screenshots/seaframe.png)

Hold off torpedo boats, planes, destroyers and submarines from the deck of a battleship. Shells arc, so aim high, and use homing torpedoes on submarines when they dive. Watch out for the whales: most are friendly, but not all.

Flak unlocks at wave 3 and the main battery at wave 5.

**File:** [`seaframe.html`](seaframe.html) · [Controls](#gunner-controls)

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

**File:** [`deepframe.html`](deepframe.html)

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
