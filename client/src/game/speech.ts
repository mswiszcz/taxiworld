import type { ChaosOrbKind, ItemId } from "@taxiworld/shared";

export type SpeechMoment = "hail" | "board" | "thanks";
export type SpeechSpeaker = "rider" | "driver";
export type DrivingReactionKind =
  | "air"
  | "stunt"
  | "nearMiss"
  | "drift"
  | "shortcut"
  | "pinball"
  | "wreck"
  | "driftStack"
  | "spun"
  | "splash"
  | "poach";

export interface RoleSpeechPool {
  readonly driver: readonly string[];
  readonly rider: readonly string[];
}

export const SPEECH_LINES: Readonly<Record<SpeechMoment, readonly string[]>> = {
  hail: [
    "Hurry, I'm late for a wedding!",
    "Hurry, my hamster needs to eat!",
    "TAXI! My souffle is about to deflate!",
    "Oi! Cab! My corgi booked a spa day!",
    "Over here! The kettle's still whistling!",
    "Stop! My surprise party starts in three minutes!",
    "Cab! I left my lucky brolly at the pub!",
    "Yoo-hoo! My sourdough starter is escaping!",
    "Step on it, my scones are getting cold!",
    "Taxi! I'm double-parked in a queue!",
    "Quick! My bingo caller won't wait!",
    "Cab! My ferret has a violin recital!",
    "Help! My tea bag's been steeping ten minutes!",
    "Taxi! I'm wearing two left wellies!",
    "Oi! My bonsai needs emergency pruning!",
    "Over here! My pigeon beat me across town!",
    "Cab! I've got 400 mini quiches in my bag!",
    "Hurry! My quiz team needs a tie-breaker!",
    "Taxi! The Tube just sneezed and stopped!",
    "Cab! My mum's watching the livestream!",
    "Wait! I promised the bride I'd bring the rings!",
    "Taxi! My Royal Brew is losing its froth!",
    "Oi! Need a lift before my crumpets go soggy!",
    "Cab! My umbrella just turned into a kite!",
    "Quick! My knitting circle's gone rogue!",
    "Taxi! I've got front-row panto seats!",
    "Stop! I can't let a tourist beat my queue!",
    "Cab! My goldfish hates rush hour!",
    "Hurry! My Baker St. Crackers are turning stale!",
    "Taxi! I'm dressed as a giant teapot for charity!",
    "Over here! My kazoo solo is at half past!",
    "Cab! My neighbour's peacock is loose again!",
    "Quick! I'm smuggling warm cinnamon buns!",
    "Taxi! My roller-disco starts in five!",
    "Oi! Save me from another bus replacement!",
    "Cab! My monocle's fogging up in the drizzle!",
    "Hurry! I forgot my granny's birthday cake!",
    "Taxi! My tap shoes are making a scene!",
    "Cab! My umbrella's inside out and I'm proud!",
    "Quick! I've got a hot date with a cheese board!",
    "Taxi! My London Loops are getting soggy!",
    "Oi! Even Royal Pigeon Post is stuck in traffic!",
    "Cab! My hat's about to blow to Surrey!",
    "Hurry! The curtain's going up without me!",
    "Taxi! My Yorkshire puds are rising fast!",
  ],
  board: [
    "Let's go! Pretend the meter's a stopwatch!",
    "Step on it, guv — my hamster's eyeing the fridge!",
    "Chop chop! Tell the pigeons I'm coming through!",
    "Floor it! My wedding speech is still on napkins!",
    "Hold onto your hat — and my sponge cake!",
    "Beat the clock! My Queen's Leaf tea is waiting!",
    "Drive like the kettle just boiled!",
    "Green lights only, please — I'm manifesting it!",
    "Pretend we're in The Taxi-Odyssey!",
    "Faster than Royal Pigeon Post, if you please!",
    "No brakes, only scones ahead!",
    "Take the scenic shortcut, I dare you!",
    "My BritBites wore off — let's fly!",
    "Mind the puddles, my suede spats are new!",
    "I've got exact change and zero patience!",
    "Put the boot down, cabbie — curtains up soon!",
    "Don't tell my driving instructor I cheered!",
    "If we catch three greens, I'm tipping double!",
    "Careful round bends — I'm cradling a trifle!",
    "Go! I'm racing my own shadow across Soho!",
    "This beats Space Taxi vs Aliens any day!",
    "Just don't bounce my box of eclairs!",
    "Engage hyper-queue! Straight through, driver!",
    "I'll hum the countdown if it helps!",
    "On a wing and a fare — let's roll!",
  ],
  thanks: [
    "Cheers! My hamster sends his regards!",
    "Made the wedding! Catch the bouquet!",
    "Five stars! Faster than Royal Pigeon Post!",
    "Ta! Didn't even spill my Royal Brew!",
    "Brill! Beat the Tube by a country mile!",
    "Smashing ride! My trifle survived intact!",
    "Top notch! My scones are still piping hot!",
    "Legend! Tell Brick & Better you moved a mountain!",
    "Cheers, drive! That cornering was pure theatre!",
    "Spot on! My corgi gives two paws up!",
    "Ace driving! Even my tea bag stayed calm!",
    "Mint! Worth every penny of the fare!",
    "You saved my quiz night! Drinks are on tap water!",
    "Ta very much! My ferret owes you an encore!",
    "Magic! Did we just bend space-time?",
    "Proper job! My mum wouldn't believe that shortcut!",
    "Clean landing! Better than Airport Taxi!",
    "Cheerio! Leave room in the trophy cabinet!",
    "Grand! My Baker St. Crackers didn't even crumble!",
    "Wicked ride! My wig barely shifted!",
    "Brilliant, ta! Next stop: Olympic drifting!",
    "Saved my neck! Don't tell the pigeons!",
    "Smooth as clotted cream, cabbie!",
    "Boom! Clocked in before the kettle clicked!",
    "Sorted! My bingo card thanks you!",
    "Cracking drive! Put that in your logbook!",
    "Gold-medal kerbside service, guv!",
    "Ta! My bonsai didn't drop a single leaf!",
    "Splendid! You've outrun the drizzle itself!",
    "Top drawer! Best cab since London Loops!",
  ],
};

