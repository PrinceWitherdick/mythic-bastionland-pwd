import { attack } from "../actions/attack.js";
import { CALENDAR_HOOK, getCalendar } from "../actions/calendar.js";
import { leaveCouncilSeat, postHint, postsOfKnight, removeCourtMember, seatDomains, seatLabel, takeCouncilSeat } from "../actions/court.js";
import { knightDomain, linkKnightDomain, openKnightDomain, worldDomains } from "../actions/dominion.js";
import { allowsDuplicateKnights, knightRows, worldKnights } from "../actions/knights.js";
import { knightPosts, postsByStanding } from "../rules/court.js";
import { takeDamage } from "../actions/damage.js";
import { fillKnightFromBook, knightTableRenewal, withTableSentences } from "../actions/knight-tables.js";
import { openKnighthood } from "../actions/knighthood.js";
import { knightEntries, takenEntries } from "../actions/knight-index.js";
import { setTheirKnight } from "../actions/knight-gear.js";
import { fillKnightByHand, giveKnightTo, isUnchosen, knightPlayer, presetTypeOf } from "../actions/new-knight.js";
import { isRaider, raiderStanding } from "../actions/raiders.js";
import { canPatchUp, patchUp, resolveScar, rollScar } from "../actions/scars.js";
import { changesKind, setKnightKind } from "../actions/npc-knights.js";
import { canHandOver, isOwnKnightEntry } from "../actions/own-knights.js";
import { makeSeer } from "../actions/seers.js";
import { keptFromMe } from "../actions/solo.js";
import { claimSquire, companySizeNow, dismissSquire, isChoosingKnight, knightSquire, squireBarred, steedNameShown, takeSquire } from "../actions/squires.js";
import { COMPANION_FLAG, armsOf, linkedActor, servingSquire } from "../actions/belonging.js";
import { companionsOf } from "../actions/fallen.js";
import { dismissSteed, dropCompanion, renameSteed, takeSteed } from "../actions/steeds.js";
import { chooseSuccessor, heirOf, nameSuccessor } from "../actions/succession.js";
import { rollLuck } from "../actions/referee-rolls.js";
import { rollSave } from "../actions/saves.js";
import { changeAge } from "../actions/time.js";
import { openPortrait } from "../apps/ArtPopout.js";
import { openKnightChooser } from "../apps/KnightChooser.js";
import { knightPageOf, openKnightPage } from "../apps/KnightPage.js";
import { openKnightTable } from "../apps/KnightTable.js";
import { actorFrame } from "../apps/PortraitFrame.js";
import { openLedger } from "../apps/LedgerWindow.js";
import { ART_INDEX_HOOK, loadArtIndex } from "../book-art/art-index.js";
import { pickImageInto } from "../book-art/files.js";
import { t } from "../chat/cards.js";
import { changesFlag } from "../compat.js";
import { AGES, GAMBITS, LINKED_ACTORS, PROPERTY_TYPES } from "../config.js";
import { knightTypeFromName, knightTypeKey, knightTypeTakenBy, titleKnightType } from "../rules/creation.js";
import { canHoldPost } from "../rules/dominion.js";
import { RANKS } from "../rules/glory.js";
import { hasTable, knightRenewal, knightTableItemId, knightVerse, namePartsWithoutSeeBelow, clauseMidSentence, splitAtRenewal, tableResults, tableUnrolled } from "../rules/knight-tables.js";
import { knightToDo } from "../rules/knight-todo.js";
import { CARRIER_ICONS, propertyTabIcon } from "../rules/property-tab.js";
import { portraitStyle } from "../rules/portrait-frame.js";
import { isDoomed, isScarPending, scarForRoll } from "../rules/scars.js";
import { ARMS_PATHS, changesGlance, changesNaming, squireTabs } from "../rules/squires.js";
import { TRAVELS_CHANGED_HOOK } from "../actions/hex-shared.js";
import { travelsListContext } from "../actions/travels.js";
import { keptListChoices, openTravelsRow, restoreListChoices, showTravelsRow, travelsState, wireTravelsList } from "../apps/TravelsPlaces.js";
import { renderWhenIdle } from "../apps/ui.js";
import { BREED_FLAG } from "../rules/steeds.js";
import { listed } from "../rules/text.js";
import { presetOptions } from "../rules/unchosen-knight.js";
import { asNamed } from "../rulebook/keyword-tips.js";
import { compareCalendars } from "../rules/time.js";
import { SCORES } from "../rules/virtues.js";
import { SYSTEM_ID, templatePath } from "../system-id.js";
import { BastionlandActorSheet } from "./BastionlandActorSheet.js";
import { armsHeld, glanceView, ponyKind, steedBreed, styledKnightName, trampleOf } from "./glance.js";
import { SETTINGS_TAB_ENTRY, SettingsTabMixin, isOwnCharacter } from "./settings-tab.js";
import { TabRailMixin } from "./tab-rail.js";
import { TimelineTabMixin } from "./timeline-tab.js";
import { canWriteTogether } from "./writing.js";
import { isKnight, isNpcKnight } from "../rules/knight-types.js";

/**
 * @param {object} changes From `updateActor`, to a steed, Squire, master, Domain or successor.
 * @returns {boolean} Whether it changed what the Knight's page shows of them: their name and
 *   picture, a steed's breed, and whether this user may rename it.
 */
function shownOfLinked(changes) {
	return changesNaming(changes) || changesFlag(changes, BREED_FLAG);
}

/**
 * The Knight character sheet, laid out after the official printed sheet, with
 * the player's own settings on a page of its own.
 *
 * A Squire is the same Actor, so Knighting them is an update rather than a new
 * document, and the same sheet, drawn as the one page p7 gives them; see
 * templates/actor/squire-sheet.hbs.
 */
export class KnightSheet extends TimelineTabMixin(TabRailMixin(SettingsTabMixin(BastionlandActorSheet))) {
	/** @override */
	static PROPERTY_ORDER = true;

