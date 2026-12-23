# Pit to Grid

A 1989 McLaren MP4/5 you can look over in the garage, then ride in, drive or race, in the browser.
Built with React, Three.js and React Three Fiber.

## What you can do

- **Garage:** orbit the car, open the hotspots, pick one of five liveries or mix your own.
- **Ride along:** the autopilot drives. You pick the top speed (120, 220 or 320 km/h) and the camera.
- **Drive:** set lap times and chase your own ghost. Driving help can be full, some or off.
- **Race:** start sixth on the grid against seven rivals.
- **Any time:** day, sunset or night, dry or rain, six cameras, and a photo mode that freezes the action.

Settings and your best lap are kept in the browser's local storage.

## Run it

```sh
npm install
npm run dev
```

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` | Production build in `dist/` |
| `npm run preview` | Serves the production build |
| `npm test` | Drives laps and races without a browser and checks the results |
| `npm run lint` | ESLint |
| `npm run model:lod` | Rebuilds the light car model, `public/f1-lod.glb`, from `public/f1-final.glb` |

## Controls

| Action | Keys |
| --- | --- |
| Throttle and brake | `W` `S` or `↑` `↓` |
| Steer | `A` `D` or `←` `→` |
| Start, stop the autopilot, or brake | `Space` |
| Shift down and up (manual gearbox) | `Q` `E` |
| Hand over to the autopilot, or take the wheel | `T` |
| Reset the car | `R` |
| Back to the garage | `G` |
| Change camera, look back | `C`, hold `V` |
| Autopilot top speed | `1` `2` `3` |
| Time of day, weather | `L`, `K` |
| Photo mode, hide the display | `P`, `H` |
| Sound, full screen | `M`, `F` |
| Show all controls | `/` |

Gamepads and touch screens are supported in the code too. The in-app help lists their controls.

## How the code is laid out

| Folder | What is in it |
| --- | --- |
| `src/sim/` | The track, car physics, autopilot, lap timing and race rules. No rendering, so it also runs in Node. |
| `src/scene/` | Everything drawn in 3D: car, circuit, sky, weather, particles, cameras and post-processing. |
| `src/audio/` | The engine sound, synthesised while you drive, and all other effects. There are no audio files. |
| `src/ui/` | Menus, race display, touch controls, settings and help. |
| `src/store.js` | Shared state and saved settings. |

In development, `window.f1` in the browser console gives access to the simulation, for example
`f1.skip(10)` to jump ten seconds ahead or `f1.bench()` to time a frame.

Picture quality adjusts itself to the computer. You can fix it to low, medium or high in the settings.

## Credits

- Car model: ["McLaren MP4/5 || Formula 1"](https://sketchfab.com/3d-models/mclaren-mp45-formula-1-3059d4532ecd48ca8da41e1cac971f22)
  by dark_igorek, licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
  Modified: recoloured liveries, separated wheels and a simplified version for distant cars.
  Keep this credit if you publish the project.
- Car figures: [Honda's page on the 1989 McLaren Honda MP4/5](https://global.honda/en/F1/machine/1989_McLarenHondaMP45/).
- The rival drivers and the trackside sponsors are made up. Names and logos on the car itself belong to their owners.