export const LANDMARK_SPEECH: Readonly<Record<string, readonly string[]>> = {
  "trafalgar-square": [
    "Trafalgar Square! The pigeons owe me rent!",
    "To Trafalgar Square — I'm meeting four bronze lions!",
    "Nelson's Column, please — I forgot my binoculars!",
  ],
  "big-ben": [
    "Big Ben! Gotta beat the next bongs!",
    "To Big Ben — my wristwatch is wildly jealous!",
    "Big Ben, quick! I'm syncing my kitchen timer!",
  ],
  "westminster-abbey": [
    "Westminster Abbey! Don't let the bride leave without me!",
    "To Westminster Abbey — I'm carrying the confetti!",
    "Westminster Abbey, please — best man's running late!",
  ],
  "london-eye": [
    "The London Eye! Don't look down, I'm scared of Ferris wheels!",
    "To the London Eye — my pod leaves without me!",
    "London Eye, please! One giant spin before tea!",
  ],
  "national-gallery": [
    "National Gallery! I promised to stare at a sunflower!",
    "To the National Gallery — my beret is already tilted!",
    "National Gallery, fast — the gift shop closes soon!",
  ],
  "charing-cross": [
    "Charing Cross! My train's already blowing its whistle!",
    "To Charing Cross — every mile in Britain starts here!",
    "Charing Cross, guv — my suitcase has a mind of its own!",
  ],
  "london-waterloo": [
    "Waterloo! My platform's in another postcode!",
    "To Waterloo — my pasty's still in the luggage rack!",
    "Waterloo, quick! I've got a train and zero shoes tied!",
  ],
  "covent-garden-market": [
    "Covent Garden! Need street jugglers and overpriced fudge!",
    "To Covent Garden Market — my opera cloak's at the stalls!",
    "Covent Garden, please! A busker owes me a kazoo duel!",
  ],
  "leicester-square": [
    "Leicester Square! Pretend I'm arriving for a premiere!",
    "To Leicester Square — Space Taxi vs Aliens starts in five!",
    "Leicester Square, cabbie! Roll out the red asphalt!",
  ],
  "piccadilly-circus": [
    "Piccadilly Circus! I want my face on the neon!",
    "To Piccadilly Circus — meeting my twin under the screens!",
    "Piccadilly Circus, fast! Even the billboards are blinking!",
  ],
  "downing-street": [
    "Downing Street! Delivering treats to the famous tabby!",
    "To Downing Street — I'm the emergency biscuit courier!",
    "Downing Street, please! Just drop me by the black door!",
  ],
  "horse-guards": [
    "Horse Guards! Tell the ponies I brought carrots!",
    "To Horse Guards — trying not to blink first!",
    "Horse Guards, driver — my helmet's shinier than theirs!",
  ],
  "somerset-house": [
    "Somerset House! Packed my skates — hope the courtyard's icy!",
    "To Somerset House — my fountain selfie awaits!",
    "Somerset House, quick — fashion week won't wait!",
  ],
  "parliament-square": [
    "Parliament Square! Time to debate which scone goes first!",
    "To Parliament Square — I've got twelve statues to greet!",
    "Parliament Square, guv — order in the back seat!",
  ],
  "royal-opera-house": [
    "Royal Opera House! Warming up my high C in the back!",
    "To the Royal Opera House — forgot my opera glasses!",
    "Royal Opera House, fast — curtain's rising on act one!",
  ],
  "churchill-war-rooms": [
    "Churchill War Rooms! Keep calm and floor the pedal!",
    "To the War Rooms — mapping out the fastest tea run!",
    "Churchill War Rooms, please — I love a secret bunker!",
  ],
  "cleopatra-s-needle": [
    "Cleopatra's Needle! I've lost a button in my coat!",
    "To Cleopatra's Needle — got a sphinx-sized riddle to solve!",
    "Cleopatra's Needle, driver — mind the Thames breeze!",
  ],
  "royal-festival-hall": [
    "Royal Festival Hall! My tuba's double-parked backstage!",
    "To Royal Festival Hall — tuning up before the encore!",
    "Royal Festival Hall, quick — the choir's starting without me!",
  ],
  "st-martin-in-the-fields": [
    "St Martin-in-the-Fields! Heard the lunchtime strings are sublime!",
    "To St Martin-in-the-Fields — chasing acoustic perfection!",
  ],
  "london-transport-museum": [
    "Transport Museum! Yes, I took a cab to look at buses!",
    "To the Transport Museum — checking out the vintage moquette!",
    "Transport Museum, guv — my toy Routemaster needs a buddy!",
  ],
  "banqueting-house": [
    "Banqueting House! Hope they saved me a bread roll!",
    "To Banqueting House — dressed for a ceiling-painting stare!",
  ],
  chinatown: [
    "Chinatown! Follow the smell of warm pork buns!",
    "To Chinatown — my dim sum craving has reached DEFCON 1!",
    "Chinatown, fast! Those custard tarts vanish by noon!",
  ],
  embankment: [
    "Embankment! Need river air and a dramatic coat flap!",
    "To Embankment — catching the river breeze before rain!",
    "Embankment, driver! Race that tugboat down the Thames!",
  ],
  westminster: [
    "Westminster! Big clocks, grand arches, tiny patience!",
    "To Westminster — I've got an appointment with history!",
  ],
  "benjamin-franklin-house": [
    "Benjamin Franklin House! Bringing my kite just in case!",
    "To Benjamin Franklin House — shocking how late I am!",
  ],
  "bfi-imax": [
    "BFI IMAX! Need a screen bigger than a double-decker!",
    "To the BFI IMAX — The Taxi-Odyssey is in 70mm!",
    "BFI IMAX, quick! Don't make me miss the giant trailers!",
  ],
  "burlington-arcade": [
    "Burlington Arcade! No whistling inside, mind you!",
    "To Burlington Arcade — window-shopping with a monocle!",
    "Burlington Arcade, please — fancy shoes only today!",
  ],
  "carlton-house-terrace": [
    "Carlton House Terrace! Very posh, very cream stucco!",
    "To Carlton House Terrace — practicing my polite nod!",
  ],
  "caxton-hall": [
    "Caxton Hall! Ring the bells, we've got a ceremony!",
    "To Caxton Hall — witness duty and confetti in my pocket!",
  ],
  "cecil-court": [
    "Cecil Court! Hunting first-edition spellbooks — er, cookbooks!",
    "To Cecil Court — Booksellers' Row calls my name!",
    "Cecil Court, guv — mind the magic shop on the corner!",
  ],
  "christine-schwarzman-square": [
    "Christine Schwarzman Square! Need a dramatic courtyard spin!",
    "To Christine Schwarzman Square — architecture tour at full tilt!",
  ],
  "friary-court": [
    "Friary Court! Keep it regal round the palace brickwork!",
    "To Friary Court — delivering polished boots to the guards!",
  ],
  "guinness-open-gate-brewery-london": [
    "Open Gate Brewery! Strictly here for the ginger ale and crisps!",
    "To Open Gate Brewery — collecting a souvenir glass for Dad!",
    "Open Gate Brewery, cabbie — Covent Garden's finest malted snacks!",
  ],
  "hayward-gallery": [
    "Hayward Gallery! Brutalist concrete and bold canvases await!",
    "To the Hayward Gallery — my scarf matches the neon sign!",
  ],
  "horse-guards-parade": [
    "Horse Guards Parade! Best seats for the marching band!",
    "To Horse Guards Parade — hoping the drum major waves!",
  ],
  "national-theatre": [
    "National Theatre! Break a leg — just not the suspension!",
    "To the National Theatre — matinee starts in three minutes!",
    "National Theatre, quick! My cue's right after the cough!",
  ],
  "palace-of-westminster": [
    "Palace of Westminster! Mind the gargoyles on the roof!",
    "To the Palace of Westminster — ticking off a golden spire!",
  ],
  "panter-hall": [
    "Panter & Hall! Art gallery hunting on a tight meter!",
    "To Panter & Hall — looking for a painting of a yellow cab!",
  ],
  "pickering-place": [
    "Pickering Place! London's tiniest square — don't blink!",
    "To Pickering Place — down the secret alley off St James's!",
  ],
  "royal-academy": [
    "Royal Academy! Summer Exhibition, here comes my beret!",
    "To the Royal Academy — sketching fast from the back seat!",
  ],
  "st-james-s-church": [
    "St James's Church! Catching the afternoon organ recital!",
    "To St James's Church — even the courtyard market's humming!",
  ],
  "st-paul-s-church": [
    "St Paul's Church! Actors' Church in Covent Garden, please!",
    "To St Paul's Church — rehearsing my monologue at 40 mph!",
  ],
  "two-temple-place": [
    "Two Temple Place! Neo-Gothic mansion by the river, please!",
    "To Two Temple Place — mind the gilded weathervane!",
  ],
  "victoria-memorial": [
    "Victoria Memorial! Follow the roundabout to the gold statue!",
    "To Victoria Memorial — waving at the palace gates as we pass!",
    "Victoria Memorial, guv — mind the ceremonial puddles!",
  ],
  "westminster-bridge": [
    "Westminster Bridge! Green girders and a view of Big Ben!",
    "To Westminster Bridge — race the riverboats underneath!",
  ],
  "westminster-hall": [
    "Westminster Hall! Nine hundred years of roof beams await!",
    "To Westminster Hall — oldest hall in town, newest cab on the rank!",
  ],
  "white-cube-gallery": [
    "White Cube Gallery! Ready to ponder a single dot on canvas!",
    "To White Cube Gallery — minimal luggage, maximum taste!",
  ],
  "alon-zakaim-fine-art": [
    "Alon Zakaim Fine Art! Time for an impressionist browse!",
    "To Alon Zakaim Fine Art — parking right outside the gallery!",
  ],
  "bernard-jacobson-gallery": [
    "Bernard Jacobson Gallery! Abstract prints and brisk corners!",
    "To Bernard Jacobson Gallery — my frames won't hang themselves!",
  ],
  "bow-street-police-museum": [
    "Bow Street Museum! Don't tell them how fast we drifted here!",
    "To Bow Street Police Museum — purely sightseeing, officer!",
    "Bow Street Museum, guv — checking out the old whistles!",
  ],
};