	static DEFAULT_OPTIONS = {
		position: { width: 860, height: 920 },
		actions: {
			rollScar: KnightSheet.#onRollScar,
			settleScar: KnightSheet.#onSettleScar,
			patchUp: KnightSheet.#onPatchUp,
			openSteed: KnightSheet.#onOpenSteed,
			openCompanion: KnightSheet.#onOpenCompanion,
			releaseCompanion: KnightSheet.#onReleaseCompanion,
			clearSteed: KnightSheet.#onClearSteed,
			takeSteed: KnightSheet.#onTakeSteed,
			renameSteed: KnightSheet.#onRenameSteed,
			setAge: KnightSheet.#onSetAge,
			takeSquire: KnightSheet.#onTakeSquire,
			chooseKnight: KnightSheet.#onChooseKnight,
			chooseKnighted: KnightSheet.#onChooseKnighted,
			chooseFresh: KnightSheet.#onChooseFresh,
			fillByHand: KnightSheet.#onFillByHand,
			knightSquire: KnightSheet.#onKnightSquire,
			openSquire: KnightSheet.#onOpenSquire,
			rollSaveOf: KnightSheet.#onRollSaveOf,
			takeDamageOf: KnightSheet.#onTakeDamageOf,
			attackWith: KnightSheet.#onAttackWith,
			clearSquire: KnightSheet.#onClearSquire,
			nameSuccessor: KnightSheet.#onNameSuccessor,
			openSuccessor: KnightSheet.#onOpenSuccessor,
			clearSuccessor: KnightSheet.#onClearSuccessor,
			paintHeraldry: KnightSheet.#onPaintHeraldry,
			pickSeerImage: KnightSheet.#onPickSeerImage,
			makeSeer: KnightSheet.#onMakeSeer,
			openPortrait: KnightSheet.#onOpenPortrait,
			foundDomain: KnightSheet.#onFoundDomain,
			openPostDomain: KnightSheet.#onOpenPostDomain,
			takeSeat: KnightSheet.#onTakeSeat,
			leaveSeat: KnightSheet.#onLeaveSeat,
			leaveCourt: KnightSheet.#onLeaveCourt,
			rollLuck: KnightSheet.#onRollLuck,
			showKnighthood: KnightSheet.#onShowKnighthood,
			openKnightTable: KnightSheet.#onOpenKnightTable,
			openBookPage: KnightSheet.#onOpenBookPage,
			openLedger: KnightSheet.#onOpenLedger,
			toggleNpcKnight: KnightSheet.#onToggleNpcKnight,
			pickTravelsHex: openTravelsRow,
			showTravelsHex: showTravelsRow
		}
	};

	static PARTS = {
		sheet: {
			template: templatePath("actor/knight-sheet.hbs"),
			scrollable: [""]
		},
		// Drawn on its own and put into the sheet's page, so the Timeline and the rest of the sheet don't draw each other.
		timeline: { template: templatePath("actor/parts/timeline-tab.hbs") }
	};

	/** A Squire's own page, in place of the Knight's, under the figure from their portrait. */
	static SQUIRE_TAB = Object.freeze({ id: "squire", icon: CARRIER_ICONS.squire, label: "bastionland.sheet.tabs.squire" });

	/** The sheet's pages, picked from the rail hung off the window's edge. */
	static RAIL_ANCHOR = ".bastionland-header";

	static TABS = {
		primary: {
			initial: "knight",
			tabs: [
				// `squire: false` on a page a Squire has no use for (p7): their own page
				// stands in for the Knight's, they carry their own things rather than
				// keeping a Property page, and nobody has Knighted them, so there's no Seer.
				{ id: "knight", icon: "fa-solid fa-chess-knight", label: "bastionland.sheet.tabs.knight", squire: false },
				// Its icon changes with whatever carries the Knight's things; see _prepareTabs.
				{ id: "property", icon: CARRIER_ICONS.back, label: "bastionland.sheet.tabs.property", squire: false },
				{ id: "seer", icon: "fa-solid fa-eye", label: "bastionland.sheet.tabs.seer", squire: false },
				// The whole Company travels, Squires with it, so they keep the record too.
				{ id: "travels", icon: "fa-solid fa-map-location-dot", label: "bastionland.sheet.tabs.travels" },
				// Their thread of the campaign's Timeline, Squires' too, which carries on once they're Knighted.
				{ id: "timeline", icon: "fa-solid fa-timeline", label: "bastionland.sheet.tabs.timeline" },
				// The notes sit last, under every other page.
				{ id: "chronicle", icon: "fa-solid fa-feather-pointed", label: "bastionland.sheet.tabs.chronicle" },
				// Only on a Knight that is the reader's own.
				SETTINGS_TAB_ENTRY
			]
		}
	};

	static PREVIEWED_ART = ".bastionland-portrait img[data-name]";

	/**
	 * A chosen Knight is titled as the book styles them, "Eve the Silk Knight",
	 * in place of "Knight: Eve"; a Squire is "Squire: Tam", and an unchosen Knight keeps the plain title.
	 * @override
	 */
	get title() {
		if (this.actor.system.isSquire) return t("sheet.squireTitle", { name: this.actor.name });
		return styledKnightName(this.actor) || super.title;
	}

	/**
	 * Foundry retitles the window only when the name changes, so a new Knight
	 * type, or a Squire Knighted, retitles it too.
	 * @override
	 */
	_configureRenderOptions(options) {
		super._configureRenderOptions(options);
		const changes = options.renderData?.system;
		if (this.hasFrame && options.renderContext && changes && ("knightType" in changes || "isSquire" in changes)) {
			options.window = Object.assign(options.window ?? {}, { title: this.title });
		}
	}

