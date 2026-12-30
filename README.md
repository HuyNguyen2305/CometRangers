# Comet Rangers

An endless retro 3D space shooter that runs in your browser. Chase outlaws through asteroid fields, take down mini-bosses, and see how high you can score before the galaxy gets too fast and too deadly. No login, no install.

**[Play it now](https://huynguyen2305.github.io/CometRangers/)** on a computer or a phone.

![Title screen with the ranger ship flying past a ringed planet](docs/title.png)

## How to play

You are always flying forward. Steer so that outlaws drift into the dotted circle ahead of your ship, then fire: the lasers aim at the nearest one for you.

| Action | Computer | Phone |
|---|---|---|
| Glide up, left, down, right | `W` `A` `S` `D` or arrow keys | Joystick, left thumb |
| Lasers | Hold `Space` | **Fire** |
| Homing missile | `J` | **Missile** |
| Dodge roll | `E` | **Roll** |
| Boost / brake | `K` / `L` | **Boost** / **Brake** |
| Pause / mute | `P` / `M` | Pause button / sound button in the menu |
| Full screen | `F`, or the button in the menus | **Full screen** in the menus |
| Start or restart | `Enter` | **Launch** |

![Fighting an outlaw carrier in an asteroid field](docs/chase.png)

### Staying alive

- You have **3 shields**. An enemy shot costs one and an asteroid costs two. One comes back after 15 seconds without damage. A hit with no shields left ends the run.
- **Lasers heat up.** They cool when you stop firing. After 4 seconds of constant fire they overheat and lock for 2 seconds.
- **Dodge roll** makes enemy fire miss you for half a second. Asteroids still hurt.
- **Missiles** are scarce: you start with one, earn another every 8 kills, and can carry three.

### Scoring

You earn 10 points every second you survive, plus points for each kill. Quick kills multiply those points up to 5x, and taking damage resets the multiplier.

| Outlaw | Points | Appears |
|---|---|---|
| Scout | 100 | from the start |
| Fighter, swoops in close | 250 | from 2,500 points |
| Bomber, lays mines | 400 | from 7,500 points |
| Mini-boss: carrier, gunship or sniper | 750 | at 5,000, 15,000, 25,000... |
| Wanted boss, uses all their attacks | 1,500 | every 10,000 points |

Every 2,500 points the ship gets faster, the asteroids get denser and the outlaws shoot more often and more accurately.

![Fighting a wanted boss](docs/boss.png)

### On a phone

Hold it sideways. Touch anywhere on the left half and the joystick jumps to your thumb and follows it. The white ring on Roll and Boost shows how charged they are.

Launching covers the whole screen, and the **Full screen** button in the menus switches it. iPhone browsers don't allow this for web pages, so there choose **Add to Home Screen** from the Share menu and start the game from its icon.

![Phone controls: a small see-through joystick on the left, and four small buttons around Fire on the right](docs/phone.png)

## How to run it

There is nothing to install or build.

1. Download the code: click **Code**, then **Download ZIP**, and unzip it. Or clone it:
   ```
   git clone https://github.com/HuyNguyen2305/CometRangers.git
   ```
2. Open `index.html` in your browser.

To try it on a phone, serve the folder from your computer and open the computer's address on the same Wi-Fi. With Python installed:

```
cd CometRangers
python3 -m http.server 8000
```

Then visit `http://<your computer's IP address>:8000` on the phone.

The game is only static files, so any static web host can serve it. Best scores are saved in each player's own browser.

## Changing the game

Everything is in `game.js`, and the parts you are most likely to change are near the top:

- `KEYS`: the keyboard layout
- `RULES`: shields, lasers, missiles, dodge roll, scoring and boss timing
- `difficulty()`: how the game gets harder as the score rises
- `KINDS`: each outlaw's strength, size and points

Further down, `TRACKS` holds the music. The tunes are written as note names and all sound is generated in code, so there are no audio files.

## License

Comet Rangers is licensed under the [GNU General Public License v3.0](LICENSE). You can use, change and share it, but if you share a changed version, it must be open source under the same license.

It includes [Three.js](https://threejs.org) 0.160.0 (`three.min.js`), which has its own [MIT license](three.LICENSE.txt).