export const POWER_SPEECH: Readonly<Record<ItemId, RoleSpeechPool>> = {
  juggernaut: {
    driver: [
      "Double-decker mode — clear the lane!",
      "All aboard the express bus!",
      "Make way, two storeys coming through!",
    ],
    rider: [
      "Did we just turn into a bus?!",
      "Whoa — top deck view from the back seat!",
      "Mind the low bridges, guv!",
    ],
  },
  magnet: {
    driver: [
      "Magnet on — coins straight to the meter!",
      "Pulling in every penny on the Strand!",
      "Hands-free kerbside pickup!",
    ],
    rider: [
      "Why are my loose coins floating?!",
      "Oi, my umbrella's sticking to the roof!",
      "That magnet's stronger than my tea!",
    ],
  },
  superBumper: {
    driver: [
      "Super Bumper inflated — boing out of my way!",
      "Front bumper's hot — clear the roundabout!",
      "Bumper-car rules on the Strand!",
    ],
    rider: [
      "Whoa — did we just launch that cab into orbit?!",
      "A giant neon bumper?! Love it, drive!",
      "Boing! That's one way to clear the lane!",
    ],
  },
  overdrive: {
    driver: [
      "Ghost mode! Straight through the jam!",
      "Pedal through the floorboards!",
      "Nothing stops an Overdrive cab!",
    ],
    rider: [
      "Did we just phase through a lorry?!",
      "Everything's a neon blur — love it!",
      "My tea's defying physics back here!",
    ],
  },
  vault: {
    driver: ["Cleared for takeoff!", "Up and over the traffic!", "Heathrow, eat your heart out!"],
    rider: [
      "Are we FLYING?! Mind my scones!",
      "I can see Big Ben from up here!",
      "Nobody told me cabs had wings!",
    ],
  },
  midas: {
    driver: [
      "Golden touch! Everything's payday now!",
      "Turning bollards into bank notes!",
      "Smash and cash, London style!",
    ],
    rider: [
      "Wait — did that postbox just burst into cash?!",
      "Pure gold! Count me in for a bonus!",
      "Glittering smash, cabbie!",
    ],
  },
  tubeExpress: {
    driver: [
      "Mind the gap — Tube Express!",
      "Autopilot express! Next stop: payday!",
      "Fastest line in Zone 1!",
    ],
    rider: [
      "Fastest Tube I've ever ridden!",
      "Wait, no delays?! Truly miraculous!",
      "Hold my brolly — hyper-rail engaged!",
    ],
  },
  royalEscort: {
    driver: [
      "Royal Escort! VIP lane coming through!",
      "Twin wingmen on my six!",
      "Part the traffic for the crown!",
    ],
    rider: [
      "Am I royalty now?! Wave at the crowd!",
      "Look at those wingmen — proper posh!",
      "Blue lights and red carpet, please!",
    ],
  },
  driftStorm: {
    driver: [
      "Drift Storm charged — watch the sparks!",
      "Sideways lightning down Whitehall!",
      "Electric drifts, coming hot!",
    ],
    rider: [
      "My hair's standing straight up!",
      "Are we shooting lightning round corners?!",
      "Shockingly good cornering, drive!",
    ],
  },
  rc: {
    driver: [
      "Micro Cab! Ankle-biter mode engaged!",
      "Pocket-sized menace — watch your shins!",
      "Too tiny to catch, nasty enough to trip a bus!",
    ],
    rider: [
      "Why are the pigeons taller than us?!",
      "Did we just trip a double-decker?!",
      "Tiny cab, massive bite!",
    ],
  },
  oilSlick: {
    driver: [
      "Crude oil down — enjoy the skating rink!",
      "Oil slick out — greased tyres for miles!",
      "Black gold behind us — mind your grip, mates!",
    ],
    rider: [
      "Look at 'em sliding sideways on oiled tyres!",
      "Bit slippery back there, innit?!",
      "Proper prankster behind the wheel!",
    ],
  },
  rocketSpring: {
    driver: [
      "Rocket Spring armed — bon voyage!",
      "Mega spring down — air-mail express!",
      "Launching anyone tailgating straight down the road!",
    ],
    rider: [
      "Did you just drop a giant launch pad?!",
      "Someone's about to fly past the next junction!",
      "Haha, sneaky launch trap, cabbie!",
    ],
  },
};

