<!--
Held back with the Tutorial itself (module/tutorial/preview.js). When it's ready for everybody, take the
setting out, move this page back to wiki/The-Tutorial.md without this note, and put back what else was written of it:

README.md, at the end of "New here?":
In Foundry, the **Tutorial** macro on everybody's hotbar opens ten short lessons for players and Referees, played with the real sheet, map and Toolkit on a practice ground that touches nothing in your game.

wiki/_Sidebar.md, under Start here, after Bringing In Your Rulebook:
- [The Tutorial](The-Tutorial)

wiki/Your-First-Session.md: "and the Tutorial" in the Where Things Are row, then a row before Done and a line at the end:
| **Open the Tutorial** | Opens the lessons beside the Welcome. See [The Tutorial](The-Tutorial). |
- [The Tutorial](The-Tutorial#running-a-session): its **Running a Session** lesson plays a stretch of a session through on a practice Realm, in the order you will run one.

wiki/Running-Combat.md, at the end of the Warband paragraph:
To try all of this on a practice field first, play the Tutorial's [Warfare](The-Tutorial#warfare) lesson.

wiki/Macros-and-Hotkeys.md: a row in both hotbar tables, one in the API table, and "Tutorial" among the macros players can run:
| First free | **Tutorial** | Opens the lessons. See [The Tutorial](The-Tutorial). |
| `openTutorial()` | Opens the Tutorial's lessons. See [The Tutorial](The-Tutorial). |
-->

# The Tutorial

Ten short lessons, played with the real sheet, map and Toolkit. A step says what to press; when you have pressed it, the step ticks itself and the next one opens. Nothing is watched or read: you learn the Knight's sheet by rolling on it, and a fight by having one.

The **Tutorial** macro is on everybody's hotbar, in the first free slot. A Referee also finds **Open the Tutorial** at the foot of the Welcome window and on one of a new world's chat cards. The Tutorial never opens by itself.

## The window

Lessons are listed down the left: **For Players**, and for a Referee **For the Referee** too. A Referee can play the players' lessons, which is the quickest way to see what the table will see. A finished lesson wears a tick.

The lesson you pick is on the right, as numbered steps. The step you are on shows its words and these buttons:

| Button | What it does |
| --- | --- |
| **Show Me** | Opens whatever holds the button the step asks for (your practice Knight's sheet at the right page, the Toolkit, the practice map) and draws a ring round it. The ring takes no click: press the button itself. |
| **Carry On** | On a step that is only to be read. |
| **Skip this step** | Ticks the step without doing it. |
| **Start This Lesson Again** | At the foot, once a lesson is begun. |

Steps tick only while the window is open, and only for the lesson it is showing. Do a later step early and it is ticked when you get there. How far you are in each lesson is kept with your user, and so is the lesson you last had open: the Tutorial opens there again after a reload or on another day. Click any lesson on the left to turn to it; none waits on another.

## The practice ground

Most lessons are played on a **practice ground**, so that nothing in your game is rolled on, hit or moved. A Referee sets it out with **Set Out the Practice Ground**; a player who opens a lesson before then gets **Ask the Referee**, which whispers the Referee a card with that button on it.

Setting it out makes:

| Thing | What it is for |
| --- | --- |
| **The Practice Realm** | A small Realm, the same for every table, with the Company standing at its Seat of Power. |
| **The Practice Yard** | A plain map to fight on, with a lane for each of you. |
| **A practice Knight each** | Yours alone, and an empty page until you make them or take one ready-made. |
| **A Yard-Master each** | An old soldier to fight. You own yours as well as your Knight, so you can play both blows of a fight without the Referee. |
| **The Practice Field** | The Referee's alone: a map with two Warbands, a gate and a catapult on it, for the **Warfare** lesson. Each Referee has a set of their own. |

The Realm and the yard are in the navigation bar and open to every player, and **Show Me** takes you to them. Players don't see the field. A player who joins later is given their Knight and Yard-Master when they sign in.

A practice ground set out before the system had a field doesn't have one. **Warfare** then offers **Set Out the Practice Field**, which adds it and leaves the rest as it is.

A practice Knight is in no list of the Company's Knights, takes no Knight of the book from anybody, and nothing done by one or on the practice maps is written on the [Timeline](The-Campaign-Timeline).

**Put Away the Practice Ground**, at the foot of the Referee's window, deletes the three maps, every practice Knight and Yard-Master, the Warbands and what stands with them, and the chat cards played there. Everybody's progress through the lessons is kept.

### Your practice Knight

The first players' lesson, **Making a Knight**, fills your practice Knight in from the book, as you would your own. It needs the rulebook brought in (see [Bringing In Your Rulebook](Bringing-In-Your-Rulebook)). The other lessons need a Knight that is more than an empty page, and offer two ways to one: **Make Your Knight**, which goes to that first lesson, or **Take a Ready-Made Knight**, which fills them in at once with a sword, mail and a shield.

To make a Knight a second time, open **Making a Knight** and press **Start With a Blank Knight**.

## The lessons

**For Players**

| Lesson | What you do |
| --- | --- |
| **Making a Knight** | Roll your scores, find out which Knight you are, and finish what **Still to do** lists. |
| **Your Knight's Sheet** | Turn its pages, roll a Save and a Luck Roll, stow and take up a weapon, show an item to the table, mark a condition, and Rest. |
| **Combat** | Target your Yard-Master, Attack, read the card, apply the Damage; then take a blow back and Rest. |
| **Travelling the Realm** | Move the Company a hex, open **Places**, read a hex, and write the Company's note. Needs the Referee connected, as all travel does. |

**For the Referee**

| Lesson | What you do |
| --- | --- |
| **Making a Realm** | Make a Realm with **New Realm**. This one is real and yours to keep; the lesson says so. |
| **Time, Phases and Seasons** | Move the Company, end a Phase, make the Wilderness Roll, and take it all back with **Undo**. |
| **Running a Fight** | Start a Combat, attack with an NPC, roll Morale, and end it. |
| **Warfare** | Fight one Warband with another, lead yours from the front, and breach a gate with a siege engine. See below. |
| **The Referee Toolkit** | Turn through its pages. |
| **Running a Session** | Play one stretch of a session in the order it runs, from last session's recap to **End the Session**. See below. |

## Warfare

This lesson shows what a Warband or a structure changes about a fight (p11), each with a blow made to show it. It is played on the Practice Field with your own practice Knight:

1. **Go to the field.** Your Knight and the Yard Soldiers face the Rival Pikemen; below them a catapult faces a gate.
2. **A Warband attacks one person.** **Against individuals** ticks itself, and the roll gains a d12 and becomes a Blast. Read this card without applying it.
3. **One Knight against many.** Your Knight attacks the Rival Pikemen, and the card says the blows can't harm them.
4. **A Blast gets through.** The same Attack with **Blast** chosen under **Smite** has Damage to deal.
5. **Lead from the front.** The Yard Soldiers attack with your Knight chosen under **Led from the front by**, and both roll their dice.
6. **Harm a Warband.** Apply that card.
7. **The price of leading.** The Rival Pikemen strike back, and your Knight takes the same Damage as the Warband they lead.
8. **Morale.** Roll it from the Rival Pikemen's sheet.
9. **Breach the gate** with the catapult.
10. **Keep them fed.** Roll **Upkeep** for the Yard Soldiers.

No Combat is needed for any of it. A heavy blow can rout the Rival Pikemen before they strike back. **Skip this step** moves past that, and **Start This Lesson Again** stands both Warbands, the gate and the catapult back on the field unhurt. It leaves your Knight as they are, so press **Rest** on their sheet if they need it.

Raising a Warband is not part of the lesson, since that takes a Domain: see [Domains and Courts](Domains-and-Courts#authority-warbands). Every rule here is written up under [Warbands in combat](Running-Combat#warbands-in-combat).

## Running a Session

The Referee's other lessons each teach one tool. This one, the last on the list, uses them in the order a session is run, on the Practice Realm:

1. **Pick up the thread.** The Toolkit's Time page keeps last session's recap and the players' plans in your notes on the Season, and **Left Open** lists what is still owed.
2. **Open the hex the Company stands in.** A double-click on the Company's Token opens it in Places, with The Lay of the Land under what the players know.
3. **Write what they find**, in **To Tell the Players**. The **Secrets** box is never sent.
4. **Tell the players.** The note goes to chat and into their own record of the hex.
5. **Let them travel.** You are whispered a card saying where they have come and what that calls for.
6. **End the Phase, and stay in it.** **Next Phase**, then **Roll and Stay**: the Wilderness Roll is made, and the calendar waits while you play out what it found.
7. **Mark an Omen** on the Toolkit's Myths page. The roll marks one it shows by itself; this is for an Omen met some other way.
8. **Fill in a blank** with the Spark Tables (the **6** key). The roll is kept in the hex. This step needs the rulebook brought in; skip it otherwise.
9. **End the session.** Open **End the Session** and read it through, then close it without pressing its button, which would end a real session.

Telling the players, the Wilderness Roll, marking an Omen and rolling a Spark Table tick their steps only when done on the Practice Realm, so nothing you do in your own Realm counts by mistake. **Show Me** on the Omen and Spark Table steps goes to the Practice Realm first, and turns the Toolkit or Places to it. If you had chosen a Realm by hand in the Toolkit, choose it again afterwards.

The lesson makes no Cast for a Myth and ends no session: both would be kept by your game. For the fight an Omen can turn into, play **Running a Fight**.

## What the lessons do to your calendar

The calendar belongs to the world, not to a map, so the Time lesson moves the real one. It is built round that: every step that moves time on is followed by the step that undoes it. If you finish the lesson, or put the practice ground away, with time the lesson moved still standing, the usual **Undo** window opens and asks whether to take it back. See [Undoing a time advance](Time-Phases-and-Seasons#undoing-a-time-advance).

**Running a Session** is built to leave the calendar alone: **Roll and Stay** makes the Wilderness Roll without ending the Phase. If you press **Move On** there instead, time does move, and the same **Undo** window opens as that lesson is finished or the ground put away.

Play both lessons before your campaign begins, or between sessions, not in the middle of one.

## If something isn't on screen

**Show Me** says so when the button a step asks for isn't there yet, which usually means the step before it hasn't been done: the Attack card's **Apply Damage** isn't there until an Attack has been made. If a lesson can't go on, **Skip this step** moves past it.
