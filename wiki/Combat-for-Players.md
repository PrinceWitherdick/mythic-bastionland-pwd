# Combat for Players

A fight in Mythic Bastionland is a run of Attacks, and in this system each one is a chat card the whole table works on together. You roll from your sheet; then the card lets anyone spend dice on Gambits, Deny a die, Focus, or join in, and finally the target's owner applies the Damage. This page walks through a blow from start to finish, then covers duels and taking Damage. For the Referee's side (the turn order, NPCs, Warbands and Morale) see [Running Combat](Running-Combat).

## Making an Attack

1. **Target** the Token (or Tokens) you're attacking. Hold `T` over a Token, or use Foundry's target tool.
2. **Click Attack** on your Knight sheet's action bar, press `1` for the **Attack** macro on your hotbar, or click your Token in a Combat and press **Attack** beside it (see [Combat buttons on a Token](#combat-buttons-on-a-token)).
3. **Tick what you attack with**, check the situation, and press **Roll Attack**.

A Slain or Mortally Wounded Knight can't Attack; you're told why. Nobody can Attack themself, and a target who is already Slain, destroyed or wiped out is named as such in the dialog.

![The Attack dialog for Dame Isolde Marrow against Old Gullet, in two columns: her weapons ticked, the Improvised weapon box and the This turn ticks on the left, and on the right Old Gullet's weakness ticked for +d8, Bonus dice, Smite, her Knight's Ability and Wait for allies to join before rolling](images/combat-for-players-attack-dialog.webp)

### The Attack dialog

The dialog stands in two columns: what you fight with and how your turn stands on the left, what you add to this one blow on the right. Hover a tick, or the name beside a box or a list, for what it does.