export const CHAOS_ORB_SPEECH: Readonly<Record<ChaosOrbKind, RoleSpeechPool>> = {
  hyperLondon: {
    driver: [
      "Hyper London! Double speed — eyes forward!",
      "Twice the speed across Westminster — hold tight!",
      "Ludicrous speed in Zone 1!",
    ],
    rider: [
      "WHOA! Why is London in fast-forward?!",
      "Everything's zooming past at double speed!",
      "Hold onto the meter — we're warp-driving!",
    ],
  },
  pinballBomb: {
    driver: [
      "Pinball London! Bounce off every kerb!",
      "Giant cab rolling — bumper time!",
      "Walls are just speed boosts now!",
    ],
    rider: [
      "Are we bouncing off Big Ben?!",
      "Pinball in a black cab — brilliant!",
      "Boing! My hat just hit the roof!",
    ],
  },
  rushHour: {
    driver: [
      "Runaway Rush Hour! Thread the needle!",
      "Sirens up — parting the traffic sea!",
      "Double traffic? Double the fun!",
    ],
    rider: [
      "Where did all these buses come from?!",
      "Every car in London's gone haywire!",
      "Weave through 'em, guv!",
    ],
  },
  soapStorm: {
    driver: [
      "Soap Storm! Surf the suds!",
      "Bubble-bath drifting across Soho!",
      "Grip's gone — time to ice-skate!",
    ],
    rider: [
      "Bubbles everywhere — don't spin my scones!",
      "We're sliding like a bar of soap!",
      "At least the cab's getting a wash!",
    ],
  },
  earthquake: {
    driver: [
      "Low-Grav Quake! Ride the tremors!",
      "Gravity's optional in London today!",
      "Watch the rooftops wobble — big air!",
    ],
    rider: [
      "Did the Thames just wobble?!",
      "We're floating! Mind the chandelier!",
      "Big Ben's dancing — floor it!",
    ],
  },
};

