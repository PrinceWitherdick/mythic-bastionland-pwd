# Mythic Bastionland for Foundry VTT

An unofficial [Foundry VTT](https://foundryvtt.com) system for playing [Mythic Bastionland](https://www.bastionland.com) by Chris McDowall, made with his permission. It is not an official Bastionland Press product.

[![Watch the video on YouTube](https://img.youtube.com/vi/R_7xp_46yaM/maxresdefault.jpg)](https://www.youtube.com/watch?v=R_7xp_46yaM)

[![ko-fi](https://ko-fi.com/img/githubbutton_sm.svg)](https://ko-fi.com/V8L6287YU9)

> **You need the rulebook PDF.** Without a purchased copy of the Mythic Bastionland PDF, this system is practically useless: no Knights, Seers or Myths to choose from, no Spark Tables, no portraits and no compendiums, just empty sheets and a blank map. [Buy the book](https://bastionlandpress.com/collections/all), then import your PDF with the **Import PDF** macro or the Welcome window.

It ships none of the book's text, and none of its art beyond the free Blank Realm sheet's map legend. The rules it shows in the book's own words, and everything else from the book, are read from your own copy of the PDF (see [Art and text from your own book](#art-and-text-from-your-own-book)).

**New here?** The [wiki](https://github.com/PrinceWitherdick/mythic-bastionland-pwd/wiki) shows everything the system does, with pictures, including the tricks that are easy to miss. In Foundry, the **Tutorial** macro on everybody's hotbar opens ten short lessons for players and Referees, played with the real sheet, map and Toolkit on a practice ground that touches nothing in your game.

## 🤖 Created in collaboration with AI to facilitate rapid development. Absolutely no image generation was or will be used.

## Features

Everything below is built into the system. No extra modules required.

### For Players

#### The Knight Sheet

Laid out after the official printed sheet: Virtues and Guard, Glory, Age and Rank, Conditions, Property, Ability, Passion, Scars and Feats. Click a Virtue to roll a Save. Rank follows from Glory, and conditions such as Exhausted or Impaired follow from the Virtues. Side tabs hold the Knight's **Property, Steed and Squire**, the **Seer** who knighted them, the **Chronicle**, and your own **Settings** (text size, contrast, typeface, reduced motion).

Hover a rule word such as Exposed, Hefty or Gambit, or a heading such as Glory or Passion, to see what the book says about it, once your PDF is imported. The title bar has a **Ledger** of every change made to the Knight. **Domain Posts** on the Knight page lists the Domain they rule and any seat they hold, and founds a Domain for a Knight who rules none.

#### Making a Knight

**New Knight** makes a Knight the way the book does. Pick a Start, roll Virtues and GD, then roll for one of the 72 Knights or pick one yourself. Name them, or roll a name. Applying fills in the whole sheet: portrait, Seer, Property, Ability, Passion, the Knight's d6 table and the kit every Knight carries.

The table is the one thing left for the Knight to roll. Until they have, a **Still to do** line under the sheet's header says so on every page, with a button that opens the table, and the table's die on the Property page reads **To roll**. A Knight filled in by hand is asked the same way for who they are, their Ability and their Passion. Once the table is rolled, rolling again asks first, shows what would be lost and tells a player to check with the Referee; a table the book has a Knight roll again, such as each Season, doesn't ask.

Players can make their own Knights. A Referee can also make blank Knights ahead of time and hand each one to a player, who chooses the Knight when they open it. Where the players rolled their Knights at the table, the Referee sets **Their Knight** on each blank sheet first, which makes their Property and steed, and the player only rolls Virtues and Guard and names them. **Take a Squire** and **Take a Steed** add the rest of the retinue. Squires are for a Company of 2 Knights or fewer unless the Referee turns on **Squires in Any Company**. **Knight this Squire** promotes a Squire who has earned it.

#### Heraldry

Click the shield to paint it with heraldry's tinctures and divisions. **Add a charge** offers 1,279 lions, towers, wyverns, crosses and more, drawn after public-domain heraldry books. **Shield shape** offers twenty shields, from the Norman kite to the jouster's targe. **Randomize** paints a whole coat of arms and follows the rule of tincture. Every charge, picture and painting, and the arms' field, sits on a layer of its own, listed under the shield, to bring forward, send back, move or remove later. A Knight's Token wears their shield.

#### Combat

**Attack** rolls every weapon, shield and bonus die together, and holds the roll to the rules for wielding: Hefty and Long weapons, Slow weapons after moving, fighting mounted, specialist weapons, confined spaces. The chat card then walks through the book's steps:

- **Deny:** discard a die after an SPI Save.
- **Gambits:** spend a die of 4+ (or use Focus), with a VIG Save for the foe. Impair, Stop and Trap stay on the foe until they lapse by turn order.
- **Apply Damage:** Armour, then GD, then VIG, then any Scars. A Knight who falls gets **A Knight Falls**, so their player can carry on with a new Knight, their Squire or a follower.

**Duel** runs a duel or a joust, with Glory staked if the fighters choose. Both Attacks resolve at the same time.

**Combat buttons:** click a Token that's in a Combat and Attack, Take Damage and its three Saves come up beside it, with Morale for an NPC, so nobody has to open a sheet in the middle of a fight.

**Battlefield:** a fight here needs no map, so **New Battlefield**, beside Create Combat in the Combat tab, makes a page of parchment with no grid instead. A window asks who of the Company fights, whom they face (from the world or the imported compendiums, and how many of each), and whether the Company is caught unready. The Company stands down the left of the page and their foes down the right, the tracker is filled with the Company first, and ending the fight offers to put the page away. Each Myth's Cast in the Referee Toolkit has the same button.

#### Property

Weapons, armour and gear sort themselves by die and by armour piece. Worn armour adds up to the Armour score, one piece of each type. Items can have a rarity, a count, a restock, a **Broken** mark, armour that only counts in some situations, bucklers, wooden weapons, a second way to fight, poisons, and Remedies that restore a Virtue.

### For Referees

#### Referee Toolkit

Every world gets one **Referee Toolkit**, the Referee's own sheet. Press **C** to open it, or use the first slot on the hotbar.

- **The Company:** the page the Toolkit opens on. Every Knight of the Company side by side with their steed, their Squire and the Squire's steed, each with their Virtues, Guard, Armour, conditions and weapons in hand. Click a name or a picture to open that sheet. Drag a Knight no player owns onto the page to add them to the Company.
- **Myths and Omens:** each Myth of the Realm on one row, with Omens counted as they're met, its Cast ready to drop into the world, and its d6 table with a roll button. **Myth Resolved** awards the Glory and rolls the Myth that replaces it. The City Quest is kept here too.
- **Places:** every hex the Company has visited and every place in the Realm, one row each with what stands there, its visits and the wilderness last rolled, plus the Sites you've made. Click a row to open the hex in the Places window, where its notes and rolls are kept. You can search them, notes and rolls included. List them by visit, by kind, or as **Tracking**: your own list of hexes to keep an eye on, added by clicking them on the map or with the pin on any row.
- **Time:** the current Season, its events, the Crisis Rolls owed, Glory, and a log of past Seasons.
- **Notes**, and the Referee's settings.

#### Time and the Calendar

The Phase, Season and Age sit in a bar at the top of the screen. The Referee's buttons move time on: **Next Phase**, **Weeks Pass** (each Season's feast, mass and Tax, Tithe or Levy), **Months Pass** to turn the Season with its pursuits, and **Years Pass** to turn the Age with Duty, Succession or Legacy, ageing and Glory. **End the Session** walks through the book's end-of-session steps and keeps the recap with that Season.

#### The Realm

**New Realm**, at the top of the Scenes tab, rolls a Realm onto a Scene the way the book's Creating a Realm page does: terrain, a river, four Holdings, six Myths, Landmarks and Barriers. The same seed always gives the same map. Reroll until you like it, then keep it. You can also:

- **Draw it yourself**, one step at a time, with the book's instructions beside the map.
- **Import a map** drawn on paper, scanned or photographed, and line the hexes up over it. A painted map with no hexes on it works too: the Realm lays its own over it, as many as the map's shape takes.
- Untick any part of the setup to draw it by hand, or ignore the rules and set your own counts.

When a new world's Referee closes the Welcome window, a short Foundry Tour points them to the Scenes tab and New Realm. They can play it again from **Tour Management** in the Settings tab.

Players see the terrain, the river and the Holdings. Myths, Landmarks and Barriers stay hidden until revealed, and Tokens can't walk through a Barrier. One **Company** Token stands for the whole party. The **Travel** and **Rest and Exploration** rules sit on either side of the map, with Referee buttons for the Wilderness Roll, weather, hardships, gathering folklore, searching and looking from a vantage point. The Wilderness Roll can be changed from the book's d6 to a table of your own, with others for some terrains or Seasons. When the Company reaches a new hex, it opens in **Places** for the Referee, whose **Lay of the Land** under it keeps the Spark Table rolls made there. The first time the Company rests in a Wilderness hex with nothing kept in it, its land and one feature are rolled on the Nature tables and kept, so it's the same place when they come back (the **Roll a New Hex's Land** setting turns this off). Its **Random Page Prompt** opens a random spread and the prompts along its foot (p19, p179): click the ones you'll use, then **Save to hex** and click a hex on the map to keep them there.

Players keep their own record of the Realm. A dashed line marks every hex the Company has been to, and anyone can hide the marks for themselves with the footprints among the Token tools or on the Settings page. Open **Places** from the Token tools, the players' hotbar or the Knight sheet's **Travels** page, or double-click a hex to open it with that hex chosen. It shows the record three ways:

- **Places:** a list, with the places of note above the plain wilderness and the hexes only heard of after them. Sort it by when each place was last reached, by name or by visits.
- **Chart:** the Company's own map. Only the hexes it knows are drawn in, with marks for the Holdings, Myths and Landmarks found and the Barriers met, and it can draw the way the Company went.
- **Journey:** a log by Season and day of each hex come into, each thing told and each Barrier met.

Search and the filters (Holdings, Landmarks, Myths, Told, Noted, Not Visited) narrow all three. The hex chosen shows beside them:

- what stands there that they've found, and when they were there
- what the Referee told them with **Tell the players**, kept as it was said
- a note any player can write for the whole table (a Referee has to be online to save it)

Pointing at a hex on the map also shows the latest thing told of it and the Company's note. Nothing they haven't found shows, and none of the Referee's own notes or Spark Table rolls. A Referee sees the same pages as the players do, can choose any hex (Inspect, a double-click, or a place in the Referee Toolkit opens it here), and changes what the players know where it's shown: the told notes each have a ×, and the Company's note is theirs to write too. Below it is the hex's **Lay of the Land**, the Referee's alone: what stands there that the players haven't found, the **Referee's Notes** (what to tell the players, and the secrets that are never sent to them), the Spark Table rolls kept there, the exploration rolls and **Forget What's Kept Here**. A pen beside the hex's terrain, shown on hover, opens **Edit this hex** in a window of its own, to change the hex itself. Everything about a hex is read and changed in this one place. What the players were told and their note live in the Scene, so like everything else on it they reach every browser.

Each hex the Referee rolls or writes something for also gets a markdown **Journal entry**, filed in a folder for its Realm and kept up to date as the hex changes. It has two pages:

- **What the Company Knows**, the same page the players' Places shows
- **Referee's Notes**, for the Referee alone

Players can open the entry once they could open the hex in their Places, and they see only the Company's page. The hex's Lay of the Land in Places has a **Journal** button that opens it. The entry's **Referee's Notes** page, for the Referee alone, is a copy of the hex's Referee's Notes, secrets included, so there's one place to write it; what a Referee wrote by hand on an older entry's notes page is added to the hex's note the first time the entry is brought up to date. Turn the entries off with **Journal Entries for Hexes** in the settings.

The map looks like the Realm Sheets, traced from the Blank Realm legend. **Realm Appearance** offers other skins, colour sets and your own pictures.

#### Sites

**New Site** makes a Journal entry with a map drawn the way the book describes Sites. Mark features, dangers, treasure and routes on a hexagon, roll whatever you haven't drawn, and reveal the Site to players as they explore it. A Site can be put in a hex of the Realm: the hex then lists it in Places, for you and, once you've shared it, for the players.

#### NPCs, Structures and Domains

- **NPC** sheets are laid out like the book's stat blocks. They cover Warbands with their scale, upkeep and a leader fighting from the front, plus Morale and Reaction rolls. **Paste Stat Block** fills one in from text copied out of your PDF.
- **Structure** sheets are for ships, walls, gates and siege engines, with their own Damage, repairs and collisions.
- **Domain** sheets are for a ruler's Holding: Council seats and their tasks, the Court, Crises and the Crisis Roll, misrule, mustering Warbands, succession and conquest.

#### Referee Tools

Buttons in the Roll Tables tab roll the book's quick tables (the Luck Roll, Passage of Time, Travelling Blind, Dire Weather and more) and open the **Spark Tables**. Each Referee's hotbar gets the Toolkit, the Rulebook, End the Session, New Site, the Luck Roll and Attack; each player's gets Attack, Places, the Timeline and the Luck Roll.

#### Rules from the author's blog

Chris McDowall has posted more rules on his blog than the book holds. Many of them are here, each a world setting that is off until the Referee turns it on, one by one or all together on the Toolkit's Settings tab: One-session Realms, More Landmarks, Holding Threads, Feast Pursuits, the months' names, the Knightly Grind, Strange Knights, Raider Mode, his d66 tables for what happens between Seasons and Ages and for how the old die, d72 Squires, Mythic Rivers, the d6 Sceptres, four levers for big Companies, and two of his games of Seerbones. None is from the book, and he calls several of them untested. The wiki's Time, Phases and Seasons page says what each does.

Each comes from a post you can read in full:

| What it is here | His post |
|---|---|
| One-session Realms | [Mythic One-Shots](https://www.bastionland.com/2025/05/mythic-one-shots.html) |
| More Landmarks | [More Landmarks](https://www.bastionland.com/2025/10/more-landmarks.html) |
| Holding Threads | [Holding Threads](https://www.bastionland.com/2025/09/holding-threads.html) |
| Feast Pursuits | [Mythic Feasts](https://www.bastionland.com/2025/09/mythic-feasts.html) |
| Name the Months | [A Mythic Calendar](https://www.bastionland.com/2024/10/a-mythic-calendar.html) |
| The Knightly Grind | [The Knightly Grind](https://www.bastionland.com/2025/08/the-knightly-grind.html) |
| Strange Knights | [Strange Knights](https://www.bastionland.com/2025/10/strange-knights.html) |
| Raider Mode | [Raider Mode](https://www.bastionland.com/2023/11/mythic-bastionland-raider-mode.html), and [Big Companies](https://www.bastionland.com/2026/03/big-companies.html) for the Grand Company |
| Between the Seasons and Ages | [Between the Seasons](https://www.bastionland.com/2025/05/between-seasons.html) and [Between the Ages](https://www.bastionland.com/2025/05/between-ages.html), in his words |
| How Did They Die? | [How Did they Die?](https://www.bastionland.com/2025/05/how-did-they-die.html), in his words |
| d72 Squires | [d72 Squires](https://www.bastionland.com/2025/07/d72-squires.html), in his words |
| Mythic Rivers | [Mythic Rivers](https://www.bastionland.com/2025/08/mythic-rivers.html) |
| The d6 Sceptres | [The d6 Sceptres](https://www.bastionland.com/2024/12/the-d6-sceptres.html) |
| Seerbones | [Seerbones](https://www.bastionland.com/2025/06/seerbones.html) |
| No Gambit Stacking, Natural Weapons Resist Impair, Uncertain Initiative | [Impairing Impairing](https://www.bastionland.com/2025/07/impairing-impairing.html) |
| Rookie Knights | [Big Companies](https://www.bastionland.com/2026/03/big-companies.html) |
| A hex as near to one Holding as to another is disputed (no setting) | [The Tax, the Tithe, and the Levy](https://www.bastionland.com/2025/10/the-tax-tithe-and-levy.html) |

His answers to rules questions, [Guidance from the Seers](https://www.bastionland.com/2025/07/guidance-from-seers-mythic-bastionland.html), were read too, to check the system against.

### Art and text from your own book

None of the book's text ships with the system (the tables marked above as in his words are from his blog), and of its art only the free Blank Realm sheet's legend does. If you own the rulebook PDF, the **Import PDF** macro (or the **Welcome** window a new world opens with) reads your copy, locally in your browser, and brings in:

- the book's own words for the rules the system shows: Travel and Exploration beside the map, the Knighthood page, the rule word tips, the Basic Rules shown while the game is paused, the Scars, the seasonal events, and the Council and Court. Until then each shows the system's own short line or nothing, with the page to read;
- every Knight's and Seer's portrait and every Myth's illustration;
- a picture of each Knight's page, which a player opens from their own sheet;
- each Knight's verse, Property, Ability, Passion and table, each Seer's traits, each Myth's Omens, Cast and table, the Spark Tables and the City Quest;
- **Arms & Goods** and **Beasts, Hirelings & Warbands** compendiums;
- an **NPCs** compendium of Seers, Myth Casts and the City Quest Cast, visible to Referees only.

Nothing is uploaded anywhere. The pictures and text are saved under `mythic-bastionland-art/` in your own Foundry data folder, never in the system folder. Anyone who can reach your Foundry server can fetch files from that folder.

The same PDF can be opened in Foundry as a **Rulebook** reader, bound to the **B** key. Every page number in the system's windows and chat cards, such as "(p16)", opens the book at that page, and a Referee can show a page to the table.

---

## Prerequisites

- Foundry VTT v13 or v14
- A purchased copy of the Mythic Bastionland PDF. The system does very little without it.

## Installation

In Foundry VTT, go to **Game Systems -> Install System** and paste this manifest URL:

```
https://github.com/PrinceWitherdick/mythic-bastionland-pwd/releases/latest/download/system.json
```

That is all you need. Install it and start a world. Foundry's **Update** button picks up each new release from the same URL.

## Recommended Modules

- **[Dice So Nice!](https://foundryvtt.com/packages/dice-so-nice)** rolls the dice on the table in 3D. Every roll in the system uses Foundry's dice, so there's nothing to set up.
- **[Sequencer](https://foundryvtt.com/packages/sequencer)** and **[JB2A](https://foundryvtt.com/packages/JB2A_DnD5e)** animate Attacks on the map: swords swing, arrows fly, and blood marks whoever loses VIG. Each animation is picked from the weapon's name. The free JB2A is enough.
- **[SoundFx Library](https://foundryvtt.com/packages/soundfxlibrary)** adds sound to those Attacks, with or without Sequencer.
- **[FXMaster](https://foundryvtt.com/packages/fxmaster)** draws the weather on the players' Scene: the day's Sky and Weather roll sets it each morning, and the Referee can pick another from the Toolkit. The weather picker can take it off the map for a while, and the Settings tab can switch single parts of it off, such as the hail or the storm's grey light.
- **[Tokenizer](https://foundryvtt.com/packages/vtta-tokenizer)** makes round map tokens from Knight and NPC portraits, with a frame and a background of your choosing.

The Attack effects are one world setting, **Attack Effects on the Map**, which is on by default and does nothing when these modules aren't installed. Anyone with **Reduce Motion** turned on hears the sounds but sees no animation.

## Development

Clone the repository into your Foundry data folder's `systems` directory:

```sh
git clone https://github.com/PrinceWitherdick/mythic-bastionland-pwd.git "<Foundry data>/Data/systems/mythic-bastionland-pwd"
```

```sh
npm install
npm test          # rules, templates, and localization keys
npm run lint
npm run build     # release bundle, dist/mythic-bastionland.js
npm run pack      # compile packs/src into LevelDB packs (with Foundry closed)
npm run unpack    # extract packs back to packs/src
```

A checkout runs straight from the source files. A release runs from the single bundled file. Game arithmetic lives in `module/rules/` as plain functions with no Foundry dependency, so all of it is unit tested. The system id is defined only in `module/system-id.js`.

How the sheets, windows, dialogs and chat cards should look is written down in [STYLE-GUIDE.md](STYLE-GUIDE.md); the Knight sheet is the reference.

No words of the book belong in the repository, code comments and tests included. A passage the system shows in the book's words is added to `module/rules/book-prints.js` as a page and fingerprint with `node scripts/book-text.js print`, and `node scripts/book-text.js overlap` checks, against your own PDFs, that nothing else has crept in. Both take Foundry's copy of pdf.js through `PDFJS` (see the top of `scripts/book-text.js`).

## Credits

- **Mythic Bastionland** © Chris McDowall, [Bastionland Press](https://www.bastionland.com). The Realm's terrain, Holdings and Landmarks are traced from the free Blank Realm sheet's map legend. The rules shown in the book's words are read from your own copy.
- **Fonts:** [IM Fell English](https://fonts.google.com/specimen/IM+Fell+English), [UnifrakturCook](https://fonts.google.com/specimen/UnifrakturCook), [EB Garamond](https://fonts.google.com/specimen/EB+Garamond) and [Pirata One](https://fonts.google.com/specimen/Pirata+One), under the SIL Open Font License (`assets/fonts/licenses`).
- **Heraldic charges and the Armorial Realm skin** are adapted from the [Book of Traceable Heraldic Art](https://heraldicart.org), digital illustration by Mathghamhain Ua Ruadháin, © 2016–2023 Matthew Simon Ryan Cavalletto. Only drawings after public-domain books are used. They're shared under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), which covers those drawings and the pictures made from them (`assets/heraldry/charges/`, `assets/realm/armorial/` and each skin's `seat.svg`). Per-drawing credits are in [assets/heraldry/charges/CREDITS.md](assets/heraldry/charges/CREDITS.md) and in each file.
- **Icons** from [game-icons.net](https://game-icons.net) by Delapouite, Lorc, Skoll, Caro Asercion, Carl Olsen, Cathelineau, HeavenlyDog, Lucas and sbed, under [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/), recoloured. They're used for goods, macros, Company Tokens, the Realm's towns and castles, the Referee Toolkit and the Squire. Each picture carries its credit, and the lists are in [goods](assets/icons/goods/CREDITS.md), [macro](assets/icons/macros/CREDITS.md) and [Company](assets/icons/company/CREDITS.md) CREDITS.md files.
- **Seerbones pictures:** the hand is a study by Theo van Doesburg (c. 1906), and the pieces are a watercolour, a gouache, a botanical plate and two museum photographs, from the Centraal Museum, the Metropolitan Museum of Art and the National Gallery of Art. All are CC0 or in the public domain, and were cut out and made smaller. Each is credited in [assets/seerbones/CREDITS.md](assets/seerbones/CREDITS.md).
- **Draw Straws pictures:** the cup is [Wooden Noggin](https://commons.wikimedia.org/wiki/File:Wilbur_M_Rice,_Wooden_Noggin,_c._1941,_NGA_27064.jpg), a watercolour by Wilbur M Rice (c. 1941) from the National Gallery of Art's Index of American Design, given to the public domain under [CC0](https://creativecommons.org/publicdomain/zero/1.0/). The straw is an ear of wheat from a [plate](https://commons.wikimedia.org/wiki/File:Triticum_aestivum_illustration_(01).jpg) of Nikolaus Thomas Host's *Icones et descriptiones graminum austriacorum* (1801 to 1809), in the public domain. Two of the banners are a strip of William Morris's vine border from the [Kelmscott Chaucer](https://commons.wikimedia.org/wiki/File:William_Morris_-_The_Works_of_Geoffrey_Chaucer_(The_Kelmscott_Chaucer)_-_Google_Art_Project.jpg) (1896), in the public domain. The third is from the [Hours of Charles the Noble](https://clevelandart.org/art/1964.40.27.a) (c. 1405), painted by the Master of the Brussels Initials and Associates, from the Cleveland Museum of Art under CC0. All were cut out and changed; [assets/straws/CREDITS.md](assets/straws/CREDITS.md) says how.
- **The Battlefield's page:** its parchment is the system's own. The vine down its margins is the same border William Morris drew for the [Kelmscott Chaucer](https://commons.wikimedia.org/wiki/File:William_Morris_-_The_Works_of_Geoffrey_Chaucer_(The_Kelmscott_Chaucer)_-_Google_Art_Project.jpg) (1896), in the public domain; [assets/battlefield/CREDITS.md](assets/battlefield/CREDITS.md) says what was changed.

## Licence

This project's code and text are under the [MIT License](LICENSE). That licence doesn't cover the Mythic Bastionland name, the traced Blank Realm art, or the fonts, heraldry and icons listed above, which keep their own terms. [LICENSE](LICENSE) sets out exactly what's excluded.

## Copyright

Mythic Bastionland, its text, art and trade dress are © Chris McDowall, Bastionland Press. All rights reserved. They're used here with his permission, and only as far as described above. They aren't covered by any licence this project grants.

This is an unofficial, fan-made system, made with Chris McDowall's permission. It is not an official Bastionland Press product. To play, you'll want a copy of [the book](https://bastionlandpress.com/collections/all).

## AI Training and Data Mining

The maintainers ask that this project and its release artifacts not be used to train, fine-tune, or evaluate AI models, or be included in datasets built for those purposes. This is a request and doesn't limit what the [MIT License](LICENSE) permits. See the [AI Training and Data-Mining Notice](AI-TRAINING-NOTICE.md), with machine-readable signals in [`ai.txt`](ai.txt), [`.well-known/tdmrep.json`](.well-known/tdmrep.json), and [`robots.txt`](robots.txt).
