# RALLYGON 🏁

**Русский** · [English](#english)

Ультра-реалистичный 3D раллийный симулятор на **Three.js** и **Cannon-es**: физика подвески и полного привода, турбомоторы с турбоямой, три легендарных автомобиля, три суровых этапа, живой штурман с голосовыми подсказками и полная локализация на 5 языков (RU/EN/DE/ES/FI), расширенные настройки коммерческого уровня, снегопад с накоплением снега на машине и генеративная музыка в меню.

## Возможности

- **Физика автомобиля**
  - Жёсткое тело шасси (Cannon-es) + рейкаст-подвеска на каждое колесо: пружины, демпфирование сжатия/отбоя, стабилизаторы поперечной устойчивости, видимый ход подвески.
  - Приводы AWD (с распределением момента и блокировкой дифференциалов) / RWD / FWD, перенос веса при торможении/разгоне и кренах, ручник для скандинавских финтов и шпилек.
  - Турбомотор: кривая момента, давление наддува со спул-лагом (у Group B — 1+ секунда!), blow-off valve, отсечка с «bounce», противодавление выхлопа, хлопки при переключениях, ручная (E/Q) и автоматическая коробки, задний ход.
  - Поверхности: гравий, асфальт, грязь, лёд, лужи — свой коэффициент сцепления; состав резины (гравий/асфальт/снег) реально меняет поведение.
- **Автомобили (гараж)**
  1. **1985 Group B Legend** — AWD, 550 л.с., чудовищная турбояма, квадратный аэрообвес.
  2. **1998 JDM Turbo Icon** — AWD, рокот оппозитного мотора, сбалансированный характер.
  3. **Modern WRC Hybrid 2024** — AWD, секвентальная КПП за 45 мс, огромная прижимная сила.
  - Настройки: жёсткость подвески, распределение тормозов, состав резины, тип коробки.
- **Этапы**
  1. **Финляндия** — скоростной лесной гравий, слепые гребени и трамплины, солнечные лучи.
  2. **Монте-Карло** — альпийский асфальт на закате, серпантины, отбойники и ледяные участки.
  3. **Уэльс** — грязь, ливень, глубокие лужи с брызгами, густой туман, работающие дворники.
- **Штурман** — автоматически генерируемые стенограммы поворотов (`6 Left`, `3 Right, don't cut!`, `Hairpin left!`, `Jump over crest!` / «Правый три, не резать!», «Левый шпилька!», «Трамплин!») с голосовыми подсказками через Web Speech API (`ru-RU` / `en-US`) и визуальными карточками на HUD.
- **Звук** — полностью синтезируется Web Audio: двигатель по оборотам, свист турбины и BOV, гравий по днищу, визг резины, ветер, дождь, глухие удары подвески на приземлениях.
- **Графика** — PBR-материалы, тени, отражения окружения (HDRI с CDN с процедурным фолбэком), ACES-тонемаппинг, Bloom, FOV от скорости, тряска камеры, раскалённые тормозные диски, пламя из выхлопа, грязь на кузове, следы шин и шлейфы пыли/грязи/снега.
- **Камеры (C)**: преследования, на капоте, в кокпите (с рулём, который крутится).
- **Настройки**: пресеты графики (низкое→ультра), масштаб разрешения, FOV, вибрация камеры, единицы скорости (км/ч / mph), чувствительность руля, скорость речи штурмана, переопределение погоды, громкости музыки/голоса/эффектов — всё сохраняется.
- **HUD**: аналоговый тахометр со shift-лампами, скорость, передача, давление турбины, бары газа/тормоза/ручника, мини-карта трассы, отсечки времени и рекорды этапов (сохраняются в браузере).

## Управление

| Клавиша | Действие |
|---|---|
| `W` / `↑` | Газ |
| `S` / `↓` | Тормоз / задний ход |
| `A` `D` / `←` `→` | Руль |
| `Space` | Ручной тормоз |
| `E` / `Q` | Передача вверх/вниз (ручной режим) |
| `C` | Смена камеры |
| `R` | Вернуть машину на трассу |
| `L` | Фары |
| `M` | Звук вкл/выкл |
| `Esc` / `P` | Пауза |
| `Enter` | Выбор этапа в меню |

На сенсорных устройствах появляются экранные кнопки.

## Как запустить локально

Нужен любой статический HTTP-сервер (ES-модули и CDN требуют `http://`, открытие по `file://` не сработает):

```bash
# вариант 1 — из комплекта (Python 3)
npm start
# то же самое вручную:
python3 -m http.server 8000 --bind 0.0.0.0

# вариант 2 — Node.js
npx serve .
```

Затем откройте <http://localhost:8000>. Интернет нужен при первой загрузке для CDN-библиотек (Three.js, Cannon-es) и необязательного HDRI — если CDN недоступен, игра подхватит процедурные текстуры и окружение автоматически.

Проверка синтаксиса всех модулей: `npm run check`.

## Публикация на GitHub Pages

1. Запушьте репозиторий на GitHub (ветка `main`).
2. Откройте **Settings → Pages**.
3. В разделе **Build and deployment** выберите **Deploy from a branch**, ветку `main`, папку `/ (root)`.
4. Сохраните — через минуту игра будет доступна по адресу `https://<ваше-имя>.github.io/rallygon/`.

Сборка не требуется: всё работает из CDN прямо в браузере.

## Архитектура

```
index.html                  — оболочка, HUD, меню (DOM-HUD поверх канваса)
src/
  main.js                   — рендер, цикл, камеры, состояния игры
  core/
    AssetLoader.js          — процедурные PBR-текстуры, HDRI/GLB с CDN + фолбэки
    GameData.js, Input.js   — доступ к каталогам, клавиатура/тач
  i18n/translations.js      — RU/EN словарь интерфейса
  cars/
    carDefinitions.js       — кривые момента, КПП, турбо, подвески 3 машин
    CarFactory.js           — детальные процедурные модели (кузов, салон, колёса)
  tracks/
    stageDefinitions.js     — 3 этапа: сплайны, палитры, погода, лёд/лужи
    TrackData.js            — сплайн, аналитическая высота, заметки штурмана
    TrackBuilder.js         — террейн, дорога, лес, отбойники, небо, свет
  physics/VehiclePhysics.js — шасси Cannon-es, рейкаст-подвеска, трансмиссия, шины
  effects/                  — пыль/брызги/дождь (Particles), следы шин (Skidmarks)
  audio/                    — синтезатор звука (AudioEngine), штурман (Codriver)
  ui/                       — UI.js (меню/гараж/HUD) + style.css
scripts/check_syntax.mjs    — проверка синтаксиса модулей
```

Физика: фиксированный шаг 120 Гц; высота трассы — аналитическая функция сплайна (единый источник правды для меша и физики), поэтому машина точно едет по визуальной дороге, летает с трамплинов и не проваливается.

---

<a name="english"></a>
# RALLYGON 🏁 (English)

An ultra-realistic 3D rally simulator built with **Three.js** and **Cannon-es**: suspension & AWD physics, turbocharged engines with spool lag, three legendary cars, three brutal stages, a live co-driver with spoken pace notes, and full localization in 5 languages (RU/EN/DE/ES/FI), commercial-grade settings, snowfall with snow accumulating on the car, and generative menu music.

## Highlights

- **Vehicle physics** — rigid-body chassis (Cannon-es) with per-wheel raycast suspension (springs, bump/rebound damping, anti-roll bars, visible travel), AWD/RWD/FWD drivetrains with differential locks, weight transfer, handbrake turns, turbo boost curves with lag, blow-off valve, rev-limiter bounce, manual/automatic gearboxes, and surface-dependent grip (gravel, tarmac, mud, ice, puddles) modified by tyre compound.
- **Cars** — 1985 Group B Legend (550 hp, huge turbo lag), 1998 JDM Turbo Icon (boxer rumble, balanced), Modern WRC Hybrid 2024 (45 ms sequential shifts, massive downforce). Garage tuning: suspension stiffness, brake bias, tyre compound, gearbox mode.
- **Stages** — Finland forest gravel with blind-crest jumps; Monte Carlo alpine tarmac at dusk with hairpins, guardrails and ice patches; Wales mud-choked rain stage with puddles, fog and working wipers.
- **Co-driver** — auto-generated pace notes (`6 Left`, `Three right, don't cut!`, `Hairpin left!`, `Jump over crest!`) with Web Speech voice callouts (en-US / ru-RU) plus HUD cards.
- **Audio** — fully synthesized with Web Audio: RPM-tracking engine, turbo whistle & BOV flutter, gravel pinging the underbody, tyre screech, wind, rain, landing thuds, exhaust backfires.
- **Graphics & cameras** — PBR materials, real-time shadows, HDRI reflections (CDN with procedural fallback), ACES tone mapping, subtle bloom, speed-dependent FOV, glowing brake discs, exhaust flames, body dirt accumulation, skidmarks and dust/splash plumes. Cameras: chase / hood / cockpit (`C` key).
- **Settings** — graphics presets (low→ultra), resolution scale, FOV, camera shake, speed units (km/h / mph), steering sensitivity, co-driver speech rate, weather override, music/voice/effects volumes — all persisted.
- **HUD** — analog tachometer with shift lights, speed, gear, boost, throttle/brake/handbrake bars, minimap, split times and persistent stage records.

## Controls

`W/↑` throttle · `S/↓` brake/reverse · `A D/← →` steer · `Space` handbrake · `E/Q` gears (manual) · `C` camera · `R` reset car · `L` lights · `M` mute · `Esc/P` pause · `Enter` stage select. Touch controls appear on mobile devices.

## Run locally

Any static server works (ES modules + CDN require `http://`, `file://` won't):

```bash
npm start            # python3 http.server on :8000
# or
npx serve .
```

Open <http://localhost:8000>. Internet is needed on first load for the CDN libraries (Three.js, Cannon-es) and the optional HDRI; procedural fallbacks engage automatically if anything is unreachable. Syntax check: `npm run check`.

## Deploy to GitHub Pages

Push to GitHub → **Settings → Pages** → **Deploy from a branch** → `main` / `/ (root)`. No build step — the game runs straight from CDNs in the browser.

## Architecture

See the tree above: `src/main.js` (renderer/game loop/cameras), `src/core` (assets/input), `src/cars` (definitions + procedural models), `src/tracks` (spline math, heightfield, pace-note generation, scenery builders), `src/physics/VehiclePhysics.js` (Cannon-es chassis, raycast suspension, drivetrain & tyre model at a fixed 120 Hz), `src/effects` (spray/rain particles, skidmarks), `src/audio` (synth engine + co-driver voice), `src/ui` (menus/garage/HUD), `src/i18n` (RU/EN strings). Track height is one analytic function shared by the mesh and the physics, so the car always drives exactly on the visible road — jumps included.

## Сборка Windows .exe (свой HTML-to-EXE конвертер)

Конвертер `tools/html-to-exe.mjs` собирает игру (`index.html` + `src/`) в один портативный `RALLYGON.exe`: внутри exe поднимается локальный сервер на `127.0.0.1` (поэтому ES-модули работают без `file://` и без Python), Three.js/Cannon-es встраиваются локально — интернет не нужен.

```bash
npm install
npm run dist:win        # -> dist-exe/RALLYGON.exe (двойной клик — и игра)
npm run dist:win:nsis   # вариант: установщик вместо портативного exe
npm run dist:stage      # только подготовить офлайн-сборку в build-app/
```

Тот же exe собирается в GitHub Actions на Windows-раннере: вкладка **Actions → Build RALLYGON exe → Run workflow**, файл забирается из артефакта запуска.

## Building the Windows .exe (built-in HTML-to-EXE converter)

`tools/html-to-exe.mjs` packs the game (`index.html` + `src/`) into a single portable `RALLYGON.exe`: the exe starts a local `127.0.0.1` server internally (so ES modules work without `file://` and without Python), and Three.js/Cannon-es are bundled locally — no internet needed.

```bash
npm install
npm run dist:win        # -> dist-exe/RALLYGON.exe (double-click to play)
npm run dist:win:nsis   # alternative: installer instead of portable exe
npm run dist:stage      # only prepare the offline build in build-app/
```

The same exe is built by GitHub Actions on a Windows runner: **Actions → Build RALLYGON exe → Run workflow**, download it from the run's artifact.

## Реальные ассеты и запуск в один клик (Windows)

В репозиторий встроены настоящие ассеты из интернета (three.js r160, MIT — см. `assets/ASSETS.md`): HDRI-небо (рассвет/закат) для отражений, 3D-машина Ferrari у старта и фотографическая текстура травы с нормал-мапой на террейн. Игра и exe работают полностью офлайн.

- **Играть в браузере:** двойной клик по `RUN_GAME.bat` (нужен только Node.js; сам откроет http://127.0.0.1:8000). `index.html` напрямую не открывать — браузер блокирует ES-модули на `file://`.
- **Собрать exe:** двойной клик по `BUILD_EXE.bat` → `dist-exe/RALLYGON.exe`.

## Real bundled assets & one-click Windows launch

Real assets downloaded from the three.js r160 examples (MIT, see `assets/ASSETS.md`) are bundled in `assets/`: sunrise/sunset HDRIs for reflections, a real Ferrari GLB parked at the start, and a photographic grass PBR set on the terrain. The game and the exe run fully offline.

- **Play in browser:** double-click `RUN_GAME.bat` (Node.js only; opens http://127.0.0.1:8000). Never open `index.html` via `file://` — browsers block ES modules there.
- **Build the exe:** double-click `BUILD_EXE.bat` → `dist-exe/RALLYGON.exe`.

## v3: настоящие ассеты из интернета

Скачаны с GitHub и встроены в репозиторий (подробно — `assets/ASSETS.md`): HDRI-небо на каждый этап (рассвет/закат/лес — отражения на машинах), три настоящие GLB-машины у старта (Ferrari, Babylon car, Cesium Milk Truck), фотографические PBR-текстуры асфальта, скалы, песчаного и грязевого обочин, фото-деревья с альфой вместо конусов вблизи. Всё это попадает и в exe — сборка полностью офлайн.

## v3: real assets from the internet

Downloaded from GitHub and bundled (see `assets/ASSETS.md`): per-stage HDRI skies (sunrise/sunset/forest reflections), three real GLB vehicles at the start line (Ferrari, Babylon car, Cesium Milk Truck), photographic asphalt/rock/sand/dirt PBR textures, and alpha photo trees replacing the cones up close. All of it is included in the exe — the build is fully offline.