export const CHAOS_CLAIM_SPEECH: Readonly<{
  claimedBySelf: readonly string[];
  rivalDriver: readonly string[];
  rivalRider: readonly string[];
}> = {
  claimedBySelf: [
    "Orb grabbed! Brace for chaos in three!",
    "Chaos Orb locked in — hang onto your hat!",
    "Got the orb! London's about to go wild!",
  ],
  rivalDriver: [
    "Rival grabbed the orb — brace for impact!",
    "Incoming Chaos Orb — both hands on the wheel!",
    "Heads up — London's about to get wild!",
  ],
  rivalRider: [
    "Wait — someone grabbed a Chaos Orb?!",
    "Uh-oh, what's that glowing sky?!",
    "Brace yourself — something big's incoming!",
  ],
};

export const REACTION_SPEECH: Readonly<
  Record<
    DrivingReactionKind,
    { readonly rider: readonly string[]; readonly driver?: readonly string[] }
  >
> = {
  air: {
    rider: [
      "I can see my house from here!",
      "Ten out of ten for airtime!",
      "Wheee! Mind the suspension!",
    ],
  },
  stunt: {
    rider: [
      "A BARREL ROLL?! My tea's on the ceiling!",
      "Upside down over London — iconic!",
      "Proper stunt driver, guv — five stars!",
    ],
  },
  nearMiss: {
    rider: [
      "Too close! My eyebrows are gone!",
      "Paper-thin shave, guv!",
      "Nearly lost a wing mirror — thrilling!",
    ],
  },
  drift: {
    rider: [
      "Sideways again?! Pure theatre!",
      "Smell that rubber — Soho Drift!",
      "Stylish cornering, cabbie!",
    ],
  },
  shortcut: {
    rider: [
      "Ooh, secret back-alley! Clever!",
      "Proper local knowledge right there!",
      "Love a cheeky shortcut!",
    ],
  },
  pinball: {
    rider: ["Ricochet! My coins are rattling!", "Bounced right off — still on track!"],
  },
  wreck: {
    rider: [
      "YES! Send that sedan into next week!",
      "Bowling with traffic! Ten out of ten!",
      "Bump 'em all, cabbie — my round!",
    ],
  },
  driftStack: {
    rider: [
      "Hold that angle! Pure Tokyo Drift in Zone 1!",
      "Ooh, golden sparks — slide it again!",
      "Sideways perfection! Bonus stacked!",
    ],
  },
  spun: {
    rider: [
      "Whoa — spinning like a teacup!",
      "Dizzy in the back seat!",
      "Who left a trap on the Strand?!",
    ],
    driver: [
      "Oi! Watch the traps!",
      "Spinning out — recovering!",
      "Cheeky trap, won't slow me down!",
    ],
  },
  splash: {
    rider: [
      "I asked for Embankment, not IN the Thames!",
      "Blimey, we're taking a dip!",
      "Hope this cab's waterproof!",
    ],
    driver: ["Forgot my snorkel!", "Taxis definitely don't swim!", "Quick rinse in the Thames!"],
  },
  poach: {
    rider: ["Oi! Hands off my cab!", "Bumper cars in Westminster?!"],
    driver: ["Oi, find your own fare!", "Hands off — that's my passenger!"],
  },
};