- **Weapons and shields** lists everything you wear or wield, each with its dice and tags. Tick the ones this blow uses. Broken or used-up weapons are left out and named under the list. The dialog refuses an impossible grip (two Hefty items, a Long weapon with anything else, more than two hands' worth) and says why. A Knight who has lost an arm to a Scar holds fewer items, and no Long weapon, until the next Season.
- **Improvised weapon**, at the foot of the list: for a barrel, a stool or anything else grabbed and swung or thrown. Type what it is and the die the Referee rules for it, such as `barrel d8`. It counts as a weapon, so the blow isn't unarmed, and its name shows on the card. Clear the box to fight with nothing.
- A **specialist** weapon has a second tick under it: tick it when the situation it's made for comes up, to add its die.
- **This turn**: **Moved this turn** (ticked for you when your Token has moved this turn in a Combat) and **Mounted**. **Began the turn engaged in melee** joins them only while you carry a ranged weapon, since all it does is set that weapon aside.
- **Charging on (your steed) at enemies on foot** appears when you ride a steed: tick it to add its trample. It is greyed out when nobody targeted is on foot. An NPC with a mount among its own attacks, such as the Knights Warband's charger, has the same tick.
- **Declared for this blow**, the right-hand column, holds what you add to this one blow: bonus dice and Smite.
- **Bonus dice**: type extra dice the Referee gives you, such as `d8`, or several as `d6, d12`. In a Combat, **Keep them for the rest of the fight** appears under the box once dice are typed.
- **Smite**: pick **Smite for +d12**, **Blast**, or **Smite for a lasting mark**. The VIG Save is made when you roll. The menu is greyed out while you're Fatigued or Impaired.
- **Your Knight's Ability** has a box of its own under that, headed with the Knight you are, such as **True Knight's Ability**, so it's plain where its die comes from. Each Ability there is a tick named for what it lends. One with limited uses comes unticked and spends a use when you tick it. One that fits only some blows comes unticked too: tick it for the blows it fits. One made only for a ranged Attack, a melee Attack with a shield, or a melee Attack without moving is refused for any other blow.
- **Wait for allies to join before rolling**: nothing is rolled yet. A card waits for the others attacking the same target to bring their dice, and then they all roll together. See [Gathering before the roll](#gathering-before-the-roll).
- **Confined, a spearwall, and more to declare** (folded, under the columns): **In a confined space**, **Charged a spearwall this turn**, and anything else to declare. When a target stands on the map in a line of three or more with spears, the dialog says so, and ticking your charge ticks the spearwall too. Untick it if they've formed no wall.
- A foe's known weakness, a die you keep for the fight, and a Gambit that has Impaired you show as their own lines.

The dialog remembers, per character, the weapons you ticked, your specialist ticks, the situation boxes and **Wait for allies**, and opens on them next time. Bonus dice and Smite are never remembered: each is for one blow.

If you target several Tokens with a **Blast**, one card is rolled for each target. Only a Blast strikes more than one, so an Attack at several Tokens that isn't one is refused: target just one, or make it a Blast. Smite for +d12 against a swarm is refused too, since a swarm Impairs any blow that isn't a Blast; Smite for a Blast instead.

## The Attack card

![An Attack card against Old Gullet as its player sees it, with the d8, d8 and d6 drawn as die shapes and the highest filled in, the prompt to spend a die of 4 or more on a Gambit, the Damage in a red band, and the Focus and Join this Attack buttons](images/combat-for-players-attack-card.webp)

The card shows every die rolled, the highest marked, and the **Damage** (the highest die left, plus any Bolster). Under the dice it prompts you when something can still be done: "One die shows 4 or higher: click it to spend it on a Gambit", or who can still Deny. **What a Gambit can do** folds out the list of Gambits.

### Gambits

- **Click a die showing 4 or more** to spend it on a Gambit. A window asks which Gambit, which Save the foe gets (VIG by default; the Referee may rule another), and for Impair, which of their weapons (or their whole next Attack).
- A melee die of **8 or more** can also make a **Strong Gambit**: **No Save** or a **Greater effect**. Bolster and Move can't be Strong.
- **Click a spent die** to take its Gambit back. Once the foe has made their Save against it, its Greater effect has been carried out, or it's a Dismount, only the Referee can take it back.
- **Deny comes before any Gambit.** If somebody could still Deny when you spend your first die or Focus, you're told who and asked **Declare a Gambit now?** If they Deny after that, any Gambit spent on a die can be taken back and chosen again, even one already Saved against. A Greater effect already carried out stays.
- **Dismount** is offered only when a target rides. Against a Warband, only a Blast unseats anyone. It rolls its d6 as you declare it.

Each declared Gambit is listed on the card. Where the foe gets a Save, a **VIG Save** button (or whichever Save was picked) sits beside it for the foe's owner or the Referee to roll; a pass strikes the Gambit through. Only a foe the Attack was aimed at can make that Save. A **Greater effect** has a **Disarm, unhelm or break** button once the Save is settled: pick the foe's weapon to knock away, helm to take off, or wooden thing to break, or pick **Something else** and say at the table what it is (the card says it was told at the table).

Only the attacker (and anyone who joined) can spend dice and Focus. Your sheet lists every Gambit for reference.

### Gambit marks

Impair, Stop and Trap outlast the Attack. While they hold, the foe's sheet shows a mark among their conditions, and their next Attack dialog says so (an Impair ticks Impaired for them). A Trap that holds a shield takes its Armour and its d4 Attack die until the trapper's next turn, and that starts with the blow that bought it: every Gambit lands before the Damage, so the shield's Armour is already left out of that Attack. In a Combat the marks lapse by the turn order by themselves; outside one, clear a mark with the × on its pill once it has run its course. Nothing holds a Stopped Token still, but if it moves on its own turn, whoever moved it and the Referee are told that a Stop was on it.

### Feats in a fight

- **Deny** (SPI): click **Deny** on the card, pick who Denies and which die to strike out. You can Deny for whoever this hits, or an ally of yours within arm's reach on the map. The button is greyed out, with the reason on hover, when nobody you control can.
- **Focus** (CLA): click **Focus** to make a Gambit without spending a die. The CLA Save shows beside that Gambit on the card.
- **Smite** (VIG) is chosen in the Attack dialog, before the roll.

A failed Feat Save leaves the Knight Fatigued, and a Fatigued Knight can't use any of them. Each Knight can use each Feat once per Attack.

### Joining an Attack

Everyone attacking the same target rolls together as one Attack. You can join a card that has already rolled, or gather everybody's dice first and roll them at once.

**Joining after the roll.**

- **Click Join this Attack**, pick who joins from the characters you play, and answer your own Attack dialog. Your dice are added to the card's pool. (The Referee selects the Token of whoever joins first.) The button only shows while you have someone who could join.
- Joining closes once a Deny, Gambit or Focus has been declared.

#### Gathering before the roll

Tick **Wait for allies to join before rolling** in the Attack dialog, and a card titled **An Attack Gathers** goes to chat in place of the Attack card. Nothing is rolled yet: each who joins shows their dice on it, waiting.

![An Attack Gathers card against Old Gullet, with Dame Isolde Marrow's d8, d6 and d8 waiting unrolled under their names, the line saying she waits for allies, and Roll and Call Off](images/combat-for-players-pack-card.webp)

- **Click Join this Attack** on that card to bring your dice. Answer your Attack dialog as usual; your dice wait with the rest, unrolled.
- Whoever started it (or the Referee) presses **Roll** when everyone is in, and the Attack card follows with all the dice rolled together. What your Ability or possessions would use up is spent then, not before.
- **Call Off** closes the card with nothing rolled and nothing spent. A Smite already made stays paid for.
- If the roll was made but no Attack card came, the card offers **Open Again** after a short while, to find that card or open the dice to be rolled again.
- A blow in a duel, a blow made alone and a Blast at several targets never wait: they roll at once, and you're told so.
- Another player's dice can only be rolled in while a Referee is logged in.

A Knight whose Ability joins dice into bigger ones (with at least one ally attacking too) always gets this card, ticked or not, and the button reads **Join and Roll**. It opens **Join Dice** with **Everybody's dice**: put dice in the same group to join them into one die as big as their faces together, or leave a die alone. A joined die belongs to whoever brought the most of it, and strikes as their dice do; between equals, it's whoever came to the card first. Each die is named with its owner, and the window warns you when a joined die can't harm the target (a Warband or a structure, say).

Some Abilities add more buttons here, shown only to the Knight who has them: **Roll the Pool Again** (once, on a joint Attack, before anything is spent) and **Turn a Die** (for a Knight with a rune etched for a number a die shows).

### Applying the Damage

**Apply Damage** is shown to whoever owns a target, and to the Referee.

- **Click Apply Damage** to take the Damage as the card has it. If dice of 4+ are still unspent (other than the one dealing the Damage), a Gambit still waits on its Save, or someone could still Deny, you're asked first. A Save can't be rolled once the Damage lands, and a card's Damage is applied only once.
- A ranged blow, armour that counts only sometimes, a shield a Trap may hold, or anything else the table must judge opens the **Take Damage** window first.
- **Shift-click Apply Damage** to open the Take Damage window anyway.
- With several targets owned by different players, each applies their own; the button stays until every target has taken the blow.

If the blow leaves the target at exactly 0 GD, the Scar is rolled for you on the die that dealt it. See [Scars, Death and Successors](Scars-Death-and-Successors).

## Taking Damage

**Take Damage** on the sheet (or a judged Apply Damage) opens the Damage window:

- **Damage** and **Armour** boxes, filled in where the card knows them.
- **Armour that counts only sometimes**: tick each piece that counts against this blow; the Armour box follows.
- **Ignore Armour**, **Behind protective cover, against a ranged Attack (+1 Armour)**, **In a shieldwall (+1 Armour)** (ticked for you when three or more of your side stand together on the map, all with shields), and **Exposed (take it as if at 0 GD)**.

Press **Apply**. A Damage card shows GD and VIG before and after, and the outcome: turned aside, Wounded, left at 0 GD for a Scar, Mortally Wounded, or Slain. The condition pills on the sheet follow. Damage taken from the sheet this way doesn't roll a Scar for you; use **Roll Scar** if the card says one is due.

Some Abilities step in here:

- A Knight who can take an ally's Mortal Wound is asked whether to, when one nearby would be Mortally Wounded or Slain.
- A Knight whose Mortal Wound rallies their allies gets a card with **Rally the Allies**: each ally fighting beside them regains d6 GD and keeps +d12 against the foe who dealt it until the Combat ends.
- A Knight who makes foes pay for striking others: while their stance holds, an Attack by the other side at somebody else posts a card with **Take d10 SPI**, for the attacker's Virtue Loss once the Attack is resolved.
- **Break through** on a Knight's Ability takes d12 Damage for breaking through a wall or something solid.
- **Seal somebody's arms** puts a seal on a weapon, shield or armour of the Token you target, someone who isn't a Knight. While they wear or wield it they can Smite or Deny once, as a Knight does, and using it spends the seal.

## Duels

Two combatants who agree to fight can do it as a duel, where both Attacks are rolled and settled at once.

- **Target the one Token** you've agreed to duel, then **click Duel** on your sheet.
- Pick **Duel** or **Joust** (fought mounted), and tick any of **Bloodless** (leaves no Scars), **Sparring** (a practice bout: nobody is left dying or Scarred, and GD and VIG are put back when it ends) or **Stake Glory**. Press **Begin**.
- A Warband, a structure, or someone Slain or Mortally Wounded can't be challenged; you're told why.

**Staking Glory.** The winner gains 1 Glory and the loser loses 1, but only a Knight's Glory moves: a Knight can stake against somebody who isn't one, such as a Squire or an NPC, and only the Knight's Glory is at risk. At least one duelist must be a Knight, and a sparring bout stakes nothing.

The other side has to agree. Whoever plays your opponent gets a **Stake Glory?** window with **Agree** and **Refuse** (the Referee answers for their own people and for players who aren't here). Refused, or left unanswered for a minute, the duel goes ahead with nothing staked, and you're told which.

A duel card follows the two duelists, showing who has rolled and who is yet to Attack.

- **Each duelist presses Attack** on their own sheet. The Attack dialog ticks the duel for you and aims at the other duelist; the card's Damage is held back.
- Use Feats and declare Gambits on your Attack cards as usual.
- In a joust both riders count as mounted, unless one was thrown in an earlier exchange.
- **Resolve Both Attacks** applies both blows together. Only the Referee, or someone who owns both duelists, can press it. Each blow lands once, however often it's pressed.
- In a sparring bout, a duelist who is knocked down is out of it, and can't Attack until the bout ends.
- **(Name) wins** or **No victor** ends the duel, after a confirmation, moving any Glory staked. A sparring bout is shaken off then too, or when the Combat ends or time passes.
- If a duelist is deleted or Slain, the duel closes by itself with no victor, and no staked Glory moves. The Referee can give any that's due by hand.

## Combat buttons on a Token

Once a Combat has begun, click your Token on the map: **Attack** and **Take Damage** come up on its left, and your **VIG**, **CLA** and **SPI** Saves on its right, each with its score. Each does just what the same control on your sheet does. They go away when you click anywhere else on the map, click the Token again, or press one. Shift-click, the target tool and dragging the Token don't open them. Turn them off in **Combat Buttons on a Clicked Token** (see [Your Settings and Accessibility](Your-Settings-and-Accessibility)).

## On the map

With the Sequencer module (and JB2A) installed, each weapon that added a die strikes on the map in turn, biggest first, with a sound, and the target reacts when the Damage lands. The Referee can turn this off with **Attack Effects on the Map**. See [Installing and Recommended Modules](Installing-and-Recommended-Modules).

## See also
- [Saves, Luck and Feats](Saves-Luck-and-Feats)
- [Scars, Death and Successors](Scars-Death-and-Successors)
- [Property, Steeds and Squires](Property-Steeds-and-Squires)
- [Running Combat](Running-Combat)
- [Hidden Tricks](Hidden-Tricks)