	/** @override */
	async _prepareContext(options) {
		const context = await super._prepareContext(options);
		if (this._drawsTimelineOnly(options)) return context;
		const system = this.actor.system;
		const [property, abilities, passions, scars] = await Promise.all([
			this._preparePropertyItems(...PROPERTY_TYPES),
			this._prepareItems("ability"),
			this._prepareItems("passion"),
			this._prepareItems("scar")
		]);
		const calendar = getCalendar();
		const steed = this.#steed();
		const squire = this.#squire();
		const raider = raiderStanding(this.actor);
		const successor = heirOf(this.actor);
		// Only small Companies may take Squires (p7): say so before anyone asks, and leave the Referee a way round it.
		const companyCount = companySizeNow();
		// The Seer's scores as the book gives them, drawn apart from the text. Their harm is their own NPC's.
		const seer = system.seerBook;
		const [enrichedSeerInfo, enrichedSeerNotes] = await Promise.all([this._enrich(system.seerInfo), this._enrich(system.seerNotes)]);
		const tooLargeForSquires = !system.isSquire && !squire && squireBarred(this.actor, companyCount);
		// The table on their page opens from the possession that says "see below", and
		// what it gave shows right under it, so the name needn't say "see below" too.
		const bookTable = this.#bookTableContext();
		const tableItem = bookTable && knightTableItemId(this.actor);
		const propertyRows = tableItem
			? await Promise.all(property.map((row) => (row.id === tableItem ? this.#tableItemRow(row, bookTable) : row)))
			: property;

		return Object.assign(context, {
			// The part of the picture chosen in the portrait window's Frame, if any.
			portraitStyle: portraitStyle(this.actor.img, actorFrame(this.actor)),
			// The larger picture on hover is captioned as the title styles them, "Eve the Silk Knight".
			portraitName: titleKnightType(system) ? this.title : this.actor.name,
			isSquire: system.isSquire,
			// The Chronicle is the one note a Knight's player and the Referee both write, at times at once.
			writtenTogether: canWriteTogether(this.actor),
			// A Knight has one Ability and one Passion; a Squire has neither until Knighted (p7).
			canAddAbility: !system.isSquire && !abilities.length,
			canAddPassion: !system.isSquire && !passions.length,
			// A Knight's Squire, as a card of what they can do, or, on a Squire's own page, the Knight they serve.
			squire: squire && (system.isSquire ? { name: squire.name, img: squire.img } : this.#squireCard(squire)),
			squireEmpty: system.isSquire ? t("squire.servesNobody")
				: tooLargeForSquires ? t(game.user.isGM ? "squire.largeCompanyHintGM" : "squire.largeCompanyHint", { count: companyCount })
					: t("squire.empty"),
			squireBarred: tooLargeForSquires && !game.user.isGM,
			// A Squire's shield shows their Knight's arms till they paint their own.
			arms: this.#arms(),
			successor: successor && { name: successor.name, img: successor.img },
			ages: AGES.map((key) => ({ key, label: t(`age.${key}`), active: system.age === key })),
			// A Raider counts Gold where a Knight counts Glory, and stands among Raiders by it (actions/raiders.js).
			raider,
			ranks: raider?.ranks ?? RANKS.map((rank) => ({
				key: rank.key,
				glory: rank.glory,
				label: t(`rank.${rank.key}`),
				worthy: t(`rank.worthy.${rank.key}`),
				active: system.rank === rank.key
			})),
			worthyOf: !raider && system.rank ? t(`rank.worthy.${system.rank}`) : "",
			nextRank: raider?.next ?? (system.nextRank
				? t("sheet.toNextRank", { needed: system.nextRank.needed, rank: t(`rank.${system.nextRank.key}`) })
				: t("sheet.worthiest")),
			propertyTypes: PROPERTY_TYPES.map((type) => ({ type, label: game.i18n.localize(`TYPES.Item.${type}`) })),
			property: propertyRows,
			// A table about the Knight themself, which no possession points to, gets a row of its own.
			bookTableRow: tableItem ? null : bookTable,
			// The verse under their name in the book, while they're still known as that Knight.
			verse: knightVerse(system),
			// What's left of making them, such as the roll on their page's table, for whoever can do it.
			todo: this.isEditable ? this.#todoContext(abilities.length, passions.length) : [],
			abilities,
			passions,
			// A Scar still waiting on its GD increase can be settled, Doom is marked while it
			// lasts, and a Humiliation names whoever its revenge is owed on.
			scars: scars.map((row) => {
				const { system: scar } = this.actor.items.get(row.id);
				const pending = isScarPending(scar);
				const owed = pending && scarForRoll(scar.roll)?.byRevenge && scar.foeName ? [t("revenge.owedTag", { name: scar.foeName })] : null;
				return {
					...row,
					pending,
					tags: isDoomed([scar], calendar) ? [t("scarRoll.doomActive")] : owed ?? row.tags
				};
			}),
			// A few moments' care patches them up (p8), which settles a Gouge or Tear too (p9).
			canPatchUp: canPatchUp(this.actor),
			steed: steed && {
				// A Squire's pony still under the name it was made with is told by the name its rider has now.
				name: steedNameShown(this.actor, steed),
				img: steed.img,
				breed: steedBreed(steed),
				renamable: steed.isOwner,
				slain: Boolean(steed.system.slain),
				trample: trampleOf(steed),
				// Its scores, and what's on it, under its row.
				...this.#glance(steed)
			},
			// Who follows them besides their steed and Squire, as a hawk made from their Property.
			companions: this.#companionsContext(),
			gambits: GAMBITS.map((key) => ({ label: t(`gambits.${key}`) })),
			seerStats: seer && this.#seerScores(seer),
			// The Referee may bring the Seer into the world as an NPC of their own, whose harm is theirs.
			canMakeSeer: game.user.isGM && Boolean(seer && system.seer),
			enrichedSeerInfo,
			enrichedSeerNotes,
			unchosen: isUnchosen(this.actor) && await this.#unchosenContext(),
			// What they hold in any Domain: its rule, a Council seat, or a place in its Court (p20).
			posts: system.isSquire ? null : this.#postsContext(),
			travels: this.#travelsContext(context.tabs)
		});
	}

	/** The mark each thing still to do wears on the sheet. */
	static #TODO_ICONS = Object.freeze({
		knight: "fa-chess-knight",
		knighted: "fa-chess-knight",
		ability: "fa-feather-pointed",
		passion: "fa-feather-pointed",
		table: "fa-dice-d6"
	});

	/**
	 * The Still to do line under the header: what's left of making this Knight,
	 * each a button for the window that does it.
	 * @param {number} abilities How many Abilities they hold.
	 * @param {number} passions  How many Passions.
	 * @returns {{key: string, action: string, type: string, icon: string, label: string, hint: string}[]}
	 */
	#todoContext(abilities, passions) {
		const steps = knightToDo(this.actor.system, { abilities, passions, knighting: isChoosingKnight(this.actor), raider: isRaider(this.actor) });
		return steps.map(({ key, action, type = "", name, columns }) => {
			// A table half rolled says which of its columns are left.
			const whole = key !== "table" || columns.length === this.actor.system.bookTable.columns.length;
			return {
				key,
				action,
				type,
				icon: KnightSheet.#TODO_ICONS[key],
				label: t(`todo.${key}.label`, { name }),
				hint: whole ? t(`todo.${key}.hint`) : t("todo.table.hintSome", { columns: listed(columns, game.i18n.lang) })
			};
		});
	}

	/** The Domains the Posts block showed at the last draw, so a change to one of them draws it again. */
	#postDomains = new Set();

	/**
	 * The Posts block: a row for each post the Knight holds, naming the Domain,
	 * the post, and whether their Rank is worthy of it yet (p6), with a way to
	 * give up a seat or a place in the Court for whoever holds that Domain.
	 * A Knight linked to no Domain may found one from here, or take up one that
	 * names them its ruler already; the Domain they rule is its Ruler row.
	 * @returns {{rows: object[], canTake: boolean, canFound: boolean}}
	 */
	#postsContext() {
		// The world read once, for both the posts held and the Domains with a seat to take.
		const domains = worldDomains();
		const knights = worldKnights();
		const held = postsOfKnight(this.actor, domains, knights);
		this.#postDomains = new Set(held.map(({ domain }) => domain.id));
		// Highest post first across every Domain; equal posts keep the order they came in.
		const rows = postsByStanding(held).map(({ domain, post }) => ({
			domainId: domain.id,
			domain: domain.name,
			opens: domain.visible,
			member: post.member,
			// The seat or the Circle the row is of, which its × leaves alone.
			seat: post.post === "ruler" || post.post === "court" ? "" : post.post,
			post: this.#postLabel(post),
			postHint: postHint(post),
			unproven: post.rank && !post.proven
				? t("domain.unworthy.line", { name: this.actor.name, post: t(`domain.unworthy.posts.${post.worth}`), rank: t(`rank.${post.rank}`) })
				: "",
			// Ruling passes by Succession, not from here.
			leave: !domain.isOwner || post.post === "ruler" ? null
				: post.post === "court" ? { action: "leaveCourt", label: t("posts.leaveCourt") }
					: { action: "leaveSeat", label: t("posts.leave") }
		}));
		return {
			rows,
			canTake: this.isEditable && canHoldPost(this.actor) && seatDomains(this.actor, domains, knights).length > 0,
			canFound: this.isEditable && !knightDomain(this.actor)
		};
	}