export const HOT_POTATO_SPEECH = {
  hail: [
    "HOT POTATO! Don't drop the confetti briefcase!",
    "Over here! Grab the Hot Bag before they do!",
    "The Minister needs their Red Briefcase — hurry!",
  ],
  board: [
    "Floor it! Every yoink adds £25 to the jackpot!",
    "Keep the Hot Bag safe — straight to the drop-off!",
    "Reunite Minister and Briefcase for a massive 2× payout!",
  ],
  passed: [
    "BOING! +£25 on the Hot Potato jackpot!",
    "YOINKED! The confetti briefcase is getting hotter!",
    "Minister on the move — jackpot climbing fast!",
  ],
  thanks: [
    "JACKPOT BANKED! Confetti everywhere!",
    "Clean getaway with the Hot Bag — brilliant drive!",
    "Reunited at last — double-jackpot legend!",
  ],
} as const;

export const TOURIST_FLOOD_SPEECH = {
  portal: [
    "All aboard the sightseeing express — mind the top deck!",
    "Double-decker unlocked! Scoop up London's tourists!",
  ],
  sight: [
    "Cameras flashing on the top deck — cash in!",
    "Postcard moment! Every tourist tipped for the view!",
  ],
  unload: [
    "Top deck emptied — five-star London tour!",
    "Brilliant sightseeing loop, guv — souvenirs for everyone!",
  ],
} as const;

