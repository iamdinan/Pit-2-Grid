# Features

Everything Pit to Grid can do. For setup and credits, see the [README](README.md).

**[Play it live →](https://pit-2-grid.vercel.app)**

## Ways to play

### Garage

- Look around a detailed 1989 McLaren MP4/5 from any angle, by hand or with a slow automatic orbit.
- Open five points on the car to read about its engine, cockpit, front wing, rear tyres and rear wing.
- Choose from five liveries (Classic, Midnight, Emerald, Papaya and Stealth), or mix your own from two colours.
- Change the livery, time of day and weather here or while you drive.
- Garage screens show the car's live revs, speed and position on the lap.

### Ride along

- The autopilot drives out of the garage, through the pit lane and around the circuit.
- Pick its top speed: 120, 220 or 320 km/h.
- Stop and start it whenever you like.
- Take the wheel at any moment, and hand it back just as easily.

### Drive

- Begin with a rolling start, so the first lap counts.
- See your lap time, three sectors, best lap, last lap and the live gap to your best.
- Chase a ghost of your best lap, or turn the ghost off.
- Delete your best lap to start fresh.
- Laps that leave the track are deleted, and autopilot laps never count as yours.

### Race

- Start sixth on the grid against seven rivals, each with their own name, colours and skill.
- Five red lights, then go. The delay before they go out changes every time.
- Choose 1, 3, 5 or 10 laps, and easy, medium or hard rivals.
- Rivals look for a way past, leave room when alongside, and can be bumped.
- Follow the live order and gaps, then see the full results with everyone's best lap.
- Let the autopilot take over mid-race if you need a break, and race again straight from the results.

### Challenge a friend

- Send your best lap as a link, from the garage or the lap timer. Phones open their share menu, and computers copy the link.
- The link opens the game with your time as the one to beat.
- The target stays on your friend's lap timer, and the game tells them when they have beaten it.
- They can send their own time straight back.
- Not in the mood? Skip the challenge and play as normal.

## Driving

- **Car:** six gears, about 325 km/h, and downforce that adds grip as speed builds.
- **Grip:** tyres share their grip between braking, accelerating and turning. Rain takes away about a quarter of it.
- **Surfaces:** asphalt, kerbs, grass and gravel each grip and slow the car differently.
- **Contact:** walls and other cars push back, slow you down and shake the camera.
- **Driving help:**
  - *Full* steers through bends and brakes when you leave it too late.
  - *Some* keeps traction control and anti-lock brakes.
  - *Off* leaves it all to you, wheelspin and locked brakes included.
- **Gearbox:** automatic or manual. It refuses a downshift that would over-rev the engine.
- **Braking guide:** arrows on the best line turn from green to red when it is time to brake. You can turn them off.
- **Reverse:** stop, then hold the brake to back up.
- **Reset:** put the car back on the track at any time.
- **Display:** speed, gear, revs, pedals and a map of the circuit, with every rival on it in a race.
- **Pit lane:** an 80 km/h limiter, with a flashing rear light.
- **Warnings:** wrong way, track limits, and a reminder to reset when you are stuck.

## The circuit

- A 2 km lap with a pit building, control tower, start gantry and a tyre-shaped arch.
- Grandstands with a crowd, marshal posts, flags, braking boards, invented sponsors and an airship overhead.
- Day, sunset and night, with floodlights and stars after dark.
- Dry or rain. Changes fade in, and you can make them while driving.

## Looks and sound

- Reflections on the paintwork, the garage floor and wet asphalt.
- Tyre smoke, spray, dust, sparks, exhaust flames, tyre marks and glowing brakes.
- Raindrops on the lens, and a sense of speed from motion blur.
- A V10 engine made live as you drive, not a recording.
- Sound that changes with distance and direction, plus wind, rain, tyres, crowd, impacts and start lights.

## Cameras and photos

- Six cameras: orbit, chase, onboard, cockpit, trackside and helicopter, plus a look back.
- Photo mode freezes the action so you can look around, zoom, move the camera and save the picture.
- Hide the whole display with one key.

## Controls

| Action | Keyboard | Gamepad |
| --- | --- | --- |
| Throttle and brake | `W` `S` or `↑` `↓` | Right and left trigger |
| Steer | `A` `D` or `←` `→` | Left stick |
| Start, stop the autopilot, or brake | `Space` | Menu or options (start and stop) |
| Shift down and up | `Q` `E` | Shoulder buttons |
| Autopilot on or off | `T` | |
| Reset the car | `R` | View or share |
| Back to the garage | `G` | |
| Next camera, previous camera | `C`, `Shift` + `C` | Y or triangle (next) |
| Look back | Hold `V` | B or circle |
| Autopilot top speed | `1` `2` `3` | |
| Time of day, weather | `L`, `K` | |
| Photo mode, hide the display | `P`, `H` | |
| Sound, full screen | `M`, `F` | |
| Show all controls | `/` | |
| Close a menu, or leave photo mode | `Esc` | |

With a mouse, drag to look around and scroll to zoom in the orbit camera and photo mode. Right-drag moves the camera in photo mode.

On phones and tablets, slide your left thumb to steer and use the pedals under your right. Drag to look around and pinch to zoom.

## Settings and comfort

- Picture quality adapts to the device, or can be fixed at low, medium or high.
- Turn the sound on or off, and set the volume.
- Buttons fade away while you drive with the mouse still.
- Layouts for desktops, tablets and phones, upright or sideways.
- Opening the settings or help while you drive pauses the game.
- Respects the system setting for less motion: no camera shake, speed blur or automatic orbit.
- Menus work with a keyboard and are labelled for screen readers.
- Your settings, custom livery and best lap are remembered on your device.

## Install and share

- Install the game on a phone or computer, with its own icon and a full-screen view. It still needs an internet connection.
- Shared links show a preview picture, title and description.
- Search engines get a clear title, description, sitemap and game details.
- Visits are counted without cookies, using Vercel Web Analytics.

## Under the hood

- Built with React, Three.js and React Three Fiber.
- The driving model runs without a browser, so automated tests can drive laps and full races.
- A lighter version of the car is used for rivals, shadows and reflections.