	/**
	 * @param {import("../rules/court.js").KnightPost} post
	 * @returns {string} What the post is called: Ruler, a seat, or their role in the Court and the seat they serve.
	 */
	#postLabel(post) {
		if (post.post === "ruler") return t("domain.ruler");
		if (post.post === "circle") return t("posts.circle");
		if (post.post !== "court") return seatLabel(post.post);
		const role = t(`domain.court.roles.${post.role}.one`);
		return post.serves ? `${role} · ${t("domain.court.servesSeat", { seat: seatLabel(post.serves) })}` : role;
	}

	/**
	 * The Travels page, gathered only while it's the page open: it reads every
	 * Realm Scene, so it isn't gathered at each change to the Knight on another page.
	 * @param {object} [tabs]
	 * @returns {object|null}
	 */
	#travelsContext(tabs) {
		if (!tabs?.travels) return null;
		this.#travelsStale = this.tabGroups.primary !== "travels";
		return this.#travelsStale ? null : travelsListContext(this.#travels.realm, this.#travels);
	}

	/** @type {import("../apps/TravelsPlaces.js").TravelsListState} The Travels page's Realm, search, page and order, kept between draws. */
	#travels = travelsState();

	/** @returns {{realm: string, list: object}|null} The Travels page's Realm, and what was typed, picked and folded there, kept over a reload as Places keeps its own; none until it's been drawn. */
	get keptView() {
		const { realm } = this.#travels;
		return realm ? { realm, list: keptListChoices(this.#travels) } : null;
	}

	/**
	 * Take up the Travels page a reload interrupted, before the first draw. With its Realm gone since, it opens as new.
	 * @param {{realm?: string, list?: object}} view What `keptView` last gave.
	 */
	takeUpView({ realm, list }) {
		if (!game.scenes.has(realm)) return;
		this.#travels.realm = realm;
		restoreListChoices(this.#travels, list);
	}

	/** Whether the Travels page missed a change while another page was open. */
	#travelsStale = false;

	/** The followers shown at the last draw, so one let go, no longer carrying the flag, is still known. */
	#shownCompanions = new Set();

	/**
	 * A Travels page that missed a change while hidden is drawn again as it's opened.
	 * @override
	 */
	changeTab(tab, group, options) {
		super.changeTab(tab, group, options);
		if (tab === "travels" && this.#travelsStale) {
			this.#travelsStale = false;
			this.render();
		}
	}

	/**
	 * What the empty page of a Knight made blank says, and, for a GM, the
	 * players they can give the Knight to for choosing (p6) and the Knights they
	 * can say this one is. Once the GM has said which, the page says so, and its
	 * button is for rolling the rest. That's the player's to do, so the GM's own
	 * page then hands the Knight over: it says who they're ready for, and rolling
	 * them there is a lesser link. With nobody to hand them to, as in a game
	 * played alone, the Referee rolls them there.
	 * @returns {Promise<{hint: string, choose: string, handing: boolean, ready: string, players: {id: string, name: string, selected: boolean}[], knights: object|null}>}
	 *   `hint` is HTML: the Knight's name in it is marked as a name, so its words get no rule popup.
	 */
	async #unchosenContext() {
		const npc = isNpcKnight(this.actor);
		const gm = game.user.isGM;
		// The Knight the Referee set them to be, if any: "Silk".
		const set = presetTypeOf(this.actor);
		const holder = gm && !npc ? knightPlayer(this.actor) : "";
		const players = gm && !npc ? game.users.filter((user) => !user.isGM).map((user) => ({ id: user.id, name: user.name, selected: user.id === holder })) : [];
		// Set by the Referee, they're a player's to roll: the Referee's page hands them over, where there's a player to have them.
		const handing = Boolean(set) && players.length > 0 && !keptFromMe();
		const player = handing ? game.users.get(holder) ?? null : null;
		const reader = !this.isEditable ? "Viewer" : player ? "Given" : gm ? (set && !handing ? "Alone" : "GM") : "";
		const key = npc && this.isEditable ? "hintNpc" : `hint${set ? "Preset" : ""}${reader}`;
		const hint = t(`unchosen.${key}`, { knight: asNamed(set), player: foundry.utils.escapeHTML(player?.name ?? "") });
		const choose = handing ? t("unchosen.rollYourself") : set && !npc ? t("unchosen.become", { knight: set }) : t("chooser.title");
		// An NPC Knight is the Referee's to play, never given to a player to choose.
		if (!gm || npc) return { hint, choose, handing, ready: "", players: [], knights: null };
		const ready = player ? t("unchosen.ready", { player: player.name }) : "";
		return { hint, choose, handing, ready, players, knights: await this.#presetContext() };
	}

	/** @type {object|null|undefined} The art index the Knights to set are listed from: not read yet while undefined. */
	#artIndex;

	/**
	 * The Knights a GM can say a blank Knight is, where the players rolled theirs
	 * at the table: the book's by their roll, then the written ones. A Knight
	 * another character is can't be set, nor a written one whoever plays them
	 * couldn't be shown.
	 * @returns {Promise<{book: object[], own: object[], other: {value: string, label: string}|null}|null>} Null where
	 *   no Knight has a name to list, as before the rulebook is imported.
	 */
	async #presetContext() {
		if (this.#artIndex === undefined) this.#artIndex = await loadArtIndex();
		const entries = knightEntries(this.#artIndex);
		const player = game.users.get(knightPlayer(this.actor)) ?? null;
		const { book, own, other } = presetOptions(
			{ ...entries, taken: takenEntries(entries, this.actor.id), ready: (knight) => canHandOver(knight.own, player), current: this.actor.system.knightType },
			(name) => t("chooser.takenBy", { name }),
			t("unchosen.notReady")
		);
		if (!book.length && !own.length && !other) return null;
		return { book, own, other: other ? { value: other, label: t("ownKnight.fullName", { type: other }) } : null };
	}

	/**
	 * A Squire's sheet is the one page p7 gives them, in place of the Knight's
	 * four, and a Knight made blank shows an empty page until they're chosen.
	 * Read afresh on every render, so Knighting or choosing them turns the page over.
	 * @override
	 */
	_configureRenderParts(options) {
		const parts = super._configureRenderParts(options);
		if (this.actor.system.isSquire) parts.sheet.template = templatePath("actor/squire-sheet.hbs");
		else if (isUnchosen(this.actor)) parts.sheet.template = templatePath("actor/knight-unchosen.hbs");
		return parts;
	}

	/**
	 * A Squire's rail leads with their own page and drops the Knight's pages
	 * they've no use for. A Knight still to be chosen has no rail.
	 * @override
	 */
	_getTabsConfig(group) {
		const config = super._getTabsConfig(group);
		if (group !== "primary" || !config) return config;
		// The empty page is the only one until they're chosen.
		if (isUnchosen(this.actor)) return { ...config, tabs: [] };
		// An NPC Knight doesn't travel with the Company, so keeps no record of where it went.
		if (isNpcKnight(this.actor)) return { ...config, tabs: config.tabs.filter((tab) => tab.id !== "travels") };
		if (!this.actor.system.isSquire) return config;
		return { ...config, initial: KnightSheet.SQUIRE_TAB.id, tabs: squireTabs(config.tabs, KnightSheet.SQUIRE_TAB) };
	}

	/**
	 * The Property tab shows what carries the Knight's things: a horse while
	 * they ride a steed, their Squire while one serves them, else a backpack. A
	 * Squire carries their own. A page left open that the rail has lost opens
	 * the first page in its place.
	 * @override
	 */
	_prepareTabs(group) {
		// A page the rail no longer has, such as Travels on a Knight just made an NPC Knight, gives way to the first page.
		const config = this._getTabsConfig(group);
		const ids = config?.tabs?.map((tab) => tab.id) ?? [];
		const open = this.tabGroups[group];
		if (ids.length && open && !ids.includes(open)) this.tabGroups[group] = ids.includes(config.initial) ? config.initial : ids[0];
		const tabs = super._prepareTabs(group);
		if (tabs.property) tabs.property.icon = propertyTabIcon({ steed: this.#steed(), squire: !this.actor.system.isSquire && this.#squire() });
		return tabs;
	}

	/**
	 * The Settings page is shown on the reader's own Knight.
	 * @override
	 */
	_showsSettingsTab(user) {
		return isOwnCharacter(this.actor, user);
	}

	/** @override */
	async _onRender(context, options) {
		await super._onRender(context, options);
		this.#fillFromBook();
		this.#findBookPage();
		if (this._drawsTimelineOnly(options)) return;
		// Picking a player on a Knight's empty page gives them the Knight; it isn't a field of the Actor's.
		this.element.querySelector(".bastionland-unchosen__player select")?.addEventListener("change", (event) => {
			event.stopPropagation();
			giveKnightTo(this.actor, event.currentTarget.value);
		});
		// Nor is the Knight the Referee says they are: the page stays empty until their Virtues are rolled,
		// though their Property and steed are made there and then.
		this.element.querySelector(".bastionland-unchosen__knight select")?.addEventListener("change", async (event) => {
			event.stopPropagation();
			// Refused, as where another character became that Knight meanwhile, the list goes back to who they are.
			if (!(await setTheirKnight(this.actor, event.currentTarget.value))) this.render();
		});
		if (context.travels?.sceneId) this.#travels.realm = context.travels.sceneId;
		wireTravelsList(this.element.querySelector('.tab[data-tab="travels"]'), this.#travels, () => this.render());
	}

	/**
	 * A Knight another living character already is can't be typed in as this
	 * one's, unless the Referee lets two be the same. The rest of the form saves.
	 * @override
	 */
	_processFormData(event, form, formData) {
		const data = super._processFormData(event, form, formData);
		const typed = data.system?.knightType;
		if (typed === undefined || allowsDuplicateKnights(this.actor) || knightTypeKey(typed) === knightTypeKey(this.actor.system.knightType)) return data;
		const takenBy = knightTypeTakenBy(knightRows(), typed, this.actor.id);
		if (!takenBy) return data;
		ui.notifications.warn(t("sheet.knightTypeTaken", { name: takenBy, type: knightTypeFromName(typed) }));
		delete data.system.knightType;
		const box = form.querySelector('[name="system.knightType"]');
		if (box) box.value = this.actor.system.knightType;
		return data;
	}

	/**
	 * The possession a Knight's table sits under, without its "see below". Where
	 * it says the table comes round again, as the Dust Knight's fish are restocked
	 * each new Season, the die moves into its aside right after those words, and
	 * is marked once that time has come since the last roll.
	 * @param {object} row From _prepareItems.
	 * @param {object} bookTable From #bookTableContext.
	 * @returns {Promise<object>}
	 */
	async #tableItemRow(row, bookTable) {
		const shown = { ...row, ...namePartsWithoutSeeBelow(row), bookTable };
		const renewal = knightTableRenewal(this.actor);
		if (!renewal) return shown;
		// With the die gone up into the aside, the line under keeps only what the table gave, if anything.
		const table = { ...bookTable, inlineDie: true, dieless: !bookTable.results.length };
		// Never rolled, it's marked as still to roll, which comes before its time coming round again.
		const die = bookTable.unrolled
			? { due: true, unrolled: true, tooltip: bookTable.tooltip }
			: {
				due: renewal.due,
				tooltip: renewal.due ? t("knightTable.renewal.due", { name: bookTable.name, when: renewal.clause }) : bookTable.tooltip
			};
		if (renewal.source === "name") {
			const split = splitAtRenewal(shown.nameRest, renewal);
			if (!split) return shown;
			return { ...shown, nameRest: split.before, renewal: { ...die, after: split.after }, bookTable: table };
		}
		// Said in the notes, it joins the tags' brackets instead, and leaves the notes.
		const description = await this._enrich(this.actor.items.get(row.id).system.description.replace(renewal.paragraph, ""));
		return { ...shown, description, renewal: { ...die, clause: clauseMidSentence(renewal.clause), inTags: true }, bookTable: table };
	}

	/**
	 * The table on the Knight's page, as their Property shows it: a die that
	 * opens the table in its own window, and what it gave.
	 * @returns {{name: string, tooltip: string, unrolled: boolean, results: {column: string, entry: string}[]}|null}
	 */
	#bookTableContext() {
		const stored = this.actor.system.bookTable;
		if (this.actor.system.isSquire || !hasTable(stored)) return null;
		return {
			name: stored.name,
			tooltip: t(this.isEditable ? "knightTable.open" : "knightTable.view", { name: stored.name }),
			// Its die says so while any column waits on whoever can roll it.
			unrolled: this.isEditable && tableUnrolled(stored).length > 0,
			results: withTableSentences(stored, tableResults(stored))
		};
	}

	/** @this {KnightSheet} */
	static async #onMakeSeer() {
		return makeSeer({ knight: this.actor.system });
	}

	/**
	 * The Seer's scores as the book gives them, to read only: their harm is
	 * kept on their own NPC sheet.
	 * @param {object} stats The Knight's `seerBook`.
	 * @returns {{key: string, abbr: string, value: number, label: string}[]}
	 */
	#seerScores(stats) {
		return SCORES.filter((key) => Number.isInteger(stats[key])).map((key) => {
			const virtue = key !== "guard";
			return {
				key,
				abbr: t(virtue ? `virtues.${key}.abbr` : "guard.abbr"),
				value: stats[key],
				label: t(virtue ? `virtues.${key}.label` : "guard.label")
			};
		});
	}

	/** Who the Knight was when the book was last checked for their table. */
	#tableChecked = null;

	/** Who the Knight was when the book was last checked for the verse under their name. */
	#verseChecked = null;

	/** What the Seer fields held when the book was last checked, so the index isn't fetched on every render. */
	#seerChecked = null;

	/**
	 * Fill in the Seer's picture and what the book says whenever they're missing
	 * or the Seer changes, and take the table and the verse on the Knight's page
	 * whenever they hold none, or another Knight's. Not before they're chosen.
	 */
	#fillFromBook() {
		const { isSquire, knightType, bookTable, bookVerse, seer, seerImg, seerInfo } = this.actor.system;
		// A blank Knight the Referee said is one Knight may yet be said to be another, whose Seer theirs would keep out.
		if (!this.isEditable || isSquire || isUnchosen(this.actor)) return;
		const tableKey = JSON.stringify([knightType, bookTable.knight, bookTable.name]);
		const verseKey = JSON.stringify([knightType, bookVerse.knight]);
		const seerKey = JSON.stringify([seer, knightType, seerImg, seerInfo]);
		const parts = { seer: seerKey !== this.#seerChecked, table: tableKey !== this.#tableChecked, verse: verseKey !== this.#verseChecked };
		this.#seerChecked = seerKey;
		this.#tableChecked = tableKey;
		this.#verseChecked = verseKey;
		fillKnightFromBook(this.actor, parts);
	}

	/** @type {{src: string, title: string}|null} The picture of the Knight's page in the book, where Import PDF saved one. */
	#bookPage = null;

	/** Who the Knight was when their page was last looked for, so the index isn't fetched on every render. */
	#bookPageOf = null;

	/**
	 * Look for the picture of the Knight's page once they're drawn, whenever who
	 * they are changes, and hang or take down its button once it's known.
	 */
	async #findBookPage() {
		const key = titleKnightType(this.actor.system);
		if (key === this.#bookPageOf) return;
		this.#bookPageOf = key;
		const page = await knightPageOf(this.actor.system);
		// They became another Knight while this one was looked for, which has its own look.
		if (key !== this.#bookPageOf) return;
		const changed = page?.src !== this.#bookPage?.src;
		this.#bookPage = page;
		if (changed) this.refreshHeaderButtons();
	}

	/**
	 * Knight Squire raises a Squire, and Choose Their Knight finishes one just
	 * Knighted. New Knight is in the menu, see _getHeaderControls. NPC, which
	 * makes them an NPC Knight, is the Referee's alone. The Domain a Knight
	 * rules is opened, or founded, from the page's Domain Posts instead.
	 * Page opens the Knight's page
	 * of the rulebook, for anyone who sees the sheet. The Ledger button opens every
	 * change made to them. A Knight still to be chosen has only the Ledger.
	 * @override
	 */
	_headerButtons() {
		const { isSquire } = this.actor.system;
		// Every change made to the Knight, as the Stonetop character sheet keeps one.
		const ledger = { action: "openLedger", icon: "fa-solid fa-scroll", label: t("ledger.button"), tooltip: t("ledger.buttonHint") };
		// A Knight still to be chosen has the chooser on their page.
		if (isUnchosen(this.actor)) return [ledger];
		const buttons = [];
		if (this.isEditable && isSquire) buttons.push({ action: "knightSquire", icon: "fa-solid fa-khanda", label: t("squire.knight") });
		// A Squire just Knighted adds the Knight they became rather than being made over.
		else if (this.isEditable && isChoosingKnight(this.actor)) buttons.push({
			action: "chooseKnighted",
			icon: "fa-solid fa-chess-knight",
			label: t("sheet.chooseKnighted"),
			tooltip: t("sheet.chooseKnightedHint")
		});
		// The Referee says which of the Knights no player holds are their own to play.
		if (this.isEditable && changesKind(this.actor) && !isUnchosen(this.actor)) {
			const npc = isNpcKnight(this.actor);
			buttons.push({
				action: "toggleNpcKnight",
				icon: npc ? "fa-solid fa-square-check" : "fa-regular fa-square",
				label: t("npcKnight.toggle.label"),
				tooltip: t(npc ? "npcKnight.toggle.isNpc" : "npcKnight.toggle.isCompany"),
				muted: !npc
			});
		}
		if (this.#bookPage) buttons.push({
			action: "openBookPage",
			icon: "fa-solid fa-book-open",
			label: t("sheet.bookPage"),
			tooltip: t("sheet.bookPageHint")
		});
		buttons.push(ledger);
		return buttons;
	}

	/**
	 * New Knight, which makes the sheet over from the book, is first in the menu
	 * under Toggle Controls. A Squire is Knighted instead, and a Knight still to
	 * be chosen has the chooser on their page or in the title bar.
	 * @override
	 */
	_getHeaderControls() {
		const controls = super._getHeaderControls();
		const { actor } = this;
		if (this.isEditable && !actor.system.isSquire && !isUnchosen(actor) && !isChoosingKnight(actor)) {
			controls.unshift({ action: "chooseKnight", icon: "fa-solid fa-chess-knight", label: "bastionland.sheet.newKnight" });
		}
		return controls;
	}

	/**
	 * Keep the steed, Squire and successor shown here in step with their own
	 * sheets, so renaming the steed there renames it here. A hook rather than
	 * their `apps`, as deleting a document closes every window in its `apps`.
	 * @override
	 */
	async _onFirstRender(context, options) {
		await super._onFirstRender(context, options);
		const linked = (actor) => LINKED_ACTORS.some(({ key }) => this.actor.system[key] === actor.uuid);
		// Only what the page shows of them: a Squire's Ledger written, or a successor's GD falling in a fight, changes nothing here.
		// A follower made theirs, let go, renamed, Slain or gone shows here too.
		const follows = (actor) => actor.getFlag?.(SYSTEM_ID, COMPANION_FLAG) === this.actor.id;
		// Whoever the page shows the scores of: the steed they ride, and on a Knight's page their Squire, shown
		// as a card, and the steed that Squire rides.
		const glanced = (actor) => {
			const { steed, squire, isSquire } = this.actor.system;
			return Boolean(actor?.uuid) && [steed, ...(isSquire ? [] : [squire, this.#squire()?.system.steed])].includes(actor.uuid);
		};
		this._watchHooks(["updateActor"], (actor, changes) => {
			// A Squire's shield shows their Knight's arms till they paint their own, so it follows the Knight's painting too.
			const shown = shownOfLinked(changes) || ["system.slain", ...ARMS_PATHS].some((path) => foundry.utils.hasProperty(changes, path));
			// A follower made theirs now carries the flag; one let go no longer does, but was shown here.
			const followChanged = changesFlag(changes, COMPANION_FLAG) && (follows(actor) || this.#shownCompanions.has(actor.uuid));
			// A card shows more of whoever it's of: the scores, the Armour and what's on them.
			const onCard = (shown || changesGlance(changes)) && glanced(actor);
			if (followChanged || onCard || (shown && (linked(actor) || follows(actor)))) renderWhenIdle(this);
		});
		// What the Squire holds, the Armour they wear and what a steed tramples with are all things they carry.
		this._watchHooks(["createItem", "updateItem", "deleteItem"], (item) => {
			if (glanced(item.parent)) renderWhenIdle(this);
		});
		this._watchHooks(["deleteActor"], (actor) => {
			if (linked(actor) || follows(actor) || glanced(actor) || this.#postDomains.has(actor.id)) renderWhenIdle(this);
		});
		// A Domain's Council, Court or ruler changed: the Posts block follows, where it showed that Domain or now would.
		const postsChanged = (changes) => ["name", "ownership"].some((key) => key in changes)
			|| ["council", "court", "ruler", "proven", "seat"].some((key) => key in (changes.system ?? {}));
		this._watchHooks(["updateActor"], (actor, changes) => {
			if (actor.type !== "domain" || !postsChanged(changes) || this.actor.system.isSquire) return;
			if (this.#postDomains.has(actor.id) || knightPosts(actor, this.actor, worldKnights()).length) renderWhenIdle(this);
		});
		this._watchHooks(["createActor"], (actor) => {
			if (follows(actor)) renderWhenIdle(this);
		});
		// The Knight's table shows due once it comes round, or no longer due once the calendar is set back.
		this._watchHooks([CALENDAR_HOOK], (after, before, turned) => {
			const renewal = knightRenewal(this.actor);
			if (renewal && (turned.includes(renewal.cadence) || compareCalendars(after, before) < 0)) this.render();
		});
		// The book was imported while the sheet was open, so the Knight's page may be there to see now.
		this._watchHooks([ART_INDEX_HOOK], () => {
			this.#bookPageOf = null;
			this.#findBookPage();
			// So are the Knights a blank Knight can be set to be.
			this.#artIndex = undefined;
			if (isUnchosen(this.actor)) renderWhenIdle(this);
		});
		// So is a Knight the Referee writes, renames, makes ready for players or takes back.
		this._watchHooks(["createJournalEntry", "updateJournalEntry", "deleteJournalEntry"], (entry) => {
			if (game.user.isGM && isOwnKnightEntry(entry) && isUnchosen(this.actor)) renderWhenIdle(this);
		});
		// The Company moved, or was told something: the Travels page follows, but only while it's the page open.
		this._watchHooks([TRAVELS_CHANGED_HOOK], (sceneId) => {
			if (sceneId !== this.#travels.realm) return;
			if (this.tabGroups.primary === "travels") renderWhenIdle(this);
			else this.#travelsStale = true;
		});
	}

	/** @returns {object[]} Who follows this Knight besides their steed, as the page shows them. */
	#companionsContext() {
		const companions = this.actor.system.isSquire ? [] : companionsOf(this.actor).filter((companion) => companion.uuid !== this.actor.system.steed);
		this.#shownCompanions = new Set(companions.map((companion) => companion.uuid));
		return companions.map((companion) => ({ uuid: companion.uuid, name: companion.name, img: companion.img, releasable: companion.isOwner }));
	}

	/**
	 * The shield in the header: the painting, the shield's shape, and what its tooltip says. A
	 * Squire who has painted none shows the arms of the Knight they serve.
	 * @returns {{src: string, shape: string, tooltip: string}}
	 */
	#arms() {
		const { src, shape, master } = armsOf(this.actor);
		const own = t(this.isEditable ? "heraldry.paint" : "sheet.heraldry");
		if (!master) return { src, shape, tooltip: own };
		return { src, shape, tooltip: t(this.isEditable ? "squire.mastersArmsPaint" : "squire.mastersArms", { knight: master.name }) };
	}

	/**
	 * A Knight's Squire as their page shows them: a card of what they can do
	 * and what's on them, with the steed they ride under it, to read only.
	 * Their own sheets change it.
	 * @param {Actor} squire
	 * @returns {object}
	 */
	#squireCard(squire) {
		const steed = linkedActor(squire.system.steed);
		const shown = this.#glance(squire);
		return {
			name: squire.name,
			img: squire.img,
			slain: squire.system.slain,
			...shown,
			// What they hold, biggest die first, as their own Property lists it: clicked to attack with it, by whoever plays them.
			arms: armsHeld(squire, shown),
			steed: steed && {
				// Its own name once it has one; till then whose pony it is: the Squire's by the name they have now, or their Knight's Squire's.
				name: steedNameShown(squire, steed),
				img: steed.img,
				// The book steed it was, where its name doesn't say.
				kind: ponyKind(steed),
				trample: trampleOf(steed),
				...this.#glance(steed)
			}
		};
	}

	/**
	 * @param {Actor} actor A Squire, or the steed they ride.
	 * @returns {{uuid: string, acts: boolean, harmLabel: string, scores: object[], armour: number, conditions: object[]}} Their
	 *   scores and the conditions on them, worded, and their Armour; and whether this user plays them, so may roll
	 *   their Saves and take their Damage from here.
	 */
	#glance(actor) {
		const acts = this.isEditable && actor.isOwner && !actor.system.slain;
		return glanceView(actor, { acts });
	}

	/** @returns {Actor|null} The steed this Knight rides, if it still exists. */
	#steed() {
		return linkedActor(this.actor.system.steed);
	}

	/**
	 * @returns {Actor|null} A Knight's Squire, or the Knight a Squire serves, if they still exist. A Squire
	 *   Knighted since, or now serving another Knight, is no longer this Knight's; a Slain one still is, till let go.
	 */
	#squire() {
		const { system } = this.actor;
		return system.isSquire ? linkedActor(system.serves) : servingSquire(this.actor, { living: false });
	}

	/**
	 * Dropping an NPC makes it the Knight's steed or follower, dropping a
	 * Squire makes them this Knight's Squire, dropping another Knight names
	 * them this Knight's successor, and dropping a Domain makes it the one they rule.
	 * @override
	 */
	async _onDropActor(_event, actor) {
		if (!this.isEditable || actor.uuid === this.actor.uuid) return null;
		if (actor.type === "domain") {
			if (this.actor.system.isSquire) return null;
			if (actor.pack) {
				ui.notifications.warn(t("domain.fromDirectory"));
				return null;
			}
			return (await linkKnightDomain(this.actor, actor)) ? actor : null;
		}
		const squire = isKnight(actor) && actor.system.isSquire && !this.actor.system.isSquire;
		if (isKnight(actor) && !squire) {
			if (this.actor.system.isSquire || actor.pack) return null;
			return (await nameSuccessor(this.actor, actor)) ? actor : null;
		}
		if (actor.type === "npc") return dropCompanion(this.actor, actor);
		if (!squire) return null;
		if (actor.pack) {
			ui.notifications.warn(t("squire.fromDirectory"));
			return null;
		}
		return claimSquire(this.actor, actor);
	}

	/* -------------------------------------------- */
	/*  Actions                                     */
	/* -------------------------------------------- */

	/** @this {KnightSheet} */
	static #onOpenSteed() {
		return this.#steed()?.sheet.render({ force: true });
	}

	/** @this {KnightSheet} */
	static #onClearSteed() {
		return dismissSteed(this.actor);
	}

	/** @this {KnightSheet} */
	static #onRenameSteed() {
		return renameSteed(this.#steed());
	}

	/** @this {KnightSheet} */
	static #onTakeSteed() {
		return takeSteed(this.actor);
	}

	/** @this {KnightSheet} */
	static #onOpenCompanion(_event, target) {
		return fromUuidSync(target.dataset.uuid ?? "")?.sheet.render({ force: true });
	}

	/**
	 * Let a follower go: no longer this Knight's, though they stay in the world.
	 * @this {KnightSheet}
	 */
	static async #onReleaseCompanion(_event, target) {
		const companion = fromUuidSync(target.dataset.uuid ?? "");
		if (!companion?.isOwner) return null;
		await companion.unsetFlag(SYSTEM_ID, COMPANION_FLAG);
		ui.notifications.info(t("companions.released", { name: companion.name, knight: this.actor.name }));
		return companion;
	}

	/** @this {KnightSheet} */
	static #onRollScar() {
		return rollScar(this.actor);
	}

	/** @this {KnightSheet} */
	static #onPatchUp() {
		return patchUp(this.actor);
	}

	/** @this {KnightSheet} */
	static #onSettleScar(_event, target) {
		return resolveScar(this.actor, this.actor.items.get(target.closest("[data-item-id]")?.dataset.itemId));
	}

	/** @this {KnightSheet} */
	static #onSetAge(_event, target) {
		return changeAge(this.actor, target.dataset.age);
	}

	/** @this {KnightSheet} */
	static #onTakeSquire() {
		return takeSquire(this.actor);
	}

	/** @this {KnightSheet} */
	static #onChooseKnight() {
		return openKnightChooser(this.actor);
	}

	/** @this {KnightSheet} */
	static #onChooseKnighted() {
		return openKnightChooser(this.actor, { knighting: true });
	}

	/** @this {KnightSheet} */
	static #onChooseFresh() {
		// Nothing on the sheet yet to be replaced, so the chooser doesn't ask first.
		return openKnightChooser(this.actor, { fresh: true });
	}

	/** @this {KnightSheet} */
	static #onFillByHand() {
		return fillKnightByHand(this.actor);
	}

	/** @this {KnightSheet} */
	static #onKnightSquire() {
		return knightSquire(this.actor);
	}

	/** @this {KnightSheet} */
	static #onOpenSquire() {
		return this.#squire()?.sheet.render({ force: true });
	}

	/**
	 * @param {HTMLElement} target A control on the Squire's card or a steed's row.
	 * @returns {Actor|null} Whose it is, while they still exist and this user plays them.
	 */
	static #shownActor(target) {
		const actor = linkedActor(target.dataset.uuid);
		return actor?.isOwner ? actor : null;
	}

	/** @this {KnightSheet} */
	static #onRollSaveOf(_event, target) {
		const actor = KnightSheet.#shownActor(target);
		return actor && rollSave(actor, target.dataset.virtue);
	}

	/** @this {KnightSheet} */
	static #onTakeDamageOf(_event, target) {
		const actor = KnightSheet.#shownActor(target);
		return actor && takeDamage(actor);
	}

	/** @this {KnightSheet} */
	static #onAttackWith(_event, target) {
		const actor = KnightSheet.#shownActor(target);
		return actor && attack(actor, { weapon: target.dataset.itemId });
	}

	/** @this {KnightSheet} */
	static async #onPaintHeraldry() {
		// Loaded on first use: the painter and its gallery of charges are large, and most sessions never open them.
		const { openHeraldryPainter } = await import("../apps/HeraldryPainter.js");
		return openHeraldryPainter(this.actor);
	}

	/**
	 * The table on the Knight's page opens in its own window, to roll on or,
	 * for someone who can only see the Knight, to read.
	 * @this {KnightSheet}
	 */
	static #onOpenKnightTable() {
		return openKnightTable(this.actor);
	}

	/** @this {KnightSheet} */
	static #onPickSeerImage() {
		return pickImageInto(this.actor, "system.seerImg", "image");
	}

	/**
	 * The picture opens larger, with Change Picture and Frame in its header
	 * as in Stonetop. With no picture yet there's nothing to enlarge, so it
	 * goes straight to choosing one.
	 * @this {KnightSheet}
	 */
	static #onOpenPortrait() {
		if (this.actor.img && this.actor.img !== Actor.implementation.DEFAULT_ICON) return openPortrait(this.actor);
		if (!this.isEditable) return;
		return pickImageInto(this.actor);
	}

	/**
	 * Found a Domain for a Knight who rules none, or take up one naming them its ruler.
	 * @this {KnightSheet}
	 */
	static #onFoundDomain() {
		return openKnightDomain(this.actor);
	}

	/**
	 * @param {HTMLElement} target Inside a Posts row.
	 * @returns {Actor|null} The Domain that row is of.
	 */
	static #postDomain(target) {
		const domain = game.actors.get(target.closest("[data-domain-id]")?.dataset.domainId);
		return domain?.type === "domain" ? domain : null;
	}

	/** @this {KnightSheet} */
	static #onOpenPostDomain(_event, target) {
		return KnightSheet.#postDomain(target)?.sheet.render({ force: true });
	}

	/** @this {KnightSheet} */
	static #onTakeSeat() {
		return takeCouncilSeat(this.actor);
	}

	/** @this {KnightSheet} */
	static #onLeaveSeat(_event, target) {
		const domain = KnightSheet.#postDomain(target);
		return domain && leaveCouncilSeat(this.actor, domain, target.closest("[data-seat]")?.dataset.seat);
	}

	/** @this {KnightSheet} */
	static #onLeaveCourt(_event, target) {
		const domain = KnightSheet.#postDomain(target);
		const member = target.closest("[data-member]")?.dataset.member;
		return domain && member && removeCourtMember(domain, member);
	}

	/** The Luck Roll (p16), asked the odds as the hotbar's is, so the sheet holds everything a player rolls. */
	static #onRollLuck() {
		return rollLuck();
	}

	/** @this {KnightSheet} */
	static #onOpenBookPage() {
		return this.#bookPage && openKnightPage(this.#bookPage);
	}

	/** @this {KnightSheet} */
	static #onOpenLedger() {
		return openLedger(this.actor);
	}

	/**
	 * Make this Knight an NPC Knight, one of the Referee's own such as a
	 * Holding's ruler, or bring an NPC Knight into the Company.
	 * @this {KnightSheet}
	 */
	static #onToggleNpcKnight() {
		return setKnightKind(this.actor, !isNpcKnight(this.actor));
	}

	/** @this {KnightSheet} */
	static #onShowKnighthood() {
		return openKnighthood(this.actor);
	}

	/** @this {KnightSheet} */
	static #onNameSuccessor() {
		return chooseSuccessor(this.actor);
	}

	/** @this {KnightSheet} */
	static #onOpenSuccessor() {
		return heirOf(this.actor)?.sheet.render({ force: true });
	}

	/** @this {KnightSheet} */
	static #onClearSuccessor() {
		return this.actor.update({ "system.successor": "" });
	}

	/** @this {KnightSheet} */
	static #onClearSquire() {
		return dismissSquire(this.actor);
	}
}