export function allSpeechLines(): readonly string[] {
  return [
    ...SPEECH_LINES.hail,
    ...SPEECH_LINES.board,
    ...SPEECH_LINES.thanks,
    ...HOT_POTATO_SPEECH.hail,
    ...HOT_POTATO_SPEECH.board,
    ...HOT_POTATO_SPEECH.passed,
    ...HOT_POTATO_SPEECH.thanks,
    ...TOURIST_FLOOD_SPEECH.portal,
    ...TOURIST_FLOOD_SPEECH.sight,
    ...TOURIST_FLOOD_SPEECH.unload,
    ...Object.values(LANDMARK_SPEECH).flat(),
    ...Object.values(POWER_SPEECH).flatMap((pool) => [...pool.driver, ...pool.rider]),
    ...Object.values(CHAOS_ORB_SPEECH).flatMap((pool) => [...pool.driver, ...pool.rider]),
    ...CHAOS_CLAIM_SPEECH.claimedBySelf,
    ...CHAOS_CLAIM_SPEECH.rivalDriver,
    ...CHAOS_CLAIM_SPEECH.rivalRider,
    ...Object.values(REACTION_SPEECH).flatMap((pool) => [...pool.rider, ...(pool.driver ?? [])]),
  ];
}

function hash(value: number): number {
  let x = Math.imul(value ^ 0x9e3779b9, 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return (x ^ (x >>> 16)) >>> 0;
}

export class SpeechPicker {
  private readonly last = new Map<string, string>();

  line(moment: SpeechMoment, speaker: number, landmarkId?: string): string {
    const landmarkPool = landmarkId ? LANDMARK_SPEECH[landmarkId] : undefined;
    const pool =
      moment === "board" && landmarkPool && landmarkPool.length > 0
        ? landmarkPool
        : SPEECH_LINES[moment];
    return this.pick(moment, pool, speaker);
  }

  powerLine(item: ItemId, role: SpeechSpeaker, seed: number): string {
    return this.pick(`power:${item}:${role}`, POWER_SPEECH[item][role], seed);
  }

  chaosOrbLine(orb: ChaosOrbKind, role: SpeechSpeaker, seed: number): string {
    return this.pick(`orb:${orb}:${role}`, CHAOS_ORB_SPEECH[orb][role], seed);
  }

  chaosClaimLine(role: SpeechSpeaker, claimedBySelf: boolean, seed: number): string {
    if (claimedBySelf) {
      return this.pick("orbClaim:self", CHAOS_CLAIM_SPEECH.claimedBySelf, seed);
    }
    const pool = role === "rider" ? CHAOS_CLAIM_SPEECH.rivalRider : CHAOS_CLAIM_SPEECH.rivalDriver;
    return this.pick(`orbClaim:${role}`, pool, seed);
  }

  reactionLine(kind: DrivingReactionKind, role: SpeechSpeaker, seed: number): string | undefined {
    const entry = REACTION_SPEECH[kind];
    const pool = role === "driver" ? entry.driver : entry.rider;
    if (!pool || pool.length === 0) return undefined;
    return this.pick(`react:${kind}:${role}`, pool, seed);
  }

  private pick(key: string, pool: readonly string[], seed: number): string {
    let index = hash(seed) % pool.length;
    if (pool[index] === this.last.get(key)) index = (index + 1) % pool.length;
    const line = pool[index]!;
    this.last.set(key, line);
    return line;
  }
}

const HAIL_PERIOD = 4.5;
const HAIL_SHOWN = 2.6;

export function hailShown(time: number, speaker: number): boolean {
  const phase = (time + (hash(speaker) % 1000) / 1000) % HAIL_PERIOD;
  return phase < HAIL_SHOWN;
}
